import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarCheck, CheckCircle2, Clock, MapPin, Users } from 'lucide-react';
import type {
  Allergen,
  ReservationPayload,
  Restaurant,
  TwiggyBackendHooks,
  UserProfile,
} from '../types/dataset';
import { ALLERGENS, ALLERGEN_LABELS } from '../services/twiggyAdapter';

interface TableReservationProps {
  restaurants: Restaurant[];
  profile: UserProfile;
  onReserveTable: NonNullable<TwiggyBackendHooks['onReserveTable']>;
}

const SEATING_OPTIONS: ReservationPayload['seating'][] = [
  'Indoor Dining',
  'Chef Counter',
  'Courtyard',
  'Private Booth',
];

const TIME_SLOTS = [
  '12:30',
  '13:30',
  '18:30',
  '19:30',
  '20:30',
  '21:30',
  '22:30',
];

export function TableReservation({
  restaurants,
  profile,
  onReserveTable,
}: TableReservationProps) {
  const openRestaurants = useMemo(
    () =>
      restaurants
        .filter((r) => r.is_open && r.city === profile.city)
        .sort((a, b) => b.rating - a.rating),
    [restaurants, profile.city]
  );

  const defaultDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  }, []);

  const [restaurantId, setRestaurantId] = useState(openRestaurants[0]?.id ?? '');
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState('20:30');
  const [partySize, setPartySize] = useState(4);
  const [seating, setSeating] = useState<ReservationPayload['seating']>('Indoor Dining');
  const [guestName, setGuestName] = useState(profile.name === 'Guest Diner' ? '' : profile.name);
  const [guestPhone, setGuestPhone] = useState('');
  const [dietaryNotes, setDietaryNotes] = useState('');
  const [selectedAllergens, setSelectedAllergens] = useState<Allergen[]>(profile.allergens);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<ReservationPayload | null>(null);

  useEffect(() => {
    if (openRestaurants.length > 0 && !openRestaurants.some((r) => r.id === restaurantId)) {
      setRestaurantId(openRestaurants[0].id);
    }
  }, [openRestaurants, restaurantId]);

  const activeRestaurant =
    openRestaurants.find((r) => r.id === restaurantId) ?? openRestaurants[0];

  const toggleAllergen = (a: Allergen) => {
    setSelectedAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!activeRestaurant) {
      setError('Please select an open restaurant.');
      return;
    }
    if (!guestName.trim() || !guestPhone.trim()) {
      setError('Enter your name and phone number to hold the table.');
      return;
    }

    const payload: ReservationPayload = {
      booking_ref: `TG-RES-${Math.floor(10000 + Math.random() * 89999)}`,
      restaurant_id: activeRestaurant.id,
      restaurant_name: activeRestaurant.name,
      city: activeRestaurant.city,
      date,
      time,
      party_size: partySize,
      seating,
      guest_name: guestName.trim(),
      guest_phone: guestPhone.trim(),
      dietary_notes: dietaryNotes.trim(),
      allergens: selectedAllergens,
      created_at: new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      const result = await onReserveTable(payload);
      if (result.ok) {
        setReceipt({ ...payload, booking_ref: result.booking_ref });
      } else {
        setError('Could not confirm your reservation right now.');
      }
    } catch {
      setError('Reservation request failed. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="reserve"
      className="bg-[#f6f1e8] text-[#1e1613] py-20 md:py-28 px-5 sm:px-8 border-t border-[#1e1613]/10"
    >
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        <div className="lg:col-span-5 space-y-6">
          <p className="text-xs uppercase tracking-[0.2em] text-[#7a1c22] font-semibold">
            Dine-In Booking · Open Kitchens Only
          </p>
          <h2 className="font-serif text-[clamp(2rem,3.8vw,3.25rem)] leading-[1.08] tracking-tight">
            Reserve a table in {profile.city}
          </h2>
          <p className="text-base text-[#5d514b] leading-relaxed">
            Hold a table at any open restaurant in the Twiggy Genie dataset.
            Submissions emit a structured booking payload ready to connect directly
            to your reservation endpoint.
          </p>

          {activeRestaurant && (
            <div className="pt-4 border-t border-[#1e1613]/12 space-y-2.5 text-sm">
              <p className="font-mono text-xs uppercase tracking-wider text-[#7a1c22]">
                Selected Kitchen · {activeRestaurant.id}
              </p>
              <p className="font-serif text-2xl text-[#1e1613]">
                {activeRestaurant.name}
              </p>
              <p className="text-[#5d514b] inline-flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {activeRestaurant.city}
                </span>
                <span>·</span>
                <span>{activeRestaurant.cuisine}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {activeRestaurant.open_hours}
                </span>
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {receipt ? (
            <div className="bg-[#fffdf9] border border-[#1e1613]/12 rounded-2xl p-7 sm:p-9 space-y-5 animate-soft-reveal">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#1b4332] shrink-0 mt-0.5" />
                <div>
                  <p className="font-mono text-xs uppercase tracking-wider text-[#1b4332]">
                    {receipt.booking_ref}
                  </p>
                  <h3 className="font-serif text-2xl text-[#1e1613] mt-1">
                    Table request ready
                  </h3>
                  <p className="text-sm text-[#5d514b] mt-1">
                    {receipt.party_size} guests at {receipt.restaurant_name} ({receipt.restaurant_id}) ·{' '}
                    {receipt.date} at {receipt.time} · {receipt.seating}.
                  </p>
                </div>
              </div>

              <div className="bg-[#ede5d8]/65 rounded-xl p-4 overflow-x-auto">
                <p className="text-[11px] uppercase tracking-wider text-[#5d514b] mb-2">
                  Outgoing Backend Payload
                </p>
                <pre className="font-mono text-xs text-[#1e1613] leading-relaxed">
                  {JSON.stringify(receipt, null, 2)}
                </pre>
              </div>

              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="h-11 px-6 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-semibold hover:bg-[#7a1c22] transition-colors cursor-pointer"
              >
                Make another reservation
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="bg-[#fffdf9] border border-[#1e1613]/12 rounded-2xl p-6 sm:p-8 space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="reserve-restaurant"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Restaurant
                  </label>
                  <select
                    id="reserve-restaurant"
                    value={activeRestaurant?.id ?? ''}
                    onChange={(e) => setRestaurantId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#f6f1e8] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  >
                    {openRestaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {r.name} — {r.city} ({r.cuisine})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="reserve-date"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Date
                  </label>
                  <input
                    id="reserve-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full h-11 px-3.5 rounded-xl bg-[#f6f1e8] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reserve-party"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Party Size
                  </label>
                  <div className="relative">
                    <Users className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5d514b]" />
                    <select
                      id="reserve-party"
                      value={partySize}
                      onChange={(e) => setPartySize(Number(e.target.value))}
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#f6f1e8] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'Guest' : 'Guests'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Time Slot
                </p>
                <div className="flex flex-wrap gap-2">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTime(slot)}
                      className={`px-3.5 h-9 rounded-full font-mono text-xs font-medium border transition-colors cursor-pointer ${
                        time === slot
                          ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                          : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Seating
                </p>
                <div className="flex flex-wrap gap-2">
                  {SEATING_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSeating(opt)}
                      className={`px-3.5 h-9 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                        seating === opt
                          ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
                          : 'border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="reserve-name"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="reserve-name"
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Aarav Mehta"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#f6f1e8] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reserve-phone"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Phone Number
                  </label>
                  <input
                    id="reserve-phone"
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#f6f1e8] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-2">
                  Allergy Notice for Kitchen
                </p>
                <div className="flex flex-wrap gap-2">
                  {ALLERGENS.map((allergen) => {
                    const active = selectedAllergens.includes(allergen);
                    return (
                      <button
                        key={allergen}
                        type="button"
                        onClick={() => toggleAllergen(allergen)}
                        className={`px-3 h-8 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
                            : 'border-[#1e1613]/15 text-[#5d514b] hover:border-[#7a1c22]'
                        }`}
                      >
                        {ALLERGEN_LABELS[allergen]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="reserve-notes"
                  className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                >
                  Dietary or Seating Notes
                </label>
                <input
                  id="reserve-notes"
                  type="text"
                  value={dietaryNotes}
                  onChange={(e) => setDietaryNotes(e.target.value)}
                  placeholder="Jain preparation preferred, quiet corner..."
                  className="w-full h-11 px-3.5 rounded-xl bg-[#f6f1e8] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                />
              </div>

              {error && (
                <p className="text-sm text-[#7a1c22] font-medium">{error}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#7a1c22] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <CalendarCheck className="w-4 h-4" />
                {submitting ? 'Sending request...' : 'Request Reservation'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
