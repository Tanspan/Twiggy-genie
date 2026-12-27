import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Flame,
  Heart,
  Lock,
  Plus,
  Star,
  X,
} from 'lucide-react';
import type { Dish, Restaurant, UserProfile } from '../types/dataset';
import {
  ALLERGEN_LABELS,
  calculateEtaMinutes,
  formatDishVariant,
  formatPriceBand,
  formatRupees,
  formatSpiceLabel,
  getDietaryConflicts,
  sanitizeDescription,
} from '../services/twiggyAdapter';
import { getDishImage, getRestaurantImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface RestaurantMenuModalProps {
  restaurant: Restaurant | null;
  dishes: Dish[];
  profile: UserProfile;
  isSaved: boolean;
  onToggleSaved: (restaurantId: string) => void;
  onClose: () => void;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
}

export function RestaurantMenuModal({
  restaurant,
  dishes,
  profile,
  isSaved,
  onToggleSaved,
  onClose,
  onAddToCart,
}: RestaurantMenuModalProps) {
  const [safeOnly, setSafeOnly] = useState(false);

  const displayedDishes = useMemo(() => {
    if (!safeOnly) return dishes;
    return dishes.filter((d) => {
      const c = getDietaryConflicts(d, profile.diet, profile.allergens);
      return !c.dietConflict && c.allergenConflicts.length === 0;
    });
  }, [dishes, safeOnly, profile.diet, profile.allergens]);

  if (!restaurant) return null;

  const safeDesc = sanitizeDescription(restaurant.description);
  const minPrep =
    dishes.length > 0 ? Math.min(...dishes.map((d) => d.prep_minutes)) : 15;
  const baseEta = calculateEtaMinutes(minPrep, restaurant, profile.coordinates);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-[#0f0b0a]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="menu-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl h-full bg-[#f6f1e8] text-[#1e1613] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top banner */}
        <div className="relative h-52 sm:h-56 shrink-0 overflow-hidden bg-[#1a1210]">
          <FoodImage
            src={getRestaurantImage(restaurant.cuisine, restaurant.id)}
            alt={restaurant.name}
            cuisine={restaurant.cuisine}
            className={`w-full h-full object-cover ${
              restaurant.is_open ? '' : 'grayscale opacity-65'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0f0b0a]/90 via-[#0f0b0a]/40 to-transparent" />

          <div className="absolute top-4 right-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSaved(restaurant.id)}
              className="w-10 h-10 rounded-full bg-[#0f0b0a]/60 border border-[#f6f1e8]/20 text-[#f6f1e8] flex items-center justify-center hover:border-[#e5a93c] cursor-pointer"
              aria-label={isSaved ? 'Unsave restaurant' : 'Save restaurant'}
            >
              <Heart
                className={`w-4 h-4 ${
                  isSaved ? 'fill-[#e5a93c] text-[#e5a93c]' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full bg-[#0f0b0a]/60 border border-[#f6f1e8]/20 text-[#f6f1e8] flex items-center justify-center hover:border-[#e5a93c] cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="absolute bottom-5 left-6 right-6 text-[#f6f1e8]">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#e5a93c] tabular-nums">
              {restaurant.id} · {restaurant.city} · {restaurant.cuisine}
            </p>
            <h2
              id="menu-modal-title"
              className="font-serif text-3xl sm:text-4xl font-medium mt-1"
            >
              {restaurant.name}
            </h2>
            <p className="text-xs sm:text-sm text-[#f6f1e8]/80 mt-1.5 tabular-nums">
              <Star className="inline w-3.5 h-3.5 fill-[#e5a93c] text-[#e5a93c] -mt-0.5 mr-1" />
              {restaurant.rating.toFixed(1)} · Hours {restaurant.open_hours} ·{' '}
              {formatPriceBand(restaurant.price_band)} ·{' '}
              {restaurant.is_open ? `From ${baseEta} min ETA` : 'Closed'}
            </p>
          </div>
        </div>

        {/* Status / description / profile filter bar */}
        <div className="px-6 py-4 border-b border-[#1e1613]/12 space-y-3 shrink-0 bg-[#ede5d8]/55">
          <p className="text-sm text-[#5d514b]">{safeDesc}</p>

          {!restaurant.is_open && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#7a1c22]">
              <Lock className="w-4 h-4 shrink-0" />
              This kitchen is currently closed ({restaurant.open_hours}) and cannot accept orders.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="font-mono text-xs text-[#5d514b] tabular-nums">
              Showing {displayedDishes.length} of {dishes.length} dishes
            </span>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1e1613] cursor-pointer">
              <input
                type="checkbox"
                checked={safeOnly}
                onChange={(e) => setSafeOnly(e.target.checked)}
                className="accent-[#7a1c22] w-4 h-4"
              />
              Hide profile conflicts ({profile.diet === 'all' ? 'All' : profile.diet.toUpperCase()})
            </label>
          </div>
        </div>

        {/* Scrollable dish list */}
        <div className="flex-1 overflow-y-auto px-6 divide-y divide-[#1e1613]/10">
          {displayedDishes.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#5d514b]">
              No dishes on this menu match your active dietary/allergen filters.
            </p>
          ) : (
            displayedDishes.map((dish) => {
              const conflict = getDietaryConflicts(
                dish,
                profile.diet,
                profile.allergens
              );
              const hasIssue =
                conflict.dietConflict || conflict.allergenConflicts.length > 0;
              const { baseName, variant } = formatDishVariant(dish.name);
              const dishEta = calculateEtaMinutes(dish.prep_minutes, restaurant, profile.coordinates);

              return (
                <div
                  key={dish.id}
                  className="py-4 flex items-center justify-between gap-4"
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 bg-[#1a1210]">
                    <FoodImage
                      src={getDishImage(dish.name, restaurant.cuisine)}
                      alt={dish.name}
                      cuisine={restaurant.cuisine}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <h3 className="font-medium text-base text-[#1e1613]">
                        {baseName}
                      </h3>
                      {variant && (
                        <span className="text-[11px] uppercase tracking-wider text-[#7a1c22] font-medium">
                          {variant}
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-[#5d514b]">
                        {dish.id}
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-[#5d514b] tabular-nums">
                      {dish.jain_friendly
                        ? 'Jain Friendly'
                        : dish.veg_type === 'nonveg'
                          ? 'Non-Veg'
                          : dish.veg_type}{' '}
                      · <Flame className="inline w-3 h-3 -mt-0.5 text-[#7a1c22]" />{' '}
                      {dish.spice_level}/5 ({formatSpiceLabel(dish.spice_level)}) ·{' '}
                      <Clock className="inline w-3 h-3 -mt-0.5" /> {dishEta}m ETA ·{' '}
                      {dish.rating.toFixed(1)}
                    </p>

                    {dish.allergens.length > 0 && (
                      <p className="mt-1 text-[11px] text-[#5d514b]">
                        Allergens: {dish.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}
                      </p>
                    )}

                    {hasIssue && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#7a1c22]">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        {conflict.allergenConflicts.length > 0
                          ? `Contains ${conflict.allergenConflicts.map((a) => ALLERGEN_LABELS[a]).join(', ')}`
                          : `Outside ${profile.diet.toUpperCase()} diet`}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className="font-mono text-sm font-semibold text-[#1e1613] tabular-nums">
                      {formatRupees(dish.price)}
                    </span>
                    <button
                      type="button"
                      disabled={!restaurant.is_open}
                      onClick={() => onAddToCart(dish, restaurant)}
                      className="inline-flex items-center gap-1 h-8 px-3.5 rounded-full bg-[#1e1613] text-[#f6f1e8] text-xs font-semibold hover:bg-[#7a1c22] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {restaurant.is_open ? 'Add' : 'Closed'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
