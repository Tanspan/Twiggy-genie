import { useEffect, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import type { City, Coordinates, Restaurant, UserProfile } from '../types/dataset';
import {
  CITIES,
  CITY_LANDMARKS,
  matchLandmarkByText,
} from '../services/twiggyAdapter';
import { LocationMapPicker } from './LocationMapPicker';

interface LocationPickerModalProps {
  open: boolean;
  profile: UserProfile;
  restaurants: Restaurant[];
  onClose: () => void;
  onSaveLocation: (city: City, address: string, coordinates: Coordinates) => void;
}

export function LocationPickerModal({
  open,
  profile,
  restaurants,
  onClose,
  onSaveLocation,
}: LocationPickerModalProps) {
  const [city, setCity] = useState<City>(profile.city);
  const [address, setAddress] = useState(profile.address);
  const [coords, setCoords] = useState<Coordinates>(profile.coordinates);

  useEffect(() => {
    if (open) {
      setCity(profile.city);
      setAddress(profile.address);
      setCoords(profile.coordinates);
    }
  }, [open, profile.city, profile.address, profile.coordinates]);

  if (!open) return null;

  const handleSelectCity = (nextCity: City) => {
    const lm = CITY_LANDMARKS[nextCity][0];
    setCity(nextCity);
    setAddress(lm.address);
    setCoords(lm.coords);
  };

  const handleAddressInput = (val: string) => {
    setAddress(val);
    const matched = matchLandmarkByText(val);
    if (matched) {
      setCity(matched.city);
      setCoords(matched.coords);
    }
  };

  const cityTotal = restaurants.filter((r) => r.city === city).length;
  const cityOpen = restaurants.filter((r) => r.city === city && r.is_open).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f0b0a]/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Choose delivery location"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#f6f1e8] text-[#1e1613] shadow-2xl overflow-hidden border border-[#1e1613]/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-16 border-b border-[#1e1613]/12 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#7a1c22]" />
            <h2 className="font-serif text-xl font-medium">Select Delivery Location</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#1e1613]/15 flex items-center justify-center hover:border-[#7a1c22] cursor-pointer"
            aria-label="Close location picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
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

          <div className="space-y-2">
            <div className="relative">
              <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7a1c22]" />
              <input
                type="text"
                value={address}
                onChange={(e) => handleAddressInput(e.target.value)}
                placeholder={`Type landmark or address in ${city}`}
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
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

          <LocationMapPicker
            city={city}
            coordinates={coords}
            restaurants={restaurants}
            onChangeCoordinates={setCoords}
            onResolveAddress={setAddress}
            heightClass="h-[260px]"
          />

          <button
            type="button"
            onClick={() => {
              onSaveLocation(
                city,
                address.trim() || CITY_LANDMARKS[city][0].address,
                coords
              );
              onClose();
            }}
            className="w-full h-12 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-sm font-semibold hover:bg-[#5f151a] transition-colors cursor-pointer tabular-nums"
          >
            Confirm {city} · Show {cityOpen} open / {cityTotal} kitchens
          </button>
        </div>
      </div>
    </div>
  );
}
