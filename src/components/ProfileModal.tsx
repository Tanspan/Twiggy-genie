import { useEffect, useState } from 'react';
import { BookmarkPlus, Clock, MapPin, Trash2, User, X } from 'lucide-react';
import type {
  Allergen,
  City,
  DietPreference,
  UserProfile,
} from '../types/dataset';
import {
  ALLERGENS,
  ALLERGEN_LABELS,
  CITIES,
  CITY_LANDMARKS,
  formatRupees,
} from '../services/twiggyAdapter';
import {
  apiClient,
  type BackendOrder,
  type SavedAddress,
} from '../services/apiClient';

interface ProfileModalProps {
  open: boolean;
  profile: UserProfile;
  onClose: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onTrackOrder?: (order: BackendOrder) => void;
  onSignOut?: () => void;
}

export function ProfileModal({
  open,
  profile,
  onClose,
  onUpdateProfile,
  onTrackOrder,
  onSignOut,
}: ProfileModalProps) {
  const [tab, setTab] = useState<'profile' | 'addresses' | 'history'>('profile');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [history, setHistory] = useState<BackendOrder[]>([]);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [budgetInput, setBudgetInput] = useState(
    profile.budget ? String(profile.budget) : ''
  );
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBudgetInput(profile.budget ? String(profile.budget) : '');
    setStatusMsg('');
    if (tab === 'addresses') {
      void apiClient
        .getAddresses()
        .then(setSavedAddresses)
        .catch(() => setSavedAddresses([]));
    } else if (tab === 'history') {
      void apiClient
        .getHistory()
        .then(setHistory)
        .catch(() => setHistory([]));
    }
  }, [open, tab, profile.budget]);

  if (!open) return null;

  const toggleAllergen = (a: Allergen) => {
    const next = profile.allergens.includes(a)
      ? profile.allergens.filter((item) => item !== a)
      : [...profile.allergens, a];
    onUpdateProfile({ allergens: next });
  };

  const handleSavePreferences = async () => {
    setSaving(true);
    setStatusMsg('');
    const budgetNum = budgetInput.trim() ? Number(budgetInput) : null;
    try {
      await apiClient.updateProfile({
        name: profile.name,
        city: profile.city,
        diet: profile.diet,
        allergens: profile.allergens,
        budget: Number.isFinite(budgetNum) && (budgetNum ?? 0) > 0 ? Math.round(budgetNum!) : null,
        address: profile.address,
        lat: profile.coordinates.lat,
        lon: profile.coordinates.lng,
      });
      onUpdateProfile({
        budget: Number.isFinite(budgetNum) && (budgetNum ?? 0) > 0 ? Math.round(budgetNum!) : undefined,
      });
      setStatusMsg('Saved to your Twiggy profile.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleBookmarkAddress = async () => {
    try {
      await apiClient.bookmarkCurrentAddress(addrLabel.trim() || 'Home');
      const list = await apiClient.getAddresses();
      setSavedAddresses(list);
      setStatusMsg('Address saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not save address.');
    }
  };

  const handleSetPrimary = async (addr: SavedAddress) => {
    await apiClient.setPrimaryAddress(addr.id).catch(() => {});
    onUpdateProfile({
      city: addr.city,
      address: addr.address,
      coordinates: { lat: addr.lat, lng: addr.lon },
    });
    const list = await apiClient.getAddresses().catch(() => []);
    setSavedAddresses(list);
  };

  const handleDeleteAddress = async (id: number) => {
    await apiClient.deleteAddress(id).catch(() => {});
    const list = await apiClient.getAddresses().catch(() => []);
    setSavedAddresses(list);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f0b0a]/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account and dietary profile"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#f6f1e8] text-[#1e1613] shadow-2xl overflow-hidden border border-[#1e1613]/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-16 border-b border-[#1e1613]/12 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-[#7a1c22]" />
            <h2 className="font-serif text-xl font-medium">
              {profile.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#1e1613]/15 flex items-center justify-center hover:border-[#7a1c22] cursor-pointer"
            aria-label="Close profile dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4 flex gap-4 border-b border-[#1e1613]/10">
          {([
            { id: 'profile', label: 'Dietary Profile' },
            { id: 'addresses', label: 'Saved Addresses' },
            { id: 'history', label: 'Order History' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#7a1c22] text-[#1e1613]'
                  : 'border-transparent text-[#5d514b] hover:text-[#1e1613]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto space-y-5">
          {tab === 'profile' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="profile-city"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Active City
                  </label>
                  <select
                    id="profile-city"
                    value={profile.city}
                    onChange={(e) => {
                      const city = e.target.value as City;
                      const lm = CITY_LANDMARKS[city][0];
                      onUpdateProfile({
                        city,
                        address: lm.address,
                        coordinates: lm.coords,
                      });
                    }}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  >
                    {CITIES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="profile-budget"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Default Budget (₹)
                  </label>
                  <input
                    id="profile-budget"
                    type="number"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    placeholder="e.g. 500"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-address"
                  className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                >
                  Delivery Address
                </label>
                <input
                  id="profile-address"
                  type="text"
                  value={profile.address}
                  onChange={(e) => onUpdateProfile({ address: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                />
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Diet Constraint (Enforced on Server)
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'veg', label: 'Vegetarian' },
                      { id: 'jain', label: 'Jain' },
                      { id: 'egg', label: 'Egg OK' },
                      { id: 'nonveg', label: 'Non-Veg' },
                    ] as Array<{ id: DietPreference; label: string }>
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onUpdateProfile({ diet: d.id })}
                      className={`px-3.5 h-9 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                        profile.diet === d.id
                          ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                          : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Allergens to Exclude (Enforced on Server)
                </p>
                <div className="flex flex-wrap gap-2">
                  {ALLERGENS.map((allergen) => {
                    const active = profile.allergens.includes(allergen);
                    return (
                      <button
                        key={allergen}
                        type="button"
                        onClick={() => toggleAllergen(allergen)}
                        className={`px-3.5 h-9 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
                            : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                        }`}
                      >
                        {ALLERGEN_LABELS[allergen]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {statusMsg && (
                <p className="text-xs font-medium text-[#1b4332]">{statusMsg}</p>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePreferences()}
                className="w-full h-11 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-semibold hover:bg-[#7a1c22] transition-colors cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Preferences'}
              </button>

              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="w-full h-10 rounded-full border border-[#7a1c22]/30 text-[#7a1c22] text-xs font-semibold hover:bg-[#7a1c22]/8 transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
              )}
            </>
          )}

          {tab === 'addresses' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder="Label (Home, Work...)"
                  className="flex-1 h-10 px-3 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-xs focus:outline-none focus:border-[#7a1c22]"
                />
                <button
                  type="button"
                  onClick={() => void handleBookmarkAddress()}
                  className="h-10 px-4 rounded-xl bg-[#1e1613] text-[#f6f1e8] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#7a1c22] cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Save Current
                </button>
              </div>

              {statusMsg && <p className="text-xs text-[#1b4332]">{statusMsg}</p>}

              {savedAddresses.length === 0 ? (
                <p className="text-sm text-[#5d514b] py-6 text-center">
                  No saved addresses yet. Bookmark your current pin above.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {savedAddresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="p-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/12 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1e1613] flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#7a1c22]" />
                          {addr.label} · {addr.city}
                          {addr.primary && (
                            <span className="text-[10px] text-[#1b4332] font-mono">(Active)</span>
                          )}
                        </p>
                        <p className="text-xs text-[#5d514b] truncate mt-0.5">{addr.address}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!addr.primary && (
                          <button
                            type="button"
                            onClick={() => void handleSetPrimary(addr)}
                            className="h-7 px-2.5 rounded-full border border-[#1e1613]/20 text-[11px] font-medium hover:border-[#7a1c22] cursor-pointer"
                          >
                            Use
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteAddress(addr.id)}
                          className="p-1.5 text-[#5d514b] hover:text-[#7a1c22] cursor-pointer"
                          aria-label="Delete address"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              {history.length === 0 ? (
                <p className="text-sm text-[#5d514b] py-6 text-center">
                  No orders yet. Place your first order to see history and live tracking here.
                </p>
              ) : (
                history.map((o) => (
                  <div
                    key={o.order_id}
                    className="p-3.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/12 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#1e1613]">
                        Order #{o.order_id} · {o.restaurant || 'Kitchen'}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#7a1c22]">
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[#5d514b]">
                      {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                    </p>
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1 text-[#5d514b]">
                        <Clock className="w-3 h-3" />
                        {formatRupees(o.total)} · {o.payment_method}
                      </span>
                      {onTrackOrder && (
                        <button
                          type="button"
                          onClick={() => {
                            onTrackOrder(o);
                            onClose();
                          }}
                          className="text-[#7a1c22] font-semibold hover:underline cursor-pointer"
                        >
                          Track Map
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
