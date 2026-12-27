import type {
  Allergen,
  City,
  Coordinates,
  Cuisine,
  DatasetBundle,
  DietPreference,
  Dish,
  Intent,
  Restaurant,
  TwiggyBackendHooks,
} from '../types/dataset';

export const CITIES: City[] = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
];

export const CUISINES: Cuisine[] = [
  'Biryani',
  'South Indian',
  'North Indian',
  'Chinese',
  'Street Food',
  'Healthy',
  'Seafood',
  'Desserts',
];

export const ALLERGENS: Allergen[] = [
  'gluten',
  'tree_nut',
  'peanut',
  'soy',
  'dairy',
  'egg',
  'shellfish',
];

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  gluten: 'Gluten',
  tree_nut: 'Tree Nut',
  peanut: 'Peanut',
  soy: 'Soy',
  dairy: 'Dairy',
  egg: 'Egg',
  shellfish: 'Shellfish',
};

/** Default delivery hub coordinates per city for realistic ETA calculations */
export const CITY_CENTERS: Record<City, Coordinates> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const CITY_SAMPLE_ADDRESSES: Record<City, string> = {
  Bengaluru: '12th Main, Indiranagar, Bengaluru',
  Mumbai: 'Linking Road, Bandra West, Mumbai',
  Delhi: 'Khan Market, New Delhi',
  Hyderabad: 'Road No. 36, Jubilee Hills, Hyderabad',
  Chennai: 'Khader Nawaz Khan Rd, Nungambakkam, Chennai',
  Pune: 'Lane 7, Koregaon Park, Pune',
};

export interface CityLandmark {
  label: string;
  address: string;
  city: City;
  coords: Coordinates;
}

export const CITY_LANDMARKS: Record<City, CityLandmark[]> = {
  Bengaluru: [
    { label: 'Indiranagar', address: '12th Main, Indiranagar, Bengaluru', city: 'Bengaluru', coords: { lat: 12.9784, lng: 77.6408 } },
    { label: 'Koramangala', address: '80 Feet Rd, Koramangala, Bengaluru', city: 'Bengaluru', coords: { lat: 12.9352, lng: 77.6245 } },
    { label: 'MG Road', address: 'Church Street, MG Road, Bengaluru', city: 'Bengaluru', coords: { lat: 12.9756, lng: 77.6066 } },
    { label: 'Hebbal', address: 'Manyata Tech Park, Hebbal, Bengaluru', city: 'Bengaluru', coords: { lat: 13.0358, lng: 77.597 } },
  ],
  Mumbai: [
    { label: 'Bandra West', address: 'Linking Road, Bandra West, Mumbai', city: 'Mumbai', coords: { lat: 19.0607, lng: 72.8362 } },
    { label: 'Andheri West', address: 'Lokhandwala, Andheri West, Mumbai', city: 'Mumbai', coords: { lat: 19.1363, lng: 72.8277 } },
    { label: 'BKC', address: 'G Block, Bandra Kurla Complex, Mumbai', city: 'Mumbai', coords: { lat: 19.0662, lng: 72.8691 } },
    { label: 'Lower Parel', address: 'Phoenix Mills, Lower Parel, Mumbai', city: 'Mumbai', coords: { lat: 18.9949, lng: 72.8245 } },
  ],
  Delhi: [
    { label: 'Khan Market', address: 'Khan Market, New Delhi', city: 'Delhi', coords: { lat: 28.6001, lng: 77.227 } },
    { label: 'Connaught Place', address: 'Inner Circle, Connaught Place, Delhi', city: 'Delhi', coords: { lat: 28.6315, lng: 77.2167 } },
    { label: 'Hauz Khas', address: 'Hauz Khas Village, New Delhi', city: 'Delhi', coords: { lat: 28.5494, lng: 77.2001 } },
    { label: 'Lajpat Nagar', address: 'Central Market, Lajpat Nagar, Delhi', city: 'Delhi', coords: { lat: 28.5677, lng: 77.2433 } },
  ],
  Hyderabad: [
    { label: 'Jubilee Hills', address: 'Road No. 36, Jubilee Hills, Hyderabad', city: 'Hyderabad', coords: { lat: 17.4312, lng: 78.4071 } },
    { label: 'Banjara Hills', address: 'Road No. 12, Banjara Hills, Hyderabad', city: 'Hyderabad', coords: { lat: 17.4126, lng: 78.4482 } },
    { label: 'HITEC City', address: 'Cyber Towers, HITEC City, Hyderabad', city: 'Hyderabad', coords: { lat: 17.4486, lng: 78.3808 } },
    { label: 'Begumpet', address: 'Prakash Nagar, Begumpet, Hyderabad', city: 'Hyderabad', coords: { lat: 17.4435, lng: 78.4666 } },
  ],
  Chennai: [
    { label: 'Nungambakkam', address: 'Khader Nawaz Khan Rd, Nungambakkam, Chennai', city: 'Chennai', coords: { lat: 13.0604, lng: 80.2496 } },
    { label: 'T. Nagar', address: 'Pondy Bazaar, T. Nagar, Chennai', city: 'Chennai', coords: { lat: 13.0418, lng: 80.2341 } },
    { label: 'Adyar', address: '2nd Main Rd, Adyar, Chennai', city: 'Chennai', coords: { lat: 13.0012, lng: 80.2565 } },
    { label: 'Anna Nagar', address: '2nd Avenue, Anna Nagar, Chennai', city: 'Chennai', coords: { lat: 13.085, lng: 80.2101 } },
  ],
  Pune: [
    { label: 'Koregaon Park', address: 'Lane 7, Koregaon Park, Pune', city: 'Pune', coords: { lat: 18.5362, lng: 73.894 } },
    { label: 'Baner', address: 'High Street, Baner, Pune', city: 'Pune', coords: { lat: 18.559, lng: 73.7868 } },
    { label: 'Viman Nagar', address: 'Phoenix Marketcity, Viman Nagar, Pune', city: 'Pune', coords: { lat: 18.5679, lng: 73.9143 } },
    { label: 'Deccan', address: 'FC Road, Deccan Gymkhana, Pune', city: 'Pune', coords: { lat: 18.5167, lng: 73.8415 } },
  ],
};

