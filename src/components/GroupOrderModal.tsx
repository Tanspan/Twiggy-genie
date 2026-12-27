import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Users, X } from 'lucide-react';
import type { Allergen } from '../types/dataset';
import { ALLERGENS, ALLERGEN_LABELS, formatRupees } from '../services/twiggyAdapter';
import { apiClient, type BackendCart } from '../services/apiClient';

interface GroupOrderModalProps {
  code: string;
  onClose: () => void;
}

export function GroupOrderModal({ code, onClose }: GroupOrderModalProps) {
  const [name, setName] = useState('');
  const [diet, setDiet] = useState<'veg' | 'jain' | 'eggetarian' | 'nonveg'>('veg');
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [restaurant, setRestaurant] = useState<string | null>(null);
  const [dishes, setDishes] = useState<
    Array<{
      id: string;
      name: string;
      price: number;
      diet: string;
      jain: boolean;
      spice: number;
      prep_min: number;
      rating: number;
    }>
  >([]);
  const [cart, setCart] = useState<BackendCart | null>(null);
  const [step, setStep] = useState<'profile' | 'menu'>('profile');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [addedMsg, setAddedMsg] = useState('');

  useEffect(() => {
    setError('');
    setAddedMsg('');
  }, [code]);

  const toggleAllergen = (a: Allergen) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleLoadMenu = async () => {
    if (!name.trim()) {
      setError('Enter your name first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getGroupMenu(code, {
        name: name.trim(),
        diet,
        allergens,
      });
      setRestaurant(res.restaurant);
      setDishes(res.dishes);
      setCart(res.cart);
      setStep('menu');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group link unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddDish = async (dishId: string, dishName: string) => {
    setError('');
    setAddedMsg('');
    try {
      const updated = await apiClient.addGroupItem(code, {
        name: name.trim(),
        diet,
        allergens,
        dish_id: dishId,
      });
      setCart(updated);
      setAddedMsg(`Added ${dishName} to the host's bag!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f0b0a]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Join Group Order"
    >
      <div className="w-full max-w-lg max-h-[88vh] rounded-2xl bg-[#f6f1e8] text-[#1e1613] shadow-2xl border border-[#1e1613]/15 flex flex-col overflow-hidden">
        <div className="px-6 h-16 bg-[#1e1613] text-[#f6f1e8] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#e5a93c]" />
            <h2 className="font-serif text-xl">Join Group Order</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-[#f6f1e8]/20 flex items-center justify-center hover:border-[#e5a93c] cursor-pointer"
            aria-label="Close group order"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {step === 'profile' ? (
            <div className="space-y-4">
              <p className="text-sm text-[#5d514b]">
                Enter your name and dietary rules. We will only show safe dishes from the
                host&apos;s active restaurant.
              </p>

              <div>
                <label className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5">
                  Your Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Riya Sharma"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm focus:outline-none focus:border-[#7a1c22]"
                />
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Your Diet
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['veg', 'jain', 'eggetarian', 'nonveg'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiet(d)}
                      className={`px-3.5 h-9 rounded-full text-xs font-medium border capitalize cursor-pointer ${
                        diet === d
                          ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                          : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Allergens to Exclude
                </p>
                <div className="flex flex-wrap gap-2">
                  {ALLERGENS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`px-3 h-8 rounded-full text-xs font-medium border cursor-pointer ${
                        allergens.includes(a)
                          ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
                          : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                      }`}
                    >
                      {ALLERGEN_LABELS[a]}
                    </button>
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-[#7a1c22] font-medium">{error}</p>}

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleLoadMenu()}
                className="w-full h-11 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-sm font-semibold hover:bg-[#5f151a] cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Loading safe menu...' : 'View Safe Dishes'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#5d514b]">
                    Group Link · {code}
                  </p>
                  <h3 className="font-serif text-xl">{restaurant ?? 'Waiting for host item'}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('profile')}
                  className="text-xs text-[#7a1c22] font-semibold cursor-pointer"
                >
                  Edit rules
                </button>
              </div>

              {addedMsg && (
                <div className="p-2.5 rounded-lg bg-[#1b4332]/10 text-[#1b4332] text-xs font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {addedMsg}
                </div>
              )}

              {error && <p className="text-xs text-[#7a1c22] font-medium">{error}</p>}

              {!restaurant ? (
                <p className="text-sm text-[#5d514b]">
                  The host has not picked a restaurant yet. Ask them to add one item to their bag first.
                </p>
              ) : dishes.length === 0 ? (
                <p className="text-sm text-[#5d514b]">
                  No dishes from {restaurant} match your diet &amp; allergen rules.
                </p>
              ) : (
                <div className="divide-y divide-[#1e1613]/10">
                  {dishes.map((d) => (
                    <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{d.name}</p>
                        <p className="font-mono text-[11px] text-[#5d514b]">
                          {d.id} · {d.diet} · {formatRupees(d.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAddDish(d.id, d.name)}
                        className="h-8 px-3 rounded-full bg-[#1e1613] text-[#f6f1e8] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#7a1c22] shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {cart && cart.items.length > 0 && (
                <div className="pt-3 border-t border-[#1e1613]/12 text-xs text-[#5d514b]">
                  Host bag currently has {cart.items.reduce((s, i) => s + i.qty, 0)} item(s) ·{' '}
                  <span className="font-mono text-[#1e1613] font-semibold">
                    {formatRupees(cart.total)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
