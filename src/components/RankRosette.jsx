import React from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const MEDAL_PALETTES = {
  1: { edge: '#b97812', light: '#fff2a8', mid: '#efbd42', shade: '#bd7815', ring: '#fff8d8', ink: '#76501b' },
  2: { edge: '#8298a9', light: '#ffffff', mid: '#e4edf3', shade: '#a4b6c4', ring: '#ffffff', ink: '#5c7182' },
  3: { edge: '#a76542', light: '#ffead0', mid: '#d7a078', shade: '#a96a49', ring: '#fff3e4', ink: '#805641' }
};

function makeRosettePath() {
  const points = Array.from({ length: 144 }, (_, index) => {
    const angle = (index / 144) * Math.PI * 2 - Math.PI / 2;
    const radius = 36 + Math.cos(angle * 12) * 1.75;
    return [40 + Math.cos(angle) * radius, 40 + Math.sin(angle) * radius];
  });
  return `${points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ')} Z`;
}

const ROSETTE_PATH = makeRosettePath();

export default function RankRosette({ rank }) {
  const { t } = useTranslation();
  const palette = MEDAL_PALETTES[rank];
  const gradientId = `rank-rosette-${rank}`;
  const faceId = `rank-face-${rank}`;

  return (
    <svg className="rank-rosette-svg" viewBox="0 0 80 80" role="img" aria-label={`${rank}${t('位')}`}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={palette.light} />
          <stop offset=".33" stopColor={palette.mid} />
          <stop offset=".58" stopColor={palette.light} />
          <stop offset="1" stopColor={palette.shade} />
        </linearGradient>
        <radialGradient id={faceId} cx="30%" cy="23%" r="82%">
          <stop offset="0" stopColor={palette.light} />
          <stop offset=".48" stopColor={palette.mid} />
          <stop offset="1" stopColor={palette.shade} />
        </radialGradient>
      </defs>
      <path d={ROSETTE_PATH} fill={`url(#${gradientId})`} stroke={palette.edge} strokeWidth=".8" />
      <path d={ROSETTE_PATH} fill="none" stroke={palette.light} strokeOpacity=".72" strokeWidth=".7" transform="translate(0 -.7)" />
      <circle cx="40" cy="40" r="28.1" fill={`url(#${gradientId})`} stroke={palette.edge} strokeOpacity=".7" strokeWidth="1" />
      <circle cx="40" cy="40" r="24.7" fill={`url(#${faceId})`} stroke={palette.light} strokeWidth="2.1" />
      <circle cx="40" cy="40" r="21.7" fill="none" stroke={palette.edge} strokeOpacity=".78" strokeWidth=".85" />
      <circle cx="40" cy="40" r="19.8" fill="none" stroke={palette.light} strokeOpacity=".88" strokeWidth=".8" />
      <circle cx="40" cy="40" r="18.5" fill="none" stroke={palette.light} strokeOpacity=".48" strokeWidth=".55" />
      <ellipse cx="32" cy="27" rx="11" ry="4.2" fill={palette.light} opacity=".27" transform="rotate(-32 32 27)" />
      <text x="40" y="49" textAnchor="middle" fill={palette.ink} stroke={palette.light} strokeOpacity=".3" strokeWidth=".35" paintOrder="stroke" fontFamily="Georgia, 'Times New Roman', serif" fontSize="28">{rank}</text>
    </svg>
  );
}
