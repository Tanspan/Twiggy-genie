import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'twiggy.db');
const DB_PATH = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : DEFAULT_DB_PATH;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  name TEXT DEFAULT '',
  password_hash TEXT,
  diet TEXT DEFAULT 'veg',
  allergens TEXT DEFAULT '[]',
  budget INTEGER,
  address TEXT DEFAULT '',
  city TEXT DEFAULT 'Bengaluru',
  lat REAL DEFAULT 12.9784,
  lon REAL DEFAULT 77.6408,
  role TEXT DEFAULT 'customer'
);
CREATE TABLE IF NOT EXISTS tokens(
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS restaurants(
  id TEXT PRIMARY KEY,
  name TEXT,
  city TEXT,
  cuisine TEXT,
  rating REAL,
  lat REAL,
  lon REAL,
  is_open INTEGER,
  open_hours TEXT,
  description TEXT,
  price_band INTEGER DEFAULT 2
);
CREATE TABLE IF NOT EXISTS dishes(
  id TEXT PRIMARY KEY,
  restaurant_id TEXT REFERENCES restaurants(id),
  name TEXT,
  diet TEXT,
  jain INTEGER,
  spice INTEGER,
  allergens TEXT,
  price INTEGER,
  prep_min INTEGER,
  rating REAL
);
CREATE TABLE IF NOT EXISTS carts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER UNIQUE NOT NULL,
  share_code TEXT
);
CREATE TABLE IF NOT EXISTS cart_items(
  cart_id INTEGER NOT NULL,
  dish_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  added_by TEXT,
  PRIMARY KEY(cart_id, dish_id)
);
CREATE TABLE IF NOT EXISTS guest_dishes(
  cart_id INTEGER NOT NULL,
  dish_id TEXT NOT NULL,
  name TEXT NOT NULL,
  diet TEXT NOT NULL,
  allergens TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_notes(
  order_id INTEGER PRIMARY KEY,
  note TEXT
);
CREATE TABLE IF NOT EXISTS addresses(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  label TEXT,
  address TEXT,
  city TEXT,
  lat REAL,
  lon REAL
);
CREATE TABLE IF NOT EXISTS confirmations(
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  cart_hash TEXT NOT NULL,
  total INTEGER NOT NULL,
  expires_at REAL NOT NULL,
  used INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  items TEXT NOT NULL,
  item_total INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  total INTEGER NOT NULL,
  placed_at REAL NOT NULL,
  cancelled INTEGER DEFAULT 0,
  payment_method TEXT DEFAULT 'COD',
  payment_status TEXT DEFAULT 'PENDING',
  fulfillment TEXT DEFAULT 'delivery',
  delivery_address TEXT DEFAULT '',
  delivery_lat REAL,
  delivery_lon REAL
);
CREATE TABLE IF NOT EXISTS reservations(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_ref TEXT UNIQUE NOT NULL,
  user_id INTEGER NOT NULL,
  restaurant_id TEXT NOT NULL,
  restaurant_name TEXT NOT NULL,
  city TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  party_size INTEGER NOT NULL,
  seating TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  guest_phone TEXT NOT NULL,
  dietary_notes TEXT DEFAULT '',
  allergens TEXT DEFAULT '[]',
  created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_sessions(
  session_key TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  history_json TEXT NOT NULL DEFAULT '[]',
  pending_json TEXT,
  limit_price INTEGER,
  updated_at REAL NOT NULL
);
`;

let instance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (instance) return instance;
  const dir = path.dirname(DB_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  instance = db;
  return db;
}

export function resetDbForTest(customPath: string): DatabaseSync {
  if (instance) {
    try {
      instance.close();
    } catch {
      // ignore
    }
    instance = null;
  }
  fs.mkdirSync(path.dirname(customPath), { recursive: true });
  const db = new DatabaseSync(customPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  instance = db;
  return db;
}

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  lat: number;
  lng: number;
  is_open: boolean;
  open_hours: string;
  description: string;
  price_band?: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDataset(db: DatabaseSync = getDb()): { restaurants: number; dishes: number } {
  const localDir = path.resolve(process.cwd(), 'data');
  const assetDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
  const rsPath = fs.existsSync(path.join(localDir, 'restaurants.json'))
    ? path.join(localDir, 'restaurants.json')
    : path.join(assetDir, 'restaurants_4b5456c2.json');
  const dsPath = fs.existsSync(path.join(localDir, 'dishes.json'))
    ? path.join(localDir, 'dishes.json')
    : path.join(assetDir, 'dishes_c83e1dea.json');

  const rs = JSON.parse(fs.readFileSync(rsPath, 'utf-8')) as RawRestaurant[];
  const ds = JSON.parse(fs.readFileSync(dsPath, 'utf-8')) as RawDish[];

  const upsertRestaurant = db.prepare(`
    INSERT OR REPLACE INTO restaurants
    (id, name, city, cuisine, rating, lat, lon, is_open, open_hours, description, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const upsertDish = db.prepare(`
    INSERT OR REPLACE INTO dishes
    (id, restaurant_id, name, diet, jain, spice, allergens, price, prep_min, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const r of rs) {
      upsertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.rating,
        r.lat,
        r.lng,
        r.is_open ? 1 : 0,
        r.open_hours,
        r.description,
        r.price_band ?? 2
      );
    }
    for (const d of ds) {
      const allergensJson =
        d.allergens === null || d.allergens === undefined
          ? null
          : JSON.stringify(d.allergens.map((x) => x.trim().toLowerCase()));
      upsertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        allergensJson,
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { restaurants: rs.length, dishes: ds.length };
}

export function ensureSeeded(db: DatabaseSync = getDb()): void {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM restaurants').get() as { cnt: number };
  if (!row || row.cnt < 120) {
    const counts = seedDataset(db);
    console.log(`[db] Seeded ${counts.restaurants} restaurants, ${counts.dishes} dishes`);
  }
}
