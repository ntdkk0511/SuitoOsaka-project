import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const segmentMeters = (a, b) => Math.hypot((b[0] - a[0]) * 92500, (b[1] - a[1]) * 111000);

export default function CruiseRouteDebugPanel({ spots, routeCoordinates, onJump, onAnimate, onReset }) {
  const { t } = useTranslation();
  const [spotId, setSpotId] = useState(spots[0]?.id || '');
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const frame = useRef(null), ratio = useRef(0), lastTime = useRef(0);
  const lengths = routeCoordinates.reduce((list, point, index) => { list.push((list[index - 1] || 0) + (index ? segmentMeters(routeCoordinates[index - 1], point) : 0)); return list; }, []);
  const total = lengths.at(-1) || 0;
  const pointAt = value => {
    const target = clamp(value, 0, 1) * total;
    let i = lengths.findIndex(length => length >= target); if (i < 1) i = 1;
    const f = clamp((target - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1), 0, 1);
    return routeCoordinates[i - 1].map((v, axis) => v + (routeCoordinates[i][axis] - v) * f);
  };
  const stop = () => { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; lastTime.current = 0; setRunning(false); };
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  const tick = now => {
    if (!lastTime.current) lastTime.current = now;
    const next = ratio.current + (now - lastTime.current) * speed / 60000; lastTime.current = now;
    ratio.current = Math.min(next, 1); setProgress(ratio.current); onAnimate(pointAt(ratio.current));
    if (next >= 1) stop(); else frame.current = requestAnimationFrame(tick);
  };
  const toggle = () => { if (running) { stop(); return; } if (ratio.current >= 1) ratio.current = 0; setRunning(true); frame.current = requestAnimationFrame(tick); };
  const jump = () => {
    const target = spots.find(item => item.id === spotId)?.lngLat; if (!target) return;
    const index = routeCoordinates.reduce((best, point, i) => segmentMeters(point, target) < segmentMeters(routeCoordinates[best], target) ? i : best, 0);
    ratio.current = total ? lengths[index] / total : 0; setProgress(ratio.current); onJump(target);
  };
  const seek = value => { ratio.current = Number(value) / 100; setProgress(ratio.current); onJump(pointAt(ratio.current)); };
  return <aside className="cruise-debug-panel" style={{ left: 12, top: 72 }}>
    <header className="cruise-debug-title">{t('Water bus debug')}</header>
    <div className="cruise-debug-content">
      <label className="cruise-debug-field">{t('Debug spot')}<select value={spotId} onChange={event => setSpotId(event.target.value)}>{spots.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}</select></label>
      <button type="button" onClick={jump}>{t('Go to this spot')}</button>
      <label className="cruise-debug-field">{t('Playback speed')}<select value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value="1">1x</option><option value="3">3x</option><option value="10">10x</option></select></label>
      <label className="cruise-debug-field">{t('Route progress')} {Math.round(progress * 100)}%<input type="range" min="0" max="100" value={Math.round(progress * 100)} onChange={event => seek(event.target.value)} /></label>
      <button type="button" onClick={toggle}>{t(running ? 'Pause simulation' : 'Start simulation')}</button>
      <button type="button" onClick={() => { stop(); ratio.current = 0; setProgress(0); onReset(); }}>{t('Reset route and fog')}</button>
      <small>{routeCoordinates.length} {t('route points')} · {Math.round(total)} m</small>
    </div>
  </aside>;
}
