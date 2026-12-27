import { useEffect, useState } from 'react';
import { ChevronDown, MapPin, Menu, ShoppingBag, X } from 'lucide-react';
import type { UserProfile } from '../types/dataset';
import { formatRupees } from '../services/twiggyAdapter';

interface HeaderProps {
  profile: UserProfile;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  onOpenLocationPicker: () => void;
}

const NAV_LINKS = [
  { label: 'Discover', href: '#discover' },
  { label: 'Restaurants', href: '#restaurants' },
  { label: 'Turntable', href: '#turntable' },
  { label: 'Menu Book', href: '#menu-book' },
  { label: 'Reserve', href: '#reserve' },
] as const;

export function Header({
  profile,
  cartCount,
  cartTotal,
  onOpenCart,
  onOpenLocationPicker,
}: HeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const shortAddress = profile.address.split(',').slice(0, 2).join(', ');

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-colors duration-300 ${
        scrolled || mobileOpen
          ? 'bg-[#0f0b0a]/95 backdrop-blur-md border-b border-[#f6f1e8]/10'
          : 'bg-gradient-to-b from-[#0f0b0a]/85 to-transparent border-b border-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 md:h-20 flex items-center justify-between gap-3">
        {/* Left zone: Brand + Swiggy-style Location selector */}
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <a
            href="#discover"
            className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#f6f1e8] whitespace-nowrap shrink-0"
          >
            Twiggy Genie
          </a>

          <button
            type="button"
            onClick={onOpenLocationPicker}
            className="group flex items-center gap-1.5 sm:gap-2 pl-2.5 sm:pl-4 border-l border-[#f6f1e8]/20 text-left max-w-[175px] sm:max-w-[230px] cursor-pointer"
            aria-label={`Change delivery location from ${profile.city}, ${shortAddress}`}
          >
            <MapPin className="w-4 h-4 text-[#e5a93c] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-xs sm:text-sm font-semibold text-[#f6f1e8] group-hover:text-[#e5a93c] transition-colors whitespace-nowrap">
                  {profile.city}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
              </div>
              <p className="text-[10px] sm:text-[11px] text-[#f6f1e8]/60 truncate">
                {shortAddress}
              </p>
            </div>
          </button>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 xl:gap-8"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[#f6f1e8]/80 hover:text-[#e5a93c] transition-colors whitespace-nowrap shrink-0"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 h-10 px-4 sm:px-5 rounded-full bg-[#e5a93c] text-[#0f0b0a] text-sm font-semibold hover:bg-[#f0ba55] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label={`Open bag with ${cartCount} items`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">
              {cartCount > 0 ? `Bag · ${cartCount} · ${formatRupees(cartTotal)}` : 'Bag'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#f6f1e8]/20 text-[#f6f1e8] hover:border-[#e5a93c] transition-colors shrink-0 cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[#f6f1e8]/10 bg-[#0f0b0a] px-5 py-4 flex flex-col gap-1"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="py-2.5 text-base font-medium text-[#f6f1e8]/90 hover:text-[#e5a93c] border-b border-[#f6f1e8]/5 last:border-b-0"
            >
              {link.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
