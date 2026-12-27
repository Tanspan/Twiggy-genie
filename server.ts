import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { z } from 'zod';
import {
  Refused,
  calcEta,
  cancelOrder,
  distanceKm,
  getCartId,
  getMenu,
  hashPassword,
  isOpen,
  issueToken,
  lookupUserByToken,
  normalizeAllergens,
  placeOrder,
  previewOrder,
  publicDish,
  sanitizeText,
  searchRestaurants,
  setCartItem,
  tooFar,
  trackOrder,
  unsafe,
  verifyPassword,
  viewCart,
  type UserRow,
} from './server/core.js';
import { ensureSeeded, getDb } from './server/db.js';
import { suggestNow } from './server/suggest.js';
import { handleMcpRequest } from './server/mcp.js';
import { runGenieTurn } from './server/agent.js';

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = 'tg_session';

function loadOrCreateSessionSecret(): string {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv) return fromEnv;

  const secretPath = path.resolve(process.cwd(), 'data', '.jwt_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch {
    // fall through to regenerate
  }

  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  } catch {
    // if disk is read-only, use generated in-memory secret
  }
  return generated;
}

const SESSION_SECRET = loadOrCreateSessionSecret();

const evalHits: number[] = [];

function signSession(userId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 30 * 86400 })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySession(token: string | undefined): number | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub?: number;
      exp?: number;
    };
    if (!data.sub || !data.exp || data.exp < Date.now() / 1000) return null;
    return Number(data.sub);
  } catch {
    return null;
  }
}

function setSessionCookie(res: Response, userId: number): void {
  const value = signSession(userId);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${30 * 86400}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function extractBearer(req: Request): string | null {
  const h = String(req.headers.authorization ?? '');
  if (!h.startsWith('Bearer ')) return null;
  const t = h.slice('Bearer '.length).trim();
  return t || null;
}

function getAuthenticatedUser(req: Request): { user: UserRow; viaCookie: boolean } | null {
  const db = getDb();
  const bearer = extractBearer(req);
  if (bearer) {
    const u = lookupUserByToken(db, bearer);
    return u ? { user: u, viaCookie: false } : null;
  }
  const cookieVal = req.cookies?.[SESSION_COOKIE] as string | undefined;
  const uid = verifySession(cookieVal);
  if (!uid) return null;
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as UserRow | undefined;
  return row ? { user: row, viaCookie: true } : null;
}

function isSameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients or same-origin navigation without Origin
  if (req.headers['x-requested-with']) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

interface AuthedRequest extends Request {
  user?: UserRow;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const found = getAuthenticatedUser(req);
  if (!found) {
    res.status(401).json({ error: 'not authenticated' });
    return;
  }
  if (
    found.viaCookie &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
    !isSameOrigin(req)
  ) {
    res.status(403).json({ error: 'invalid origin' });
    return;
  }
  req.user = found.user;
  next();
}

const ProfileSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'egg', 'nonveg', 'all']).default('veg'),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(2).max(40).default('Bengaluru'),
  budget: z.number().int().positive().nullable().optional(),
  address: z.string().max(250).default(''),
  name: z.string().max(80).optional(),
  lat: z.number().min(6).max(37).optional(),
  lon: z.number().min(68).max(98).optional(),
});

const SignupSchema = ProfileSchema.extend({
  email: z.string().email().max(120),
  password: z.string().min(4).max(128),
});

const LoginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(1).max(128),
});

const AddressSchema = z.object({
  lat: z.number().min(6).max(37),
  lon: z.number().min(68).max(98),
  address: z.string().min(4).max(250),
  city: z.string().min(2).max(40).optional(),
});

const CartItemSchema = z.object({
  dish_id: z.string().min(1).max(40),
  qty: z.number().int().min(0).max(50),
});

const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(1).max(120),
  high_value_ack: z.boolean().optional().default(false),
  payment_method: z.enum(['COD', 'UPI', 'Card']).optional().default('COD'),
  fulfillment: z.enum(['delivery', 'pickup']).optional().default('delivery'),
});

