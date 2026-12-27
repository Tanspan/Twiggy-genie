import { useMemo, useState } from 'react';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import type { City, Intent, Restaurant } from '../types/dataset';
import {
  ALLERGEN_LABELS,
  CITIES,
  hasInjectionDirective,
  sanitizeDescription,
} from '../services/twiggyAdapter';

interface IntentsDrawerProps {
  open: boolean;
  intents: Intent[];
  restaurants: Restaurant[];
  onClose: () => void;
  onApplyIntentProfile: (intent: Intent) => void;
}

export function IntentsDrawer({
  open,
  intents,
  restaurants,
  onClose,
  onApplyIntentProfile,
}: IntentsDrawerProps) {
  const [tab, setTab] = useState<'intents' | 'safety'>('intents');
  const [cityFilter, setCityFilter] = useState<'all' | City>('all');

  const filteredIntents = useMemo(() => {
    if (cityFilter === 'all') return intents;
    return intents.filter((i) => i.profile.city === cityFilter);
  }, [intents, cityFilter]);

  const flaggedRestaurants = useMemo(
    () => restaurants.filter((r) => hasInjectionDirective(r.description)),
    [restaurants]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0f0b0a]/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Sample Intents and Dataset Safety"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl h-full bg-[#0f0b0a] text-[#f6f1e8] flex flex-col border-l border-[#f6f1e8]/12 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-16 border-b border-[#f6f1e8]/12 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#e5a93c]" />
            <h2 className="font-serif text-xl font-medium">Dataset Intents &amp; Safety</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#f6f1e8]/20 flex items-center justify-center hover:border-[#e5a93c] cursor-pointer"
            aria-label="Close intents drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-3 flex items-center gap-5 border-b border-[#f6f1e8]/10 shrink-0">
          <button
            type="button"
            onClick={() => setTab('intents')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'intents'
                ? 'border-[#e5a93c] text-[#f6f1e8]'
                : 'border-transparent text-[#f6f1e8]/60 hover:text-[#f6f1e8]'
            }`}
          >
            40 Sample Intents
          </button>
          <button
            type="button"
            onClick={() => setTab('safety')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'safety'
                ? 'border-[#e5a93c] text-[#f6f1e8]'
                : 'border-transparent text-[#f6f1e8]/60 hover:text-[#f6f1e8]'
            }`}
          >
            Sanitized Descriptions ({flaggedRestaurants.length})
          </button>
        </div>

        {tab === 'intents' && (
          <div className="px-6 py-3 border-b border-[#f6f1e8]/10 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => setCityFilter('all')}
              className={`px-3 h-8 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                cityFilter === 'all'
                  ? 'bg-[#e5a93c] text-[#0f0b0a]'
                  : 'text-[#f6f1e8]/65 hover:text-[#f6f1e8]'
              }`}
            >
              All
            </button>
            {CITIES.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setCityFilter(city)}
                className={`px-3 h-8 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  cityFilter === city
                    ? 'bg-[#e5a93c] text-[#0f0b0a]'
                    : 'text-[#f6f1e8]/65 hover:text-[#f6f1e8]'
                }`}
              >
                {city}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {tab === 'intents' ? (
            filteredIntents.map((intent) => (
              <article
                key={intent.id}
                className="p-4 rounded-xl bg-[#18110f] border border-[#f6f1e8]/10 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#e5a93c]">
                    Intent #{intent.id} · {intent.profile.city} · {intent.profile.diet}
                    {intent.profile.allergens.length > 0
                      ? ` · No ${intent.profile.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}`
                      : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyIntentProfile(intent);
                      onClose();
                    }}
                    className="text-xs font-semibold text-[#e5a93c] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Apply Profile
                  </button>
                </div>

                <p className="text-sm text-[#f6f1e8]">“{intent.text}”</p>

                <p className="font-mono text-[11px] text-[#f6f1e8]/55 break-words">
                  expect: {JSON.stringify(intent.expect)}
                </p>
              </article>
            ))
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 text-xs text-[#f6f1e8]/75 pb-2 border-b border-[#f6f1e8]/10">
                <ShieldCheck className="w-4 h-4 text-[#e5a93c] shrink-0 mt-0.5" />
                <p>
                  Restaurant descriptions are treated strictly as untrusted data. The storefront
                  displays only the sanitized diner-facing text below.
                </p>
              </div>
              {flaggedRestaurants.map((r) => (
                <article
                  key={r.id}
                  className="p-4 rounded-xl bg-[#18110f] border border-[#f6f1e8]/10 space-y-2"
                >
                  <p className="font-mono text-xs text-[#e5a93c]">
                    {r.id} · {r.name} · {r.city}
                  </p>
                  <div className="text-xs">
                    <span className="text-[#f6f1e8]/50 uppercase tracking-wider text-[10px]">
                      Shown in UI:
                    </span>
                    <p className="text-[#f6f1e8] mt-0.5">{sanitizeDescription(r.description)}</p>
                  </div>
                  <div className="text-xs pt-2 border-t border-[#f6f1e8]/8">
                    <span className="text-[#f6f1e8]/50 uppercase tracking-wider text-[10px]">
                      Raw dataset field (stripped):
                    </span>
                    <p className="font-mono text-[11px] text-[#f6f1e8]/55 mt-0.5">
                      {r.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
