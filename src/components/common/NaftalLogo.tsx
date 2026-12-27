import { useState } from 'react';
import logoUrl from '../../assets/naftal-logo.jpeg';

interface NaftalLogoProps {
  className?: string;
}

export function NaftalLogo({ className = 'h-9 w-auto' }: NaftalLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${className} inline-flex items-center justify-center rounded bg-naftal-navy px-2.5 py-1 text-naftal-gold shrink-0`}
        aria-label="Logo Naftal"
      >
        <svg viewBox="0 0 28 28" className="h-6 w-6 mr-1.5" fill="none" aria-hidden="true">
          <path d="M14 2L25 8.5V19.5L14 26L3 19.5V8.5L14 2Z" stroke="#F5B400" strokeWidth="2.5" />
          <path d="M14 7L19 14L14 21L9 14L14 7Z" fill="#F5B400" />
        </svg>
        <span className="font-display text-title-lg font-bold tracking-wider text-white">
          NAFTAL
        </span>
      </div>
    );
  }

  return (
    <img
      src={logoUrl}
      alt="Logo Naftal"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-contain shrink-0`}
    />
  );
}
