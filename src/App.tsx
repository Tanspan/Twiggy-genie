import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigation } from 'lucide-react';
import type {
  CartItem,
  City,
  Coordinates,
  DatasetBundle,
  Dish,
  Intent,
  OrderPayload,
  ReservationPayload,
  Restaurant,
  UserProfile,
} from './types/dataset';
import { CITY_LANDMARKS, loadDataset } from './services/twiggyAdapter';
import {
  apiClient,
  fromBackendDiet,
  type BackendCart,
  type BackendOrder,
  type BackendUser,
} from './services/apiClient';
import { Header } from './components/Header';
import { OnboardingGate } from './components/OnboardingGate';
import { LocationPickerModal } from './components/LocationPickerModal';
import { HeroCinematicWorld } from './components/HeroCinematicWorld';
import { RestaurantDirectory } from './components/RestaurantDirectory';
import { TurntablePlatter } from './components/TurntablePlatter';
import { MenuBook } from './components/MenuBook';
import { TableReservation } from './components/TableReservation';
import { RestaurantMenuModal } from './components/RestaurantMenuModal';
import { CartDrawer } from './components/CartDrawer';
import { ProfileModal } from './components/ProfileModal';
import { IntentsDrawer } from './components/IntentsDrawer';
import { DeliveryTrackingModal } from './components/DeliveryTrackingModal';
import { ChatAssistantDrawer } from './components/ChatAssistantDrawer';
import { GroupOrderModal } from './components/GroupOrderModal';
import { Footer } from './components/Footer';

const DEFAULT_PROFILE: UserProfile = {
  name: 'Guest Diner',
  email: '',
  city: 'Bengaluru',
  diet: 'all',
  allergens: [],
  address: CITY_LANDMARKS.Bengaluru[0].address,
  coordinates: CITY_LANDMARKS.Bengaluru[0].coords,
  authenticated: false,
};

function mapBackendUser(u: BackendUser): UserProfile {
  const city: City = CITY_LANDMARKS[u.city] ? u.city : 'Bengaluru';
  const defaultLm = CITY_LANDMARKS[city][0];
  return {
    name: u.name || 'Twiggy Diner',
    email: u.email,
    city,
    diet: fromBackendDiet(u.diet),
    allergens: Array.isArray(u.allergens) ? u.allergens : [],
    budget: u.budget ?? undefined,
    address: u.address || defaultLm.address,
    coordinates:
      Number.isFinite(u.lat) && Number.isFinite(u.lon)
        ? { lat: u.lat, lng: u.lon }
        : defaultLm.coords,
    authenticated: true,
  };
}