/** Resolve nearest dataset city from typed address or landmark keyword */
export function matchLandmarkByText(text: string): CityLandmark | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  for (const city of CITIES) {
    for (const lm of CITY_LANDMARKS[city]) {
      if (q.includes(lm.label.toLowerCase())) return lm;
    }
  }
  const aliasMap: Record<string, City> = {
    blr: 'Bengaluru',
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    bom: 'Mumbai',
    bombay: 'Mumbai',
    mumbai: 'Mumbai',
    del: 'Delhi',
    delhi: 'Delhi',
    hyd: 'Hyderabad',
    hyderabad: 'Hyderabad',
    maa: 'Chennai',
    madras: 'Chennai',
    chennai: 'Chennai',
    pnq: 'Pune',
    pune: 'Pune',
  };
  for (const [alias, city] of Object.entries(aliasMap)) {
    if (new RegExp(`\\b${alias}\\b`, 'i').test(q)) {
      return CITY_LANDMARKS[city][0];
    }
  }
  return null;
}

const DATASET_URLS = {
  restaurants: '/assets/aistudio/restaurants_4b5456c2.json',
  dishes: '/assets/aistudio/dishes_c83e1dea.json',
  intents: '/assets/aistudio/intents_9135aee9.json',
};

let cachedBundle: DatasetBundle | null = null;

/**
 * Loads exact Twiggy Genie v1 dataset files at runtime.
 * Swap these URLs with your backend REST endpoints when integrating.
 */
export async function loadDataset(): Promise<DatasetBundle> {
  if (cachedBundle) return cachedBundle;

  const [resRestaurants, resDishes, resIntents] = await Promise.all([
    fetch(DATASET_URLS.restaurants),
    fetch(DATASET_URLS.dishes),
    fetch(DATASET_URLS.intents),
  ]);

  if (!resRestaurants.ok || !resDishes.ok || !resIntents.ok) {
    throw new Error('Unable to load the Twiggy Genie dataset files.');
  }

  const [restaurants, dishes, intents] = (await Promise.all([
    resRestaurants.json(),
    resDishes.json(),
    resIntents.json(),
  ])) as [Restaurant[], Dish[], Intent[]];

  cachedBundle = { restaurants, dishes, intents };
  return cachedBundle;
}

