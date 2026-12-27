import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Loader2, Search } from 'lucide-react';
import type { City, Coordinates, Restaurant } from '../types/dataset';
import { CITY_CENTERS } from '../services/twiggyAdapter';
import { apiClient, type GeocodeResult } from '../services/apiClient';

interface LocationMapPickerProps {
  city: City;
  coordinates: Coordinates;
  restaurants?: Restaurant[];
  onChangeCoordinates: (coords: Coordinates) => void;
  onResolveAddress?: (address: string) => void;
  heightClass?: string;
}

export function LocationMapPicker({
  city,
  coordinates,
  restaurants = [],
  onChangeCoordinates,
  onResolveAddress,
  heightClass = 'h-[260px] sm:h-[300px]',
}: LocationMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const restaurantLayerRef = useRef<L.LayerGroup | null>(null);
  const onChangeRef = useRef(onChangeCoordinates);
  const onResolveRef = useRef(onResolveAddress);
  onChangeRef.current = onChangeCoordinates;
  onResolveRef.current = onResolveAddress;

  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState('');

  const reverseLookup = async (lat: number, lng: number) => {
    try {
      const res = await apiClient.reverseGeocode(lat, lng);
      if (res.address) {
        onResolveRef.current?.(res.address);
      }
    } catch {
      // ignore offline reverse geocode failure
    }
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [coordinates.lat, coordinates.lng],
      zoom: 12,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
    }).addTo(map);

    const homeIcon = L.divIcon({
      className: 'twiggy-div-icon',
      html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:36px;height:36px;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(217,119,6,0.28);"></span>
        <span style="position:relative;width:18px;height:18px;border-radius:9999px;background:#7a1c22;border:3px solid #fffdf9;box-shadow:0 4px 12px rgba(0,0,0,0.35);"></span>
      </div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    const marker = L.marker([coordinates.lat, coordinates.lng], {
      icon: homeIcon,
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      const next = {
        lat: Number(pos.lat.toFixed(5)),
        lng: Number(pos.lng.toFixed(5)),
      };
      onChangeRef.current(next);
      void reverseLookup(next.lat, next.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      const next = {
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      };
      onChangeRef.current(next);
      void reverseLookup(next.lat, next.lng);
    });

    const restLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    pinRef.current = marker;
    restaurantLayerRef.current = restLayer;

    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
      restaurantLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update pin & recenter when coordinates change
  useEffect(() => {
    const map = mapRef.current;
    const pin = pinRef.current;
    if (!map || !pin) return;
    pin.setLatLng([coordinates.lat, coordinates.lng]);
    map.setView([coordinates.lat, coordinates.lng], Math.max(map.getZoom(), 12), {
      animate: true,
      duration: 0.4,
    });
  }, [coordinates.lat, coordinates.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const center = CITY_CENTERS[city];
    if (
      Math.abs(coordinates.lat - center.lat) > 0.6 ||
      Math.abs(coordinates.lng - center.lng) > 0.6
    ) {
      map.setView([center.lat, center.lng], 12, { animate: true });
    }
  }, [city, coordinates.lat, coordinates.lng]);

  // Render exact city restaurant coordinates as dots
  useEffect(() => {
    const layer = restaurantLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const cityRestaurants = restaurants.filter((r) => r.city === city);
    for (const r of cityRestaurants) {
      const dot = L.divIcon({
        className: 'twiggy-div-icon',
        html: `<div style="width:10px;height:10px;border-radius:9999px;background:${r.is_open ? '#1b4332' : '#78716c'};border:2px solid #f6f1e8;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>`,
        iconSize: [10, 10],
        iconAnchor: [5, 5],
      });
      L.marker([r.lat, r.lng], { icon: dot })
        .bindTooltip(`${r.id} · ${r.name} (${r.cuisine})${r.is_open ? '' : ' · Closed'}`, {
          direction: 'top',
          offset: [0, -6],
        })
        .addTo(layer);
    }
  }, [restaurants, city]);

  // Debounced Nominatim real-world address search via backend proxy
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      setGeoNotice('');
      apiClient
        .geocode(`${q}, ${city}`)
        .then((res) => {
          setResults(res.results);
          if (res.results.length === 0) {
            setGeoNotice('No matching street found — try dragging the pin.');
          }
        })
        .catch(() => {
          setResults([]);
          setGeoNotice('Search offline — click map directly to drop pin.');
        })
        .finally(() => setSearching(false));
    }, 360);
    return () => window.clearTimeout(timer);
  }, [searchQuery, city]);

  const handleSelectResult = (item: GeocodeResult) => {
    const next = {
      lat: Number(item.lat.toFixed(5)),
      lng: Number(item.lon.toFixed(5)),
    };
    onChangeCoordinates(next);
    onResolveAddress?.(item.label);
    setSearchQuery('');
    setResults([]);
    setGeoNotice('');
    mapRef.current?.setView([next.lat, next.lng], 15, { animate: true });
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGeoNotice('GPS is not supported in this browser.');
      return;
    }
    setLocating(true);
    setGeoNotice('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        onChangeCoordinates(next);
        mapRef.current?.setView([next.lat, next.lng], 15, { animate: true });
        void reverseLookup(next.lat, next.lng);
        setLocating(false);
      },
      () => {
        setGeoNotice('Location permission denied — pick a pin on the map.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  return (
    <div className="space-y-2">
      {/* Live OpenStreetMap Search + GPS Row */}
      <div className="relative flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5d514b]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search real streets in ${city} (OpenStreetMap)...`}
            className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 text-xs text-[#1e1613] focus:outline-none focus:border-[#7a1c22]"
          />
          {searching && (
            <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-[#7a1c22]" />
          )}
        </div>
        <button
          type="button"
          onClick={handleUseGps}
          disabled={locating}
          className="h-10 px-3 rounded-xl border border-[#1e1613]/15 bg-[#fffdf9] text-xs font-medium text-[#1e1613] hover:border-[#7a1c22] inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          title="Use current GPS location"
        >
          {locating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7a1c22]" />
          ) : (
            <Crosshair className="w-3.5 h-3.5 text-[#7a1c22]" />
          )}
          <span className="hidden sm:inline">My GPS</span>
        </button>

        {results.length > 0 && (
          <div className="absolute top-11 left-0 right-0 z-[500] rounded-xl bg-[#fffdf9] border border-[#1e1613]/15 shadow-xl overflow-hidden divide-y divide-[#1e1613]/8">
            {results.map((item, idx) => (
              <button
                key={`${item.lat}-${item.lon}-${idx}`}
                type="button"
                onClick={() => handleSelectResult(item)}
                className="w-full text-left px-3 py-2 text-xs text-[#1e1613] hover:bg-[#ede5d8] transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {geoNotice && (
        <p className="text-[11px] text-[#7a1c22] px-1">{geoNotice}</p>
      )}

      <div className="relative rounded-2xl overflow-hidden border border-[#1e1613]/15">
        <div ref={containerRef} className={`w-full ${heightClass} z-0`} />
        <div className="absolute bottom-2.5 left-2.5 z-[400] px-2.5 py-1 rounded-full bg-[#0f0b0a]/85 text-[#f6f1e8] font-mono text-[10px] tabular-nums pointer-events-none">
          {coordinates.lat.toFixed(4)}, {coordinates.lng.toFixed(4)} · Click or drag pin
        </div>
        <div className="absolute top-2.5 right-2.5 z-[400] px-2.5 py-1 rounded-full bg-[#fffdf9]/90 text-[#1e1613] text-[10px] font-medium flex items-center gap-2 pointer-events-none shadow-sm">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#1b4332]" /> Open kitchens
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#7a1c22]" /> You
          </span>
        </div>
      </div>
    </div>
  );
}
