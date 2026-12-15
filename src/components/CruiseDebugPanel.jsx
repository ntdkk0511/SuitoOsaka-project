import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export default function CruiseDebugPanel({ spots, routeCoordinates = [], onJump, onAnimate, onFill, onReset }) {
  const { t } = useTranslation();
  const [minimized, setMinimized] = useState(false);
  const [fromId, setFromId] = useState(spots[0]?.id || '');
  const [toId, setToId] = useState(spots[spots.length - 1]?.id || '');
  const [jumpId, setJumpId] = useState(spots[0]?.id || '');
  const [duration, setDuration] = useState(4);
  const [running, setRunning] = useState(false);
  const [position, setPosition] = useState({ x: 12, y: 72 });
  const panelRef = useRef(null);
  const dragRef = useRef(null);
  const animationRef = useRef(null);

  useEffect(() => () => window.clearInterval(animationRef.current), []);

  const spot = id => spots.find(item => item.id === id);
  const routePoints = (from, to) => {
    const start = spot(from)?.lngLat;
    const end = spot(to)?.lngLat;
    if (!start || !end || routeCoordinates.length < 2) return [];
    const nearestIndex = coordinate => routeCoordinates.reduce((best, point, index) => {
      const distance = Math.hypot((point[0] - coordinate[0]) * Math.cos(coordinate[1] * Math.PI / 180), point[1] - coordinate[1]);
      return distance < best.distance ? { index, distance } : best;
    }, { index: 0, distance: Infinity }).index;
    const startIndex = nearestIndex(start);
    const endIndex = nearestIndex(end);
    const segment = routeCoordinates.slice(Math.min(startIndex, endIndex), Math.max(startIndex, endIndex) + 1);
    if (startIndex > endIndex) segment.reverse();
    const line = [start, ...segment, end];
    return line.slice(1).flatMap((point, index) => {
      const previous = line[index];
      const steps = Math.max(1, Math.ceil(Math.hypot((point[0] - previous[0]) * 80000, (point[1] - previous[1]) * 111000) / 12));
      return Array.from({ length: steps }, (_, step) => {
        const t = step / steps;
        return [previous[0] + (point[0] - previous[0]) * t, previous[1] + (point[1] - previous[1]) * t];
      });
    }).concat([end]);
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

  const run = async (fill = false) => {
    window.clearInterval(animationRef.current);
    const points = routePoints(fromId, toId);
    if (!points.length) return;
    if (fill) {
      points.forEach((point, index) => onFill(point, index === 0));
      setRunning(false);
      return;
    }
    setRunning(true);
    let index = 0;
    const interval = Math.max(20, (Number(duration) * 1000) / points.length);
    animationRef.current = window.setInterval(() => {
      if (index >= points.length) {
        window.clearInterval(animationRef.current);
        animationRef.current = null;
        setRunning(false);
        return;
      }
      onAnimate(points[index], index === 0);
      index += 1;
    }, interval);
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
