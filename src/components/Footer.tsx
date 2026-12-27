import type { City } from '../types/dataset';
import { CITIES } from '../services/twiggyAdapter';

interface FooterProps {
  onSelectCity: (city: City) => void;
  onOpenProfile: () => void;
  onOpenIntents: () => void;
}

export function Footer({ onSelectCity, onOpenProfile, onOpenIntents }: FooterProps) {
  return (
    <footer className="bg-[#0f0b0a] text-[#f6f1e8] border-t border-[#f6f1e8]/10 px-5 sm:px-8 pt-16 pb-10">
      <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-[#f6f1e8]/10">
        <div className="lg:col-span-2 space-y-3">
          <p className="font-serif text-3xl font-medium">Twiggy Genie</p>
          <p className="text-sm text-[#f6f1e8]/65 max-w-md leading-relaxed">
            Food ordering with an AI agent over MCP, on the Twiggy Genie v1 dataset:
            120 restaurants, 3,000 dishes, and 40 sample user intents across 6 cities.
          </p>
        </div>

        <div className="space-y-3">
          <p className="text-xs uppercase tracking-[0.18em] text-[#e5a93c] font-semibold">
            Cities
          </p>
          <div className="grid grid-cols-2 gap-y-2 text-sm text-[#f6f1e8]/75">
            {CITIES.map((city) => (
              <a
                key={city}
                href="#restaurants"
                onClick={() => onSelectCity(city)}
                className="hover:text-[#e5a93c] transition-colors"
              >
                {city}
              </a>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs uppercase tracking-[0.18em] text-[#e5a93c] font-semibold">
            Explore
          </p>
          <ul className="space-y-2 text-sm text-[#f6f1e8]/75">
            <li>
              <a href="#discover" className="hover:text-[#e5a93c] transition-colors">
                Featured Dishes
              </a>
            </li>
            <li>
              <a href="#turntable" className="hover:text-[#e5a93c] transition-colors">
                Turntable Builder
              </a>
            </li>
            <li>
              <a href="#menu-book" className="hover:text-[#e5a93c] transition-colors">
                Menu Book
              </a>
            </li>
            <li>
              <a href="#reserve" className="hover:text-[#e5a93c] transition-colors">
                Table Reservation
              </a>
            </li>
            <li>
              <button
                type="button"
                onClick={onOpenProfile}
                className="hover:text-[#e5a93c] transition-colors cursor-pointer"
              >
                Diner Profile &amp; Sign In
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={onOpenIntents}
                className="hover:text-[#e5a93c] transition-colors cursor-pointer"
              >
                Sample Intents (40)
              </button>
            </li>
          </ul>
        </div>
      </div>

      <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#f6f1e8]/50">
        <span>Twiggy Genie · Web app, commerce API and MCP server</span>
        <span className="font-mono">R001–R120 · D0001–D3000</span>
      </div>
    </footer>
  );
}
