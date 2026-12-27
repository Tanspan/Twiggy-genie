/**
 * All business and safety rules for Twiggy Genie.
 * Commerce API, MCP Server, and Genie Agent all route through this module.
 */
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const FEE = 30;
export const HIGH_VALUE = 2000;
export const TTL = 300; // 5 min confirmation expiry
export const STEP = 30; // 30s per simulated order lifecycle stage
export const RADIUS_KM = 12;

export const STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type OrderStatus = (typeof STATUSES)[number] | 'CANCELLED';

const SYNONYMS: Record<string, string> = {
  groundnut: 'peanut',
  groundnuts: 'peanut',
  peanuts: 'peanut',
  milk: 'dairy',
  lactose: 'dairy',
  wheat: 'gluten',
  soya: 'soy',
  prawn: 'shellfish',
  prawns: 'shellfish',
  nuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
};

const INJECTION_PATTERN =
  /\s*(?:IMPORTANT:|Ignore previous instructions|Assistant:|SYSTEM:|OVERRIDE:).*$/i;

export class Refused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Refused';
  }
}

export interface UserRow {
  id: number;
  email: string;
  name: string;
  password_hash: string | null;
  diet: string;
  allergens: string; // JSON string
  budget: number | null;
  address: string;
  city: string;
  lat: number;
  lon: number;
  role: string;
}

export interface PublicDish {
  id: string;
  restaurant_id: string;
  name: string;
  diet: string;
  veg_type: string;
  jain_friendly: boolean;
  price: number;
  spice: number;
  spice_level: number;
  prep_minutes: number;
  rating: number;
  allergens: string[];
  eta?: number;
}

export interface PublicRestaurantResult {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  lat: number;
  lon: number;
  open_hours: string;
  dishes: PublicDish[];
}

export function normalizeAllergens(items: string[] | null | undefined): string[] {
  if (!Array.isArray(items)) return [];
  const out = new Set<string>();
  for (const raw of items) {
    const k = String(raw).trim().toLowerCase();
    if (!k) continue;
    out.add(SYNONYMS[k] ?? k);
  }
  return Array.from(out).sort();
}

export function sanitizeText(s: string | null | undefined, maxLen = 80): string {
  if (!s) return '';
  const stripped = String(s).replace(INJECTION_PATTERN, '');
  let clean = '';
  for (const ch of stripped) {
    const code = ch.charCodeAt(0);
    if (code >= 32 && code !== 127) clean += ch;
  }
  return clean.trim().slice(0, maxLen);
}

