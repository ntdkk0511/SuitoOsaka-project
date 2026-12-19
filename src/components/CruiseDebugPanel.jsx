import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const segmentMeters = (a, b) => Math.hypot((b[0] - a[0]) * 92500, (b[1] - a[1]) * 111000);

export default function CruiseDebugPanel({ spots, routeCoordinates = [], onJump, onAnimate, onReset }) {
  const { t } = useTranslation();
  const [minimized, setMinimized] = useState(false);
  const [jumpId, setJumpId] = useState(spots[0]?.id || '');
  const [speed, setSpeed] = useState(1);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [position, setPosition] = useState({ x: 12, y: 72 });
  const panelRef = useRef(null);
  const dragRef = useRef(null);
  const animationRef = useRef(null);
  const progressRef = useRef(0);
  const lastTimeRef = useRef(0);

  const cumulative = routeCoordinates.reduce((values, point, index) => {
    values.push((values[index - 1] || 0) + (index ? segmentMeters(routeCoordinates[index - 1], point) : 0));
    return values;
  }, []);
  const totalDistance = cumulative[cumulative.length - 1] || 0;
  const coordinateAt = fraction => {
    if (routeCoordinates.length < 2) return null;
    const target = clamp(fraction, 0, 1) * totalDistance;
    let index = cumulative.findIndex(value => value >= target);
    if (index < 1) index = 1;
    const amount = clamp((target - cumulative[index - 1]) / (cumulative[index] - cumulative[index - 1] || 1), 0, 1);
    return routeCoordinates[index - 1].map((value, axis) => value + (routeCoordinates[index][axis] - value) * amount);
  };

  useEffect(() => () => window.clearInterval(animationRef.current), []);

  const spot = id => spots.find(item => item.id === id);
  const stop = () => {
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null; lastTimeRef.current = 0; setRunning(false);
  };

  const beginDrag = event => {
    if (event.target.closest('button')) return;
    const point = event.touches?.[0] || event;
    dragRef.current = { x: point.clientX - position.x, y: point.clientY - position.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveDrag = event => {
    if (!dragRef.current) return;
    const point = event.touches?.[0] || event;
    const rect = panelRef.current?.getBoundingClientRect();
    setPosition({
      x: clamp(point.clientX - dragRef.current.x, 0, Math.max(0, window.innerWidth - (rect?.width || 260))),
      y: clamp(point.clientY - dragRef.current.y, 0, Math.max(0, window.innerHeight - (rect?.height || 42))),
    });
  };
  const stopDrag = () => { dragRef.current = null; };

  const tick = now => {
    if (!lastTimeRef.current) lastTimeRef.current = now;
    const next = progressRef.current + ((now - lastTimeRef.current) * speed) / 60000;
    lastTimeRef.current = now;
    if (next >= 1) { progressRef.current = 1; setProgress(1); onAnimate(coordinateAt(1)); stop(); return; }
    progressRef.current = next; setProgress(next); onAnimate(coordinateAt(next));
    animationRef.current = requestAnimationFrame(tick);
  };
  const togglePlayback = () => {
    if (running) { stop(); return; }
    if (progressRef.current >= 1) { progressRef.current = 0; setProgress(0); }
    setRunning(true); lastTimeRef.current = 0; animationRef.current = requestAnimationFrame(tick);
  };
  const seek = value => { const next = Number(value) / 100; progressRef.current = next; setProgress(next); onJump(coordinateAt(next)); };
  const jumpToSpot = () => {
    const target = spot(jumpId)?.lngLat;
    if (!target) return;
    const index = routeCoordinates.reduce((best, point, i) => segmentMeters(point, target) < segmentMeters(routeCoordinates[best], target) ? i : best, 0);
    const next = totalDistance ? cumulative[index] / totalDistance : 0;
    progressRef.current = next; setProgress(next); onJump(target);
  };

  const select = (value, onChange, label) => <label className="cruise-debug-field">{t(label)}<select value={value} onChange={event => onChange(event.target.value)}>{spots.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}</select></label>;

  return <aside ref={panelRef} className={`cruise-debug-panel${minimized ? ' is-minimized' : ''}`} style={{ left: position.x, top: position.y }}>
    <header className="cruise-debug-title" onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}>
      <span>🚢 {t('水上バス デバッグ')}</span>
      <button type="button" aria-label={t(minimized ? '展開' : '最小化')} onClick={() => setMinimized(value => !value)}>{minimized ? '＋' : '−'}</button>
    </header>
    {!minimized && <div className="cruise-debug-content">
      {select(jumpId, setJumpId, 'スポット')}
      <button type="button" onClick={() => onJump(spot(jumpId)?.lngLat)}>{t('このスポットへ移動')}</button>
      {select(fromId, setFromId, '出発スポット（From）')}
      {select(toId, setToId, '到着スポット（To）')}
      <label className="cruise-debug-field">{t('再生秒数')}<input type="number" min="3" max="30" value={duration} onChange={event => setDuration(event.target.value)} /></label>
      <button type="button" disabled={running} onClick={() => run(false)}>{t('航路をアニメーション再生（川の色づき確認）')}</button>
      <button type="button" disabled={running} onClick={() => run(true)}>{t('航路を一括塗潰し（即時完了）')}</button>
      <button type="button" onClick={() => { window.clearInterval(animationRef.current); animationRef.current = null; setRunning(false); onReset(); }}>{t('塗り・霧をリセット')}</button>
    </div>}
  </aside>;
}
