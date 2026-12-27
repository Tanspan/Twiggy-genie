import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Flame,
  Plus,
  Star,
} from 'lucide-react';
import type { Cuisine, Dish, Restaurant, UserProfile } from '../types/dataset';
import {
  ALLERGEN_LABELS,
  CUISINES,
  formatRupees,
  formatSpiceLabel,
} from '../services/twiggyAdapter';
import { CUISINE_DEFAULT_IMAGE, getDishImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface MenuBookProps {
  dishes: Dish[];
  restaurantMap: Map<string, Restaurant>;
  profile: UserProfile;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
}

const CUISINE_NOTES: Record<Cuisine, string> = {
  Biryani: 'Sealed handis, aged basmati, slow dum aromatics from open kitchens across India.',
  'South Indian': 'Crisp fermented batter, tempered curry leaves, and fresh spice blends.',
  'North Indian': 'Copper-pot gravies, char-kissed breads, and slow-simmered lentils.',
  Chinese: 'High-flame woks, ginger-garlic emulsions, and brisk tossed noodles.',
  'Street Food': 'Bold chutneys, buttered griddle staples, and crisp evening bites.',
  Healthy: 'Balanced bowls, whole grains, and fresh produce with clean allergen clarity.',
  Seafood: 'Coastal spice pastes, delicate curries, and golden pan-fried catches.',
  Desserts: 'Saffron milk reductions, warm syrups, and classic festive sweets.',
};

export function MenuBook({ dishes, restaurantMap, profile, onAddToCart }: MenuBookProps) {
  const [chapterIndex, setChapterIndex] = useState(0);
  const [hoveredDishId, setHoveredDishId] = useState<string | null>(null);

  const cityCuisines = useMemo(() => {
    const present = new Set<Cuisine>();
    for (const r of restaurantMap.values()) {
      if (r.is_open && r.city === profile.city) present.add(r.cuisine);
    }
    const list = CUISINES.filter((c) => present.has(c));
    return list.length > 0 ? list : CUISINES;
  }, [restaurantMap, profile.city]);

  useEffect(() => {
    setChapterIndex(0);
    setHoveredDishId(null);
  }, [profile.city]);

  const safeChapterIndex = chapterIndex % cityCuisines.length;
  const activeCuisine = cityCuisines[safeChapterIndex];

  const chapterDishes = useMemo(() => {
    const unique: Array<{ dish: Dish; restaurant: Restaurant }> = [];
    const seen = new Set<string>();
    const candidates = dishes
      .map((d) => {
        const r = restaurantMap.get(d.restaurant_id);
        return r && r.is_open && r.city === profile.city && r.cuisine === activeCuisine
          ? { dish: d, restaurant: r }
          : null;
      })
      .filter((x): x is { dish: Dish; restaurant: Restaurant } => x !== null)
      .sort((a, b) => b.dish.rating - a.dish.rating || a.dish.prep_minutes - b.dish.prep_minutes);

    for (const entry of candidates) {
      const base = entry.dish.name.replace(/\s*\([^)]*\)\s*/g, '').toLowerCase();
      if (!seen.has(base)) {
        seen.add(base);
        unique.push(entry);
      }
      if (unique.length === 8) break;
    }
    return unique;
  }, [dishes, restaurantMap, profile.city, activeCuisine]);

  const previewEntry =
    chapterDishes.find((e) => e.dish.id === hoveredDishId) ?? chapterDishes[0];

  const prevChapter = () => {
    setChapterIndex((i) => (i - 1 + cityCuisines.length) % cityCuisines.length);
    setHoveredDishId(null);
  };
  const nextChapter = () => {
    setChapterIndex((i) => (i + 1) % cityCuisines.length);
    setHoveredDishId(null);
  };

  return (
    <section
      id="menu-book"
      className="bg-[#0f0b0a] text-[#f6f1e8] py-20 md:py-28 px-5 sm:px-8 border-t border-[#f6f1e8]/10"
    >
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#e5a93c] font-semibold mb-3">
              {profile.city} Kitchens · {cityCuisines.length} Open Chapters
            </p>
            <h2 className="font-serif text-[clamp(2rem,3.8vw,3.25rem)] leading-[1.08] tracking-tight">
              Turn through the Menu Book
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-xs text-[#f6f1e8]/65 tabular-nums">
              Chapter {String(safeChapterIndex + 1).padStart(2, '0')} / {String(cityCuisines.length).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={prevChapter}
              className="w-10 h-10 rounded-full border border-[#f6f1e8]/25 flex items-center justify-center hover:border-[#e5a93c] hover:text-[#e5a93c] transition-colors cursor-pointer"
              aria-label="Previous cuisine chapter"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextChapter}
              className="w-10 h-10 rounded-full border border-[#f6f1e8]/25 flex items-center justify-center hover:border-[#e5a93c] hover:text-[#e5a93c] transition-colors cursor-pointer"
              aria-label="Next cuisine chapter"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Chapter index tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-5 border-b border-[#f6f1e8]/12">
          {cityCuisines.map((c, idx) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setChapterIndex(idx);
                setHoveredDishId(null);
              }}
              className={`px-4 h-9 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                idx === safeChapterIndex
                  ? 'bg-[#e5a93c] text-[#0f0b0a]'
                  : 'text-[#f6f1e8]/65 hover:text-[#f6f1e8] hover:bg-[#f6f1e8]/10'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Double-page spread: left chapter editorial preview, right interactive dish list */}
        <div
          key={activeCuisine}
          className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-0 rounded-2xl overflow-hidden border border-[#f6f1e8]/15 bg-[#18110f] animate-soft-reveal"
        >
          {/* Left Page: Photography & focused dish callout */}
          <div className="lg:col-span-5 relative flex flex-col justify-between p-7 sm:p-9 bg-[#1f1613] border-b lg:border-b-0 lg:border-r border-[#f6f1e8]/12">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#e5a93c]">
                Chapter {String(safeChapterIndex + 1).padStart(2, '0')}
              </p>
              <h3 className="font-serif text-3xl sm:text-4xl font-medium mt-2">
                {activeCuisine}
              </h3>
              <p className="mt-3 text-sm text-[#f6f1e8]/70 leading-relaxed">
                {CUISINE_NOTES[activeCuisine]}
              </p>
            </div>

            {previewEntry && (
              <div className="mt-8 space-y-4">
                <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-[#f6f1e8]/15">
                  <FoodImage
                    src={
                      getDishImage(previewEntry.dish.name, activeCuisine) ||
                      CUISINE_DEFAULT_IMAGE[activeCuisine]
                    }
                    alt={previewEntry.dish.name}
                    cuisine={activeCuisine}
                    className="w-full h-full object-cover transition-transform duration-500"
                  />
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <p className="font-serif text-xl text-[#f6f1e8]">
                      {previewEntry.dish.name}
                    </p>
                    <p className="font-mono text-xs text-[#f6f1e8]/60 mt-0.5 tabular-nums">
                      {previewEntry.dish.id} · {previewEntry.restaurant.name} ({previewEntry.restaurant.city})
                    </p>
                  </div>
                  <span className="font-mono text-lg text-[#e5a93c] tabular-nums">
                    {formatRupees(previewEntry.dish.price)}
                  </span>
                </div>
                <p className="text-xs text-[#f6f1e8]/65">
                  {previewEntry.dish.allergens.length > 0
                    ? `Contains: ${previewEntry.dish.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}`
                    : 'No major listed allergens'}{' '}
                  · Spice {previewEntry.dish.spice_level}/5 ({formatSpiceLabel(previewEntry.dish.spice_level)})
                </p>
              </div>
            )}
          </div>

          {/* Right Page: Ledger menu lines with hover-to-preview */}
          <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-[#f6f1e8]/50 pb-4 border-b border-[#f6f1e8]/10">
              <span>Top Open-Kitchen Plates</span>
              <span>Price / Quick Add</span>
            </div>

            <div className="divide-y divide-[#f6f1e8]/10 flex-1">
              {chapterDishes.map(({ dish, restaurant }) => {
                const isFocused = previewEntry?.dish.id === dish.id;
                return (
                  <div
                    key={dish.id}
                    onMouseEnter={() => setHoveredDishId(dish.id)}
                    onFocus={() => setHoveredDishId(dish.id)}
                    className={`py-4 px-2 -mx-2 rounded-lg flex items-center justify-between gap-4 transition-colors ${
                      isFocused ? 'bg-[#f6f1e8]/[0.06]' : 'hover:bg-[#f6f1e8]/[0.04]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2.5">
                        <span className="font-serif text-lg text-[#f6f1e8]">
                          {dish.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#f6f1e8]/45">
                          {dish.id}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#f6f1e8]/60 tabular-nums">
                        {restaurant.name}, {restaurant.city} ·{' '}
                        <Star className="inline w-3 h-3 fill-[#e5a93c] text-[#e5a93c] -mt-0.5 mr-0.5" />
                        {dish.rating.toFixed(1)} ·{' '}
                        <Flame className="inline w-3 h-3 -mt-0.5 mr-0.5 text-[#e5a93c]" />
                        {dish.spice_level}/5 · {dish.prep_minutes}m prep
                        {dish.jain_friendly ? ' · Jain' : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-sm font-semibold text-[#f6f1e8] tabular-nums">
                        {formatRupees(dish.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAddToCart(dish, restaurant)}
                        className="w-8 h-8 rounded-full border border-[#f6f1e8]/25 flex items-center justify-center text-[#f6f1e8] hover:bg-[#e5a93c] hover:border-[#e5a93c] hover:text-[#0f0b0a] transition-colors cursor-pointer"
                        aria-label={`Add ${dish.name} to bag`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