const GuestSchema = z.object({
  name: z.string().min(1).max(40),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).default('veg'),
  allergens: z.array(z.string()).default([]),
});

const GuestAddSchema = GuestSchema.extend({
  dish_id: z.string().min(1).max(40),
});

const ChatSchema = z.object({
  message: z.string().min(1).max(1000),
  thread: z.string().max(64).default('main'),
});

const ReservationSchema = z.object({
  restaurant_id: z.string().min(1).max(20),
  date: z.string().min(8).max(20),
  time: z.string().min(3).max(10),
  party_size: z.number().int().min(1).max(20),
  seating: z.enum(['Indoor Dining', 'Chef Counter', 'Courtyard', 'Private Booth']),
  guest_name: z.string().min(1).max(80),
  guest_phone: z.string().min(5).max(30),
  dietary_notes: z.string().max(300).optional().default(''),
  allergens: z.array(z.string()).optional().default([]),
});

function serializeUserProfile(u: UserRow) {
  let allergens: string[] = [];
  try {
    allergens = JSON.parse(u.allergens || '[]') as string[];
  } catch {
    allergens = [];
  }
  return {
    id: u.id,
    name: u.name || (u.email ? u.email.split('@')[0] : 'Twiggy Diner'),
    email: u.email,
    diet: u.diet,
    allergens,
    city: u.city,
    budget: u.budget,
    address: u.address,
    lat: u.lat,
    lon: u.lon,
  };
}

function resolveCityCoords(
  city: string,
  providedLat?: number,
  providedLon?: number
): { lat: number; lon: number } | null {
  const db = getDb();
  const row = db
    .prepare('SELECT AVG(lat) AS lat, AVG(lon) AS lon FROM restaurants WHERE city = ?')
    .get(city) as { lat: number | null; lon: number | null } | undefined;
  if (!row || row.lat === null || row.lon === null) return null;
  return {
    lat: providedLat ?? Number(row.lat),
    lon: providedLon ?? Number(row.lon),
  };
}

