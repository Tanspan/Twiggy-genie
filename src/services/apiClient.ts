/**
 * Typed client for the Twiggy Genie Express + SQLite + MCP backend.
 * Auth tokens are kept strictly in JS memory (never localStorage),
 * while HttpOnly SameSite=None cookies persist sessions across reloads.
 */
import type { Allergen, City, DietPreference } from '../types/dataset';

let memoryToken: string | null = null;

export function setMemoryToken(token: string | null): void {
  memoryToken = token;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export interface BackendUser {
  id: number;
  name: string;
  email: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: Allergen[];
  city: City;
  budget: number | null;
  address: string;
  lat: number;
  lon: number;
}

export interface BackendCartItem {
  dish_id: string;
  name: string;
  price: number;
  qty: number;
  line_total: number;
  prep_min: number;
  diet: string;
  jain: boolean;
  allergens: string[];
}

export interface BackendCart {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: BackendCartItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  eta: number;
}

export interface BackendOrderPreview extends BackendCart {
  confirmation_id: string;
  expires_at: number;
  needs_high_value_ack: boolean;
  over_budget: boolean;
  delivery_address?: string;
}

export interface BackendOrder {
  order_id: number;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  placed_at: number;
  total: number;
  delivery_fee: number;
  payment_method: 'COD' | 'UPI' | 'Card';
  fulfillment: 'delivery' | 'pickup';
  items: Array<{
    dish_id: string;
    name: string;
    price: number;
    qty: number;
    line_total?: number;
  }>;
  restaurant?: string;
  eta_min?: number;
}

export interface BackendTrackState extends BackendOrder {
  fraction: number;
  note: string;
  restaurant_id: string;
  restaurant: string;
  from: [number, number];
  to: [number, number];
  address: string;
  rider: [number, number];
}

export interface SavedAddress {
  id: number;
  label: string;
  address: string;
  city: City;
  lat: number;
  lon: number;
  primary: boolean;
}

export interface GeocodeResult {
  label: string;
  lat: number;
  lon: number;
}

export interface RouteResponse {
  ok: boolean;
  coordinates?: [number, number][];
  distance_km?: number;
  duration_min?: number;
  source?: string;
}

export interface UsualResponse {
  restaurant: string | null;
  cuisine: string | null;
  dishes: Array<{
    id: string;
    name: string;
    price: number;
    diet: string;
    spice: number;
    prep_min: number;
    rating: number;
    restaurant_id: string;
  }>;
}

export interface SuggestResponse {
  reason: string;
  dishes: Array<{
    id: string;
    name: string;
    price: number;
    diet: string;
    spice: number;
    prep_min: number;
    rating: number;
    restaurant_id: string;
    restaurant: string;
    cuisine: string;
  }>;
}

export interface AgentSseEvent {
  event:
    | 'tool_start'
    | 'tool_end'
    | 'cards'
    | 'cart'
    | 'token'
    | 'reset'
    | 'confirm_request'
    | 'order'
    | 'error'
    | 'done';
  data: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function toBackendDiet(diet: DietPreference): 'veg' | 'jain' | 'eggetarian' | 'nonveg' {
  if (diet === 'egg') return 'eggetarian';
  if (diet === 'all') return 'nonveg';
  return diet;
}

export function fromBackendDiet(diet: string): DietPreference {
  if (diet === 'eggetarian') return 'egg';
  if (diet === 'veg' || diet === 'jain' || diet === 'nonveg') return diet;
  return 'all';
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const resp = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await resp.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: text };
    }
  }
  if (!resp.ok) {
    const errMsg =
      typeof json === 'object' && json !== null && 'error' in json
        ? String((json as { error: unknown }).error)
        : `HTTP ${resp.status}`;
    throw new ApiError(resp.status, errMsg);
  }
  return json as T;
}