export default function App() {
  const [dataset, setDataset] = useState<DatasetBundle | null>(null);
  const [loadError, setLoadError] = useState<string>('');
  const [sessionChecked, setSessionChecked] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [intentsOpen, setIntentsOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [groupCode, setGroupCode] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('group');
      return code ? code.trim() : null;
    } catch {
      return null;
    }
  });
  const [toast, setToast] = useState<string | null>(null);
  const [liveOrderEvent, setLiveOrderEvent] = useState<{ order_id: number; status: string } | null>(null);

  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [activeOrder, setActiveOrder] = useState<OrderPayload | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Load dataset once
  useEffect(() => {
    let cancelled = false;
    loadDataset()
      .then((bundle) => {
        if (!cancelled) setDataset(bundle);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Could not load the restaurant dataset.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Restore server session cookie via GET /api/me
  useEffect(() => {
    let cancelled = false;
    apiClient
      .me()
      .then((u) => {
        if (!cancelled) {
          setProfile(mapBackendUser(u));
        }
      })
      .catch(() => {
        // Not signed in yet — show onboarding gate
      })
      .finally(() => {
        if (!cancelled) setSessionChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const restaurantMap = useMemo(() => {
    return new Map((dataset?.restaurants ?? []).map((r) => [r.id, r]));
  }, [dataset]);

  const dishMap = useMemo(() => {
    return new Map((dataset?.dishes ?? []).map((d) => [d.id, d]));
  }, [dataset]);

  const cityRestaurants = useMemo(() => {
    return (dataset?.restaurants ?? []).filter((r) => r.city === profile.city);
  }, [dataset, profile.city]);

  const dishesByRestaurant = useMemo(() => {
    const map = new Map<string, Dish[]>();
    for (const d of dataset?.dishes ?? []) {
      const list = map.get(d.restaurant_id);
      if (list) list.push(d);
      else map.set(d.restaurant_id, [d]);
    }
    return map;
  }, [dataset]);

  const syncCartFromBackend = useCallback(
    (bCart: BackendCart) => {
      const items: CartItem[] = [];
      for (const it of bCart.items) {
        const dish = dishMap.get(it.dish_id);
        const rest = dish ? restaurantMap.get(dish.restaurant_id) : undefined;
        if (dish && rest) {
          items.push({ dish, restaurant: rest, quantity: it.qty });
        }
      }
      setCart(items);
    },
    [dishMap, restaurantMap]
  );

  const mapBackendOrderToPayload = useCallback(
    (ord: BackendOrder): OrderPayload => {
      const firstDish = ord.items[0] ? dishMap.get(ord.items[0].dish_id) : undefined;
      const restId = firstDish?.restaurant_id ?? '';
      return {
        order_ref: `TG-ORD-${ord.order_id}`,
        order_id: ord.order_id,
        status: ord.status,
        restaurant_ids: restId ? [restId] : [],
        items: ord.items.map((i) => ({
          dish_id: i.dish_id,
          restaurant_id: restId,
          name: i.name,
          quantity: i.qty,
          unit_price: i.price,
          line_total: i.line_total ?? i.price * i.qty,
        })),
        subtotal: Math.max(0, ord.total - ord.delivery_fee),
        gst: 0,
        delivery_fee: ord.delivery_fee,
        total: ord.total,
        estimated_eta_minutes: ord.eta_min ?? 30,
        delivery_address: profile.address,
        delivery_coordinates: profile.coordinates,
        city: profile.city,
        profile: {
          diet: profile.diet,
          allergens: profile.allergens,
        },
        payment_method: ord.payment_method,
        fulfillment: ord.fulfillment,
        confirmed_once: true,
        reconfirmed_above_2000: ord.total > 2000,
        created_at: new Date((ord.placed_at || Date.now() / 1000) * 1000).toISOString(),
      };
    },
    [dishMap, profile.address, profile.coordinates, profile.city, profile.diet, profile.allergens]
  );

  // Hydrate live cart and latest active order after login + dataset load
  useEffect(() => {
    if (!profile.authenticated || !dataset) return;
    let cancelled = false;
    apiClient
      .getCart()
      .then((c) => {
        if (!cancelled) syncCartFromBackend(c);
      })
      .catch(() => {});
    apiClient
      .getOrders()
      .then((orders) => {
        if (cancelled) return;
        const latestActive = orders.find(
          (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
        );
        if (latestActive) {
          setActiveOrder(mapBackendOrderToPayload(latestActive));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile.authenticated, dataset, syncCartFromBackend, mapBackendOrderToPayload]);

  // G3: Subscribe to live order tracking SSE (/api/events)
  useEffect(() => {
    if (!profile.authenticated) return;
    const es = new EventSource('/api/events', { withCredentials: true });
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data) as { order_id: number; status: string };
        if (data?.order_id && data?.status) {
          setLiveOrderEvent(data);
          setActiveOrder((prev) =>
            prev && prev.order_id === data.order_id
              ? { ...prev, status: data.status }
              : prev
          );
          showToast(`Order #${data.order_id}: ${data.status.replace(/_/g, ' ')}`);
        }
      } catch {
        // ignore keepalive ping
      }
    };
    return () => {
      es.close();
    };
  }, [profile.authenticated, showToast]);

  const activeOrderRestaurant = useMemo(() => {
    if (!activeOrder) return null;
    const firstId = activeOrder.restaurant_ids[0];
    return firstId ? restaurantMap.get(firstId) ?? null : null;
  }, [activeOrder, restaurantMap]);

  const handleAddToCart = async (dish: Dish, restaurant: Restaurant) => {
    if (!restaurant.is_open) {
      showToast(`${restaurant.name} is currently closed.`);
      return;
    }
    const existingQty = cart.find((item) => item.dish.id === dish.id)?.quantity ?? 0;
    try {
      const updated = await apiClient.setCartItem(dish.id, existingQty + 1);
      syncCartFromBackend(updated);
      showToast(`Added ${dish.name} (${dish.id}) to bag`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add dish to bag');
    }
  };

  const handleAddMultipleToCart = async (
    entries: Array<{ dish: Dish; restaurant: Restaurant }>
  ) => {
    const openEntries = entries.filter((e) => e.restaurant.is_open);
    if (openEntries.length === 0) return;

    let lastCart: BackendCart | null = null;
    let blockedMsg = '';
    for (const { dish } of openEntries) {
      const currentQty =
        lastCart?.items.find((i) => i.dish_id === dish.id)?.qty ??
        cart.find((c) => c.dish.id === dish.id)?.quantity ??
        0;
      try {
        lastCart = await apiClient.setCartItem(dish.id, currentQty + 1);
      } catch (err) {
        blockedMsg = err instanceof Error ? err.message : 'Item skipped by safety filter';
      }
    }
    if (lastCart) {
      syncCartFromBackend(lastCart);
      showToast(blockedMsg || `Added ${lastCart.items.length} safe plate(s) to bag`);
      setCartOpen(true);
    } else if (blockedMsg) {
      showToast(blockedMsg);
    }
  };

  const handleUpdateQty = async (dishId: string, delta: number) => {
    const curr = cart.find((item) => item.dish.id === dishId)?.quantity ?? 0;
    const nextQty = Math.max(0, curr + delta);
    try {
      const updated = await apiClient.setCartItem(dishId, nextQty);
      syncCartFromBackend(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update quantity');
    }
  };

  const handleRemoveItem = async (dishId: string) => {
    try {
      const updated = await apiClient.setCartItem(dishId, 0);
      syncCartFromBackend(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove item');
    }
  };

  const handleToggleSaved = (restaurantId: string) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(restaurantId)) next.delete(restaurantId);
      else next.add(restaurantId);
      return next;
    });
  };

  const handleUpdateProfile = (patch: Partial<UserProfile>) => {
    setProfile((prev) => {
      const merged = { ...prev, ...patch };
      if (merged.authenticated) {
        void apiClient
          .updateProfile({
            name: merged.name,
            city: merged.city,
            diet: merged.diet,
            allergens: merged.allergens,
            budget: merged.budget ?? null,
            address: merged.address,
            lat: merged.coordinates.lat,
            lon: merged.coordinates.lng,
          })
          .catch(() => {});
      }
      return merged;
    });
  };

  const handleSaveLocation = (
    city: City,
    address: string,
    coordinates: Coordinates
  ) => {
    const cityChanged = city !== profile.city;
    setProfile((prev) => ({
      ...prev,
      city,
      address,
      coordinates,
    }));
    void apiClient
      .saveAddress({
        lat: coordinates.lat,
        lon: coordinates.lng,
        address,
        city,
      })
      .catch(() => {});
    if (cityChanged) {
      setSelectedRestaurant(null);
      setCart([]);
      showToast(`Switched to ${city} — showing only ${city} kitchens`);
    } else {
      showToast(`Delivery pin updated in ${city}`);
    }
  };

  const handleOrderPlaced = (order: OrderPayload) => {
    setActiveOrder(order);
    setCartOpen(false);
    setTrackingOpen(true);
    showToast(`Order #${order.order_id ?? order.order_ref} confirmed — opening live street route`);
  };

  const handleReserveTable = async (
    payload: ReservationPayload
  ): Promise<{ ok: boolean; booking_ref: string }> => {
    return apiClient.reserveTable({
      restaurant_id: payload.restaurant_id,
      date: payload.date,
      time: payload.time,
      party_size: payload.party_size,
      seating: payload.seating,
      guest_name: payload.guest_name,
      guest_phone: payload.guest_phone,
      dietary_notes: payload.dietary_notes,
      allergens: payload.allergens,
    });
  };

  const handleApplyIntentProfile = (intent: Intent) => {
    const nextCity = intent.profile.city;
    const lm = CITY_LANDMARKS[nextCity][0];
    handleUpdateProfile({
      city: nextCity,
      diet: intent.profile.diet,
      allergens: intent.profile.allergens,
      budget: intent.profile.budget,
      address: lm.address,
      coordinates: lm.coords,
    });
    showToast(
      `Applied Intent #${intent.id} profile (${nextCity}, ${intent.profile.diet})`
    );
    const section = document.getElementById('restaurants');
    section?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSelectCityFromFooter = (city: City) => {
    const lm = CITY_LANDMARKS[city][0];
    handleSaveLocation(city, lm.address, lm.coords);
  };

  const handleSignOut = () => {
    void apiClient.logout().catch(() => {});
    setProfile(DEFAULT_PROFILE);
    setCart([]);
    setActiveOrder(null);
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0
  );

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#0f0b0a] text-[#f6f1e8] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="font-serif text-3xl">Unable to load dataset</h1>
        <p className="text-sm text-[#f6f1e8]/70 max-w-md">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="h-11 px-6 rounded-full bg-[#e5a93c] text-[#0f0b0a] text-sm font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!dataset || !sessionChecked) {
    return (
      <div className="min-h-screen bg-[#0f0b0a] text-[#f6f1e8] flex flex-col items-center justify-center p-6">
        <p className="font-serif text-4xl sm:text-5xl tracking-tight text-[#f6f1e8]">
          Twiggy Genie
        </p>
        <p className="mt-3 text-xs uppercase tracking-[0.22em] text-[#e5a93c]">
          Connecting to Twiggy backend
        </p>
        <div className="mt-6 w-40 h-px bg-[#f6f1e8]/15 overflow-hidden">
          <div className="w-1/2 h-full bg-[#e5a93c] animate-pulse" />
        </div>
      </div>
    );
  }

  // Group Order Invite Mode (?group=<code>) works even before login!
  if (groupCode) {
    return (
      <GroupOrderModal
        code={groupCode}
        onClose={() => {
          setGroupCode(null);
          try {
            window.history.replaceState({}, '', window.location.pathname);
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  // Startup gate: Account Creation / Login -> Set Delivery Location & OpenStreetMap Pin
  if (!profile.authenticated) {
    return (
      <OnboardingGate
        restaurants={dataset.restaurants}
        initialProfile={profile}
        onComplete={(updates) => {
          setProfile((prev) => ({
            ...prev,
            ...updates,
            authenticated: true,
          }));
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0f0b0a] text-[#f6f1e8]">
      <Header
        profile={profile}
        cartCount={cartCount}
        cartTotal={cartTotal}
        onOpenCart={() => setCartOpen(true)}
        onOpenLocationPicker={() => setLocationModalOpen(true)}
      />

      <main>
        <HeroCinematicWorld
          dishes={dataset.dishes}
          restaurantMap={restaurantMap}
          profile={profile}
          onAddToCart={(d, r) => void handleAddToCart(d, r)}
          onInspectRestaurant={(r) => setSelectedRestaurant(r)}
        />

        <TurntablePlatter
          restaurants={dataset.restaurants}
          dishesByRestaurant={dishesByRestaurant}
          profile={profile}
          onAddMultipleToCart={(entries) => void handleAddMultipleToCart(entries)}
        />

        <MenuBook
          dishes={dataset.dishes}
          restaurantMap={restaurantMap}
          profile={profile}
          onAddToCart={(d, r) => void handleAddToCart(d, r)}
        />

        <RestaurantDirectory
          restaurants={dataset.restaurants}
          dishes={dataset.dishes}
          dishesByRestaurant={dishesByRestaurant}
          restaurantMap={restaurantMap}
          profile={profile}
          savedIds={savedIds}
          onToggleSaved={handleToggleSaved}
          onUpdateProfile={handleUpdateProfile}
          onSelectRestaurant={(r) => setSelectedRestaurant(r)}
          onAddToCart={(d, r) => void handleAddToCart(d, r)}
          onOpenProfileModal={() => setProfileOpen(true)}
          onOpenIntentsDrawer={() => setIntentsOpen(true)}
          onOpenLocationPicker={() => setLocationModalOpen(true)}
        />

        <TableReservation
          restaurants={dataset.restaurants}
          profile={profile}
          onReserveTable={handleReserveTable}
        />
      </main>

      <Footer
        onSelectCity={handleSelectCityFromFooter}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenIntents={() => setIntentsOpen(true)}
      />

      <RestaurantMenuModal
        restaurant={selectedRestaurant}
        dishes={
          selectedRestaurant
            ? dishesByRestaurant.get(selectedRestaurant.id) ?? []
            : []
        }
        profile={profile}
        isSaved={selectedRestaurant ? savedIds.has(selectedRestaurant.id) : false}
        onToggleSaved={handleToggleSaved}
        onClose={() => setSelectedRestaurant(null)}
        onAddToCart={(d, r) => void handleAddToCart(d, r)}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        profile={profile}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(id, delta) => void handleUpdateQty(id, delta)}
        onRemoveItem={(id) => void handleRemoveItem(id)}
        onClearCart={() => setCart([])}
        onOrderPlaced={handleOrderPlaced}
      />

      <ProfileModal
        open={profileOpen}
        profile={profile}
        onClose={() => setProfileOpen(false)}
        onUpdateProfile={handleUpdateProfile}
        onTrackOrder={(ord) => {
          setActiveOrder(mapBackendOrderToPayload(ord));
          setTrackingOpen(true);
        }}
        onSignOut={handleSignOut}
      />

      <IntentsDrawer
        open={intentsOpen}
        intents={dataset.intents}
        restaurants={dataset.restaurants}
        onClose={() => setIntentsOpen(false)}
        onApplyIntentProfile={handleApplyIntentProfile}
      />

      <LocationPickerModal
        open={locationModalOpen}
        profile={profile}
        restaurants={dataset.restaurants}
        onClose={() => setLocationModalOpen(false)}
        onSaveLocation={handleSaveLocation}
      />

      <DeliveryTrackingModal
        open={trackingOpen}
        order={activeOrder}
        restaurant={activeOrderRestaurant}
        onClose={() => setTrackingOpen(false)}
        onOpenChat={() => {
          setTrackingOpen(false);
          setChatOpen(true);
        }}
        onOrderUpdated={(orderId, status) => {
          setActiveOrder((prev) =>
            prev && prev.order_id === orderId ? { ...prev, status } : prev
          );
        }}
      />

      <ChatAssistantDrawer
        open={chatOpen}
        onOpen={() => setChatOpen(true)}
        onClose={() => setChatOpen(false)}
        profile={profile}
        cityRestaurants={cityRestaurants}
        intents={dataset.intents}
        activeOrder={activeOrder}
        liveOrderEvent={liveOrderEvent}
        onCartSynced={syncCartFromBackend}
        onAddToCart={(d, r) => void handleAddToCart(d, r)}
        onInspectRestaurant={(r) => setSelectedRestaurant(r)}
        onOpenTrackingMap={() => {
          setChatOpen(false);
          setTrackingOpen(true);
        }}
        onOpenLocationPicker={() => setLocationModalOpen(true)}
        onBackendOrderPlaced={(placed) => {
          const payload = mapBackendOrderToPayload({
            order_id: placed.order_id,
            status: placed.status as BackendOrder['status'],
            placed_at: Date.now() / 1000,
            total: placed.total,
            delivery_fee: placed.delivery_fee,
            payment_method: 'COD',
            fulfillment: 'delivery',
            items: placed.items,
          });
          setActiveOrder(payload);
          setCart([]);
          showToast(`Order #${placed.order_id} placed — tap Track to view street route`);
        }}
        restaurantMap={restaurantMap}
        dishMap={dishMap}
      />

      {/* Floating Track Order button when an order is active */}
      {activeOrder && !trackingOpen && (
        <button
          type="button"
          onClick={() => setTrackingOpen(true)}
          className="fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 h-11 px-4 rounded-full bg-[#7a1c22] text-[#f6f1e8] border border-[#e5a93c]/40 shadow-2xl hover:bg-[#5f151a] transition-colors cursor-pointer text-xs sm:text-sm font-semibold"
          aria-label={`Track active order ${activeOrder.order_ref}`}
        >
          <Navigation className="w-4 h-4 text-[#e5a93c]" />
          <span>Track #{activeOrder.order_id ?? activeOrder.order_ref.replace('TG-ORD-', '')}</span>
        </button>
      )}

      {/* Non-blocking subtle confirmation toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#1e1613] text-[#f6f1e8] border border-[#e5a93c]/40 text-sm font-medium shadow-2xl whitespace-nowrap max-w-[92vw] truncate"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
