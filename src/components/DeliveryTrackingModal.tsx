import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Save,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import type { Coordinates, OrderPayload, Restaurant } from '../types/dataset';
import { calculateDistanceKm, formatRupees } from '../services/twiggyAdapter';
import { apiClient, type BackendTrackState } from '../services/apiClient';

interface DeliveryTrackingModalProps {
  open: boolean;
  order: OrderPayload | null;
  restaurant: Restaurant | null;
  onClose: () => void;
  onOpenChat?: () => void;
  onOrderUpdated?: (orderId: number, status: string) => void;
}

const BACKEND_STATUS_INDEX: Record<string, number> = {
  PLACED: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
  CANCELLED: -1,
};

const DELIVERY_STAGES = [
  { key: 'PLACED', title: 'Order Placed', detail: 'Sent to restaurant queue' },
  { key: 'ACCEPTED', title: 'Accepted', detail: 'Kitchen confirmed your order' },
  { key: 'PREPARING', title: 'Preparing', detail: 'Chefs are cooking fresh items' },
  { key: 'OUT_FOR_DELIVERY', title: 'Out for Delivery', detail: 'Rider navigating street route' },
  { key: 'DELIVERED', title: 'Delivered', detail: 'Enjoy your meal' },
] as const;

const PICKUP_STAGES = [
  { key: 'PLACED', title: 'Order Placed', detail: 'Sent to kitchen queue' },
  { key: 'ACCEPTED', title: 'Accepted', detail: 'Kitchen confirmed your order' },
  { key: 'PREPARING', title: 'Preparing', detail: 'Freshly cooking your items' },
  { key: 'OUT_FOR_DELIVERY', title: 'Ready for Pickup', detail: 'Show order ID at counter' },
  { key: 'DELIVERED', title: 'Picked Up', detail: 'Thank you for ordering' },
] as const;

function buildCurvedRoute(start: Coordinates, end: Coordinates, steps = 32): [number, number][] {
  const midLat = (start.lat + end.lat) / 2;
  const midLng = (start.lng + end.lng) / 2;
  const dLat = end.lat - start.lat;
  const dLng = end.lng - start.lng;
  const dist = Math.hypot(dLat, dLng) || 0.01;
  const curveScale = Math.min(0.22, dist * 0.25);
  const ctrlLat = midLat + (-dLng / dist) * curveScale;
  const ctrlLng = midLng + (dLat / dist) * curveScale;

  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    pts.push([
      inv * inv * start.lat + 2 * inv * t * ctrlLat + t * t * end.lat,
      inv * inv * start.lng + 2 * inv * t * ctrlLng + t * t * end.lng,
    ]);
  }
  return pts;
}

function interpolateAlongRoute(route: [number, number][], progress: number): [number, number] {
  if (route.length === 0) return [0, 0];
  const clamped = Math.max(0, Math.min(1, progress));
  const scaled = clamped * (route.length - 1);
  const idx = Math.floor(scaled);
  const nextIdx = Math.min(route.length - 1, idx + 1);
  const frac = scaled - idx;
  return [
    route[idx][0] + (route[nextIdx][0] - route[idx][0]) * frac,
    route[idx][1] + (route[nextIdx][1] - route[idx][1]) * frac,
  ];
}

