import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const PRESENT_MODEL_URL = '/models/present.glb';

export const CRUISE_SPOTS = [
  { id: 'castle-water-view', name: '大阪城・水上ビューポイント', location: [135.5315, 34.6913] },
  { id: 'hall-water-view', name: '大阪市中央公会堂・水上ビューポイント', location: [135.5040, 34.6923] },
  { id: 'oap-water-view', name: 'OAP港・折り返しポイント', location: [135.5205, 34.7005] },
];

const cameraErrorMessage = (error) => {
  if (!window.isSecureContext) return 'カメラの利用にはHTTPS接続が必要です。';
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

function createProceduralPresent() {
  const group = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xbfefff, roughness: 0.35, metalness: 0.06 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xe8f9ff, roughness: 0.3, metalness: 0.06 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.25, metalness: 0.55 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.5), boxMat);
  group.add(box);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.28, 1.64), lidMat);
  lid.position.y = 0.69;
  group.add(lid);

  const ribbonV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 1.56), ribbonMat);
  group.add(ribbonV);
  const ribbonH = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.2, 0.22), ribbonMat);
  group.add(ribbonH);
  const lidRibbonV = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 1.7), ribbonMat);
  lidRibbonV.position.y = 0.69;
  group.add(lidRibbonV);
  const lidRibbonH = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.24), ribbonMat);
  lidRibbonH.position.y = 0.69;
  group.add(lidRibbonH);

  const bowGeo = new THREE.TorusGeometry(0.22, 0.07, 12, 28);
  const bowLeft = new THREE.Mesh(bowGeo, ribbonMat);
  bowLeft.position.set(-0.18, 0.97, 0);
  bowLeft.rotation.z = 0.6;
  group.add(bowLeft);
  const bowRight = new THREE.Mesh(bowGeo, ribbonMat);
  bowRight.position.set(0.18, 0.97, 0);
  bowRight.rotation.z = -0.6;
  group.add(bowRight);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), ribbonMat);
  knot.position.set(0, 0.97, 0);
  group.add(knot);

  return group;
}

function PresentBox3D({ onOpened }) {
  const containerRef = useRef(null);
  const onOpenedRef = useRef(onOpened);
  const burstRef = useRef(false);
  const [tapping, setTapping] = useState(false);

  useEffect(() => { onOpenedRef.current = onOpened; }, [onOpened]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let disposed = false;
    let frameId = null;
    let rootObject = null;
    let elapsed = 0;
    let burstStart = null;
    let notified = false;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0.8, 4.2);
    camera.lookAt(0, 0.15, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-2.5, 5, 4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 1.0);
    fill.position.set(3, 2, -2);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xbfe9ff, 0.8);
    rim.position.set(0, -3, -2);
    scene.add(rim);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const disposeObject = (object) => {
      object.traverse(node => {
        if (node.geometry) node.geometry.dispose();
        const materials = node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
        materials.forEach(material => {
          Object.values(material).forEach(value => { if (value && value.isTexture) value.dispose(); });
          material.dispose();
        });
      });
    };

    const swapRoot = (next) => {
      if (disposed) { disposeObject(next); return; }
      if (rootObject) { pivot.remove(rootObject); disposeObject(rootObject); }
      rootObject = next;
      pivot.add(next);
    };

    swapRoot(createProceduralPresent());

    const loader = new GLTFLoader();
    loader.load(PRESENT_MODEL_URL, gltf => {
      if (disposed) { disposeObject(gltf.scene); return; }
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
      const scale = 1.7 / maxDimension;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      swapRoot(model);
    }, undefined, () => { /* モデル未配置・読み込み失敗時は手続き型プレゼントを維持 */ });

    const applyFade = (value) => {
      if (!rootObject) return;
      rootObject.traverse(node => {
        const materials = node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
        materials.forEach(material => {
          material.transparent = true;
          material.opacity = value;
          material.depthWrite = value > 0.05;
        });
      });
    };

    const clock = new THREE.Clock();
    const animate = () => {
      if (disposed) return;
      frameId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      if (!burstRef.current) {
        pivot.rotation.y += dt * 0.75;
        pivot.rotation.z = Math.sin(elapsed * 0.9) * 0.05;
        pivot.position.y = Math.sin(elapsed * 1.5) * 0.1;
        pivot.scale.setScalar(1);
      } else {
        if (burstStart === null) burstStart = elapsed;
        const t = Math.min((elapsed - burstStart) / 0.62, 1);
        pivot.rotation.y += dt * (1 + t * 22);
        pivot.position.y = Math.sin(elapsed * 1.5) * 0.1 + t * 0.35;
        pivot.scale.setScalar(1 + t * 1.4);
        applyFade(1 - t);
        if (t >= 1 && !notified) {
          notified = true;
          onOpenedRef.current?.();
        }
      }

      renderer.render(scene, camera);
    };
    frameId = window.requestAnimationFrame(animate);

    const resize = () => {
      const width = container.clientWidth || 300;
      const height = container.clientHeight || 210;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    resize();

    return () => {
      disposed = true;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      observer?.disconnect();
      if (rootObject) disposeObject(rootObject);
      renderer.dispose();
      renderer.forceContextLoss?.();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  const handleTap = () => {
    if (burstRef.current) return;
    burstRef.current = true;
    setTapping(true);
  };

  return <div className="cruise-present-stage" role="button" tabIndex={0} aria-label="プレゼントを開ける" onClick={handleTap} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); handleTap(); } }}><div ref={containerRef} className="cruise-present-canvas" /><p className="cruise-present-hint" style={{ opacity: tapping ? 0 : 1 }}>タップしてプレゼントを開ける ✨</p></div>;
}