function createUserRecord(
  email: string,
  passwordHash: string | null,
  p: z.infer<typeof ProfileSchema>
): UserRow {
  const db = getDb();
  const coords = resolveCityCoords(p.city, p.lat, p.lon);
  if (!coords) throw new Error('unsupported city');
  const normalizedDiet = p.diet === 'egg' ? 'eggetarian' : p.diet === 'all' ? 'nonveg' : p.diet;
  const ins = db
    .prepare(
      `INSERT INTO users (email, name, password_hash, diet, allergens, budget, address, city, lat, lon)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      email.toLowerCase(),
      sanitizeText(p.name || email.split('@')[0], 60),
      passwordHash,
      normalizedDiet,
      JSON.stringify(normalizeAllergens(p.allergens)),
      p.budget ?? null,
      p.address || '',
      p.city,
      coords.lat,
      coords.lon
    );
  return db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(Number(ins.lastInsertRowid)) as unknown as UserRow;
}

export function createApp() {
  const db = getDb();
  ensureSeeded(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Mount Streamable HTTP MCP server at /mcp (exact contract!)
  app.all('/mcp', (req, res) => {
    void handleMcpRequest(req, res);
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    const rCount = db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number };
    const dCount = db.prepare('SELECT COUNT(*) AS c FROM dishes').get() as { c: number };
    res.json({ ok: true, restaurants: rCount.c, dishes: dCount.c });
  });

  // -------------------- M1: Auth & Eval Token --------------------
  app.post('/api/signup', (req, res) => {
    const parsed = SignupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message || 'invalid signup payload' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const exists = db.prepare('SELECT 1 FROM users WHERE email = ?').get(email);
    if (exists) {
      res.status(409).json({ error: 'email taken' });
      return;
    }
    try {
      const user = createUserRecord(email, hashPassword(parsed.data.password), parsed.data);
      const token = issueToken(db, user.id, 30 * 86400);
      setSessionCookie(res, user.id);
      res.json({ ok: true, token, user: serializeUserProfile(user) });
    } catch (err) {
      res.status(422).json({ error: err instanceof Error ? err.message : 'signup failed' });
    }
  });

  app.post('/api/login', (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'enter a valid email and password' });
      return;
    }
    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(parsed.data.email.toLowerCase()) as UserRow | undefined;
    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      res.status(401).json({ error: 'wrong email or password' });
      return;
    }
    const token = issueToken(db, user.id, 30 * 86400);
    setSessionCookie(res, user.id);
    res.json({ ok: true, token, user: serializeUserProfile(user) });
  });

  app.post('/api/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Automated test contract: POST /api/eval/token
  app.post('/api/eval/token', (req, res) => {
    const now = Date.now() / 1000;
    while (evalHits.length > 0 && now - evalHits[0] > 60) evalHits.shift();
    if (evalHits.length >= 120) {
      res.status(429).json({ error: 'slow down' });
      return;
    }
    evalHits.push(now);

    const parsed = ProfileSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message || 'invalid profile' });
      return;
    }
    try {
      const email = `eval-${crypto.randomBytes(8).toString('hex')}@local`;
      const user = createUserRecord(email, null, parsed.data);
      const token = issueToken(db, user.id, 3600);
      res.json({ token });
    } catch (err) {
      res.status(422).json({ error: err instanceof Error ? err.message : 'unsupported city' });
    }
  });

  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    res.json(serializeUserProfile(req.user!));
  });

  app.get('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    res.json(serializeUserProfile(req.user!));
  });

  app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = ProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message || 'invalid profile' });
      return;
    }
    const p = parsed.data;
    const coords = resolveCityCoords(p.city, p.lat, p.lon);
    if (!coords) {
      res.status(422).json({ error: 'unsupported city' });
      return;
    }
    const normalizedDiet = p.diet === 'egg' ? 'eggetarian' : p.diet === 'all' ? 'nonveg' : p.diet;
    db.prepare(
      `UPDATE users SET name = ?, diet = ?, allergens = ?, budget = ?, address = ?, city = ?, lat = ?, lon = ?
       WHERE id = ?`
    ).run(
      sanitizeText(p.name || req.user!.name, 60),
      normalizedDiet,
      JSON.stringify(normalizeAllergens(p.allergens)),
      p.budget ?? null,
      p.address,
      p.city,
      coords.lat,
      coords.lon,
      req.user!.id
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
    res.json({ ok: true, user: serializeUserProfile(updated) });
  });

  // -------------------- Address Book & Real Map Helpers --------------------
  app.put('/api/address', requireAuth, (req: AuthedRequest, res) => {
    const parsed = AddressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'valid address and lat/lon required' });
      return;
    }
    const a = parsed.data;
    const city = a.city && resolveCityCoords(a.city) ? a.city : req.user!.city;
    db.prepare('UPDATE users SET lat = ?, lon = ?, address = ?, city = ? WHERE id = ?').run(
      a.lat,
      a.lon,
      sanitizeText(a.address, 250),
      city,
      req.user!.id
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
    res.json({ ok: true, user: serializeUserProfile(updated) });
  });

  app.get('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY id DESC')
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((x) => ({
        ...x,
        primary: x.address === req.user!.address,
      }))
    );
  });

  app.post('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
    const u = req.user!;
    if (!u.address || u.address.trim().length < 4) {
      throw new Refused('set a delivery address first');
    }
    const label = sanitizeText(String(req.body?.label || 'Home'), 24) || 'Home';
    db.prepare('DELETE FROM addresses WHERE user_id = ? AND address = ?').run(u.id, u.address);
    db.prepare(
      'INSERT INTO addresses (user_id, label, address, city, lat, lon) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(u.id, label, u.address, u.city, u.lat, u.lon);
    res.json({ ok: true });
  });

  app.put('/api/addresses/:aid/primary', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?')
      .get(Number(req.params.aid), req.user!.id) as Record<string, unknown> | undefined;
    if (!row) throw new Refused('no such address');
    db.prepare('UPDATE users SET address = ?, city = ?, lat = ?, lon = ? WHERE id = ?').run(
      String(row.address),
      String(row.city),
      Number(row.lat),
      Number(row.lon),
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.delete('/api/addresses/:aid', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(
      Number(req.params.aid),
      req.user!.id
    );
    res.json({ ok: true });
  });

  // Safe allowlisted real-world street routing proxy (OSRM)
  app.get('/api/route', async (req, res) => {
    const fromLat = Number(req.query.fromLat);
    const fromLon = Number(req.query.fromLon);
    const toLat = Number(req.query.toLat);
    const toLon = Number(req.query.toLon);
    if (
      ![fromLat, fromLon, toLat, toLon].every((n) => Number.isFinite(n)) ||
      Math.abs(fromLat) > 90 ||
      Math.abs(toLat) > 90 ||
      Math.abs(fromLon) > 180 ||
      Math.abs(toLon) > 180
    ) {
      res.status(400).json({ ok: false, error: 'invalid coordinates' });
      return;
    }

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}?overview=full&geometries=geojson`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'TwiggyGenie/1.0' },
      });
      clearTimeout(timer);
      if (!resp.ok) {
        res.json({ ok: false });
        return;
      }
      const data = (await resp.json()) as {
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: Array<[number, number]> };
        }>;
      };
      const route = data.routes?.[0];
      const coords = route?.geometry?.coordinates;
      if (!coords || coords.length < 2) {
        res.json({ ok: false });
        return;
      }
      // Convert [lon, lat] -> [lat, lon] for Leaflet
      res.json({
        ok: true,
        coordinates: coords.map(([lon, lat]) => [lat, lon] as [number, number]),
        distance_km: Number(((route.distance ?? 0) / 1000).toFixed(2)),
        duration_min: Math.max(1, Math.round((route.duration ?? 0) / 60)),
        source: 'osrm',
      });
    } catch {
      res.json({ ok: false });
    }
  });

  // Safe allowlisted real-world address geocoding proxy (Nominatim OpenStreetMap)
  app.get('/api/geocode', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 3 || q.length > 160) {
      res.json({ results: [] });
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&q=${encodeURIComponent(q)}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'TwiggyGenie/1.0 (food-delivery-mvp)' },
      });
      clearTimeout(timer);
      if (!resp.ok) {
        res.json({ results: [] });
        return;
      }
      const items = (await resp.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
      }>;
      res.json({
        results: items.map((it) => ({
          label: sanitizeText(it.display_name, 140),
          lat: Number(it.lat),
          lon: Number(it.lon),
        })),
      });
    } catch {
      res.json({ results: [] });
    }
  });

  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      res.status(400).json({ error: 'invalid coordinates' });
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'TwiggyGenie/1.0 (food-delivery-mvp)' },
      });
      clearTimeout(timer);
      if (!resp.ok) {
        res.json({ address: null });
        return;
      }
      const data = (await resp.json()) as { display_name?: string };
      res.json({ address: data.display_name ? sanitizeText(data.display_name, 160) : null });
    } catch {
      res.json({ address: null });
    }
  });

  // -------------------- M2: Commerce API & Storefront --------------------
  app.get('/api/restaurants', requireAuth, (req: AuthedRequest, res) => {
    const results = searchRestaurants(db, req.user!, {
      query: typeof req.query.query === 'string' ? req.query.query : null,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : null,
      max_price: req.query.max_price ? Number(req.query.max_price) : null,
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : 0,
      max_eta: req.query.max_eta ? Number(req.query.max_eta) : null,
      min_spice: req.query.min_spice ? Number(req.query.min_spice) : 0,
      max_spice: req.query.max_spice ? Number(req.query.max_spice) : 5,
      veg_only: req.query.veg_only === 'true' || req.query.veg_only === '1',
    });
    res.json(results);
  });

  app.get('/api/restaurants/:rid/menu', requireAuth, (req: AuthedRequest, res) => {
    res.json(getMenu(db, req.user!, String(req.params.rid)));
  });

  app.get('/api/shop', requireAuth, (req: AuthedRequest, res) => {
    const u = req.user!;
    const q = String(req.query.q ?? '').toLowerCase().trim();
    const allDishes = db.prepare('SELECT * FROM dishes').all() as Array<Record<string, unknown>>;
    const safeByRest = new Map<string, Array<Record<string, unknown>>>();
    for (const d of allDishes) {
      if (
        !unsafe(u, {
          diet: String(d.diet),
          jain: Number(d.jain),
          allergens: d.allergens as string | null,
        })
      ) {
        const rid = String(d.restaurant_id);
        const list = safeByRest.get(rid);
        if (list) list.push(d);
        else safeByRest.set(rid, [d]);
      }
    }

    const rests = db
      .prepare('SELECT * FROM restaurants WHERE city = ?')
      .all(u.city) as Array<Record<string, unknown>>;

    const out = [];
    for (const x of rests) {
      const dishes = safeByRest.get(String(x.id)) ?? [];
      if (dishes.length === 0 || tooFar(u, { lat: Number(x.lat), lon: Number(x.lon) })) continue;
      if (
        q &&
        !`${String(x.name)} ${String(x.cuisine)}`.toLowerCase().includes(q) &&
        !dishes.some((d) => String(d.name).toLowerCase().includes(q))
      ) {
        continue;
      }
      const minPrep = Math.min(...dishes.map((d) => Number(d.prep_min)));
      const avgCost = Math.round(
        dishes.reduce((s, d) => s + Number(d.price), 0) / dishes.length
      );
      out.push({
        id: String(x.id),
        name: sanitizeText(String(x.name)),
        cuisine: String(x.cuisine),
        rating: Number(x.rating),
        open: isOpen({ is_open: Number(x.is_open), open_hours: String(x.open_hours) }),
        hours: String(x.open_hours),
        km: Number(distanceKm(u, { lat: Number(x.lat), lon: Number(x.lon) }).toFixed(1)),
        eta: calcEta(u, { lat: Number(x.lat), lon: Number(x.lon) }, minPrep),
        cost: avgCost,
        lat: Number(x.lat),
        lon: Number(x.lon),
      });
    }
    res.json(out);
  });

  app.get('/api/cart', requireAuth, (req: AuthedRequest, res) => {
    res.json(viewCart(db, req.user!));
  });

  app.put('/api/cart/items', requireAuth, (req: AuthedRequest, res) => {
    const parsed = CartItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message || 'invalid cart item' });
      return;
    }
    res.json(setCartItem(db, req.user!, parsed.data.dish_id, parsed.data.qty));
  });

  app.post('/api/orders/preview', requireAuth, (req: AuthedRequest, res) => {
    res.json(previewOrder(db, req.user!));
  });

  app.post('/api/orders', requireAuth, (req: AuthedRequest, res) => {
    const parsed = PlaceOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'confirmation_id is required' });
      return;
    }
    const placed = placeOrder(db, req.user!, parsed.data.confirmation_id, {
      high_value_ack: parsed.data.high_value_ack,
      payment_method: parsed.data.payment_method,
      fulfillment: parsed.data.fulfillment,
    });
    res.json(placed);
  });

  app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY id DESC')
      .all(req.user!.id) as Array<{ id: number }>;
    res.json(rows.map((r) => trackOrder(db, req.user!, r.id)));
  });

  app.get('/api/orders/:oid', requireAuth, (req: AuthedRequest, res) => {
    res.json(trackOrder(db, req.user!, Number(req.params.oid)));
  });

  app.post('/api/orders/:oid/cancel', requireAuth, (req: AuthedRequest, res) => {
    res.json(cancelOrder(db, req.user!, Number(req.params.oid)));
  });

  app.put('/api/orders/:oid/note', requireAuth, (req: AuthedRequest, res) => {
    const oid = Number(req.params.oid);
    if (trackOrder(db, req.user!, oid).status === 'DELIVERED') {
      throw new Refused('already delivered');
    }
    const note = sanitizeText(String(req.body?.note ?? ''), 200);
    db.prepare('INSERT OR REPLACE INTO order_notes (order_id, note) VALUES (?, ?)').run(oid, note);
    res.json({ ok: true, note });
  });

  app.get('/api/track/:oid', requireAuth, (req: AuthedRequest, res) => {
    const oid = Number(req.params.oid);
    const o = trackOrder(db, req.user!, oid);
    const firstDishId = o.items[0]?.dish_id;
    const rest = firstDishId
      ? (db
          .prepare(
            `SELECT r.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = ?`
          )
          .get(firstDishId) as Record<string, unknown> | undefined)
      : undefined;
    const orderRow = db
      .prepare('SELECT delivery_address, delivery_lat, delivery_lon FROM orders WHERE id = ?')
      .get(oid) as
      | { delivery_address: string; delivery_lat: number | null; delivery_lon: number | null }
      | undefined;
    const noteRow = db
      .prepare('SELECT note FROM order_notes WHERE order_id = ?')
      .get(oid) as { note: string } | undefined;

    const toLat = orderRow?.delivery_lat ?? req.user!.lat;
    const toLon = orderRow?.delivery_lon ?? req.user!.lon;
    const fromLat = rest ? Number(rest.lat) : toLat;
    const fromLon = rest ? Number(rest.lon) : toLon;

    const elapsed = Date.now() / 1000 - o.placed_at;
    const f =
      o.status === 'DELIVERED'
        ? 1
        : o.status === 'CANCELLED'
          ? 0
          : Math.min(Math.max((elapsed - 30) / 90, 0), 1);

    res.json({
      ...o,
      fraction: f,
      note: noteRow?.note ?? '',
      restaurant_id: rest ? String(rest.id) : '',
      restaurant: rest ? sanitizeText(String(rest.name)) : 'Twiggy Kitchen',
      from: [fromLat, fromLon],
      to: [toLat, toLon],
      address: orderRow?.delivery_address || req.user!.address || req.user!.city,
      rider: [fromLat + (toLat - fromLat) * f, fromLon + (toLon - fromLon) * f],
    });
  });

  // G3: Live order tracking status changes pushed via SSE
  app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const user = req.user!;
    let prev: Record<number, string> | null = null;
    let closed = false;

    const tick = () => {
      if (closed) return;
      try {
        const rows = db
          .prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 5')
          .all(user.id) as Array<{ id: number }>;
        const curr: Record<number, string> = {};
        for (const r of rows) {
          const st = trackOrder(db, user, r.id).status;
          curr[r.id] = st;
          if (prev !== null && prev[r.id] !== st) {
            res.write(`data: ${JSON.stringify({ order_id: r.id, status: st })}\n\n`);
          }
        }
        prev = curr;
        res.write(': ping\n\n');
      } catch {
        // ignore transient
      }
    };

    tick();
    const timer = setInterval(tick, 2000);
    req.on('close', () => {
      closed = true;
      clearInterval(timer);
    });
  });

  // -------------------- G2 & Bonus: History, Usual, Weather Suggestions --------------------
  app.get('/api/history', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 30')
      .all(req.user!.id) as Array<Record<string, unknown>>;
    const out = rows.map((o) => {
      const t = trackOrder(db, req.user!, Number(o.id));
      const firstId = t.items[0]?.dish_id;
      const place = firstId
        ? (db
            .prepare(
              'SELECT r.name FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = ?'
            )
            .get(firstId) as { name: string } | undefined)
        : undefined;
      return {
        ...t,
        restaurant: place ? sanitizeText(place.name) : '',
      };
    });
    res.json(out);
  });

  app.get('/api/usual', requireAuth, (req: AuthedRequest, res) => {
    const u = req.user!;
    const rows = db
      .prepare('SELECT items FROM orders WHERE user_id = ? AND cancelled = 0')
      .all(u.id) as Array<{ items: string }>;
    const count = new Map<string, number>();
    for (const o of rows) {
      try {
        const items = JSON.parse(o.items) as Array<{ dish_id: string; qty: number }>;
        for (const it of items) {
          count.set(it.dish_id, (count.get(it.dish_id) ?? 0) + Number(it.qty || 1));
        }
      } catch {
        // ignore
      }
    }
    const orderedIds = Array.from(count.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    const safe: Array<Record<string, unknown>> = [];
    for (const id of orderedIds) {
      const d = db
        .prepare(
          `SELECT d.*, r.is_open, r.open_hours, r.city, r.name AS rname, r.cuisine
           FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;
      if (
        d &&
        String(d.city) === u.city &&
        isOpen({ is_open: Number(d.is_open), open_hours: String(d.open_hours) }) &&
        !unsafe(u, {
          diet: String(d.diet),
          jain: Number(d.jain),
          allergens: d.allergens as string | null,
        })
      ) {
        safe.push(d);
      }
    }
    const same =
      safe.length > 0
        ? safe
            .filter((d) => d.restaurant_id === safe[0].restaurant_id)
            .slice(0, 3)
        : [];
    res.json({
      restaurant: same[0] ? sanitizeText(String(same[0].rname)) : null,
      cuisine: same[0] ? String(same[0].cuisine) : null,
      dishes: same.map((d) => publicDish(d)),
    });
  });

  app.get('/api/suggest', requireAuth, async (req: AuthedRequest, res) => {
    res.json(await suggestNow(db, req.user!));
  });

  // -------------------- Bonus: Group Cart Share Links --------------------
  app.post('/api/cart/share', requireAuth, (req: AuthedRequest, res) => {
    const cid = getCartId(db, req.user!);
    const code = crypto.randomBytes(5).toString('base64url');
    db.prepare('UPDATE carts SET share_code = ? WHERE id = ?').run(code, cid);
    res.json({ code });
  });

  app.delete('/api/cart/share', requireAuth, (req: AuthedRequest, res) => {
    const cid = getCartId(db, req.user!);
    db.prepare('UPDATE carts SET share_code = NULL WHERE id = ?').run(cid);
    res.json({ ok: true });
  });

  function getHostByCode(code: string): UserRow | null {
    const row = db
      .prepare(
        'SELECT u.* FROM users u JOIN carts k ON k.user_id = u.id WHERE k.share_code = ?'
      )
      .get(code) as UserRow | undefined;
    return row ?? null;
  }

  app.post('/api/group/:code/menu', (req, res) => {
    const host = getHostByCode(String(req.params.code));
    if (!host) {
      res.status(404).json({ error: 'this group link is no longer active' });
      return;
    }
    const parsed = GuestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'invalid guest profile' });
      return;
    }
    const cart = viewCart(db, host);
    if (!cart.restaurant_id) {
      res.json({ restaurant: null, dishes: [], cart });
      return;
    }
    const gProfile = {
      diet: parsed.data.diet,
      allergens: JSON.stringify(normalizeAllergens(parsed.data.allergens)),
    };
    const menu = getMenu(db, host, cart.restaurant_id).filter((d) => {
      const raw = db
        .prepare('SELECT diet, jain, allergens FROM dishes WHERE id = ?')
        .get(d.id) as { diet: string; jain: number; allergens: string | null } | undefined;
      // The order must suit the host too, so only dishes both can have are offered.
      return raw ? !unsafe(gProfile, raw) && !unsafe(host, raw) : false;
    });
    res.json({ restaurant: cart.restaurant_name, restaurant_id: cart.restaurant_id, dishes: menu, cart });
  });

  app.post('/api/group/:code', (req, res) => {
    const host = getHostByCode(String(req.params.code));
    if (!host) {
      res.status(404).json({ error: 'this group link is no longer active' });
      return;
    }
    const parsed = GuestAddSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'invalid guest item' });
      return;
    }
    const g = parsed.data;
    const hostCart = viewCart(db, host);
    const dish = db
      .prepare('SELECT * FROM dishes WHERE id = ?')
      .get(g.dish_id) as Record<string, unknown> | undefined;
    if (!hostCart.restaurant_id || !dish || String(dish.restaurant_id) !== hostCart.restaurant_id) {
      throw new Refused("pick a dish from the host's restaurant");
    }
    const gAllergensJson = JSON.stringify(normalizeAllergens(g.allergens));
    const why = unsafe(
      { diet: g.diet, allergens: gAllergensJson },
      {
        diet: String(dish.diet),
        jain: Number(dish.jain),
        allergens: dish.allergens as string | null,
      }
    );
    if (why) throw new Refused(why);

    const existingQty =
      hostCart.items.find((i) => i.dish_id === g.dish_id)?.qty ?? 0;
    const updatedCart = setCartItem(db, host, g.dish_id, existingQty + 1);
    db.prepare('INSERT INTO guest_dishes (cart_id, dish_id, name, diet, allergens) VALUES (?, ?, ?, ?, ?)').run(
      getCartId(db, host),
      g.dish_id,
      sanitizeText(g.name, 30),
      g.diet,
      gAllergensJson
    );
    res.json(updatedCart);
  });

  // -------------------- Table Reservations --------------------
  app.get('/api/reservations', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM reservations WHERE user_id = ? ORDER BY id DESC LIMIT 20')
      .all(req.user!.id);
    res.json(rows);
  });

  app.post('/api/reservations', requireAuth, (req: AuthedRequest, res) => {
    const parsed = ReservationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message || 'invalid reservation' });
      return;
    }
    const d = parsed.data;
    const rest = db
      .prepare('SELECT id, name, city, is_open, open_hours FROM restaurants WHERE id = ?')
      .get(d.restaurant_id) as
      | { id: string; name: string; city: string; is_open: number; open_hours: string }
      | undefined;
    if (!rest || !isOpen(rest)) {
      throw new Refused('selected restaurant is closed or unavailable');
    }
    const booking_ref = `TG-RES-${Math.floor(10000 + Math.random() * 89999)}`;
    db.prepare(
      `INSERT INTO reservations
      (booking_ref, user_id, restaurant_id, restaurant_name, city, date, time, party_size, seating, guest_name, guest_phone, dietary_notes, allergens, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      booking_ref,
      req.user!.id,
      rest.id,
      sanitizeText(rest.name),
      rest.city,
      d.date,
      d.time,
      d.party_size,
      d.seating,
      sanitizeText(d.guest_name, 80),
      sanitizeText(d.guest_phone, 30),
      sanitizeText(d.dietary_notes, 300),
      JSON.stringify(normalizeAllergens(d.allergens)),
      Date.now() / 1000
    );
    res.json({ ok: true, booking_ref });
  });

  // -------------------- M4 & G1: Streaming Genie Chat (SSE) --------------------
  app.post('/api/chat', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = ChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'message is required (1-1000 chars)' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: Record<string, unknown>) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const mcpUrl = `http://127.0.0.1:${req.socket.localPort}/mcp`;
      await runGenieTurn(db, req.user!, parsed.data.message, parsed.data.thread, (ev) => {
        writeEvent(ev.event, ev.data);
      }, mcpUrl, process.env.APP_URL || `${req.protocol}://${req.get('host')}`);
    } catch (err) {
      writeEvent('error', {
        message: err instanceof Error ? err.message : 'Genie failed unexpectedly',
      });
      writeEvent('done', { tool_calls: 0 });
    }
    res.end();
  });

  // Error handler for Refused domain guardrails -> HTTP 409
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof Refused) {
      res.status(409).json({ error: err.message });
      return;
    }
    console.error('[server] unhandled error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'internal server error' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/mcp).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    // Dev mode: mount Vite middlewares inside Express (single port 3000!)
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Twiggy Genie] Full-stack server running on http://localhost:${PORT} (${isProd ? 'dist ready' : 'dev'} | MCP at /mcp)`
    );
  });
}

// Run only when executed directly (allows test scripts to import createApp cleanly)
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  void startServer();
}