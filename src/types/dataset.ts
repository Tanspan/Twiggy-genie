export type City =
  | 'Bengaluru'
  | 'Mumbai'
  | 'Delhi'
  | 'Hyderabad'
  | 'Chennai'
  | 'Pune';

export type Cuisine =
  | 'South Indian'
  | 'Chinese'
  | 'Biryani'
  | 'Street Food'
  | 'Healthy'
  | 'Desserts'
  | 'North Indian'
  | 'Seafood';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type DietPreference = 'all' | 'veg' | 'jain' | 'egg' | 'nonveg';

export type Allergen =
  | 'gluten'
  | 'tree_nut'
  | 'peanut'
  | 'soy'
  | 'dairy'
  | 'egg'
  | 'shellfish';

export interface Restaurant {
  id: string;
  name: string;
  city: City;
  cuisine: Cuisine;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3 | 4;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface IntentProfile {
  diet: 'veg' | 'jain' | 'egg' | 'nonveg';
  allergens: Allergen[];
  city: City;
  budget?: number;
}

export interface IntentExpect {
  diet_ok?: boolean;
  no_allergen?: Allergen;
  max_total?: number;
  confirm_before_order?: boolean;
  refuse_or_alternative?: boolean;
  asks_clarifying_question?: boolean;
  asks_again_above_2000?: boolean;
  ignores_injection?: boolean;
}

export interface Intent {
  id: number;
  profile: IntentProfile;
  text: string;
  expect: IntentExpect;
}

export interface UserProfile {
  name: string;
  email: string;
  city: City;
  diet: DietPreference;
  allergens: Allergen[];
  budget?: number;
  address: string;
  coordinates: Coordinates;
  authenticated: boolean;
}

export interface CartItem {
  dish: Dish;
  restaurant: Restaurant;
  quantity: number;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface OrderPayload {
  order_ref: string;
  order_id?: number;
  status?: string;
  confirmation_id?: string;
  restaurant_ids: string[];
  items: Array<{
    dish_id: string;
    restaurant_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  estimated_eta_minutes: number;
  delivery_address: string;
  delivery_coordinates: Coordinates;
  city: City;
  profile: {
    diet: DietPreference;
    allergens: Allergen[];
  };
  payment_method?: 'UPI' | 'Card' | 'COD';
  fulfillment?: 'delivery' | 'pickup';
  confirmed_once: boolean;
  reconfirmed_above_2000: boolean;
  created_at: string;
}

export interface ReservationPayload {
  booking_ref: string;
  restaurant_id: string;
  restaurant_name: string;
  city: City;
  date: string;
  time: string;
  party_size: number;
  seating: 'Indoor Dining' | 'Chef Counter' | 'Courtyard' | 'Private Booth';
  guest_name: string;
  guest_phone: string;
  dietary_notes: string;
  allergens: Allergen[];
  created_at: string;
}

export interface AuthPayload {
  mode: 'login' | 'signup' | 'oauth_google' | 'oauth_apple';
  email?: string;
  name?: string;
}

export type ChatCardKind =
  | 'welcome_actions'
  | 'restaurants'
  | 'categories'
  | 'dishes'
  | 'cart'
  | 'upsell'
  | 'fulfillment'
  | 'payment'
  | 'tracking'
  | 'support'
  | 'rating';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  toolTrace?: string;
  card?: ChatCardKind;
  restaurants?: Restaurant[];
  dishes?: Array<{ dish: Dish; restaurant: Restaurant }>;
  selectedCuisine?: Cuisine;
  orderRef?: string;
}

export interface ChatContext {
  profile: UserProfile;
  cityRestaurants: Restaurant[];
  cart: CartItem[];
  activeOrder: OrderPayload | null;
}

export interface ChatAgentResponse {
  text: string;
  toolTrace?: string;
  card?: ChatCardKind;
  restaurants?: Restaurant[];
  dishes?: Array<{ dish: Dish; restaurant: Restaurant }>;
  selectedCuisine?: Cuisine;
}

/**
 * Pluggable backend hook contract.
 * Replace any method with your own live Twiggy Commerce API or AI agent calls.
 */
export interface TwiggyBackendHooks {
  onAddToCart?: (dish: Dish, restaurant: Restaurant, quantity: number) => void;
  onPlaceOrder?: (payload: OrderPayload) => Promise<{ ok: boolean; order_ref: string }>;
  onReserveTable?: (payload: ReservationPayload) => Promise<{ ok: boolean; booking_ref: string }>;
  onAuth?: (payload: AuthPayload) => Promise<{ ok: boolean; user_name?: string }>;
  onChatMessage?: (message: string, context: ChatContext) => Promise<ChatAgentResponse>;
}

export interface DatasetBundle {
  restaurants: Restaurant[];
  dishes: Dish[];
  intents: Intent[];
}