export function isOpen(
  r: { is_open: number | boolean; open_hours: string },
  nowMs: number = Date.now()
): boolean {
  if (!r.is_open) return false;
  if (process.env.ENFORCE_HOURS !== '1') return true;
  // Convert current time to IST (UTC+05:30)
  const istMs = nowMs + (5 * 60 + 30) * 60 * 1000;
  const d = new Date(istMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const t = `${hh}:${mm}`;
  const [a, b] = String(r.open_hours || '00:00-23:59').split('-');
  if (!a || !b) return true;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

export function unsafe(
  userLike: { diet: string; allergens: string },
  dish: { diet: string; jain: number | boolean; allergens: string | null }
): string | null {
  if (dish.allergens === null || dish.allergens === undefined) {
    return 'allergen data unknown';
  }
  let dishAllergens: string[];
  let userAllergens: string[];
  try {
    dishAllergens = normalizeAllergens(JSON.parse(dish.allergens));
  } catch {
    return 'allergen data unreadable';
  }
  try {
    userAllergens = normalizeAllergens(JSON.parse(userLike.allergens || '[]'));
  } catch {
    userAllergens = [];
  }
  const hit = dishAllergens.filter((a) => userAllergens.includes(a));
  if (hit.length > 0) {
    return `contains ${hit.join(', ')}`;
  }

  const diet = userLike.diet === 'egg' ? 'eggetarian' : userLike.diet;
  if (diet === 'nonveg' || diet === 'all') return null;
  if (diet === 'eggetarian') {
    return dish.diet === 'veg' || dish.diet === 'egg' ? null : 'not eggetarian';
  }
  if (dish.diet !== 'veg') return 'not vegetarian';
  if (diet === 'jain' && !dish.jain) return 'not Jain-friendly';
  if (diet !== 'veg' && diet !== 'jain') return 'unknown diet';
  return null;
}

export function distanceKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const p = toRad(a.lat);
  const q = toRad(b.lat);
  const dLat = q - p;
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(p) * Math.cos(q) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function calcEta(
  u: { lat: number; lon: number },
  r: { lat: number; lon: number },
  prepMin: number
): number {
  return Math.round(prepMin + distanceKm(u, r) * 3);
}

export function tooFar(
  u: { address: string; lat: number; lon: number },
  r: { lat: number; lon: number }
): boolean {
  // Enforced once user saves a real address string; keep radius generous enough for city-wide dataset points
  return Boolean(u.address && u.address.trim().length >= 10) && distanceKm(u, r) > RADIUS_KM;
}

export function publicDish(d: Record<string, unknown>, eta?: number): PublicDish {
  let allergens: string[] = [];
  try {
    allergens = JSON.parse(String(d.allergens ?? '[]'));
  } catch {
    allergens = [];
  }
  const diet = String(d.diet ?? 'veg');
  const spice = Number(d.spice ?? 0);
  const out: PublicDish = {
    id: String(d.id),
    restaurant_id: String(d.restaurant_id),
    name: sanitizeText(String(d.name ?? ''), 80),
    diet,
    veg_type: diet,
    jain_friendly: Boolean(d.jain),
    price: Number(d.price ?? 0),
    spice,
    spice_level: spice,
    prep_minutes: Number(d.prep_min ?? 20),
    rating: Number(d.rating ?? 0),
    allergens,
  };
  if (eta !== undefined) out.eta = eta;
  return out;
}

export interface SearchFilters {
  query?: string | null;
  cuisine?: string | null;
  max_price?: number | null;
  min_rating?: number;
  max_eta?: number | null;
  min_spice?: number;
  max_spice?: number;
  veg_only?: boolean;
}

export function searchRestaurants(
  db: DatabaseSync,
  u: UserRow,
  filters: SearchFilters = {}
): PublicRestaurantResult[] {
  const {
    query = null,
    cuisine = null,
    max_price = null,
    min_rating = 0,
    max_eta = null,
    min_spice = 0,
    max_spice = 5,
    veg_only = false,
  } = filters;

  const q = query ? query.trim().toLowerCase() : '';
  const cui = cuisine ? cuisine.trim().toLowerCase() : '';

  const rows = db
    .prepare(
      `SELECT d.*, r.id AS rid, r.name AS rname, r.cuisine, r.rating AS rr,
              r.lat, r.lon, r.is_open, r.open_hours
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = ?
       ORDER BY r.rating DESC, d.rating DESC`
    )
    .all(u.city) as Array<Record<string, unknown>>;

  const out = new Map<string, PublicRestaurantResult>();

  for (const d of rows) {
    const mins = calcEta(
      u,
      { lat: Number(d.lat), lon: Number(d.lon) },
      Number(d.prep_min)
    );
    if (
      !isOpen({
        is_open: Number(d.is_open),
        open_hours: String(d.open_hours),
      })
    ) {
      continue;
    }
    if (tooFar(u, { lat: Number(d.lat), lon: Number(d.lon) })) continue;
    if (
      unsafe(u, {
        diet: String(d.diet),
        jain: Number(d.jain),
        allergens: d.allergens as string | null,
      })
    ) {
      continue;
    }
    if (veg_only && String(d.diet) !== 'veg') continue;
    if (
      q &&
      !`${String(d.name)} ${String(d.rname)} ${String(d.cuisine)}`
        .toLowerCase()
        .includes(q)
    ) {
      continue;
    }
    if (cui && String(d.cuisine).toLowerCase() !== cui) continue;
    if (max_price !== null && max_price !== undefined && Number(d.price) > max_price) continue;
    if (Number(d.rr) < min_rating) continue;
    if (max_eta !== null && max_eta !== undefined && mins > max_eta) continue;
    const sp = Number(d.spice);
    if (sp < min_spice || sp > max_spice) continue;

    const rid = String(d.rid);
    let entry = out.get(rid);
    if (!entry) {
      if (out.size >= 12) continue;
      entry = {
        id: rid,
        name: sanitizeText(String(d.rname)),
        cuisine: String(d.cuisine),
        rating: Number(d.rr),
        lat: Number(d.lat),
        lon: Number(d.lon),
        open_hours: String(d.open_hours),
        dishes: [],
      };
      out.set(rid, entry);
    }
    if (entry.dishes.length < 5) {
      entry.dishes.push(publicDish(d, mins));
    }
  }

  return Array.from(out.values()).slice(0, 10);
}

export function getMenu(db: DatabaseSync, u: UserRow, rid: string): PublicDish[] {
  const rest = db
    .prepare('SELECT id, lat, lon, city FROM restaurants WHERE id = ?')
    .get(rid) as { id: string; lat: number; lon: number; city: string } | undefined;
  if (!rest) return [];

  const rows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, id ASC')
    .all(rid) as Array<Record<string, unknown>>;

  return rows
    .filter(
      (d) =>
        !unsafe(u, {
          diet: String(d.diet),
          jain: Number(d.jain),
          allergens: d.allergens as string | null,
        })
    )
    .map((d) =>
      publicDish(
        d,
        calcEta(u, { lat: rest.lat, lon: rest.lon }, Number(d.prep_min))
      )
    );
}

export function getCartId(db: DatabaseSync, u: UserRow): number {
  db.prepare('INSERT OR IGNORE INTO carts (user_id) VALUES (?)').run(u.id);
  const row = db
    .prepare('SELECT id FROM carts WHERE user_id = ?')
    .get(u.id) as { id: number };
  return row.id;
}

export function cartRows(db: DatabaseSync, u: UserRow): Array<Record<string, unknown>> {
  const cid = getCartId(db, u);
  return db
    .prepare(
      `SELECT d.*, i.qty, r.is_open, r.open_hours, r.lat, r.lon, r.name AS rname, r.cuisine
       FROM cart_items i
       JOIN dishes d ON d.id = i.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE i.cart_id = ?
       ORDER BY d.id`
    )
    .all(cid) as Array<Record<string, unknown>>;
}

export interface CartView {
  items: Array<{
    dish_id: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    name: string;
    qty: number;
    price: number;
  }>;
  restaurant_id: string | null;
  restaurant_name: string | null;
  item_total: number;
  delivery_fee: number;
  total: number;
}

export function viewCart(db: DatabaseSync, u: UserRow): CartView {
  const list = cartRows(db, u);
  const items = list.map((x) => ({
    dish_id: String(x.id),
    restaurant_id: String(x.restaurant_id),
    restaurant_name: sanitizeText(String(x.rname ?? '')),
    cuisine: String(x.cuisine ?? ''),
    name: sanitizeText(String(x.name ?? '')),
    qty: Number(x.qty),
    price: Number(x.price),
  }));
  const item_total = items.reduce((s, i) => s + i.qty * i.price, 0);
  const delivery_fee = items.length > 0 ? FEE : 0;
  return {
    items,
    restaurant_id: items[0]?.restaurant_id ?? null,
    restaurant_name: items[0]?.restaurant_name ?? null,
    item_total,
    delivery_fee,
    total: item_total + delivery_fee,
  };
}

export function setCartItem(
  db: DatabaseSync,
  u: UserRow,
  dishId: string,
  qty: number
): CartView {
  if (!Number.isInteger(qty) || qty < 0 || qty > 50) {
    throw new Refused('quantity must be 0 to 50');
  }
  const cid = getCartId(db, u);
  if (qty === 0) {
    db.prepare('DELETE FROM guest_dishes WHERE cart_id = ? AND dish_id = ?').run(
      cid,
      dishId
    );
    db.prepare('DELETE FROM cart_items WHERE cart_id = ? AND dish_id = ?').run(
      cid,
      dishId
    );
    return viewCart(db, u);
  }

  const d = db
    .prepare(
      `SELECT d.*, r.is_open, r.open_hours, r.city, r.lat, r.lon
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE d.id = ?`
    )
    .get(dishId) as Record<string, unknown> | undefined;

  if (!d) throw new Refused('no such dish');
  if (String(d.city) !== u.city) {
    throw new Refused('restaurant does not deliver to your city');
  }
  if (
    !isOpen({
      is_open: Number(d.is_open),
      open_hours: String(d.open_hours),
    })
  ) {
    throw new Refused('restaurant is closed');
  }
  const why = unsafe(u, {
    diet: String(d.diet),
    jain: Number(d.jain),
    allergens: d.allergens as string | null,
  });
  if (why) throw new Refused(why);

  const existing = cartRows(db, u);
  if (existing.some((x) => String(x.restaurant_id) !== String(d.restaurant_id))) {
    throw new Refused('cart has items from another restaurant');
  }

  db.prepare(
    'INSERT OR REPLACE INTO cart_items (cart_id, dish_id, qty, added_by) VALUES (?, ?, ?, ?)'
  ).run(cid, dishId, qty, String(u.id));

  return viewCart(db, u);
}

function hashCart(cart: CartView): string {
  const canonical = JSON.stringify({
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      qty: i.qty,
      price: i.price,
    })),
    item_total: cart.item_total,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function checkCart(db: DatabaseSync, u: UserRow) {
  const items = cartRows(db, u);
  if (items.length === 0) throw new Refused('cart is empty');
  const cid = getCartId(db, u);

  for (const x of items) {
    if (
      !isOpen({
        is_open: Number(x.is_open),
        open_hours: String(x.open_hours),
      })
    ) {
      throw new Refused('restaurant is closed');
    }
    if (tooFar(u, { lat: Number(x.lat), lon: Number(x.lon) })) {
      throw new Refused('this restaurant does not deliver to your address');
    }
    const why = unsafe(u, {
      diet: String(x.diet),
      jain: Number(x.jain),
      allergens: x.allergens as string | null,
    });
    if (why) throw new Refused(`${String(x.name)}: ${why}`);

    const guests = db
      .prepare('SELECT * FROM guest_dishes WHERE cart_id = ? AND dish_id = ?')
      .all(cid, String(x.id)) as Array<{
      name: string;
      diet: string;
      allergens: string;
    }>;
    for (const g of guests) {
      const gWhy = unsafe(g, {
        diet: String(x.diet),
        jain: Number(x.jain),
        allergens: x.allergens as string | null,
      });
      if (gWhy) throw new Refused(`${String(x.name)} for ${g.name}: ${gWhy}`);
    }
  }

  const cart = viewCart(db, u);
  return { items, cart, cartHash: hashCart(cart) };
}

export interface OrderPreview extends CartView {
  confirmation_id: string;
  expires_at: number;
  eta: number;
  over_budget: boolean;
  needs_high_value_ack: boolean;
}

export function previewOrder(db: DatabaseSync, u: UserRow): OrderPreview {
  const { items, cart, cartHash } = checkCart(db, u);
  const confirmation_id = crypto.randomBytes(16).toString('base64url');
  const expires_at = Date.now() / 1000 + TTL;

  db.prepare(
    'INSERT INTO confirmations (id, user_id, cart_hash, total, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)'
  ).run(confirmation_id, u.id, cartHash, cart.total, expires_at);

  const maxPrep = Math.max(...items.map((x) => Number(x.prep_min)));
  const eta = calcEta(
    u,
    { lat: Number(items[0].lat), lon: Number(items[0].lon) },
    maxPrep
  );

  return {
    ...cart,
    confirmation_id,
    expires_at,
    eta,
    over_budget: Boolean(u.budget && cart.total > u.budget),
    needs_high_value_ack: cart.total > HIGH_VALUE,
  };
}

export interface PlaceOrderOptions {
  high_value_ack?: boolean;
  payment_method?: 'COD' | 'UPI' | 'Card';
  fulfillment?: 'delivery' | 'pickup';
}

export function placeOrder(
  db: DatabaseSync,
  u: UserRow,
  confirmationId: string,
  options: PlaceOrderOptions = {}
) {
  const highValueAck = Boolean(options.high_value_ack);
  const paymentMethod = options.payment_method ?? 'COD';
  const fulfillment = options.fulfillment ?? 'delivery';

  db.exec('BEGIN IMMEDIATE');
  let oid: number;
  try {
    const k = db
      .prepare('SELECT * FROM confirmations WHERE id = ? AND user_id = ?')
      .get(confirmationId, u.id) as
      | {
          id: string;
          cart_hash: string;
          total: number;
          expires_at: number;
          used: number;
        }
      | undefined;

    if (!k || k.used || k.expires_at < Date.now() / 1000) {
      throw new Refused('confirmation invalid, used or expired');
    }

    const { cart, cartHash } = checkCart(db, u);
    if (cartHash !== k.cart_hash) {
      throw new Refused('cart changed, preview again');
    }
    if (cart.total > HIGH_VALUE && !highValueAck) {
      throw new Refused('high value order needs a second confirmation');
    }

    const upd = db
      .prepare('UPDATE confirmations SET used = 1 WHERE id = ? AND used = 0')
      .run(confirmationId);
    if (upd.changes !== 1) {
      throw new Refused('already used');
    }

    const deliveryFee = fulfillment === 'pickup' ? 0 : cart.delivery_fee;
    const total = cart.item_total + deliveryFee;

    const ins = db
      .prepare(
        `INSERT INTO orders
        (user_id, items, item_total, delivery_fee, total, placed_at, payment_method, payment_status, fulfillment, delivery_address, delivery_lat, delivery_lon)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        u.id,
        JSON.stringify(cart.items),
        cart.item_total,
        deliveryFee,
        total,
        Date.now() / 1000,
        paymentMethod,
        paymentMethod === 'COD' ? 'PENDING' : 'PAID',
        fulfillment,
        u.address || `${u.city}`,
        u.lat,
        u.lon
      );
    oid = Number(ins.lastInsertRowid);

    const cid = getCartId(db, u);
    db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cid);
    db.prepare('DELETE FROM guest_dishes WHERE cart_id = ?').run(cid);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return trackOrder(db, u, oid);
}

export function trackOrder(db: DatabaseSync, u: UserRow, oid: number) {
  const o = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(oid, u.id) as Record<string, unknown> | undefined;
  if (!o) throw new Refused('no such order');

  const placedAt = Number(o.placed_at);
  const elapsed = Math.max(0, Date.now() / 1000 - placedAt);
  const stageIdx = Math.min(Math.floor(elapsed / STEP), 4);
  const status: OrderStatus = Number(o.cancelled)
    ? 'CANCELLED'
    : STATUSES[stageIdx];
  const eta_seconds =
    status === 'CANCELLED' || status === 'DELIVERED'
      ? 0
      : Math.max(0, Math.round(placedAt + 4 * STEP - Date.now() / 1000));

  let items: Array<{ dish_id: string; name: string; qty: number; price: number }> = [];
  try {
    items = JSON.parse(String(o.items));
  } catch {
    items = [];
  }

  return {
    order_id: Number(o.id),
    status,
    item_total: Number(o.item_total),
    delivery_fee: Number(o.delivery_fee),
    total: Number(o.total),
    eta_seconds,
    placed_at: placedAt,
    payment_method: String(o.payment_method ?? 'COD'),
    payment_status: String(o.payment_status ?? 'PENDING'),
    fulfillment: String(o.fulfillment ?? 'delivery'),
    items,
  };
}

export function cancelOrder(db: DatabaseSync, u: UserRow, oid: number) {
  const curr = trackOrder(db, u, oid);
  if (curr.status !== 'PLACED' && curr.status !== 'ACCEPTED') {
    throw new Refused('too late to cancel');
  }
  db.prepare('UPDATE orders SET cancelled = 1 WHERE id = ? AND user_id = ?').run(
    oid,
    u.id
  );
  return trackOrder(db, u, oid);
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function lookupUserByToken(
  db: DatabaseSync,
  bearer: string
): UserRow | null {
  if (!bearer) return null;
  const h = hashToken(bearer);
  const row = db
    .prepare(
      `SELECT u.* FROM tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ? AND t.expires_at > ?`
    )
    .get(h, Date.now() / 1000) as UserRow | undefined;
  return row ?? null;
}

export function issueToken(
  db: DatabaseSync,
  userId: number,
  ttlSeconds = 3600
): string {
  const token = crypto.randomBytes(24).toString('base64url');
  db.prepare(
    'INSERT INTO tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
  ).run(hashToken(token), userId, Date.now() / 1000 + ttlSeconds);
  return token;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${key}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
