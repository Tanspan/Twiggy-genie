import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Heart,
  MapPin,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  User,
} from 'lucide-react';
import type {
  Allergen,
  City,
  Cuisine,
  DietPreference,
  Dish,
  Restaurant,
  UserProfile,
} from '../types/dataset';
import {
  ALLERGENS,
  ALLERGEN_LABELS,
  CUISINES,
  calculateEtaMinutes,
  formatPriceBand,
  formatRupees,
  formatSpiceLabel,
  getDietaryConflicts,
  sanitizeDescription,
} from '../services/twiggyAdapter';
import { getDishImage, getRestaurantImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface RestaurantDirectoryProps {
  restaurants: Restaurant[];
  dishes: Dish[];
  dishesByRestaurant: Map<string, Dish[]>;
  restaurantMap: Map<string, Restaurant>;
  profile: UserProfile;
  savedIds: Set<string>;
  onToggleSaved: (restaurantId: string) => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onSelectRestaurant: (restaurant: Restaurant) => void;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
  onOpenProfileModal: () => void;
  onOpenIntentsDrawer: () => void;
  onOpenLocationPicker: () => void;
}

type DirectoryTab = 'restaurants' | 'combos' | 'fast' | 'bestsellers';
type SortOption = 'rating' | 'eta' | 'price';

export function RestaurantDirectory({
  restaurants,
  dishes,
  dishesByRestaurant,
  restaurantMap,
  profile,
  savedIds,
  onToggleSaved,
  onUpdateProfile,
  onSelectRestaurant,
  onAddToCart,
  onOpenProfileModal,
  onOpenIntentsDrawer,
  onOpenLocationPicker,
}: RestaurantDirectoryProps) {
  const [cuisineFilter, setCuisineFilter] = useState<'all' | Cuisine>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<number>(750);
  const [maxSpice, setMaxSpice] = useState<number>(5);
  const [sortBy, setSortBy] = useState<SortOption>('rating');
  const [viewTab, setViewTab] = useState<DirectoryTab>('restaurants');
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(12);

  // Reset pagination & cuisine filter when user switches city via top-left Location Picker
  useEffect(() => {
    setCuisineFilter('all');
    setVisibleCount(12);
  }, [profile.city]);

  const activeCity: City = profile.city;

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = restaurants
      .map((r) => {
        const menu = dishesByRestaurant.get(r.id) ?? [];
        const minPrep =
          menu.length > 0
            ? Math.min(...menu.map((d) => d.prep_minutes))
            : 20;
        const eta = calculateEtaMinutes(minPrep, r, profile.coordinates);
        const compatibleDishes = menu.filter((d) => {
          const conflict = getDietaryConflicts(d, profile.diet, profile.allergens);
          return (
            !conflict.dietConflict &&
            conflict.allergenConflicts.length === 0 &&
            d.price <= maxPrice &&
            d.spice_level <= maxSpice
          );
        });
        return { restaurant: r, eta, compatibleCount: compatibleDishes.length };
      })
      .filter(({ restaurant: r, compatibleCount }) => {
        if (r.city !== activeCity) return false;
        if (cuisineFilter !== 'all' && r.cuisine !== cuisineFilter) return false;
        if (openOnly && !r.is_open) return false;
        if (savedOnly && !savedIds.has(r.id)) return false;
        if (
          (profile.diet !== 'all' ||
            profile.allergens.length > 0 ||
            maxPrice < 750 ||
            maxSpice < 5) &&
          compatibleCount === 0
        ) {
          return false;
        }
        if (q) {
          const cleanDesc = sanitizeDescription(r.description).toLowerCase();
          const menuNames = (dishesByRestaurant.get(r.id) ?? [])
            .map((d) => d.name.toLowerCase())
            .join(' ');
          const match =
            r.name.toLowerCase().includes(q) ||
            r.id.toLowerCase().includes(q) ||
            r.cuisine.toLowerCase().includes(q) ||
            r.city.toLowerCase().includes(q) ||
            cleanDesc.includes(q) ||
            menuNames.includes(q);
          if (!match) return false;
        }
        return true;
      });

    list.sort((a, b) => {
      if (sortBy === 'eta') return a.eta - b.eta;
      if (sortBy === 'price') {
        return a.restaurant.price_band - b.restaurant.price_band || b.restaurant.rating - a.restaurant.rating;
      }
      return b.restaurant.rating - a.restaurant.rating;
    });

    return list;
  }, [
    restaurants,
    dishesByRestaurant,
    activeCity,
    cuisineFilter,
    openOnly,
    savedOnly,
    savedIds,
    searchQuery,
    profile.diet,
    profile.allergens,
    profile.coordinates,
    maxPrice,
    maxSpice,
    sortBy,
  ]);

  const filteredDishesForTab = useMemo(() => {
    if (viewTab === 'restaurants') return [];
    const q = searchQuery.trim().toLowerCase();
    const list = dishes
      .map((d) => {
        const r = restaurantMap.get(d.restaurant_id);
        if (!r) return null;
        return { dish: d, restaurant: r, eta: calculateEtaMinutes(d.prep_minutes, r, profile.coordinates) };
      })
      .filter((x): x is { dish: Dish; restaurant: Restaurant; eta: number } => {
        if (!x) return false;
        const { dish: d, restaurant: r } = x;
        if (!r.is_open) return false;
        if (r.city !== activeCity) return false;
        if (cuisineFilter !== 'all' && r.cuisine !== cuisineFilter) return false;
        if (savedOnly && !savedIds.has(r.id)) return false;
        if (d.price > maxPrice || d.spice_level > maxSpice) return false;
        const conflict = getDietaryConflicts(d, profile.diet, profile.allergens);
        if (conflict.dietConflict || conflict.allergenConflicts.length > 0) return false;
        if (viewTab === 'combos' && !d.name.toLowerCase().includes('(combo)')) return false;
        if (viewTab === 'fast' && x.eta > 32) return false;
        if (q) {
          const hit =
            d.name.toLowerCase().includes(q) ||
            d.id.toLowerCase().includes(q) ||
            r.name.toLowerCase().includes(q) ||
            r.cuisine.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });

    if (viewTab === 'fast') {
      list.sort((a, b) => a.eta - b.eta || b.dish.rating - a.dish.rating);
    } else if (sortBy === 'price') {
      list.sort((a, b) => a.dish.price - b.dish.price);
    } else {
      list.sort((a, b) => b.dish.rating - a.dish.rating || a.eta - b.eta);
    }

    return list;
  }, [
    viewTab,
    dishes,
    restaurantMap,
    activeCity,
    cuisineFilter,
    savedOnly,
    savedIds,
    searchQuery,
    profile.diet,
    profile.allergens,
    profile.coordinates,
    maxPrice,
    maxSpice,
    sortBy,
  ]);

  const toggleAllergen = (allergen: Allergen) => {
    const next = profile.allergens.includes(allergen)
      ? profile.allergens.filter((a) => a !== allergen)
      : [...profile.allergens, allergen];
    onUpdateProfile({ allergens: next });
  };

  const resetFilters = () => {
    setCuisineFilter('all');
    setSearchQuery('');
    setOpenOnly(false);
    setSavedOnly(false);
    setMaxPrice(750);
    setMaxSpice(5);
    setVisibleCount(12);
    onUpdateProfile({ diet: 'all', allergens: [] });
  };

  const totalMatches =
    viewTab === 'restaurants'
      ? filteredRestaurants.length
      : filteredDishesForTab.length;

  return (
    <section
      id="restaurants"
      className="bg-[#f6f1e8] text-[#1e1613] py-20 md:py-24 px-5 sm:px-8"
    >
      <div className="max-w-7xl mx-auto">
        {/* Header row with active city + profile/intents triggers */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#7a1c22] font-semibold mb-3">
              Exact Dataset Directory · {activeCity}
            </p>
            <h2 className="font-serif text-[clamp(2rem,3.8vw,3.25rem)] leading-[1.08] tracking-tight text-[#1e1613]">
              Explore restaurants &amp; live menus
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-full border border-[#1e1613]/20 bg-[#ede5d8]/70 text-sm font-medium text-[#1e1613] hover:border-[#7a1c22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="w-4 h-4 text-[#7a1c22]" />
              <span>
                {profile.name} · {profile.diet === 'all' ? 'All Diets' : profile.diet.toUpperCase()}
                {profile.allergens.length > 0 ? ` · -${profile.allergens.length}` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenIntentsDrawer}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-full border border-[#1e1613]/20 text-sm font-medium text-[#1e1613] hover:border-[#7a1c22] hover:text-[#7a1c22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Sample Intents (40)</span>
            </button>
          </div>
        </div>

        {/* Locked City Bar with Change Location button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1e1613]/12">
          <div className="flex items-center gap-2 text-sm text-[#1e1613] min-w-0">
            <MapPin className="w-4 h-4 text-[#7a1c22] shrink-0" />
            <span className="font-semibold shrink-0">{activeCity} Only</span>
            <span className="text-[#5d514b] truncate">· {profile.address}</span>
          </div>
          <button
            type="button"
            onClick={onOpenLocationPicker}
            className="h-9 px-4 rounded-full border border-[#7a1c22]/30 bg-[#7a1c22]/8 text-xs font-semibold text-[#7a1c22] hover:bg-[#7a1c22] hover:text-[#f6f1e8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Change Location
          </button>
        </div>

        {/* View tabs + Search + Filters toggle */}
        <div className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b lg:border-b-0 border-[#1e1613]/10 pb-2 lg:pb-0">
            {(
              [
                { id: 'restaurants', label: 'Restaurants' },
                { id: 'combos', label: 'Combo Deals' },
                { id: 'fast', label: 'Fast Delivery' },
                { id: 'bestsellers', label: 'Best Sellers' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setViewTab(tab.id);
                  setVisibleCount(12);
                }}
                className={`px-4 h-9 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  viewTab === tab.id
                    ? 'bg-[#7a1c22] text-[#f6f1e8]'
                    : 'text-[#5d514b] hover:text-[#1e1613]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5d514b]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(12);
                }}
                placeholder="Search dish, kitchen, or ID (e.g. R001)"
                className="w-full h-10 pl-10 pr-4 rounded-full bg-[#ede5d8]/75 border border-[#1e1613]/15 text-sm text-[#1e1613] placeholder:text-[#5d514b] focus:outline-none focus:border-[#7a1c22]"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort results"
              className="h-10 px-3.5 rounded-full bg-[#ede5d8]/75 border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22] cursor-pointer"
            >
              <option value="rating">Top Rated</option>
              <option value="eta">Fastest ETA</option>
              <option value="price">Price: Low to High</option>
            </select>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-full border text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                showFilters
                  ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                  : 'border-[#1e1613]/20 text-[#1e1613] hover:border-[#7a1c22]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Filters
            </button>
          </div>
        </div>

        {/* Cuisine quick strip */}
        <div className="mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => {
              setCuisineFilter('all');
              setVisibleCount(12);
            }}
            className={`px-3.5 h-8 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              cuisineFilter === 'all'
                ? 'border-[#1e1613] bg-[#ede5d8] text-[#1e1613]'
                : 'border-[#1e1613]/12 text-[#5d514b] hover:border-[#1e1613]/35'
            }`}
          >
            All Cuisines
          </button>
          {CUISINES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCuisineFilter(c);
                setVisibleCount(12);
              }}
              className={`px-3.5 h-8 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                cuisineFilter === c
                  ? 'border-[#7a1c22] bg-[#7a1c22]/10 text-[#7a1c22]'
                  : 'border-[#1e1613]/12 text-[#5d514b] hover:border-[#1e1613]/35'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Collapsible Dietary / Allergen / Budget filter panel */}
        {showFilters && (
          <div className="mt-5 p-5 sm:p-6 rounded-2xl bg-[#ede5d8]/70 border border-[#1e1613]/12 grid grid-cols-1 md:grid-cols-12 gap-6 animate-soft-reveal">
            <div className="md:col-span-4 space-y-2.5">
              <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b]">
                Dietary Preference
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'veg', label: 'Veg' },
                    { id: 'jain', label: 'Jain' },
                    { id: 'egg', label: 'Egg OK' },
                    { id: 'nonveg', label: 'Non-Veg' },
                  ] as Array<{ id: DietPreference; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateProfile({ diet: item.id })}
                    className={`px-3 h-8 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                      profile.diet === item.id
                        ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                        : 'border-[#1e1613]/20 text-[#1e1613] hover:border-[#7a1c22]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[#1e1613]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openOnly}
                    onChange={(e) => setOpenOnly(e.target.checked)}
                    className="accent-[#7a1c22] w-4 h-4"
                  />
                  Open kitchens only
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={savedOnly}
                    onChange={(e) => setSavedOnly(e.target.checked)}
                    className="accent-[#7a1c22] w-4 h-4"
                  />
                  Saved ({savedIds.size})
                </label>
              </div>
            </div>

            <div className="md:col-span-4 space-y-2.5">
              <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b]">
                Exclude Allergens
              </p>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((allergen) => {
                  const excluded = profile.allergens.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => toggleAllergen(allergen)}
                      className={`px-3 h-8 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                        excluded
                          ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
                          : 'border-[#1e1613]/20 text-[#1e1613] hover:border-[#7a1c22]'
                      }`}
                    >
                      {excluded ? `No ${ALLERGEN_LABELS[allergen]}` : ALLERGEN_LABELS[allergen]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-4 space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5 tabular-nums">
                  <span className="uppercase tracking-wider font-semibold text-[#5d514b]">
                    Max Dish Price
                  </span>
                  <span className="font-mono font-semibold text-[#1e1613]">
                    {maxPrice >= 750 ? 'Any' : formatRupees(maxPrice)}
                  </span>
                </div>
                <input
                  type="range"
                  min={120}
                  max={750}
                  step={30}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full accent-[#7a1c22]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5 tabular-nums">
                  <span className="uppercase tracking-wider font-semibold text-[#5d514b]">
                    Max Spice Level
                  </span>
                  <span className="font-mono font-semibold text-[#1e1613]">
                    {maxSpice}/5 ({formatSpiceLabel(maxSpice)})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={maxSpice}
                  onChange={(e) => setMaxSpice(Number(e.target.value))}
                  className="w-full accent-[#7a1c22]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Active results summary line */}
        <div className="mt-6 mb-6 flex items-center justify-between gap-4 text-xs text-[#5d514b] border-b border-[#1e1613]/10 pb-3">
          <span className="tabular-nums">
            Showing {Math.min(visibleCount, totalMatches)} of {totalMatches}{' '}
            {viewTab === 'restaurants' ? 'restaurants' : 'dishes'} in {activeCity}
          </span>
          {(cuisineFilter !== 'all' ||
            searchQuery ||
            openOnly ||
            savedOnly ||
            profile.diet !== 'all' ||
            profile.allergens.length > 0 ||
            maxPrice < 750 ||
            maxSpice < 5) && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-[#7a1c22] font-medium hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Grid: Restaurants */}
        {viewTab === 'restaurants' && (
          <>
            {filteredRestaurants.length === 0 ? (
              <div className="py-16 text-center space-y-3 border border-dashed border-[#1e1613]/20 rounded-2xl">
                <p className="font-serif text-2xl text-[#1e1613]">
                  No restaurants match those constraints
                </p>
                <p className="text-sm text-[#5d514b]">
                  Try relaxing allergen exclusions, increasing max price, or selecting another city.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 h-10 px-5 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-medium cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {filteredRestaurants
                  .slice(0, visibleCount)
                  .map(({ restaurant: r, eta, compatibleCount }) => {
                    const isSaved = savedIds.has(r.id);
                    const safeDesc = sanitizeDescription(r.description);
                    return (
                      <article
                        key={r.id}
                        className="group flex flex-col bg-[#fffdf9] border border-[#1e1613]/10 rounded-2xl overflow-hidden transition-transform duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(30,22,19,0.08)]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectRestaurant(r)}
                          className="relative aspect-[4/3] w-full overflow-hidden bg-[#1a1210] text-left cursor-pointer"
                        >
                          <FoodImage
                            src={getRestaurantImage(r.cuisine, r.id)}
                            alt={`${r.name} — ${r.cuisine} in ${r.city}`}
                            cuisine={r.cuisine}
                            className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                              r.is_open ? '' : 'grayscale opacity-70'
                            }`}
                          />
                          {!r.is_open && (
                            <div className="absolute inset-0 bg-[#0f0b0a]/55 flex items-end p-4">
                              <span className="text-xs font-medium tracking-wider uppercase text-[#f6f1e8]">
                                Closed · Ordering paused
                              </span>
                            </div>
                          )}
                        </button>

                        <div className="p-5 flex-1 flex flex-col">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[11px] uppercase tracking-[0.14em] text-[#5d514b] font-mono tabular-nums">
                              {r.id} · {r.city} · {r.cuisine}
                            </p>
                            <button
                              type="button"
                              onClick={() => onToggleSaved(r.id)}
                              className="p-1 -mt-1 -mr-1 text-[#5d514b] hover:text-[#7a1c22] transition-colors cursor-pointer"
                              aria-label={
                                isSaved
                                  ? `Remove ${r.name} from saved`
                                  : `Save ${r.name}`
                              }
                            >
                              <Heart
                                className={`w-4 h-4 ${
                                  isSaved ? 'fill-[#7a1c22] text-[#7a1c22]' : ''
                                }`}
                              />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectRestaurant(r)}
                            className="mt-1.5 text-left cursor-pointer"
                          >
                            <h3 className="font-serif text-xl font-medium text-[#1e1613] group-hover:text-[#7a1c22] transition-colors">
                              {r.name}
                            </h3>
                          </button>

                          <p className="mt-2 text-sm text-[#5d514b] line-clamp-2 flex-1">
                            {safeDesc}
                          </p>

                          <div className="mt-4 pt-3.5 border-t border-[#1e1613]/10 flex items-center justify-between text-xs text-[#1e1613] tabular-nums">
                            <span className="inline-flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Star className="w-3.5 h-3.5 fill-[#d97706] text-[#d97706]" />
                                {r.rating.toFixed(1)}
                              </span>
                              <span className="text-[#1e1613]/25">·</span>
                              <span className="inline-flex items-center gap-1 text-[#5d514b]">
                                <Clock className="w-3.5 h-3.5" />
                                {r.is_open ? `${eta}m+` : r.open_hours}
                              </span>
                              <span className="text-[#1e1613]/25">·</span>
                              <span className="font-mono text-[#5d514b]">
                                {formatPriceBand(r.price_band)}
                              </span>
                            </span>

                            <button
                              type="button"
                              onClick={() => onSelectRestaurant(r)}
                              className="font-semibold text-[#7a1c22] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Menu ({compatibleCount})
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}
          </>
        )}

        {/* Grid: Dishes (Combo Deals / Fast Delivery / Best Sellers) */}
        {viewTab !== 'restaurants' && (
          <>
            {filteredDishesForTab.length === 0 ? (
              <div className="py-16 text-center space-y-3 border border-dashed border-[#1e1613]/20 rounded-2xl">
                <p className="font-serif text-2xl text-[#1e1613]">
                  No matching dishes available right now
                </p>
                <p className="text-sm text-[#5d514b]">
                  Adjust your diet, allergen, or price filters to discover more open-kitchen plates.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 h-10 px-5 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-medium cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {filteredDishesForTab
                  .slice(0, visibleCount)
                  .map(({ dish: d, restaurant: r, eta }) => (
                    <article
                      key={d.id}
                      className="flex flex-col bg-[#fffdf9] border border-[#1e1613]/10 rounded-2xl overflow-hidden transition-transform duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(30,22,19,0.08)]"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-[#1a1210]">
                        <FoodImage
                          src={getDishImage(d.name, r.cuisine)}
                          alt={`${d.name} from ${r.name}`}
                          cuisine={r.cuisine}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="p-5 flex-1 flex flex-col">
                        <p className="text-[11px] uppercase tracking-[0.14em] text-[#5d514b] font-mono tabular-nums">
                          {d.id} · {r.name} · {r.city}
                        </p>
                        <h3 className="mt-1.5 font-serif text-xl font-medium text-[#1e1613]">
                          {d.name}
                        </h3>
                        <p className="mt-1.5 text-xs text-[#5d514b] tabular-nums flex-1">
                          {d.jain_friendly
                            ? 'Jain Friendly'
                            : d.veg_type === 'nonveg'
                              ? 'Non-Veg'
                              : d.veg_type}{' '}
                          · Spice {d.spice_level}/5 · {eta} min ETA · Rating{' '}
                          {d.rating.toFixed(1)}
                        </p>

                        <div className="mt-4 pt-3.5 border-t border-[#1e1613]/10 flex items-center justify-between gap-3">
                          <span className="font-mono text-lg font-semibold text-[#1e1613] tabular-nums">
                            {formatRupees(d.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddToCart(d, r)}
                            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#1e1613] text-[#f6f1e8] text-xs font-semibold hover:bg-[#7a1c22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
              </div>
            )}
          </>
        )}

        {/* Load more pagination */}
        {visibleCount < totalMatches && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + 12)}
              className="h-11 px-7 rounded-full border border-[#1e1613]/25 text-sm font-medium text-[#1e1613] hover:border-[#7a1c22] hover:text-[#7a1c22] transition-colors cursor-pointer"
            >
              Show more ({totalMatches - visibleCount} remaining)
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