export const apiClient = {
  async health() {
    return request<{ ok: boolean; restaurants: number; dishes: number }>('/api/health');
  },

  async signup(payload: {
    name: string;
    email: string;
    password: string;
    city: City;
    diet?: DietPreference;
    allergens?: Allergen[];
    address?: string;
    lat?: number;
    lon?: number;
  }) {
    const res = await request<{ ok: boolean; token: string; user: BackendUser }>('/api/signup', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        diet: toBackendDiet(payload.diet ?? 'all'),
      }),
    });
    setMemoryToken(res.token);
    return res;
  },

  async login(email: string, password: string) {
    const res = await request<{ ok: boolean; token: string; user: BackendUser }>('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setMemoryToken(res.token);
    return res;
  },

  async createGuestSession(payload: {
    city: City;
    diet?: DietPreference;
    allergens?: Allergen[];
    budget?: number;
    address?: string;
    lat?: number;
    lon?: number;
  }) {
    const res = await request<{ token: string }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify({
        city: payload.city,
        diet: toBackendDiet(payload.diet ?? 'all'),
        allergens: payload.allergens ?? [],
        budget: payload.budget ?? null,
        address: payload.address ?? '',
        lat: payload.lat,
        lon: payload.lon,
      }),
    });
    setMemoryToken(res.token);
    return res.token;
  },

  async logout() {
    setMemoryToken(null);
    return request<{ ok: boolean }>('/api/logout', { method: 'POST' });
  },

  async me() {
    return request<BackendUser>('/api/me');
  },

  async updateProfile(payload: {
    name?: string;
    city: City;
    diet: DietPreference;
    allergens: Allergen[];
    budget?: number | null;
    address: string;
    lat?: number;
    lon?: number;
  }) {
    return request<{ ok: boolean; user: BackendUser }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({
        ...payload,
        diet: toBackendDiet(payload.diet),
      }),
    });
  },

  async saveAddress(payload: { lat: number; lon: number; address: string; city?: City }) {
    return request<{ ok: boolean; user: BackendUser }>('/api/address', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async getAddresses() {
    return request<SavedAddress[]>('/api/addresses');
  },

  async bookmarkCurrentAddress(label: string) {
    return request<{ ok: boolean }>('/api/addresses', {
      method: 'POST',
      body: JSON.stringify({ label }),
    });
  },

  async setPrimaryAddress(id: number) {
    return request<{ ok: boolean }>(`/api/addresses/${id}/primary`, {
      method: 'PUT',
    });
  },

  async deleteAddress(id: number) {
    return request<{ ok: boolean }>(`/api/addresses/${id}`, {
      method: 'DELETE',
    });
  },

  async geocode(q: string) {
    return request<{ results: GeocodeResult[] }>(
      `/api/geocode?q=${encodeURIComponent(q)}`
    );
  },

  async reverseGeocode(lat: number, lon: number) {
    return request<{ address: string | null }>(
      `/api/geocode/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`
    );
  },

  async getRoute(fromLat: number, fromLon: number, toLat: number, toLon: number) {
    return request<RouteResponse>(
      `/api/route?fromLat=${encodeURIComponent(String(fromLat))}&fromLon=${encodeURIComponent(String(fromLon))}&toLat=${encodeURIComponent(String(toLat))}&toLon=${encodeURIComponent(String(toLon))}`
    );
  },

  async getCart() {
    return request<BackendCart>('/api/cart');
  },

  async setCartItem(dish_id: string, qty: number) {
    return request<BackendCart>('/api/cart/items', {
      method: 'PUT',
      body: JSON.stringify({ dish_id, qty }),
    });
  },

  async previewOrder() {
    return request<BackendOrderPreview>('/api/orders/preview', {
      method: 'POST',
    });
  },

  async placeOrder(payload: {
    confirmation_id: string;
    high_value_ack?: boolean;
    payment_method?: 'COD' | 'UPI' | 'Card';
    fulfillment?: 'delivery' | 'pickup';
  }) {
    return request<BackendOrder>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getOrders() {
    return request<BackendOrder[]>('/api/orders');
  },

  async getHistory() {
    return request<BackendOrder[]>('/api/history');
  },

  async trackOrder(oid: number) {
    return request<BackendTrackState>(`/api/track/${oid}`);
  },

  async cancelOrder(oid: number) {
    return request<BackendOrder>(`/api/orders/${oid}/cancel`, {
      method: 'POST',
    });
  },

  async saveOrderNote(oid: number, note: string) {
    return request<{ ok: boolean; note: string }>(`/api/orders/${oid}/note`, {
      method: 'PUT',
      body: JSON.stringify({ note }),
    });
  },

  async getUsual() {
    return request<UsualResponse>('/api/usual');
  },

  async getSuggest() {
    return request<SuggestResponse>('/api/suggest');
  },

  async shareCart() {
    return request<{ code: string }>('/api/cart/share', { method: 'POST' });
  },

  async unshareCart() {
    return request<{ ok: boolean }>('/api/cart/share', { method: 'DELETE' });
  },

  async getGroupMenu(
    code: string,
    guest: { name: string; diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg'; allergens: string[] }
  ) {
    return request<{
      restaurant: string | null;
      restaurant_id?: string;
      dishes: Array<{
        id: string;
        name: string;
        price: number;
        diet: string;
        jain: boolean;
        spice: number;
        prep_min: number;
        rating: number;
      }>;
      cart: BackendCart;
    }>(`/api/group/${encodeURIComponent(code)}/menu`, {
      method: 'POST',
      body: JSON.stringify(guest),
    });
  },

  async addGroupItem(
    code: string,
    payload: {
      name: string;
      diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
      allergens: string[];
      dish_id: string;
    }
  ) {
    return request<BackendCart>(`/api/group/${encodeURIComponent(code)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async reserveTable(payload: {
    restaurant_id: string;
    date: string;
    time: string;
    party_size: number;
    seating: 'Indoor Dining' | 'Chef Counter' | 'Courtyard' | 'Private Booth';
    guest_name: string;
    guest_phone: string;
    dietary_notes: string;
    allergens: Allergen[];
  }) {
    return request<{ ok: boolean; booking_ref: string }>('/api/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Stream Genie agent SSE events from POST /api/chat
   */
  async streamChat(
    message: string,
    thread: string,
    onEvent: (ev: AgentSseEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    if (memoryToken) {
      headers.Authorization = `Bearer ${memoryToken}`;
    }

    const resp = await fetch('/api/chat', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({ message, thread }),
      signal,
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => '');
      throw new ApiError(resp.status, errText || `Chat stream failed (${resp.status})`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIdx: number;
      while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
        const rawBlock = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        let eventName = 'token';
        const dataLines: string[] = [];
        for (const line of rawBlock.split('\n')) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length > 0) {
          try {
            const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
            onEvent({ event: eventName as AgentSseEvent['event'], data: parsed });
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    }
  },
};