function createRestaurantIcon(name: string) {
  const safe = name.replace(/[<>&"]/g, '');
  return L.divIcon({
    className: 'twiggy-div-icon',
    html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;">
      <div style="width:36px;height:36px;border-radius:9999px;background:#1e1613;border:2.5px solid #e5a93c;box-shadow:0 8px 20px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#e5a93c;">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/></svg>
      </div>
      <div style="margin-top:4px;padding:2px 7px;border-radius:6px;background:#1e1613;color:#f6f1e8;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.28);">${safe}</div>
    </div>`,
    iconSize: [36, 56],
    iconAnchor: [18, 18],
  });
}

function createCustomerIcon(label: string) {
  const safe = label.replace(/[<>&"]/g, '');
  return L.divIcon({
    className: 'twiggy-div-icon',
    html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;">
      <div style="width:34px;height:34px;border-radius:9999px;background:#7a1c22;border:2.5px solid #f6f1e8;box-shadow:0 8px 20px rgba(122,28,34,0.45);display:flex;align-items:center;justify-content:center;color:#f6f1e8;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
      </div>
      <div style="margin-top:4px;padding:2px 7px;border-radius:6px;background:#7a1c22;color:#f6f1e8;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.28);">${safe}</div>
    </div>`,
    iconSize: [34, 54],
    iconAnchor: [17, 17],
  });
}

function createRiderIcon(isPickup: boolean) {
  return L.divIcon({
    className: 'twiggy-div-icon',
    html: `<div style="width:38px;height:38px;border-radius:9999px;background:#e5a93c;border:3px solid #1e1613;box-shadow:0 8px 22px rgba(0,0,0,0.38);display:flex;align-items:center;justify-content:center;color:#1e1613;">
      ${
        isPickup
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2"/><path d="M12 7v5l3 3"/><path d="M10 12l-3 5"/><path d="M14 17l2 4"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>'
      }
    </div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

export function DeliveryTrackingModal({
  open,
  order,
  restaurant,
  onClose,
  onOpenChat,
  onOrderUpdated,
}: DeliveryTrackingModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const bgLineRef = useRef<L.Polyline | null>(null);
  const progressLineRef = useRef<L.Polyline | null>(null);
  const riderMarkerRef = useRef<L.Marker | null>(null);

  const [trackState, setTrackState] = useState<BackendTrackState | null>(null);
  const [routePts, setRoutePts] = useState<[number, number][]>([]);
  const [routeMeta, setRouteMeta] = useState<{ distanceKm: number; durationMin: number; source: string } | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [noteMsg, setNoteMsg] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState('');

  const isPickup = (trackState?.fulfillment ?? order?.fulfillment) === 'pickup';
  const stages = isPickup ? PICKUP_STAGES : DELIVERY_STAGES;

  const restCoords: Coordinates | null = useMemo(() => {
    if (trackState?.from) return { lat: trackState.from[0], lng: trackState.from[1] };
    if (restaurant) return { lat: restaurant.lat, lng: restaurant.lng };
    return null;
  }, [trackState?.from, restaurant]);

  const userCoords: Coordinates | null = useMemo(() => {
    if (trackState?.to) return { lat: trackState.to[0], lng: trackState.to[1] };
    if (order) return order.delivery_coordinates;
    return null;
  }, [trackState?.to, order]);

  const fallbackRoute = useMemo(() => {
    if (!restCoords || !userCoords) return [] as [number, number][];
    return isPickup
      ? buildCurvedRoute(userCoords, restCoords, 40)
      : buildCurvedRoute(restCoords, userCoords, 40);
  }, [restCoords, userCoords, isPickup]);

  const activeRoute = routePts.length >= 2 ? routePts : fallbackRoute;

  // Poll real backend order lifecycle (/api/track/:oid) every 2.5 seconds
  useEffect(() => {
    if (!open || !order?.order_id) return;
    let cancelled = false;
    setActionError('');

    const poll = async () => {
      try {
        const st = await apiClient.trackOrder(order.order_id!);
        if (!cancelled) {
          setTrackState(st);
          setNoteInput((prev) => (prev ? prev : st.note || ''));
          onOrderUpdated?.(st.order_id, st.status);
        }
      } catch {
        // ignore transient poll failure
      }
    };

    void poll();
    const id = window.setInterval(() => void poll(), 2500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [open, order?.order_id]);

  // Fetch real OSRM street-road driving route via backend proxy
  useEffect(() => {
    if (!open || !restCoords || !userCoords) return;
    let cancelled = false;
    const from = isPickup ? userCoords : restCoords;
    const to = isPickup ? restCoords : userCoords;

    apiClient
      .getRoute(from.lat, from.lng, to.lat, to.lng)
      .then((res) => {
        if (!cancelled && res.ok && res.coordinates && res.coordinates.length >= 2) {
          setRoutePts(res.coordinates);
          setRouteMeta({
            distanceKm: res.distance_km ?? calculateDistanceKm(from, to),
            durationMin: res.duration_min ?? order?.estimated_eta_minutes ?? 25,
            source: res.source ?? 'osrm',
          });
        }
      })
      .catch(() => {
        // fallback curved route automatically used
      });

    return () => {
      cancelled = true;
    };
  }, [open, restCoords?.lat, restCoords?.lng, userCoords?.lat, userCoords?.lng, isPickup, order?.estimated_eta_minutes]);

  // Initialize Leaflet map
  useEffect(() => {
    if (!open || !containerRef.current || !restCoords || !userCoords || !order) {
      return;
    }

    const map = L.map(containerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
    }).addTo(map);

    bgLineRef.current = L.polyline(activeRoute, {
      color: '#1e1613',
      weight: 4,
      opacity: 0.25,
      dashArray: '8 8',
    }).addTo(map);

    progressLineRef.current = L.polyline([activeRoute[0] ?? [restCoords.lat, restCoords.lng]], {
      color: '#7a1c22',
      weight: 5,
      opacity: 0.92,
      lineCap: 'round',
    }).addTo(map);

    const restLabel = trackState?.restaurant || (restaurant ? `${restaurant.id} · ${restaurant.name}` : 'Kitchen');
    L.marker([restCoords.lat, restCoords.lng], {
      icon: createRestaurantIcon(restLabel),
    }).addTo(map);

    L.marker([userCoords.lat, userCoords.lng], {
      icon: createCustomerIcon(isPickup ? 'Your Start' : 'Delivery Pin'),
    }).addTo(map);

    const progress = trackState?.fraction ?? 0.08;
    const startPt = interpolateAlongRoute(activeRoute, progress);
    riderMarkerRef.current = L.marker(startPt, {
      icon: createRiderIcon(isPickup),
      zIndexOffset: 500,
    }).addTo(map);

    const bounds = L.latLngBounds([
      [restCoords.lat, restCoords.lng],
      [userCoords.lat, userCoords.lng],
    ]);
    map.fitBounds(bounds, { padding: [56, 56], maxZoom: 15 });

    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      bgLineRef.current = null;
      progressLineRef.current = null;
      riderMarkerRef.current = null;
    };
  }, [open, order?.order_ref, restCoords?.lat, restCoords?.lng, userCoords?.lat, userCoords?.lng, isPickup]);

  // Update road geometry & rider marker position
  useEffect(() => {
    if (!mapRef.current || activeRoute.length === 0) return;
    bgLineRef.current?.setLatLngs(activeRoute);

    const progress = trackState?.fraction ?? 0;
    const pos = interpolateAlongRoute(activeRoute, progress);
    riderMarkerRef.current?.setLatLng(pos);

    const completedCount = Math.max(1, Math.floor(progress * (activeRoute.length - 1)) + 1);
    const partial = activeRoute.slice(0, completedCount);
    partial.push(pos);
    progressLineRef.current?.setLatLngs(partial);
  }, [activeRoute, trackState?.fraction]);

  if (!open || !order) return null;

  const currentStatus = trackState?.status ?? order.status ?? 'PLACED';
  const activeStageIndex = BACKEND_STATUS_INDEX[currentStatus] ?? 0;
  const isCancelled = currentStatus === 'CANCELLED';
  const isDelivered = currentStatus === 'DELIVERED';
  const canCancel = Boolean(order.order_id && (currentStatus === 'PLACED' || currentStatus === 'ACCEPTED'));

  const distanceKm =
    routeMeta?.distanceKm ??
    (restCoords && userCoords ? calculateDistanceKm(restCoords, userCoords) : 0);
  const progress = trackState?.fraction ?? 0;
  const remainingMinutes = isDelivered || isCancelled
    ? 0
    : Math.max(1, Math.ceil((routeMeta?.durationMin ?? order.estimated_eta_minutes) * (1 - progress)));

  const handleSaveNote = async () => {
    if (!order.order_id || !noteInput.trim()) return;
    setActionError('');
    setNoteMsg('');
    try {
      await apiClient.saveOrderNote(order.order_id, noteInput.trim());
      setNoteMsg('Saved for rider');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save note');
    }
  };

  const handleCancelOrder = async () => {
    if (!order.order_id || cancelling) return;
    setCancelling(true);
    setActionError('');
    try {
      const updated = await apiClient.cancelOrder(order.order_id);
      setTrackState((prev) => (prev ? { ...prev, status: updated.status } : null));
      onOrderUpdated?.(order.order_id, updated.status);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Cannot cancel this order');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0f0b0a]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Live delivery tracking map"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-[#f6f1e8] text-[#1e1613] shadow-2xl overflow-hidden border border-[#1e1613]/15 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-5 sm:px-6 h-16 bg-[#1e1613] text-[#f6f1e8] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <Navigation className="w-4 h-4 text-[#e5a93c] shrink-0" />
            <div className="min-w-0">
              <p className="font-mono text-[11px] text-[#e5a93c] uppercase tracking-wider truncate">
                {order.order_id ? `Order #${order.order_id}` : order.order_ref} ·{' '}
                {isPickup ? 'Pickup Route' : 'Live Street Route'}
              </p>
              <h2 className="font-serif text-lg sm:text-xl leading-tight truncate">
                {isCancelled
                  ? 'Order Cancelled'
                  : isDelivered
                    ? isPickup
                      ? 'Picked Up'
                      : 'Delivered'
                    : `${stages[Math.max(0, activeStageIndex)]?.title ?? 'Placed'} · ${remainingMinutes} min away`}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#f6f1e8]/20 flex items-center justify-center hover:border-[#e5a93c] text-[#f6f1e8] shrink-0 cursor-pointer"
            aria-label="Close live tracking map"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main split view */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Leaflet Route Map */}
          <div className="lg:col-span-7 relative bg-[#e6e0d4] min-h-[300px] lg:min-h-[480px]">
            <div ref={containerRef} className="w-full h-full min-h-[300px] lg:min-h-[480px]" />

            <div className="absolute bottom-4 left-4 right-4 z-[400] flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-xl bg-[#1e1613]/92 backdrop-blur-md text-[#f6f1e8] shadow-xl">
              <div className="flex items-center gap-3 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[#e5a93c] font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  {isCancelled ? 'Cancelled' : isDelivered ? 'Arrived' : `${remainingMinutes} min`}
                </span>
                <span className="text-[#f6f1e8]/35">|</span>
                <span className="font-mono text-[#f6f1e8]/85">
                  {distanceKm.toFixed(1)} km {routeMeta?.source === 'osrm' ? '(OSRM roads)' : 'route'}
                </span>
              </div>
              {canCancel && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancelOrder()}
                  className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-[11px] font-semibold hover:bg-[#991b1b] cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {cancelling ? 'Cancelling...' : 'Cancel Order'}
                </button>
              )}
            </div>
          </div>

          {/* Right details panel */}
          <div className="lg:col-span-5 p-5 sm:p-6 space-y-5 overflow-y-auto bg-[#f6f1e8]">
            {/* Endpoints summary */}
            <div className="space-y-2.5 text-xs bg-[#ede5d8]/75 rounded-xl p-4">
              <div className="flex items-start gap-2.5">
                <Store className="w-4 h-4 text-[#1e1613] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold text-[#1e1613] truncate">
                    {trackState?.restaurant ||
                      (restaurant ? `${restaurant.id} · ${restaurant.name}` : order.restaurant_ids.join(', '))}
                  </p>
                  {restCoords && (
                    <p className="font-mono text-[10px] text-[#5d514b] tabular-nums">
                      {restCoords.lat.toFixed(4)}, {restCoords.lng.toFixed(4)}
                    </p>
                  )}
                </div>
              </div>
              <div className="h-3 ml-2 border-l border-dashed border-[#1e1613]/30" />
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#7a1c22] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold text-[#1e1613] truncate">
                    {trackState?.address || order.delivery_address}
                  </p>
                  {userCoords && (
                    <p className="font-mono text-[10px] text-[#5d514b] tabular-nums">
                      {userCoords.lat.toFixed(4)}, {userCoords.lng.toFixed(4)} · {order.city}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Stage timeline */}
            <div className="space-y-3">
              <p className="text-[11px] uppercase tracking-[0.16em] font-semibold text-[#5d514b]">
                Live Status
              </p>
              {isCancelled ? (
                <div className="p-3.5 rounded-xl bg-[#7a1c22]/10 border border-[#7a1c22]/30 text-xs text-[#7a1c22] font-medium">
                  This order was cancelled before preparation started.
                </div>
              ) : (
                <ol className="space-y-3">
                  {stages.map((st, idx) => {
                    const done = idx < activeStageIndex || isDelivered;
                    const active = idx === activeStageIndex && !isDelivered;
                    return (
                      <li key={st.key} className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                            done
                              ? 'bg-[#1b4332] border-[#1b4332] text-[#f6f1e8]'
                              : active
                                ? 'bg-[#7a1c22] border-[#7a1c22] text-[#f6f1e8]'
                                : 'border-[#1e1613]/25 bg-[#fffdf9]'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium ${
                              done || active ? 'text-[#1e1613]' : 'text-[#5d514b]/70'
                            }`}
                          >
                            {st.title}
                          </p>
                          <p className="text-xs text-[#5d514b]">{st.detail}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            {/* Delivery instructions note */}
            {order.order_id && !isDelivered && !isCancelled && (
              <div className="space-y-1.5">
                <label
                  htmlFor="rider-note"
                  className="text-[11px] uppercase tracking-wider font-semibold text-[#5d514b]"
                >
                  Rider Instructions
                </label>
                <div className="flex gap-2">
                  <input
                    id="rider-note"
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Leave at gate, ring bell twice..."
                    className="flex-1 h-9 px-3 rounded-lg bg-[#fffdf9] border border-[#1e1613]/15 text-xs focus:outline-none focus:border-[#7a1c22]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveNote()}
                    className="h-9 px-3 rounded-lg bg-[#1e1613] text-[#f6f1e8] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#7a1c22] cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    Save
                  </button>
                </div>
                {noteMsg && <p className="text-[11px] text-[#1b4332]">{noteMsg}</p>}
              </div>
            )}

            {actionError && (
              <p className="text-xs text-[#7a1c22] font-medium">{actionError}</p>
            )}

            {/* Rider / Pickup contact row */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/12">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-wider text-[#5d514b] font-semibold">
                  {isPickup ? 'Kitchen Counter' : 'Delivery Partner'}
                </p>
                <p className="text-sm font-medium text-[#1e1613] truncate mt-0.5">
                  {isPickup ? trackState?.restaurant ?? 'Pickup Ready' : 'Arjun K. · Live GPS'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenChat?.()}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-full border border-[#1e1613]/20 text-xs font-medium hover:border-[#7a1c22] cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => onOpenChat?.()}
                  className="w-9 h-9 rounded-full bg-[#1e1613] text-[#f6f1e8] flex items-center justify-center hover:bg-[#7a1c22] cursor-pointer"
                  aria-label="Message delivery support"
                >
                  <Phone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Order items summary */}
            <div className="pt-3 border-t border-[#1e1613]/12 space-y-2 text-xs tabular-nums">
              <div className="flex justify-between text-[#5d514b]">
                <span className="uppercase tracking-wider font-semibold">Items</span>
                <span className="font-mono">{trackState?.payment_method ?? order.payment_method ?? 'COD'}</span>
              </div>
              {(trackState?.items ?? order.items).map((item) => {
                const qty = 'qty' in item ? item.qty : item.quantity;
                const line = item.line_total ?? ('price' in item ? item.price * qty : item.unit_price * qty);
                return (
                  <div key={item.dish_id} className="flex justify-between gap-2 text-[#1e1613]">
                    <span className="truncate">
                      {qty}× {item.name}{' '}
                      <span className="font-mono text-[#5d514b]">({item.dish_id})</span>
                    </span>
                    <span className="font-mono shrink-0">{formatRupees(line)}</span>
                  </div>
                );
              })}
              <div className="flex justify-between text-[#5d514b]">
                <span>Delivery Fee</span>
                <span className="font-mono">
                  {(trackState?.delivery_fee ?? order.delivery_fee) === 0
                    ? 'Free'
                    : formatRupees(trackState?.delivery_fee ?? order.delivery_fee)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-sm text-[#1e1613] pt-2 border-t border-[#1e1613]/10">
                <span>Total</span>
                <span className="font-mono">{formatRupees(trackState?.total ?? order.total)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