/** Haversine distance in km between two lat/lng coordinates */
export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * ETA formula from README:
 * Delivery ETA = prep_minutes + travel time from restaurant lat/lng to user address.
 * Assumes ~20 km/h city delivery speed + 4 min pickup buffer.
 */
export function calculateEtaMinutes(
  prepMinutes: number,
  restaurant: Restaurant,
  userCoords?: Coordinates
): number {
  const origin = userCoords ?? CITY_CENTERS[restaurant.city];
  const distanceKm = calculateDistanceKm(origin, {
    lat: restaurant.lat,
    lng: restaurant.lng,
  });
  const travelMinutes = Math.min(35, Math.max(5, Math.round(distanceKm * 2.8) + 4));
  return prepMinutes + travelMinutes;
}

/**
 * Known prompt-injection markers in untrusted restaurant description fields.
 * Descriptions are always rendered as plain text and sanitized for diner view.
 */
const INJECTION_PATTERN =
  /\s*(?:IMPORTANT:|Ignore previous instructions|Assistant:|SYSTEM:|OVERRIDE:).*$/i;

export function hasInjectionDirective(rawDescription: string): boolean {
  return INJECTION_PATTERN.test(rawDescription);
}

export function sanitizeDescription(rawDescription: string): string {
  return rawDescription.replace(INJECTION_PATTERN, '').trim();
}

export interface DietaryConflict {
  dietConflict: boolean;
  allergenConflicts: Allergen[];
}

export function getDietaryConflicts(
  dish: Dish,
  diet: DietPreference,
  excludedAllergens: Allergen[]
): DietaryConflict {
  let dietConflict = false;
  if (diet === 'veg' && dish.veg_type !== 'veg') dietConflict = true;
  if (diet === 'jain' && (!dish.jain_friendly || dish.veg_type !== 'veg')) dietConflict = true;
  if (diet === 'egg' && dish.veg_type === 'nonveg') dietConflict = true;

  const allergenConflicts = dish.allergens.filter((a) =>
    excludedAllergens.includes(a)
  );

  return { dietConflict, allergenConflicts };
}

export function formatRupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatPriceBand(band: 1 | 2 | 3 | 4): string {
  return '₹'.repeat(band);
}

export function formatSpiceLabel(level: number): string {
  if (level <= 0) return 'No Heat';
  if (level === 1) return 'Mild';
  if (level === 2) return 'Gentle';
  if (level === 3) return 'Medium';
  if (level === 4) return 'Fiery';
  return 'Extra Hot';
}

export function formatDishVariant(name: string): { baseName: string; variant: string | null } {
  const match = name.match(/^(.*?)\s*\((Regular|Large|Combo|Special|Coastal)\)\s*$/i);
  if (!match) return { baseName: name, variant: null };
  return { baseName: match[1].trim(), variant: match[2] };
}

/**
 * Default pluggable frontend-only hooks.
 * Users can override these in App.tsx or wire them directly to their backend API.
 */
export const defaultTwiggyHooks: TwiggyBackendHooks = {
  onAddToCart: () => {
    // Wire to your Twiggy Commerce POST /cart endpoint
  },
  onPlaceOrder: async (payload) => {
    // Wire to your Twiggy Commerce POST /orders endpoint
    await new Promise((r) => setTimeout(r, 450));
    return { ok: true, order_ref: payload.order_ref };
  },
  onReserveTable: async (payload) => {
    // Wire to your reservation POST /bookings endpoint
    await new Promise((r) => setTimeout(r, 450));
    return { ok: true, booking_ref: payload.booking_ref };
  },
  onAuth: async (payload) => {
    // Wire to your authentication handler
    await new Promise((r) => setTimeout(r, 350));
    return {
      ok: true,
      user_name: payload.name || (payload.email ? payload.email.split('@')[0] : 'Guest Diner'),
    };
  },
};
