import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Flame,
  Plus,
  Star,
  Store,
} from 'lucide-react';
import type { Cuisine, Dish, Restaurant, UserProfile } from '../types/dataset';
import {
  ALLERGEN_LABELS,
  calculateEtaMinutes,
  formatRupees,
  formatSpiceLabel,
} from '../services/twiggyAdapter';
import { getDishImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface CuisineTheme {
  eyebrow: string;
  note: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
}

const CUISINE_THEMES: Record<Cuisine, CuisineTheme> = {
  Biryani: {
    eyebrow: 'Signature Handi',
    note: 'Layered aromatic basmati sealed with saffron, whole cardamom, and caramelized shallots.',
    bgFrom: '#2b100b',
    bgTo: '#0f0b0a',
    accent: '#e5a93c',
  },
  'South Indian': {
    eyebrow: 'Griddle Classic',
    note: 'Crisp fermented batter over a banana leaf, paired with fresh sambar and tempered chutney.',
    bgFrom: '#0f261b',
    bgTo: '#0b0e0c',
    accent: '#d9a441',
  },
  Chinese: {
    eyebrow: 'High-Flame Wok',
    note: 'Smoke-kissed noodles and crisp starters tossed briskly with charred scallion and garlic oil.',
    bgFrom: '#2e0d12',
    bgTo: '#0f0b0a',
    accent: '#f0a650',
  },
  Healthy: {
    eyebrow: 'Light & Fresh',
    note: 'Balanced wholesome bowls with cool greens, toasted grains, and bright natural flavor.',
    bgFrom: '#0d252a',
    bgTo: '#0a0f10',
    accent: '#6cc3b4',
  },
  Desserts: {
    eyebrow: 'Chilled Saffron',
    note: 'Rich milk reductions, warm festive sweets, crushed pistachio, and fragrant cardamom.',
    bgFrom: '#2d121f',
    bgTo: '#0f0b0a',
    accent: '#f2b880',
  },
  'North Indian': {
    eyebrow: 'Charred Copper',
    note: 'Roasted coriander masala, seared cottage cheese or slow-simmered gravies, finished warm.',
    bgFrom: '#2c160a',
    bgTo: '#0f0b0a',
    accent: '#e89b44',
  },
  'Street Food': {
    eyebrow: 'Bold Street Bite',
    note: 'Bright chutneys, buttered griddle favorites, and crisp evening crunch served hot.',
    bgFrom: '#2a180a',
    bgTo: '#0f0b0a',
    accent: '#f0a650',
  },
  Seafood: {
    eyebrow: 'Coastal Kitchen',
    note: 'Fragrant coastal spice pastes, delicate curries, and golden seared catches.',
    bgFrom: '#0c222d',
    bgTo: '#0a0d0f',
    accent: '#6cc3b4',
  },
};

const PREFERRED_HERO_BASES = [
  'hyderabadi chicken biryani',
  'masala dosa',
  'veg hakka noodles',
  'quinoa salad',
  'rasmalai',
  'kadai paneer',
];

interface HeroCinematicWorldProps {
  dishes: Dish[];
  restaurantMap: Map<string, Restaurant>;
  profile: UserProfile;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
  onInspectRestaurant: (restaurant: Restaurant) => void;
}

export function HeroCinematicWorld({
  dishes,
  restaurantMap,
  profile,
  onAddToCart,
  onInspectRestaurant,
}: HeroCinematicWorldProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [profile.city]);

  const slides = useMemo(() => {
    const cityOpenDishes = dishes
      .map((dish) => {
        const restaurant = restaurantMap.get(dish.restaurant_id);
        return restaurant && restaurant.is_open && restaurant.city === profile.city
          ? { dish, restaurant }
          : null;
      })
      .filter((x): x is { dish: Dish; restaurant: Restaurant } => x !== null)
      .sort((a, b) => b.dish.rating - a.dish.rating);

    const chosen: Array<{
      cfg: CuisineTheme & { eyebrow: string; image: string };
      dish: Dish;
      restaurant: Restaurant;
    }> = [];
    const seenBase = new Set<string>();
    const seenCuisine = new Set<Cuisine>();

    const addEntry = (entry: { dish: Dish; restaurant: Restaurant }) => {
      const base = entry.dish.name.replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
      if (seenBase.has(base)) return false;
      seenBase.add(base);
      seenCuisine.add(entry.restaurant.cuisine);
      const theme = CUISINE_THEMES[entry.restaurant.cuisine];
      chosen.push({
        cfg: {
          ...theme,
          eyebrow: `${theme.eyebrow} · ${entry.restaurant.city}`,
          image: getDishImage(entry.dish.name, entry.restaurant.cuisine),
        },
        dish: entry.dish,
        restaurant: entry.restaurant,
      });
      return true;
    };

    // Pass 1: preferred signature dish names available in active city
    for (const pref of PREFERRED_HERO_BASES) {
      const match = cityOpenDishes.find(
        (e) => e.dish.name.replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase() === pref
      );
      if (match) addEntry(match);
      if (chosen.length === 6) return chosen;
    }

    // Pass 2: one top dish per remaining open cuisine in active city
    for (const entry of cityOpenDishes) {
      if (!seenCuisine.has(entry.restaurant.cuisine)) {
        addEntry(entry);
      }
      if (chosen.length === 6) return chosen;
    }

    // Pass 3: fill remaining slots up to 6 with distinct top dishes from active city
    for (const entry of cityOpenDishes) {
      addEntry(entry);
      if (chosen.length === 6) return chosen;
    }

    return chosen;
  }, [dishes, restaurantMap, profile.city]);

  if (slides.length === 0) return null;

  const safeIndex = activeIndex % slides.length;
  const active = slides[safeIndex];
  const { cfg, dish, restaurant } = active;
  const eta = calculateEtaMinutes(dish.prep_minutes, restaurant, profile.coordinates);

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  return (
    <section
      id="discover"
      className="relative min-h-[100svh] flex flex-col justify-between pt-24 pb-10 px-5 sm:px-8 overflow-hidden transition-[background] duration-700"
      style={{
        background: `radial-gradient(circle at 68% 46%, ${cfg.bgFrom} 0%, ${cfg.bgTo} 68%)`,
      }}
    >
      <div className="max-w-7xl mx-auto w-full flex-1 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center my-auto py-6">
        {/* Left editorial column */}
        <div key={dish.id} className="lg:col-span-6 space-y-6 animate-soft-reveal z-10">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs uppercase tracking-[0.18em] text-[#f6f1e8]/70">
            <span style={{ color: cfg.accent }}>{cfg.eyebrow}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {dish.id} / {restaurant.id}
            </span>
          </div>

          <h1 className="font-serif text-[clamp(2.6rem,5.2vw,4.75rem)] leading-[1.02] tracking-tight text-[#f6f1e8] font-medium">
            {dish.name}
          </h1>

          <p className="text-base sm:text-lg text-[#f6f1e8]/75 max-w-xl leading-relaxed">
            {cfg.note} Served fresh from{' '}
            <span className="text-[#f6f1e8] font-medium">{restaurant.name}</span> in{' '}
            {restaurant.city}.
          </p>

          {/* Quiet inline metadata — zero pill spam */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#f6f1e8]/80 border-y border-[#f6f1e8]/12 py-3.5 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 fill-[#e5a93c] text-[#e5a93c]" />
              {dish.rating.toFixed(1)}
            </span>
            <span aria-hidden="true" className="text-[#f6f1e8]/30">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#f6f1e8]/60" />
              {eta} min ETA ({dish.prep_minutes}m prep)
            </span>
            <span aria-hidden="true" className="text-[#f6f1e8]/30">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#f6f1e8]/60" />
              Spice {dish.spice_level}/5 ({formatSpiceLabel(dish.spice_level)})
            </span>
            <span aria-hidden="true" className="text-[#f6f1e8]/30">·</span>
            <span className="capitalize">
              {dish.jain_friendly ? 'Jain Friendly' : dish.veg_type === 'nonveg' ? 'Non-Veg' : dish.veg_type}
            </span>
          </div>

          {dish.allergens.length > 0 ? (
            <p className="text-xs text-[#f6f1e8]/60 tracking-wide">
              Contains:{' '}
              <span className="text-[#f6f1e8]/85">
                {dish.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}
              </span>
            </p>
          ) : (
            <p className="text-xs text-[#f6f1e8]/60 tracking-wide">
              No major listed allergens
            </p>
          )}

          {/* Primary price + actions */}
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <div className="font-mono text-3xl sm:text-4xl font-semibold text-[#f6f1e8] tabular-nums pr-2">
              {formatRupees(dish.price)}
            </div>

            <button
              type="button"
              onClick={() => onAddToCart(dish, restaurant)}
              className="inline-flex items-center gap-2 h-12 px-6 rounded-full bg-[#e5a93c] text-[#0f0b0a] font-semibold text-sm hover:bg-[#f0ba55] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add to Bag
            </button>

            <button
              type="button"
              onClick={() => onInspectRestaurant(restaurant)}
              className="inline-flex items-center gap-2 h-12 px-5 rounded-full border border-[#f6f1e8]/25 text-[#f6f1e8] text-sm font-medium hover:border-[#e5a93c] hover:text-[#e5a93c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Store className="w-4 h-4" />
              View {restaurant.id} Menu
            </button>
          </div>
        </div>

        {/* Right dramatic plate spotlight */}
        <div className="lg:col-span-6 flex items-center justify-center relative">
          <div className="relative w-full max-w-[460px] aspect-square">
            <div
              className="absolute inset-0 rounded-full opacity-35 blur-3xl transition-colors duration-700"
              style={{ backgroundColor: cfg.accent }}
              aria-hidden="true"
            />
            <div
              key={cfg.image}
              className="relative w-full h-full rounded-full overflow-hidden border border-[#f6f1e8]/15 shadow-[0_32px_90px_rgba(0,0,0,0.65)] animate-soft-reveal"
            >
              <FoodImage
                src={cfg.image}
                alt={`${dish.name} from ${restaurant.name}`}
                cuisine={restaurant.cuisine}
                loading="eager"
                className="w-full h-full object-cover scale-[1.03] hover:scale-[1.06] transition-transform duration-700"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom world switcher strip */}
      <div className="max-w-7xl mx-auto w-full pt-5 border-t border-[#f6f1e8]/12 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
          {slides.map((slide, idx) => {
            const isSelected = idx === safeIndex;
            const shortName = slide.dish.name
              .replace('Hyderabadi Chicken ', '')
              .replace('Veg Hakka ', '');
            return (
              <button
                key={slide.dish.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                title={slide.dish.name}
                className={`group flex items-center gap-2 pr-3 pl-1 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  isSelected
                    ? 'border-[#e5a93c] bg-[#f6f1e8]/10 text-[#f6f1e8]'
                    : 'border-transparent hover:border-[#f6f1e8]/20 text-[#f6f1e8]/65 hover:text-[#f6f1e8]'
                }`}
                aria-label={`Preview ${slide.dish.name}`}
              >
                <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 border border-[#f6f1e8]/20">
                  <FoodImage
                    src={slide.cfg.image}
                    alt={slide.dish.name}
                    cuisine={slide.restaurant.cuisine}
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="text-xs font-medium">{shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 shrink-0 self-end sm:self-auto">
          <span className="font-mono text-xs tracking-wider text-[#f6f1e8]/70 tabular-nums">
            {String(safeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              className="w-10 h-10 rounded-full border border-[#f6f1e8]/25 flex items-center justify-center text-[#f6f1e8] hover:border-[#e5a93c] hover:text-[#e5a93c] transition-colors cursor-pointer"
              aria-label="Previous featured dish"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="w-10 h-10 rounded-full border border-[#f6f1e8]/25 flex items-center justify-center text-[#f6f1e8] hover:border-[#e5a93c] hover:text-[#e5a93c] transition-colors cursor-pointer"
              aria-label="Next featured dish"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
