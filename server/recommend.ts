/**
 * Offline content-based recommender and preference memory from past orders.
 * Mirrors recommend.py exactly — zero external API dependency.
 */
import type { DatabaseSync } from 'node:sqlite';
import {
  FEE,
  calcEta,
  isOpen,
  publicDish,
  sanitizeText,
  tooFar,
  unsafe,
  type PublicRestaurantResult,
  type UserRow,
} from './core.js';

// Looking is not ordering: these messages may search, but must not change the cart or build a preview.
export function isBrowsing(message: string): boolean {
  const text = message.toLowerCase();
  if (/\b(do not|don'?t) (add|order)\b/.test(text)) return true;
  if (/\b(how much|kitne|kitna)\b/.test(text)) return true;
  if (/\b(order|add|get me|i want|i'?ll (take|have)|buy|checkout|check out|make it|mangao|manga do|mangwa|chahiye)\b/.test(text)) return false;
  return /\?\s*$|\b(show|find|list|options?|which|suggest|recommend|available|price|delivery time|budget|dikhao|batao|hai kya|hein|milega)\b/.test(text);
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]+/g) ?? []);
}

export function orderHistoryCounts(db: DatabaseSync, uid: number): Map<string, number> {
  const counts = new Map<string, number>();
  const rows = db
    .prepare('SELECT items FROM orders WHERE user_id = ? AND cancelled = 0')
    .all(uid) as Array<{ items: string }>;
  for (const row of rows) {
    try {
      const items = JSON.parse(row.items) as Array<{ dish_id: string; qty: number }>;
      for (const it of items) {
        counts.set(it.dish_id, (counts.get(it.dish_id) ?? 0) + Number(it.qty || 1));
      }
    } catch {
      // ignore malformed
    }
  }
  return counts;
}

export function usualLine(db: DatabaseSync, uid: number): string {
  const counts = orderHistoryCounts(db, uid);
  let bestId = '';
  let bestCount = 0;
  for (const [id, c] of counts) {
    if (c > bestCount) {
      bestId = id;
      bestCount = c;
    }
  }
  if (!bestId) return 'No past orders.';
  const row = db
    .prepare(
      `SELECT d.id, d.name, r.name AS rname
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE d.id = ?`
    )
    .get(bestId) as { id: string; name: string; rname: string } | undefined;
  if (!row) return 'No past orders.';
  return `Their usual is ${sanitizeText(row.name)} (dish ${row.id}) from ${sanitizeText(row.rname)}; offer it when they are unsure or ask for their usual.`;
}

export function recommendPicks(
  db: DatabaseSync,
  u: UserRow,
  text: string,
  limitPrice: number | null = null,
  k = 6
): PublicRestaurantResult[] {
  const allRows = db
    .prepare(
      `SELECT d.*, r.name AS rname, r.cuisine, r.rating AS rr, r.lat, r.lon, r.is_open, r.open_hours
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = ?`
    )
    .all(u.city) as Array<Record<string, unknown>>;

  let rows = allRows.filter((d) => {
    if (!isOpen({ is_open: Number(d.is_open), open_hours: String(d.open_hours) })) {
      return false;
    }
    if (tooFar(u, { lat: Number(d.lat), lon: Number(d.lon) })) return false;
    if (
      unsafe(u, {
        diet: String(d.diet),
        jain: Number(d.jain),
        allergens: d.allergens as string | null,
      })
    ) {
      return false;
    }
    return true;
  });

  const effectiveLimit = limitPrice ?? u.budget;
  if (effectiveLimit && effectiveLimit > 0) {
    rows = rows.filter((d) => Number(d.price) + FEE <= effectiveLimit);
  }

  const docs = rows.map(
    (d) => new Set(words(`${String(d.name)} ${String(d.cuisine)}`))
  );
  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const w of doc) {
      df.set(w, (df.get(w) ?? 0) + 1);
    }
  }

  const asked = new Set(words(text));
  const past = orderHistoryCounts(db, u.id);
  const likedCuisine = new Map<string, number>();
  for (const d of rows) {
    const qty = past.get(String(d.id)) ?? 0;
    if (qty > 0) {
      const c = String(d.cuisine);
      likedCuisine.set(c, (likedCuisine.get(c) ?? 0) + qty);
    }
  }

  const istHour = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
  const mealWords =
    istHour >= 5 && istHour < 11
      ? new Set(['idli', 'dosa', 'upma', 'poha'])
      : istHour >= 11 && istHour < 16
        ? new Set(['thali', 'biryani', 'rice'])
        : istHour < 19
          ? new Set(['chaat', 'vada', 'roll', 'samosa'])
          : new Set(['biryani', 'paneer', 'dal']);

  const wantsSpicy =
    asked.has('spicy') || asked.has('teekha') || asked.has('tikha');

  const scored = rows.map((d, i) => {
    const doc = docs[i];
    let matchScore = 0;
    for (const w of asked) {
      if (doc.has(w)) {
        matchScore += Math.log(1 + rows.length / (df.get(w) ?? 1));
      }
    }
    const spiceBonus = wantsSpicy ? Number(d.spice) / 5 : 0;
    const pastQty = past.get(String(d.id)) ?? 0;
    const cuisineBoost = (likedCuisine.get(String(d.cuisine)) ?? 0) > 0 ? 0.5 : 0;
    let mealBoost = 0;
    for (const mw of mealWords) {
      if (doc.has(mw)) {
        mealBoost = 0.4;
        break;
      }
    }
    const eta = calcEta(
      u,
      { lat: Number(d.lat), lon: Number(d.lon) },
      Number(d.prep_min)
    );
    const total =
      2 * matchScore +
      2 * spiceBonus +
      Number(d.rating) / 5 +
      Number(d.rr) / 5 +
      Math.min(pastQty, 3) * 0.5 +
      cuisineBoost +
      mealBoost -
      eta / 120;
    return { d, eta, total };
  });

  scored.sort((a, b) => b.total - a.total);

  const out = new Map<string, PublicRestaurantResult>();
  const seenNames = new Set<string>();
  for (const { d, eta } of scored) {
    const name = sanitizeText(String(d.name));
    if (seenNames.has(name)) continue;
    seenNames.add(name);
    const rid = String(d.restaurant_id);
    let r = out.get(rid);
    if (!r) {
      r = {
        id: rid,
        name: sanitizeText(String(d.rname)),
        cuisine: String(d.cuisine),
        rating: Number(d.rr),
        lat: Number(d.lat),
        lon: Number(d.lon),
        open_hours: String(d.open_hours),
        dishes: [],
      };
      out.set(rid, r);
    }
    r.dishes.push(publicDish(d, eta));
    if (seenNames.size >= k) break;
  }

  return Array.from(out.values());
}
