import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  MapPin,
} from 'lucide-react';
import type {
  City,
  Coordinates,
  Restaurant,
  UserProfile,
} from '../types/dataset';
import {
  CITIES,
  CITY_LANDMARKS,
  matchLandmarkByText,
} from '../services/twiggyAdapter';
import { apiClient, fromBackendDiet } from '../services/apiClient';
import { FOOD_MEDIA } from '../utils/media';
import { FoodImage } from './FoodImage';
import { LocationMapPicker } from './LocationMapPicker';

interface OnboardingGateProps {
  restaurants: Restaurant[];
  initialProfile: UserProfile;
  onComplete: (updates: Partial<UserProfile>) => void;
}

export function OnboardingGate({
  restaurants,
  initialProfile,
  onComplete,
}: OnboardingGateProps) {
  const [step, setStep] = useState<'auth' | 'location'>(
    initialProfile.authenticated ? 'location' : 'auth'
  );
  const [authMode, setAuthMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState(
    initialProfile.name === 'Guest Diner' ? '' : initialProfile.name
  );
  const [email, setEmail] = useState(initialProfile.email);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  // Location step state
  const [city, setCity] = useState<City>(initialProfile.city);
  const [address, setAddress] = useState(initialProfile.address);
  const [coords, setCoords] = useState<Coordinates>(initialProfile.coordinates);
  const [pendingProfile, setPendingProfile] = useState<Partial<UserProfile>>({
    name: initialProfile.name,
    email: initialProfile.email,
    diet: initialProfile.diet,
    allergens: initialProfile.allergens,
  });

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (authMode === 'signup' && !name.trim()) {
      setAuthError('Enter your name to create your account.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (password.length < 4) {
      setAuthError('Password must be at least 4 characters.');
      return;
    }

    setBusy(true);
    try {
      const res =
        authMode === 'signup'
          ? await apiClient.signup({
              name: name.trim(),
              email: email.trim(),
              password,
              city,
              diet: initialProfile.diet,
              allergens: initialProfile.allergens,
              address,
              lat: coords.lat,
              lon: coords.lng,
            })
          : await apiClient.login(email.trim(), password);

      const u = res.user;
      setPendingProfile({
        name: u.name,
        email: u.email,
        diet: fromBackendDiet(u.diet),
        allergens: u.allergens,
        budget: u.budget ?? undefined,
      });
      if (authMode === 'login' && u.city) {
        setCity(u.city);
        if (u.address) setAddress(u.address);
        if (Number.isFinite(u.lat) && Number.isFinite(u.lon)) {
          setCoords({ lat: u.lat, lng: u.lon });
        }
      }
      setStep('location');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to reach auth server.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGuestContinue = async () => {
    setBusy(true);
    setAuthError('');
    try {
      await apiClient.createGuestSession({
        city,
        diet: initialProfile.diet,
        allergens: initialProfile.allergens,
        address,
        lat: coords.lat,
        lon: coords.lng,
      });
      setPendingProfile({ name: 'Guest Diner', email: '' });
      setStep('location');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Could not start guest session.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSelectCity = (nextCity: City) => {
    const landmark = CITY_LANDMARKS[nextCity][0];
    setCity(nextCity);
    setAddress(landmark.address);
    setCoords(landmark.coords);
  };

  const handleAddressChange = (val: string) => {
    setAddress(val);
    const matched = matchLandmarkByText(val);
    if (matched) {
      setCity(matched.city);
      setCoords(matched.coords);
    }
  };

  const handleConfirmLocation = async () => {
    const finalAddress = address.trim() || CITY_LANDMARKS[city][0].address;
    setBusy(true);
    setAuthError('');
    try {
      await apiClient.saveAddress({
        lat: coords.lat,
        lon: coords.lng,
        address: finalAddress,
        city,
      });
    } catch {
      // keep moving even if session needs refresh; App will sync profile
    } finally {
      setBusy(false);
    }
    onComplete({
      ...pendingProfile,
      city,
      address: finalAddress,
      coordinates: coords,
      authenticated: true,
    });
  };

  const cityOpenCount = restaurants.filter((r) => r.city === city && r.is_open).length;
  const cityTotalCount = restaurants.filter((r) => r.city === city).length;

  return (
    <div className="min-h-screen bg-[#0f0b0a] text-[#f6f1e8] grid grid-cols-1 lg:grid-cols-12">
      {/* Left dramatic culinary visual */}
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden flex-col justify-between p-10 bg-[#18110e]">
        <FoodImage
          src={FOOD_MEDIA.biryaniHandi}
          alt="Hyderabadi Chicken Biryani in copper handi"
          cuisine="Biryani"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f0b0a] via-[#0f0b0a]/45 to-[#0f0b0a]/60" />

        <div className="relative z-10">
          <p className="font-serif text-3xl font-semibold tracking-tight text-[#f6f1e8]">
            Twiggy Genie
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          <p className="text-xs uppercase tracking-[0.2em] text-[#e5a93c] font-semibold">
            Six Cities · Real Street Routes · Guarded AI
          </p>
          <h1 className="font-serif text-4xl xl:text-5xl leading-[1.06] font-medium">
            Discover kitchens near your exact pin
          </h1>
          <p className="text-sm text-[#f6f1e8]/75 max-w-sm leading-relaxed">
            Sign in, choose your city and drop your delivery pin on OpenStreetMap.
            Every menu, allergy check, order preview, and live street route runs through
            the Twiggy backend.
          </p>
        </div>
      </div>

      {/* Right onboarding form / location map */}
      <div className="lg:col-span-7 flex flex-col justify-center px-5 sm:px-10 py-10 bg-[#f6f1e8] text-[#1e1613]">
        <div className="w-full max-w-xl mx-auto">
          <div className="flex items-center justify-between mb-6 lg:hidden">
            <span className="font-serif text-2xl font-semibold">Twiggy Genie</span>
            <span className="font-mono text-xs text-[#5d514b]">
              Step {step === 'auth' ? '1 / 2' : '2 / 2'}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-3 text-xs font-mono uppercase tracking-wider text-[#5d514b] mb-6">
            <span className={step === 'auth' ? 'text-[#7a1c22] font-semibold' : ''}>
              01 · Account
            </span>
            <span>/</span>
            <span className={step === 'location' ? 'text-[#7a1c22] font-semibold' : ''}>
              02 · Delivery Location
            </span>
          </div>

          {step === 'auth' ? (
            <div className="space-y-6 animate-soft-reveal">
              <div>
                <h2 className="font-serif text-3xl sm:text-4xl font-medium">
                  {authMode === 'signup' ? 'Create your account' : 'Welcome back'}
                </h2>
                <p className="text-sm text-[#5d514b] mt-1.5">
                  Sign in to save addresses, dietary preferences, and order history.
                </p>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'signup' && (
                  <div>
                    <label
                      htmlFor="onboard-name"
                      className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="onboard-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Tanusri Karanam"
                      className="w-full h-12 px-4 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="onboard-email"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="onboard-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-12 px-4 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="onboard-password"
                    className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b] mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="onboard-password"
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 4 characters"
                      className="w-full h-12 pl-4 pr-11 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5d514b] hover:text-[#1e1613] cursor-pointer"
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authError && (
                  <p className="text-xs font-medium text-[#7a1c22]">{authError}</p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 rounded-full bg-[#1e1613] text-[#f6f1e8] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#7a1c22] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {busy
                    ? 'Continuing...'
                    : authMode === 'signup'
                      ? 'Create Account & Set Address'
                      : 'Log In & Set Address'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="flex items-center justify-between pt-3 border-t border-[#1e1613]/10 text-sm text-[#5d514b]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode((m) => (m === 'signup' ? 'login' : 'signup'));
                    setAuthError('');
                  }}
                  className="hover:text-[#1e1613] cursor-pointer"
                >
                  {authMode === 'signup'
                    ? 'Already have an account? Log In'
                    : 'New here? Create Account'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGuestContinue()}
                  className="font-semibold text-[#7a1c22] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Continue as guest
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5 animate-soft-reveal">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-3xl sm:text-4xl font-medium">
                    Set delivery location
                  </h2>
                  <p className="text-sm text-[#5d514b] mt-1">
                    Only restaurants in your selected city within 12 km will be shown.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('auth')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5d514b] hover:text-[#1e1613] shrink-0 pt-2 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              </div>

              {/* 6 City Buttons */}
              <div className="flex flex-wrap gap-2">
                {CITIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleSelectCity(c)}
                    className={`px-3.5 h-9 rounded-full text-xs sm:text-sm font-medium border transition-colors cursor-pointer ${
                      city === c
                        ? 'bg-[#1e1613] text-[#f6f1e8] border-[#1e1613]'
                        : 'bg-[#fffdf9] border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              {/* Text address input */}
              <div className="space-y-2">
                <label
                  htmlFor="onboard-address"
                  className="block text-xs uppercase tracking-wider font-semibold text-[#5d514b]"
                >
                  Street / Area / Landmark
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7a1c22]" />
                  <input
                    id="onboard-address"
                    type="text"
                    value={address}
                    onChange={(e) => handleAddressChange(e.target.value)}
                    placeholder={`Enter area in ${city} (e.g. Indiranagar, BLR)`}
                    className="w-full h-12 pl-10 pr-4 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CITY_LANDMARKS[city].map((lm) => (
                    <button
                      key={lm.label}
                      type="button"
                      onClick={() => {
                        setAddress(lm.address);
                        setCoords(lm.coords);
                      }}
                      className="text-xs px-2.5 py-1 rounded-full bg-[#ede5d8] text-[#1e1613] hover:bg-[#7a1c22] hover:text-[#f6f1e8] transition-colors cursor-pointer"
                    >
                      {lm.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive OpenStreetMap + Nominatim Search + GPS */}
              <LocationMapPicker
                city={city}
                coordinates={coords}
                restaurants={restaurants}
                onChangeCoordinates={setCoords}
                onResolveAddress={setAddress}
                heightClass="h-[220px]"
              />

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmLocation()}
                className="w-full h-12 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#5f151a] disabled:opacity-50 transition-colors cursor-pointer tabular-nums"
              >
                {busy ? 'Saving location...' : `Explore ${city} (${cityOpenCount} open / ${cityTotalCount} kitchens)`}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
