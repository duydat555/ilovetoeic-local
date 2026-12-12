import React, { useState } from 'react';
import { hashString } from './libraryLogic';

// Flat illustration palettes (no gradients). [background, accent, dark band, light card]
const PALETTES = [
  ['#1b2a4a', '#ffc72c', '#2a4474', '#f4f6fa'],
  ['#33476f', '#ffd13f', '#1b2a4a', '#e9edf5'],
  ['#27455e', '#7fd1b2', '#1b3347', '#e6f4ee'],
  ['#4a3a1f', '#ffc72c', '#2d2413', '#fff4cc'],
  ['#3a3f52', '#c9d2e3', '#252a3a', '#eef1f7'],
  ['#2d4a3e', '#ffc72c', '#1d3028', '#e8f3ed'],
];

interface Props {
  id: string;
  cover?: string;
  className?: string;
  zoomOnHover?: boolean;
}

export const LessonThumb: React.FC<Props> = ({ id, cover, className = '', zoomOnHover = false }) => {
  const [broken, setBroken] = useState(false);
  const h = hashString(id);
  const [bg, ac, dk, lt] = PALETTES[h % PALETTES.length];
  const s = h % 5;
  const zoom = zoomOnHover ? 'transition-transform duration-[600ms] ease-out group-hover:scale-105 motion-reduce:transform-none' : '';

  if (cover && !broken) {
    return (
      <img
        src={cover}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className={`size-full object-cover ${zoom} ${className}`}
      />
    );
  }
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`block size-full ${zoom} ${className}`}>
      <rect width="320" height="180" fill={bg} />
      <rect y="118" width="320" height="62" fill={dk} />
      <circle cx={50 + s * 30} cy="52" r="22" fill={ac} opacity=".95" />
      <rect x={190 - s * 8} y="34" width="96" height="62" rx="8" fill={lt} opacity=".95" />
      <rect x={202 - s * 8} y="46" width="52" height="7" rx="3.5" fill={bg} opacity=".5" />
      <rect x={202 - s * 8} y="60" width="72" height="7" rx="3.5" fill={bg} opacity=".3" />
      <rect x={202 - s * 8} y="74" width="40" height="7" rx="3.5" fill={ac} />
      <circle cx={80 + s * 14} cy="112" r="26" fill="#e9b88d" />
      <rect x={50 + s * 14} y="132" width="60" height="50" rx="24" fill={ac} />
      <circle cx={240 - s * 6} cy="116" r="24" fill="#c98f66" />
      <rect x={212 - s * 6} y="134" width="56" height="50" rx="24" fill={lt} opacity=".8" />
    </svg>
  );
};