export function CruiseGiftModal({ memories, route, onClose, onRegisterCard }) {
  const canvasRef = useRef(null), videoRef = useRef(null), registeredRef = useRef(false);
  const urlRef = useRef(''), digestPromiseRef = useRef(null);
  const [busy, setBusy] = useState(false), [url, setUrl] = useState(''), [error, setError] = useState(''), [step, setStep] = useState('present');
  const photos = memories.filter(memory => memory.type === 'photo');
  const today = new Date();
  const dateLabel = today.toLocaleDateString('ja-JP');
  const steps = ['present', 'card', 'media'];
  const stepIndex = steps.indexOf(step);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  useEffect(() => {
    if (step !== 'card' || registeredRef.current) return;
    registeredRef.current = true;
    onRegisterCard?.();
  }, [step, onRegisterCard]);
  const triggerDownload = (href, filename) => {
    if (!href) return;
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };
  const downloadAllPhotos = () => {
    photos.forEach((photo, index) => window.setTimeout(() => triggerDownload(photo.url, `suito-cruise-photo-${index + 1}.jpg`), index * 250));
  };
  const generate = () => {
    if (urlRef.current) return Promise.resolve(urlRef.current);
    if (digestPromiseRef.current) return digestPromiseRef.current;
    const promise = (async () => {
    setBusy(true); setError('');
    try {
      const canvas = canvasRef.current, ctx = canvas.getContext('2d'), stream = canvas.captureStream(30);
      const audio = new AudioContext(), dest = audio.createMediaStreamDestination(), osc = audio.createOscillator(); osc.frequency.value = 1; osc.connect(dest); osc.start(); dest.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
      const done = new Promise(resolve => { rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType || 'video/webm' })); }); rec.start();
      const draw = (title, sub, color = '#075985') => { ctx.fillStyle = '#e0f2fe'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.font = 'bold 42px sans-serif'; ctx.fillText(title, canvas.width / 2, canvas.height / 2 - 10); ctx.font = '24px sans-serif'; ctx.fillText(sub, canvas.width / 2, canvas.height / 2 + 38); };
      const frame = async (title, sub, media) => { draw(title, sub); if (media) { const el = document.createElement(media.type === 'photo' ? 'img' : 'video'); el.src = media.url; if (media.type === 'video') { el.muted = true; el.playsInline = true; await new Promise(resolve => { el.onloadeddata = resolve; el.onerror = resolve; setTimeout(resolve, 2000); }); el.play().catch(() => {}); } else await new Promise(resolve => { el.onload = resolve; el.onerror = resolve; setTimeout(resolve, 1500); }); const start = Date.now(); await new Promise(resolve => { const tick = () => { ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, canvas.width, canvas.height); const w = media.type === 'photo' ? el.naturalWidth : el.videoWidth, h = media.type === 'photo' ? el.naturalHeight : el.videoHeight; if (w && h) { const scale = Math.min(canvas.width / w, canvas.height / h); ctx.drawImage(el, (canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2, w * scale, h * scale); } ctx.fillStyle = '#001e'; ctx.fillRect(0, canvas.height - 88, canvas.width, 88); ctx.fillStyle = 'white'; ctx.textAlign = 'center'; ctx.font = 'bold 28px sans-serif'; ctx.fillText(title, canvas.width / 2, canvas.height - 48); ctx.font = '20px sans-serif'; ctx.fillText(sub, canvas.width / 2, canvas.height - 18); if (Date.now() - start < Math.max(1800, media.type === 'video' ? Math.min(el.duration || 3, 5) * 1000 : 1800)) requestAnimationFrame(tick); else resolve(); }; tick(); }); } else await new Promise(resolve => setTimeout(resolve, 1800)); };
      await frame('Suito Time-Walk', '今回のクルーズの思い出');
      if (memories.length) { for (const memory of memories) await frame(memory.spot, new Date(memory.capturedAt).toLocaleDateString('ja-JP'), memory); }
      else { await new Promise(resolve => { const points = route.map(p => Array.isArray(p) ? p : [p.lng, p.lat]), lngs = points.map(p => p[0]).filter(Number.isFinite), lats = points.map(p => p[1]).filter(Number.isFinite), minX = Math.min(...lngs, 0), maxX = Math.max(...lngs, 1), minY = Math.min(...lats, 0), maxY = Math.max(...lats, 1), start = Date.now(); const tick = () => { draw('旅の思い出', 'Suito Time-Walk 水都クルーズ'); if (points.length > 1) { ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); const steps = Math.max(1, Math.ceil((points.length - 1) * Math.min((Date.now() - start) / 2200, 1))); for (let i = 0; i <= Math.min(steps, points.length - 1); i++) { const x = 100 + (points[i][0] - minX) / (maxX - minX || 1) * (canvas.width - 200), y = canvas.height - 120 - (points[i][1] - minY) / (maxY - minY || 1) * (canvas.height - 260); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); } if (Date.now() - start < 2200) requestAnimationFrame(tick); else resolve(); }; tick(); }); }
      await frame('水上バス限定', '水都クルーズ記念カード'); rec.stop(); const blob = await done, resultUrl = URL.createObjectURL(blob); setUrl(resultUrl); urlRef.current = resultUrl; if (videoRef.current) videoRef.current.src = resultUrl; osc.stop(); await audio.close();
      return resultUrl;
    } catch { setError('動画を保存できませんでした。お使いのブラウザーが動画録画に対応しているか確認してください。'); throw new Error('digest-generation-failed'); } finally { setBusy(false); }
    })();
    const guarded = promise.finally(() => { digestPromiseRef.current = null; });
    digestPromiseRef.current = guarded;
    return guarded;
  };
  useEffect(() => {
    if (step === 'card' || step === 'media') generate().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const downloadDigest = async () => {
    try {
      const href = await generate();
      triggerDownload(href, 'suito-cruise-digest.webm');
    } catch { /* エラーは generate 内で表示済み */ }
  };
  const saveCard = () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 900, 1200);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.55, '#E8F6FC'); g.addColorStop(1, '#d6edf9');
    x.fillStyle = g; x.fillRect(0, 0, 900, 1200);
    x.strokeStyle = '#CBE8F5'; x.lineWidth = 16; x.strokeRect(28, 28, 844, 1144);
    x.strokeStyle = '#E3B34E'; x.lineWidth = 4; x.strokeRect(52, 52, 796, 1096);
    x.fillStyle = '#1B5E7A'; x.textAlign = 'center';
    x.font = 'bold 40px "Noto Sans JP", sans-serif'; x.fillText('水上バス限定', 450, 380);
    x.font = 'bold 62px "Noto Sans JP", sans-serif'; x.fillText('水都クルーズ', 450, 486);
    x.font = 'bold 62px "Noto Sans JP", sans-serif'; x.fillText('記念カード', 450, 566);
    x.fillStyle = '#5b93a8'; x.font = '30px "Noto Sans JP", sans-serif'; x.fillText(dateLabel, 450, 668);
    x.fillStyle = '#E3B34E'; x.beginPath(); x.arc(450, 790, 54, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ffffff'; x.font = 'bold 50px "Noto Sans JP", sans-serif'; x.fillText('水都', 450, 808);
    x.fillStyle = '#1B5E7A'; x.font = '26px "Noto Sans JP", sans-serif'; x.fillText('大阪の水辺を巡った乗船記念', 450, 920);
    triggerDownload(c.toDataURL('image/png'), 'suito-cruise-card.png');
  };
  return (
    
    <div role="dialog" aria-modal="true" className="aquatic-modal-overlay" style={{ zIndex: 12000, padding: 12, alignItems: 'center' }}>
      <section className="aquatic-modal-content cruise-gift-modal" style={{ width: 'min(500px, 100%)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', padding: '18px 16px 16px', textAlign: 'left' }}>
        <header className="cruise-gift-head">
          <p className="cruise-gift-eyebrow">DISEMBARK COMPLETE</p>
          <h2 className="cruise-gift-title">乗船記念プレゼント</h2>
          <div className="cruise-gift-steps" aria-label={`ステップ ${stepIndex + 1} / ${steps.length}`}>
            {steps.map((key, index) => <span key={key} className={`cruise-gift-dot${index < stepIndex ? ' done' : ''}${step === key ? ' active' : ''}`} aria-hidden="true" />)}
          </div>
        </header>
        <canvas ref={canvasRef} width="1280" height="720" hidden />
        {step === 'present' && (
          <div className="cruise-present-step">
            <PresentBox3D onOpened={() => setStep('card')} />
            <button type="button" onClick={onClose} className="cruise-btn-ghost">閉じる</button>
          </div>
        )}
        {step === 'card' && (
          <div className="cruise-present-reveal cruise-card-step">
            <article className="cruise-gift-card">
              <span className="cruise-gift-card-tag">水上バス限定</span>
              <span className="cruise-gift-card-emblem" aria-hidden="true">
                <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#1B5E7A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 15.5h18l-2.1 4.2H5.1L3 15.5Z" />
                  <path d="M6.5 15.5V9h11v6.5" />
                  <path d="M9.5 9V6.2h5V9" />
                  <path d="M12 3.2v3" />
                  <path d="M3 19.7c1.6 1 3.2 1 4.8 0 1.6 1 3.2 1 4.8 0 1.6 1 3.2 1 4.8 0 1 0 2 0 2.6-.3" />
                </svg>
              </span>
              <h3>大阪水上バス限定記念カード</h3>
              <p>水都大阪の水辺を巡った記念</p>
              <span className="cruise-gift-card-date">{dateLabel}</span>
            </article>
            <div className="cruise-registered-badge" role="status">図鑑に登録されました！</div>
            <div className="cruise-card-actions">
              <button type="button" onClick={saveCard} className="cruise-btn-secondary">限定カードを保存</button>
              <button type="button" onClick={() => setStep('media')} className="cruise-btn-primary">次へ →</button>
            </div>
          </div>
        )}
        {step === 'media' && (
          <div className="cruise-present-reveal cruise-media-step">
            <section className="cruise-media-panel">
              <h3>ダイジェスト動画</h3>
              <p className="cruise-media-sub">今回のクルーズの思い出を1本の動画にまとめました</p>
              {url && <video ref={videoRef} src={url} controls playsInline className="cruise-digest-preview" />}
              {busy && !url && <p className="cruise-media-preparing" role="status">ダイジェスト動画を準備しています…</p>}
              {error && <p role="alert" className="cruise-media-error">{error}</p>}
              <div className="cruise-media-actions">
                <button type="button" onClick={downloadDigest} className="cruise-btn-primary" style={{ gap: 8 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3v12" />
                    <path d="m7 10 5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  <span>ダイジェスト動画をダウンロード</span>
                </button>
              </div>
            </section>
            <section className="cruise-media-panel">
              <h3>撮影した写真 <span className="cruise-media-count">{photos.length}枚</span></h3>
              {photos.length ? (
                <>
                  <div className="cruise-photo-grid">
                    {photos.map((photo, index) => (
                      <figure key={photo.id} className="cruise-photo-thumb">
                        <img src={photo.url} alt={`${photo.spot} ${index + 1}`} />
                        <button type="button" onClick={() => triggerDownload(photo.url, `suito-cruise-photo-${index + 1}.jpg`)}>保存</button>
                      </figure>
                    ))}
                  </div>
                  <button type="button" onClick={downloadAllPhotos} className="cruise-btn-secondary cruise-btn-block">すべての写真をダウンロード</button>
                </>
              ) : <p className="cruise-media-empty">今回の乗船では写真の撮影がありませんでした。</p>}
            </section>
            <button type="button" onClick={onClose} className="cruise-btn-primary cruise-btn-complete">完了してマップに戻る</button>
          </div>
        )}
      </section>
    </div>
  );
}

const tapButton = { minHeight: 48, padding: '12px 16px', borderRadius: 12, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontWeight: 750, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' };
