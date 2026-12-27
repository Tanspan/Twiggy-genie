/** Picks for right now, from the time of day and the live weather (Open-Meteo, no key). No AI calls. */
import type { DatabaseSync } from 'node:sqlite';
import { searchRestaurants, type UserRow } from './core.js';

export type Meal = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late night';

export function mealFor(hour: number): Meal {
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 16 && hour < 19) return 'snack';
  if (hour >= 19 && hour < 23) return 'dinner';
  return 'late night';
}

const MEAL_WORDS: Record<Meal, string[]> = {
  breakfast: ['idli', 'dosa', 'upma', 'poha'],
  lunch: ['thali', 'biryani', 'rice', 'roti'],
  snack: ['chaat', 'vada', 'roll', 'samosa'],
  dinner: ['biryani', 'paneer', 'dal', 'rice'],
  'late night': ['roll', 'biryani', 'dosa', 'paneer'],
};

export async function suggestNow(db: DatabaseSync, u: UserRow) {
  const istHour = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
  const meal = mealFor(istHour);
  let words = MEAL_WORDS[meal].slice();
  let why = meal === 'late night' ? `It's late night in ${u.city}` : `It's ${meal} time in ${u.city}`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(u.lat))}&longitude=${encodeURIComponent(String(u.lon))}&current=temperature_2m,precipitation`;
    const wr = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (wr.ok) {
      const w = (await wr.json()) as {
        current?: { temperature_2m?: number; precipitation?: number };
      };
      const temp = w.current?.temperature_2m;
      const rain = w.current?.precipitation ?? 0;
      if (rain > 0) {
        words = ['soup', 'vada', 'chai', 'pakora', ...words];
        why += ' and it is raining';
      } else if (typeof temp === 'number' && temp >= 32) {
        words = ['lassi', 'juice', 'ice', 'salad', 'curd', ...words];
        why += ` and ${Math.round(temp)}°C outside`;
      } else if (typeof temp === 'number') {
        why += ` (${Math.round(temp)}°C)`;
      }
    }
  } catch {
    // ignore weather timeout
  }
  const picks = new Map<string, Record<string, unknown>>();
  for (const w of words) {
    for (const place of searchRestaurants(db, u, { query: w }).slice(0, 2)) {
      const d = place.dishes[0];
      if (d && !picks.has(d.name)) {
        picks.set(d.name, { ...d, restaurant: place.name, cuisine: place.cuisine });
      }
    }
    if (picks.size >= 4) break;
  }
  return { reason: why, dishes: Array.from(picks.values()).slice(0, 4) };
}
