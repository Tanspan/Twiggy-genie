import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Minus,
  Navigation,
  Plus,
  Share2,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { CartItem, OrderPayload, UserProfile } from '../types/dataset';
import {
  ALLERGEN_LABELS,
  calculateEtaMinutes,
  formatRupees,
  getDietaryConflicts,
} from '../services/twiggyAdapter';
import { apiClient, type BackendOrderPreview } from '../services/apiClient';
import { getDishImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  profile: UserProfile;
  onClose: () => void;
  onUpdateQty: (dishId: string, delta: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onOrderPlaced: (order: OrderPayload) => void;
}

type CheckoutStep = 'bag' | 'confirm' | 'reconfirm_high_value' | 'done';

const DELIVERY_FEE = 30;

export function CartDrawer({
  open,
  items,
  profile,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onOrderPlaced,
  onClearCart,
}: CartDrawerProps) {
  const [step, setStep] = useState<CheckoutStep>('bag');
  const [address, setAddress] = useState(profile.address);
  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'COD'>('UPI');
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState<BackendOrderPreview | null>(null);
  const [error, setError] = useState('');
  const [orderReceipt, setOrderReceipt] = useState<OrderPayload | null>(null);
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setAddress(profile.address);
  }, [profile.address]);

  useEffect(() => {
    if (open && step === 'done' && items.length > 0) {
      setStep('bag');
    }
  }, [open, step, items.length]);

  if (!open) return null;

  const subtotal = items.reduce(
    (sum, entry) => sum + entry.dish.price * entry.quantity,
    0
  );
  const deliveryFee = fulfillment === 'pickup' || subtotal === 0 ? 0 : DELIVERY_FEE;
  const total = subtotal + deliveryFee;

  const estimatedEta =
    preview?.eta ??
    (items.length === 0
      ? 0
      : Math.max(
          ...items.map((entry) =>
            calculateEtaMinutes(entry.dish.prep_minutes, entry.restaurant, profile.coordinates)
          )
        ));

  const hasClosedRestaurant = items.some((entry) => !entry.restaurant.is_open);

  const conflicts = items.flatMap((entry) => {
    const c = getDietaryConflicts(entry.dish, profile.diet, profile.allergens);
    if (!c.dietConflict && c.allergenConflicts.length === 0) return [];
    return [{ entry, conflict: c }];
  });

  const handleStartPreview = async () => {
    setError('');
    setSubmitting(true);
    try {
      const p = await apiClient.previewOrder();
      setPreview(p);
      setStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to preview order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareGroupCart = async () => {
    setError('');
    try {
      const res = await apiClient.shareCart();
      const url = `${window.location.origin}/?group=${encodeURIComponent(res.code)}`;
      setShareUrl(url);
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url).catch(() => {});
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group link.');
    }
  };

  const finalizeOrder = async (reconfirmedHighValue: boolean) => {
    if (!preview) {
      setError('Preview expired — please review your order again.');
      setStep('bag');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      if (address.trim() && address.trim() !== profile.address) {
        await apiClient
          .saveAddress({
            lat: profile.coordinates.lat,
            lon: profile.coordinates.lng,
            address: address.trim(),
            city: profile.city,
          })
          .catch(() => {});
      }

      const placed = await apiClient.placeOrder({
        confirmation_id: preview.confirmation_id,
        high_value_ack: reconfirmedHighValue,
        payment_method: paymentMethod,
        fulfillment,
      });

      const finalOrder: OrderPayload = {
        order_ref: `TG-ORD-${placed.order_id}`,
        order_id: placed.order_id,
        status: placed.status,
        confirmation_id: preview.confirmation_id,
        restaurant_ids: Array.from(new Set(items.map((i) => i.restaurant.id))),
        items: placed.items.map((i) => ({
          dish_id: i.dish_id,
          restaurant_id: items[0]?.restaurant.id ?? '',
          name: i.name,
          quantity: i.qty,
          unit_price: i.price,
          line_total: i.line_total ?? i.price * i.qty,
        })),
        subtotal: preview.subtotal,
        gst: 0,
        delivery_fee: placed.delivery_fee,
        total: placed.total,
        estimated_eta_minutes: estimatedEta,
        delivery_address: address.trim() || profile.address,
        delivery_coordinates: profile.coordinates,
        city: profile.city,
        profile: {
          diet: profile.diet,
          allergens: profile.allergens,
        },
        payment_method: placed.payment_method,
        fulfillment: placed.fulfillment,
        confirmed_once: true,
        reconfirmed_above_2000: reconfirmedHighValue,
        created_at: new Date().toISOString(),
      };

      setOrderReceipt(finalOrder);
      setPreview(null);
      setStep('done');
      onClearCart();
      onOrderPlaced(finalOrder);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (step !== 'done') setStep('bag');
    setError('');
    onClose();
  };

  const needsHighValueAck = Boolean(preview?.needs_high_value_ack || total > 2000);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0f0b0a]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Your Bag"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#f6f1e8] text-[#1e1613] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 h-16 border-b border-[#1e1613]/12 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-4 h-4 text-[#7a1c22]" />
            <h2 className="font-serif text-xl font-medium">
              {step === 'bag' && 'Your Bag'}
              {step === 'confirm' && 'Confirm Order'}
              {step === 'reconfirm_high_value' && 'High-Value Order Check'}
              {step === 'done' && 'Order Confirmed'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-9 h-9 rounded-full border border-[#1e1613]/15 flex items-center justify-center hover:border-[#7a1c22] cursor-pointer"
            aria-label="Close bag"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 'done' && orderReceipt ? (
            <div className="space-y-5 animate-soft-reveal">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#1b4332] shrink-0 mt-0.5" />
                <div>
                  <p className="font-mono text-xs text-[#1b4332] uppercase tracking-wider">
                    Order #{orderReceipt.order_id} · {orderReceipt.status}
                  </p>
                  <h3 className="font-serif text-2xl mt-1">
                    Sent to kitchen queue
                  </h3>
                  <p className="text-sm text-[#5d514b] mt-1">
                    ETA {orderReceipt.estimated_eta_minutes} min · Total{' '}
                    {formatRupees(orderReceipt.total)} ({orderReceipt.payment_method})
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onOrderPlaced(orderReceipt);
                  onClose();
                }}
                className="w-full h-11 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#5f151a] transition-colors cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                Open Live Delivery Map
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('bag');
                  onClose();
                }}
                className="w-full h-11 rounded-full border border-[#1e1613]/20 text-[#1e1613] text-sm font-semibold hover:border-[#1e1613] transition-colors cursor-pointer"
              >
                Continue Exploring
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
              <ShoppingBag className="w-8 h-8 text-[#5d514b]/60" />
              <p className="font-serif text-2xl text-[#1e1613]">Your bag is empty</p>
              <p className="text-sm text-[#5d514b] max-w-xs">
                Pick a dish from any open restaurant, spin the turntable, or ask Twiggy Genie chat.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {hasClosedRestaurant && (
                <div className="p-3.5 rounded-xl bg-[#7a1c22]/10 border border-[#7a1c22]/30 text-xs text-[#7a1c22] flex items-start gap-2.5">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    One or more kitchens in your bag are closed. Remove them before ordering.
                  </span>
                </div>
              )}

              {conflicts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#d97706]/12 border border-[#d97706]/35 text-xs text-[#1e1613] flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#b45309] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">Dietary or allergen conflict detected</p>
                    {conflicts.map(({ entry, conflict }) => (
                      <p key={entry.dish.id} className="text-[#5d514b]">
                        <span className="font-mono">{entry.dish.id}</span> {entry.dish.name}:{' '}
                        {conflict.allergenConflicts.length > 0
                          ? `contains ${conflict.allergenConflicts.map((a) => ALLERGEN_LABELS[a]).join(', ')}`
                          : `outside ${profile.diet.toUpperCase()} diet`}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Items list + Group Share link */}
              {step === 'bag' && (
                <div className="space-y-4">
                  <div className="divide-y divide-[#1e1613]/10">
                    {items.map((entry) => (
                      <div key={entry.dish.id} className="py-3.5 flex gap-3">
                        <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-[#1a1210]">
                          <FoodImage
                            src={getDishImage(entry.dish.name, entry.restaurant.cuisine)}
                            alt={entry.dish.name}
                            cuisine={entry.restaurant.cuisine}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-medium text-sm text-[#1e1613] truncate">
                                {entry.dish.name}
                              </p>
                              <p className="font-mono text-[11px] text-[#5d514b]">
                                {entry.dish.id} · {entry.restaurant.name}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(entry.dish.id)}
                              className="p-1 text-[#5d514b] hover:text-[#7a1c22] cursor-pointer"
                              aria-label={`Remove ${entry.dish.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between">
                            <div className="inline-flex items-center gap-2 rounded-full border border-[#1e1613]/15 px-1.5 py-0.5 bg-[#fffdf9]">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(entry.dish.id, -1)}
                                className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[#ede5d8] cursor-pointer"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono text-xs font-medium w-4 text-center tabular-nums">
                                {entry.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(entry.dish.id, 1)}
                                className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[#ede5d8] cursor-pointer"
                                aria-label="Increase quantity"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="font-mono text-sm font-semibold tabular-nums">
                              {formatRupees(entry.dish.price * entry.quantity)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Group Order Share */}
                  <div className="p-3.5 rounded-xl bg-[#ede5d8]/65 border border-[#1e1613]/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#1e1613]">Group Order Link</p>
                        <p className="text-[11px] text-[#5d514b]">
                          Friends add safe dishes matching their own diet &amp; allergies.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleShareGroupCart()}
                        className="h-8 px-3 rounded-full bg-[#1e1613] text-[#f6f1e8] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#7a1c22] shrink-0 cursor-pointer"
                      >
                        <Share2 className="w-3 h-3" />
                        Share
                      </button>
                    </div>
                    {shareUrl && (
                      <div className="flex items-center gap-2 bg-[#fffdf9] rounded-lg px-2.5 py-1.5 border border-[#1e1613]/12">
                        <span className="font-mono text-[10px] truncate flex-1 text-[#1e1613]">
                          {shareUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(shareUrl);
                            setCopied(true);
                            window.setTimeout(() => setCopied(false), 2000);
                          }}
                          className="text-[#7a1c22] p-1 cursor-pointer"
                          aria-label="Copy group link"
                        >
                          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Step 1: Server-verified Preview & Confirmation */}
              {step === 'confirm' && preview && (
                <div className="space-y-4 animate-soft-reveal">
                  <div className="p-3 rounded-xl bg-[#1b4332]/8 border border-[#1b4332]/20 text-[11px] font-mono text-[#1b4332]">
                    Confirmation ID: {preview.confirmation_id} (single-use · valid 5m)
                  </div>

                  {preview.over_budget && (
                    <div className="p-3 rounded-xl bg-[#d97706]/12 border border-[#d97706]/35 text-xs text-[#b45309] font-medium">
                      This order exceeds your saved profile budget.
                    </div>
                  )}

                  <div className="bg-[#ede5d8]/65 rounded-xl p-4 space-y-2 text-sm">
                    {preview.items.map((i) => (
                      <div key={i.dish_id} className="flex justify-between gap-2 tabular-nums">
                        <span className="truncate">
                          {i.qty}× {i.name}{' '}
                          <span className="font-mono text-xs text-[#5d514b]">({i.dish_id})</span>
                        </span>
                        <span className="font-mono shrink-0">
                          {formatRupees(i.line_total)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div>
                    <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                      Fulfillment
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(['delivery', 'pickup'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setFulfillment(mode)}
                          className={`h-10 rounded-full text-xs font-semibold capitalize border transition-colors cursor-pointer ${
                            fulfillment === mode
                              ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                              : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                          }`}
                        >
                          {mode === 'delivery' ? `Delivery (₹${DELIVERY_FEE})` : 'Pickup (Free)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                      Payment Method
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(['UPI', 'Card', 'COD'] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={`h-10 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                            paymentMethod === method
                              ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
                              : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                          }`}
                        >
                          {method}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-address"
                      className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                    >
                      {fulfillment === 'delivery' ? `Delivery Address (${profile.city})` : `Customer Note / Address (${profile.city})`}
                    </label>
                    <input
                      id="checkout-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                    />
                  </div>
                  {needsHighValueAck && (
                    <p className="text-xs text-[#7a1c22] font-medium">
                      Because this order exceeds ₹2,000, a second confirmation is required.
                    </p>
                  )}
                </div>
              )}

              {/* Step 2: Second Confirmation above ₹2,000 */}
              {step === 'reconfirm_high_value' && (
                <div className="p-5 rounded-2xl bg-[#7a1c22]/8 border border-[#7a1c22]/25 space-y-3 animate-soft-reveal">
                  <div className="flex items-center gap-2 text-[#7a1c22]">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <h3 className="font-serif text-xl">Confirm total above ₹2,000</h3>
                  </div>
                  <p className="text-sm text-[#1e1613] leading-relaxed">
                    Your order total is{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatRupees(total)}
                    </span>{' '}
                    to <span className="font-medium">{address}</span>. Please confirm one more time.
                  </p>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-[#7a1c22]">{error}</p>
              )}
            </div>
          )}
        </div>

        {/* Footer totals & CTA */}
        {items.length > 0 && step !== 'done' && (
          <div className="px-6 py-5 border-t border-[#1e1613]/12 bg-[#ede5d8]/50 space-y-4 shrink-0">
            <div className="space-y-1.5 text-sm tabular-nums">
              <div className="flex justify-between text-[#5d514b]">
                <span>Subtotal</span>
                <span className="font-mono">{formatRupees(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#5d514b]">
                <span>Delivery ({fulfillment === 'pickup' ? 'Pickup' : 'Flat fee'})</span>
                <span className="font-mono">
                  {deliveryFee === 0 ? 'Free' : formatRupees(deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-[#5d514b] pt-1">
                <span>Estimated ETA (prep + travel)</span>
                <span className="font-mono">{estimatedEta} min</span>
              </div>
              <div className="flex justify-between text-base font-semibold text-[#1e1613] pt-2 border-t border-[#1e1613]/12">
                <span>Total</span>
                <span className="font-mono">{formatRupees(total)}</span>
              </div>
            </div>

            {step === 'bag' && (
              <button
                type="button"
                disabled={hasClosedRestaurant || submitting}
                onClick={() => void handleStartPreview()}
                className="w-full h-12 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-semibold hover:bg-[#7a1c22] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {submitting ? 'Checking safety & price...' : 'Review & Confirm Order'}
              </button>
            )}

            {step === 'confirm' && (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  className="h-12 px-5 rounded-full border border-[#1e1613]/20 text-sm font-medium hover:border-[#1e1613] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting || hasClosedRestaurant}
                  onClick={() => {
                    if (needsHighValueAck) {
                      setStep('reconfirm_high_value');
                    } else {
                      void finalizeOrder(false);
                    }
                  }}
                  className="flex-1 h-12 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-sm font-semibold hover:bg-[#5f151a] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'Submitting...'
                    : needsHighValueAck
                      ? `Continue (${formatRupees(total)})`
                      : `Place Order · ${formatRupees(total)}`}
                </button>
              </div>
            )}

            {step === 'reconfirm_high_value' && (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('confirm')}
                  className="h-12 px-5 rounded-full border border-[#1e1613]/20 text-sm font-medium hover:border-[#1e1613] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void finalizeOrder(true)}
                  className="flex-1 h-12 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-sm font-semibold hover:bg-[#5f151a] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {submitting ? 'Placing...' : `Yes, Confirm ${formatRupees(total)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
