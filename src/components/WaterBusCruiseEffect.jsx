import React, { useEffect, useRef, useState } from 'react';
import { getDistanceMeters } from '../utils/waterRoute';
import { useTranslation } from '../contexts/LanguageContext.jsx';

export default function WaterBusCruiseEffect({ isActive, onEndCruise, speed = 0, startedAt, memoryCount = 0, compact = false }) {
  const { t } = useTranslation();
  const [seconds, setSeconds] = useState(0);
  const [meters, setMeters] = useState(0);
  const [maxSpeed, setMaxSpeed] = useState(0);
  const last = useRef(null);
  const distance = useRef(0);
  const maximum = useRef(0);
  const watchId = useRef(null);

  useEffect(() => {
    if (!isActive) return undefined;
    const start = startedAt || Date.now();
    setSeconds(0);
    setMeters(0);
    distance.current = 0;
    maximum.current = 0;
    last.current = null;
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    if (navigator.geolocation) {
      watchId.current = navigator.geolocation.watchPosition(pos => {
        const now = Date.now();
        const point = [pos.coords.longitude, pos.coords.latitude];
        const prev = last.current;
        if (prev) {
          const d = getDistanceMeters(prev.point[1], prev.point[0], point[1], point[0]);
          const dt = (now - prev.at) / 3600000;
          if (d >= 5) {
            distance.current += d;
            setMeters(distance.current);
            const v = dt ? d / 1000 / dt : 0;
            if (v > maximum.current) {
              maximum.current = v;
              setMaxSpeed(v);
            }
          }
        }
        last.current = { point, at: now };
      }, () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
    }
    return () => {
      clearInterval(timer);
      if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, [isActive, startedAt]);

  if (!isActive) return null;
  const fmt = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  if (compact) return <span className="cruise-status-badges" aria-hidden="true"><span className="cruise-status-badge">{t('経過')} <b>{fmt(seconds)}</b></span><span className="cruise-status-badge">{t('撮影済み')} <b>{memoryCount}{t('件')}</b></span></span>;
  const labelStyle = { color: '#7dd3fc' };
  const valueStyle = { color: '#ffffff' };
  return <>
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 999, border: '3px solid #38bdf877' }} />
    <div style={{ position: 'absolute', top: 'max(62px, env(safe-area-inset-top))', left: '50%', transform: 'translateX(-50%)', width: 'calc(100% - 20px)', maxWidth: 560, boxSizing: 'border-box', zIndex: 1000, background: 'rgba(15,23,42,.97)', color: '#ffffff', padding: '12px 14px', border: '1px solid rgba(255,255,255,.35)', borderRadius: 16, fontSize: 13, fontWeight: 700, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px 12px', flexWrap: 'wrap', textAlign: 'center', boxShadow: '0 8px 24px rgba(2,6,23,.45)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}>
      <strong style={{ fontSize: 14, color: '#ffffff' }}>{t('水上バス乗船中')}</strong>
      <span><span style={labelStyle}>{t('経過')} </span><span style={valueStyle}>{fmt(seconds)}</span></span>
      <span><span style={labelStyle}>{t('速度')} </span><span style={valueStyle}>{Number(speed || 0).toFixed(1)} km/h</span></span>
      <span><span style={labelStyle}>{t('撮影済み')} </span><span style={valueStyle}>{memoryCount}{t('件')}</span></span>
      <span><span style={labelStyle}>{t('航行')} </span><span style={valueStyle}>{(meters / 1000).toFixed(2)} km</span></span>
      <span><span style={labelStyle}>{t('最高')} </span><span style={valueStyle}>{Math.round(maxSpeed)} km/h</span></span>
      <button onClick={onEndCruise} style={{ border: '1px solid #fff', borderRadius: 999, minHeight: 44, padding: '9px 16px', background: '#fff', color: '#0f172a', fontSize: 14, fontWeight: 800, cursor: 'pointer', touchAction: 'manipulation' }}>{t('下船して完了する')}</button>
    </div>
  </>;
}
