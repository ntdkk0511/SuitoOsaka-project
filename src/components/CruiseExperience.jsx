import React, { useEffect, useRef, useState } from 'react';

export const CRUISE_SPOTS = [
  { id: 'castle-water-view', name: '大阪城・水上ビューポイント', location: [135.5315, 34.6913] },
  { id: 'hall-water-view', name: '大阪市中央公会堂・水上ビューポイント', location: [135.5040, 34.6923] },
  { id: 'oap-water-view', name: 'OAP港・折り返しポイント', location: [135.5205, 34.7005] },
];

const cameraErrorMessage = (error) => {
  if (!window.isSecureContext) return 'カメラの利用にはHTTPS接続が必要です（localhostを除く）。';
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'カメラへのアクセスが許可されていません。ブラウザーのサイト設定でカメラを許可してください。';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'カメラが見つかりません。テスト用のダミー映像で撮影できます。';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'カメラをほかのアプリが使用中の可能性があります。使用中のアプリを閉じて再度お試しください。';
  return 'カメラを起動できませんでした。カメラの許可・HTTPS接続を確認してください。テスト用のダミー映像も利用できます。';
};

export function CruiseCameraModal({ spot, onClose, onSave, initialAction = null }) {
  const videoRef = useRef(null), streamRef = useRef(null), recorderRef = useRef(null), chunksRef = useRef([]), timerRef = useRef(null), dummyRef = useRef(null);
  const [error, setError] = useState(''), [recording, setRecording] = useState(false), [progress, setProgress] = useState(0), [ready, setReady] = useState(false), [dummy, setDummy] = useState(false);
  useEffect(() => {
    let mounted = true;
    const attach = (stream, isDummy = false) => {
      if (!mounted) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream; setDummy(isDummy); setReady(true);
      if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play?.().catch(() => {}); }
    };
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('この環境ではカメラを利用できません。HTTPS接続を確認するか、ダミー映像をお試しください。'); return; }
      try {
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: true }); }
        catch { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
        attach(stream);
      } catch (e) { setError(cameraErrorMessage(e)); }
    };
    start();
    return () => { mounted = false; clearInterval(timerRef.current); streamRef.current?.getTracks().forEach(track => track.stop()); if (dummyRef.current) cancelAnimationFrame(dummyRef.current); };
  }, []);
  const save = (blob, type) => onSave({ id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, spot: spot.name, type, blob, url: URL.createObjectURL(blob), capturedAt: new Date().toISOString() });
  const photo = () => {
    const v = videoRef.current;
    if (!v?.videoWidth) { setError('映像の準備ができていません。少し待ってからお試しください。'); return; }
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0); c.toBlob(blob => blob && save(blob, 'photo'), 'image/jpeg', .92);
  };
  const record = () => {
    const stream = streamRef.current;
    if (!stream || !window.MediaRecorder) { setError('このブラウザーでは動画撮影に対応していません。写真撮影をお試しください。'); return; }
    try {
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); recorderRef.current = recorder; chunksRef.current = [];
      recorder.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); };
      recorder.onstop = () => { const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' }); if (blob.size) save(blob, 'video'); setRecording(false); setProgress(0); };
      recorder.start(); setRecording(true); const start = Date.now();
      timerRef.current = setInterval(() => { const p = Math.min((Date.now() - start) / 5000 * 100, 100); setProgress(p); if (p >= 100) { clearInterval(timerRef.current); recorder.stop(); } }, 100);
    } catch { setError('動画撮影を開始できませんでした。このブラウザーが動画録画に対応しているか確認してください。'); }
  };
  const autoActionStarted = useRef(false);
  useEffect(() => {
    if (!ready || dummy || !initialAction || autoActionStarted.current) return undefined;
    autoActionStarted.current = true;
    let timer;
    let attempts = 0;
    const startSelectedAction = () => {
      if (initialAction === 'photo' && !videoRef.current?.videoWidth && attempts < 15) {
        attempts += 1;
        timer = window.setTimeout(startSelectedAction, 100);
        return;
      }
      if (initialAction === 'photo') photo();
      if (initialAction === 'video') record();
    };
    timer = window.setTimeout(startSelectedAction, 120);
    return () => window.clearTimeout(timer);
  }, [ready, dummy, initialAction]);
  const startDummy = () => {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480; dummyRef.current = canvas;
    const ctx = canvas.getContext('2d'); let frame = 0;
    const draw = () => { frame += 1; const gradient = ctx.createLinearGradient(0, 0, 640, 480); gradient.addColorStop(0, '#075985'); gradient.addColorStop(1, '#7dd3fc'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, 640, 480); ctx.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse((i * 170 + frame * 2) % 760 - 60, 330 + i * 18, 130, 14, 0, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 30px sans-serif'; ctx.fillText('テスト用ダミー映像', 320, 205); ctx.font = '20px sans-serif'; ctx.fillText(spot.name, 320, 245); dummyRef.current = requestAnimationFrame(draw); };
    draw(); const stream = canvas.captureStream(24); attach(stream, true); setError('テスト用ダミー映像を表示中です。');
  };
  return <div role="dialog" aria-modal="true" className="aquatic-modal-overlay" style={{ zIndex: 11000, padding: 12, alignItems: 'center' }}><section className="aquatic-modal-content" style={{ width: 'min(440px, 100%)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', padding: 16, background: '#fff', border: '1px solid #cbd5e1', boxShadow: '0 18px 50px #0f172a55' }}><h3 style={{ marginTop: 4 }}>絶景スポットで撮影</h3><p>{spot.name}</p><video ref={videoRef} autoPlay playsInline muted style={{ display: 'block', width: '100%', aspectRatio: '4 / 3', maxHeight: '45vh', objectFit: 'cover', background: '#0f172a', borderRadius: 14 }} />{dummy && <p style={{ margin: '6px 0', color: '#075985', fontWeight: 700 }}>テスト用映像</p>}{recording && <div aria-label="録画の進行状況" style={{ height: 8, background: '#dbeafe', borderRadius: 8 }}><div style={{ width: `${progress}%`, height: '100%', background: '#ef4444', borderRadius: 8 }} /></div>}{error && <p role="alert" style={{ color: '#9f1239', fontSize: 14 }}>{error}</p>}{!ready && !error && <p>カメラを起動しています…</p>}<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}><button disabled={!ready || recording} onClick={photo} style={tapButton}>写真を撮る</button><button disabled={!ready || recording} onClick={record} style={tapButton}>{recording ? '録画中…' : '5秒動画を撮る'}</button>{error && !dummy && <button onClick={startDummy} style={tapButton}>ダミー映像で試す</button>}<button onClick={onClose} style={tapButton}>閉じる</button></div></section></div>;
}

