import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Flame,
  RotateCcw,
  RotateCw,
  ShoppingBag,
} from 'lucide-react';
import type { Dish, Restaurant, UserProfile } from '../types/dataset';
import {
  ALLERGEN_LABELS,
  calculateEtaMinutes,
  formatRupees,
  formatSpiceLabel,
  getDietaryConflicts,
} from '../services/twiggyAdapter';
import { getDishImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface TurntablePlatterProps {
  restaurants: Restaurant[];
  dishesByRestaurant: Map<string, Dish[]>;
  profile: UserProfile;
  onAddMultipleToCart: (entries: Array<{ dish: Dish; restaurant: Restaurant }>) => void;
}

export function TurntablePlatter({
  restaurants,
  dishesByRestaurant,
  profile,
  onAddMultipleToCart,
}: TurntablePlatterProps) {
  const openRestaurants = useMemo(() => {
    const cityMatches = restaurants.filter(
      (r) => r.is_open && r.city === profile.city
    );
    const pool = cityMatches.length > 0 ? cityMatches : restaurants.filter((r) => r.is_open);
    return pool.slice(0, 12);
  }, [restaurants, profile.city]);

  const [selectedRestId, setSelectedRestId] = useState<string>('');
  const [rotationStep, setRotationStep] = useState(0);
  const [tableSelection, setTableSelection] = useState<Set<string>>(new Set());

  const activeRestaurant = useMemo(() => {
    return (
      openRestaurants.find((r) => r.id === selectedRestId) ?? openRestaurants[0]
    );
  }, [openRestaurants, selectedRestId]);

  const platterDishes = useMemo(() => {
    if (!activeRestaurant) return [];
    const list = dishesByRestaurant.get(activeRestaurant.id) ?? [];
    const unique: Dish[] = [];
    const seenBase = new Set<string>();
    const sorted = [...list].sort((a, b) => b.rating - a.rating);
    for (const d of sorted) {
      const base = d.name.replace(/\s*\((Regular|Large|Combo|Special)\)\s*$/i, '').trim().toLowerCase();
      if (!seenBase.has(base)) {
        seenBase.add(base);
        unique.push(d);
      }
      if (unique.length === 6) break;
    }
    if (unique.length < 6) {
      for (const d of sorted) {
        if (!unique.some((u) => u.id === d.id)) unique.push(d);
        if (unique.length === 6) break;
      }
    }
    return unique;
  }, [activeRestaurant, dishesByRestaurant]);

  useEffect(() => {
    setRotationStep(0);
    if (platterDishes.length >= 2) {
      setTableSelection(new Set([platterDishes[0].id, platterDishes[1].id]));
    } else {
      setTableSelection(new Set());
    }
  }, [activeRestaurant?.id, platterDishes]);

  if (!activeRestaurant || platterDishes.length === 0) return null;

  const anglePerItem = 360 / platterDishes.length;
  const focusedIndex =
    ((rotationStep % platterDishes.length) + platterDishes.length) %
    platterDishes.length;
  const focusedDish = platterDishes[focusedIndex];
  const focusedConflict = getDietaryConflicts(
    focusedDish,
    profile.diet,
    profile.allergens
  );

  const selectedDishes = platterDishes.filter((d) => tableSelection.has(d.id));
  const tableSubtotal = selectedDishes.reduce((sum, d) => sum + d.price, 0);
  const maxPrep = selectedDishes.reduce(
    (max, d) => Math.max(max, d.prep_minutes),
    0
  );
  const tableEta =
    selectedDishes.length > 0
      ? calculateEtaMinutes(maxPrep, activeRestaurant, profile.coordinates)
      : 0;

  const toggleDish = (dishId: string) => {
    setTableSelection((prev) => {
      const next = new Set(prev);
      if (next.has(dishId)) next.delete(dishId);
      else next.add(dishId);
      return next;
    });
  };

  const handleAddTable = () => {
    if (selectedDishes.length === 0) return;
    onAddMultipleToCart(
      selectedDishes.map((dish) => ({ dish, restaurant: activeRestaurant }))
    );
  };

  const tableRotationDeg = -rotationStep * anglePerItem;

  return (
    <section
      id="turntable"
      className="bg-[#f6f1e8] text-[#1e1613] py-20 md:py-28 px-5 sm:px-8 border-t border-[#1e1613]/10"
    >
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#7a1c22] font-semibold mb-3">
              Interactive Lazy Susan · Set Your Table
            </p>
            <h2 className="font-serif text-[clamp(2rem,3.8vw,3.25rem)] leading-[1.08] tracking-tight text-[#1e1613]">
              Spin the platter, build your spread
            </h2>
          </div>

          <div className="flex flex-col sm:items-end gap-1.5">
            <label
              htmlFor="turntable-kitchen"
              className="text-xs uppercase tracking-wider text-[#5d514b]"
            >
              Active Open Kitchen ({profile.city})
            </label>
            <select
              id="turntable-kitchen"
              value={activeRestaurant.id}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="h-11 px-4 rounded-full bg-[#ede5d8] border border-[#1e1613]/15 text-sm font-medium text-[#1e1613] focus:outline-none focus:border-[#7a1c22] cursor-pointer"
            >
              {openRestaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.name} ({r.cuisine})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Rotating circular turntable */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="relative w-full max-w-[440px] aspect-square flex items-center justify-center">
              {/* Outer table rim */}
              <div
                className="absolute inset-2 rounded-full border border-[#1e1613]/12 bg-[#ede5d8]/75 shadow-[inset_0_2px_18px_rgba(30,22,19,0.08)]"
                aria-hidden="true"
              />
              {/* Rotating disc */}
              <div
                className="relative w-[86%] h-[86%] rounded-full border border-[#1e1613]/10 bg-gradient-to-br from-[#231915] via-[#2c1f1a] to-[#1a120f] shadow-[0_24px_60px_rgba(30,22,19,0.22)] transition-transform duration-700 ease-out"
                style={{ transform: `rotate(${tableRotationDeg}deg)` }}
              >
                {/* Center decorative medallion */}
                <div
                  className="absolute top-1/2 left-1/2 w-24 h-24 rounded-full border border-[#e5a93c]/40 bg-[#1a120f] flex flex-col items-center justify-center text-center pointer-events-none px-1.5"
                  style={{ transform: `translate(-50%, -50%) rotate(${-tableRotationDeg}deg)` }}
                >
                  <span className="font-mono text-[11px] text-[#e5a93c] leading-tight">
                    {activeRestaurant.id}
                  </span>
                  <span className="text-[9px] uppercase tracking-wider text-[#f6f1e8]/80 leading-tight mt-0.5">
                    {activeRestaurant.cuisine}
                  </span>
                  <span className="text-[9px] text-[#f6f1e8]/50 leading-tight mt-0.5 tabular-nums">
                    {platterDishes.length} Plates
                  </span>
                </div>

                {platterDishes.map((dish, idx) => {
                  const angleDeg = idx * anglePerItem - 90;
                  const rad = (angleDeg * Math.PI) / 180;
                  const radiusPct = 35;
                  const x = 50 + radiusPct * Math.cos(rad);
                  const y = 50 + radiusPct * Math.sin(rad);
                  const isFocused = idx === focusedIndex;
                  const inTable = tableSelection.has(dish.id);

                  return (
                    <button
                      key={dish.id}
                      type="button"
                      onClick={() => {
                        setRotationStep(idx);
                      }}
                      className={`absolute rounded-full overflow-hidden transition-all duration-300 cursor-pointer border-2 ${
                        isFocused
                          ? 'w-[28%] h-[28%] border-[#e5a93c] ring-4 ring-[#e5a93c]/25 z-20'
                          : inTable
                            ? 'w-[22%] h-[22%] border-[#f6f1e8]/80 z-10'
                            : 'w-[21%] h-[21%] border-[#f6f1e8]/25 opacity-80 hover:opacity-100'
                      }`}
                      style={{
                        left: `${x}%`,
                        top: `${y}%`,
                        transform: `translate(-50%, -50%) rotate(${-tableRotationDeg}deg)`,
                      }}
                      title={`${dish.id} · ${dish.name}`}
                      aria-label={`Focus ${dish.name}`}
                    >
                      <FoodImage
                        src={getDishImage(dish.name, activeRestaurant.cuisine)}
                        alt={dish.name}
                        cuisine={activeRestaurant.cuisine}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
              {/* Top spotlight pointer */}
              <div
                className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[7px] border-l-transparent border-r-[7px] border-r-transparent border-t-[10px] border-t-[#7a1c22]"
                aria-hidden="true"
              />
            </div>

            {/* Rotate controls & focused plate readout */}
            <div className="mt-8 w-full max-w-[440px]">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1e1613]/12">
                <button
                  type="button"
                  onClick={() => setRotationStep((s) => s - 1)}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-[#1e1613]/20 text-sm font-medium hover:border-[#7a1c22] hover:text-[#7a1c22] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="font-mono text-xs text-[#5d514b] tabular-nums">
                  {focusedDish.id} · {focusedIndex + 1}/{platterDishes.length}
                </span>
                <button
                  type="button"
                  onClick={() => setRotationStep((s) => s + 1)}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-[#1e1613]/20 text-sm font-medium hover:border-[#7a1c22] hover:text-[#7a1c22] transition-colors cursor-pointer"
                >
                  Next
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pt-4 space-y-2">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-serif text-2xl text-[#1e1613]">
                    {focusedDish.name}
                  </h3>
                  <span className="font-mono text-lg font-semibold text-[#7a1c22] tabular-nums">
                    {formatRupees(focusedDish.price)}
                  </span>
                </div>
                <p className="text-xs font-mono text-[#7a1c22]">
                  {focusedDish.restaurant_id} · {activeRestaurant.name} ({activeRestaurant.cuisine})
                </p>
                <p className="text-sm text-[#5d514b] tabular-nums">
                  {focusedDish.jain_friendly
                    ? 'Jain Friendly'
                    : focusedDish.veg_type === 'nonveg'
                      ? 'Non-Veg'
                      : focusedDish.veg_type}{' '}
                  · <Flame className="inline w-3.5 h-3.5 -mt-0.5 text-[#7a1c22]" /> Spice{' '}
                  {focusedDish.spice_level}/5 ({formatSpiceLabel(focusedDish.spice_level)}) ·{' '}
                  {focusedDish.prep_minutes} min prep · Rating {focusedDish.rating.toFixed(1)}
                </p>
                <p className="text-xs text-[#5d514b]">
                  {focusedDish.allergens.length > 0
                    ? `Allergens: ${focusedDish.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}`
                    : 'No listed allergens'}
                </p>
                {(focusedConflict.dietConflict ||
                  focusedConflict.allergenConflicts.length > 0) && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7a1c22] pt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Conflicts with your active dietary profile
                    {focusedConflict.allergenConflicts.length > 0
                      ? ` (${focusedConflict.allergenConflicts.map((a) => ALLERGEN_LABELS[a]).join(', ')})`
                      : ''}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right column: Live Receipt / Set Your Own Table */}
          <div className="lg:col-span-5 bg-[#ede5d8]/65 border border-[#1e1613]/12 rounded-2xl p-6 sm:p-8">
            <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#1e1613]/12">
              <div>
                <h3 className="font-serif text-2xl text-[#1e1613]">
                  Your Table Order
                </h3>
                <p className="text-xs text-[#5d514b] mt-1">
                  {activeRestaurant.id} · {activeRestaurant.name} · {activeRestaurant.cuisine} · {activeRestaurant.open_hours}
                </p>
              </div>
              <span className="font-mono text-xs text-[#5d514b] uppercase">
                {selectedDishes.length} Selected
              </span>
            </div>

            <div className="divide-y divide-[#1e1613]/10 my-2">
              {platterDishes.map((dish, idx) => {
                const checked = tableSelection.has(dish.id);
                const conflict = getDietaryConflicts(
                  dish,
                  profile.diet,
                  profile.allergens
                );
                const hasIssue =
                  conflict.dietConflict || conflict.allergenConflicts.length > 0;
                return (
                  <button
                    key={dish.id}
                    type="button"
                    onClick={() => {
                      setRotationStep(idx);
                      toggleDish(dish.id);
                    }}
                    className="w-full py-3.5 flex items-center justify-between gap-3 text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                          checked
                            ? 'bg-[#7a1c22] border-[#7a1c22] text-[#f6f1e8]'
                            : 'border-[#1e1613]/30 group-hover:border-[#7a1c22]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#1e1613] truncate">
                          {dish.name}
                        </p>
                        <p className="text-xs text-[#5d514b] font-mono tabular-nums">
                          {dish.id} · {dish.prep_minutes}m
                          {hasIssue ? ' · Profile conflict' : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-medium text-[#1e1613] tabular-nums shrink-0">
                      {formatRupees(dish.price)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 mt-2 border-t border-[#1e1613]/15 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between text-[#5d514b]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Estimated Delivery ETA
                </span>
                <span className="font-mono">
                  {selectedDishes.length > 0 ? `${tableEta} min` : '—'}
                </span>
              </div>
              <div className="flex justify-between text-base font-semibold text-[#1e1613] pt-1">
                <span>Table Subtotal</span>
                <span className="font-mono">{formatRupees(tableSubtotal)}</span>
              </div>
              {tableSubtotal > 2000 && (
                <p className="text-xs text-[#7a1c22]">
                  Orders above ₹2,000 require a second confirmation at checkout.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleAddTable}
              disabled={selectedDishes.length === 0}
              className="mt-6 w-full h-12 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#7a1c22] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              Add Table ({selectedDishes.length}) to Bag
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
