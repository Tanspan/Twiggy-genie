import { useState } from 'react';
import type { Cuisine } from '../types/dataset';
import { getCuisineFallbackGradient } from '../utils/media';

interface FoodImageProps {
  src: string;
  alt: string;
  cuisine?: Cuisine;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function FoodImage({
  src,
  alt,
  cuisine,
  className = 'w-full h-full object-cover',
  loading = 'lazy',
}: FoodImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex items-center justify-center text-center p-4 select-none ${className}`}
        style={{ background: getCuisineFallbackGradient(cuisine) }}
        role="img"
        aria-label={alt}
      >
        <span className="font-serif text-sm tracking-wide text-[#f6f1e8]/80">
          {cuisine ?? alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