export function CruiseGiftModal({ memories, route, onClose }) {
  const canvasRef = useRef(null), videoRef = useRef(null); const [busy, setBusy] = useState(false), [url, setUrl] = useState(''), [error, setError] = useState('');
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const generate = async () => {
    setBusy(true); setError('');
    try {
      const canvas = canvasRef.current, ctx = canvas.getContext('2d'), stream = canvas.captureStream(30);
      const audio = new AudioContext(), dest = audio.createMediaStreamDestination(), osc = audio.createOscillator(); osc.frequency.value = 1; osc.connect(dest); osc.start(); dest.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
      const done = new Promise(resolve => { rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType || 'video/webm' })); }); rec.start();
      const draw = (title, sub, color = '#075985') => { ctx.fillStyle = '#e0f2fe'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.font = 'bold 42px sans-serif'; ctx.fillText(title, canvas.width / 2, canvas.height / 2 - 10); ctx.font = '24px sans-serif'; ctx.fillText(sub, canvas.width / 2, canvas.height / 2 + 38); };
      const frame = async (title, sub, media) => { draw(title, sub); if (media) { const el = document.createElement(media.type === 'photo' ? 'img' : 'video'); el.src = media.url; if (media.type === 'video') { el.muted = true; el.playsInline = true; await new Promise(resolve => { el.onloadeddata = resolve; el.onerror = resolve; setTimeout(resolve, 2000); }); el.play().catch(() => {}); } else await new Promise(resolve => { el.onload = resolve; el.onerror = resolve; setTimeout(resolve, 1500); }); const start = Date.now(); await new Promise(resolve => { const tick = () => { ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, canvas.width, canvas.height); const w = media.type === 'photo' ? el.naturalWidth : el.videoWidth, h = media.type === 'photo' ? el.naturalHeight : el.videoHeight; if (w && h) { const scale = Math.min(canvas.width / w, canvas.height / h); ctx.drawImage(el, (canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2, w * scale, h * scale); } ctx.fillStyle = '#001e'; ctx.fillRect(0, canvas.height - 88, canvas.width, 88); ctx.fillStyle = 'white'; ctx.textAlign = 'center'; ctx.font = 'bold 28px sans-serif'; ctx.fillText(title, canvas.width / 2, canvas.height - 48); ctx.font = '20px sans-serif'; ctx.fillText(sub, canvas.width / 2, canvas.height - 18); if (Date.now() - start < Math.max(1800, media.type === 'video' ? Math.min(el.duration || 3, 5) * 1000 : 1800)) requestAnimationFrame(tick); else resolve(); }; tick(); }); } else await new Promise(resolve => setTimeout(resolve, 1800)); };
      await frame('Suito Time-Walk', '水上バス乗船記念クルーズ');
      if (memories.length) { for (const memory of memories) await frame(memory.spot, new Date(memory.capturedAt).toLocaleDateString('ja-JP'), memory); }
      else { await new Promise(resolve => { const points = route.map(p => Array.isArray(p) ? p : [p.lng, p.lat]), lngs = points.map(p => p[0]).filter(Number.isFinite), lats = points.map(p => p[1]).filter(Number.isFinite), minX = Math.min(...lngs, 0), maxX = Math.max(...lngs, 1), minY = Math.min(...lats, 0), maxY = Math.max(...lats, 1), start = Date.now(); const tick = () => { draw('旅の思い出', 'Suito Time-Walk 水都クルーズ'); if (points.length > 1) { ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); const steps = Math.max(1, Math.ceil((points.length - 1) * Math.min((Date.now() - start) / 2200, 1))); for (let i = 0; i <= Math.min(steps, points.length - 1); i++) { const x = 100 + (points[i][0] - minX) / (maxX - minX || 1) * (canvas.width - 200), y = canvas.height - 120 - (points[i][1] - minY) / (maxY - minY || 1) * (canvas.height - 260); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); } if (Date.now() - start < 2200) requestAnimationFrame(tick); else resolve(); }; tick(); }); }
      await frame('水上バス限定', '水都クルーズ記念カード'); rec.stop(); const blob = await done, resultUrl = URL.createObjectURL(blob); setUrl(resultUrl); if (videoRef.current) videoRef.current.src = resultUrl; osc.stop(); await audio.close();
    } catch { setError('動画を生成できませんでした。お使いのブラウザーが動画録画に対応しているか確認してください。'); } finally { setBusy(false); }
  };
  const saveCard = () => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 900, 1200); g.addColorStop(0, '#075985'); g.addColorStop(1, '#7dd3fc'); x.fillStyle = g; x.fillRect(0, 0, 900, 1200); x.fillStyle = 'white'; x.textAlign = 'center'; x.font = 'bold 56px sans-serif'; x.fillText('水上バス限定', 450, 420); x.font = 'bold 72px sans-serif'; x.fillText('水都クルーズ', 450, 540); x.font = '36px sans-serif'; x.fillText(new Date().toLocaleDateString('ja-JP'), 450, 660); const a = document.createElement('a'); a.download = 'suito-cruise-card.png'; a.href = c.toDataURL('image/png'); a.click(); };
  return <div role="dialog" aria-modal="true" className="aquatic-modal-overlay" style={{ zIndex: 12000, padding: 12, alignItems: 'center' }}><section className="aquatic-modal-content" style={{ width: 'min(500px, 100%)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', padding: 16, background: '#fff', border: '1px solid #cbd5e1', boxShadow: '0 18px 50px #0f172a55', textAlign: 'left' }}><h2 style={{ fontSize: 22, marginTop: 2 }}>下船完了！乗船記念プレゼント</h2><article style={{ padding: 16, background: 'linear-gradient(135deg,#075985,#38bdf8)', color: 'white', borderRadius: 16 }}><h3>水上バス限定・水都クルーズ記念カード</h3><p>大阪の水辺を巡った乗船記念</p><button onClick={saveCard} style={tapButton}>記念カードを保存</button></article><p>撮影した思い出 {memories.length} 件</p>{url ? <video ref={videoRef} src={url} controls playsInline style={{ width: '100%', maxHeight: '35vh', background: '#0f172a', borderRadius: 12 }} /> : <canvas ref={canvasRef} width="1280" height="720" hidden />}{error && <p role="alert" style={{ color: '#9f1239' }}>{error}</p>}<div style={{ display: 'grid', gap: 10, marginTop: 12 }}><button disabled={busy} onClick={generate} style={tapButton}>{busy ? 'ダイジェストを生成中…' : 'ダイジェスト動画を生成'}</button>{url && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}><a href={url} download="suito-cruise-digest.webm" style={{ ...tapButton, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>動画をダウンロード</a><a href={url} target="_blank" rel="noreferrer" style={{ ...tapButton, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>別タブで開く／共有</a></div>}<button onClick={onClose} style={tapButton}>閉じる</button></div></section></div>;
}

const tapButton = { minHeight: 48, padding: '12px 16px', borderRadius: 12, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontWeight: 750, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' };
