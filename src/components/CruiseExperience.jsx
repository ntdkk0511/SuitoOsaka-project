import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useTranslation } from '../contexts/LanguageContext.jsx';
import { playShutterSound } from '../utils/shutterSound.js';

export const PRESENT_MODEL_URL = '/models/present.glb';

export const CRUISE_SPOTS = [
  { id: 'castle-water-view', name: '大阪城・水上ビューポイント', location: [135.5315, 34.6913] },
  { id: 'hall-water-view', name: '大阪市中央公会堂・水上ビューポイント', location: [135.5040, 34.6923] },
  { id: 'oap-water-view', name: 'OAP港・折り返しポイント', location: [135.5205, 34.7005] },
];

const cameraErrorMessage = (error) => {
  if (!window.isSecureContext) return 'カメラの利用にはHTTPS接続が必要です。';
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'カメラへのアクセスが許可されていません。ブラウザーのサイト設定でカメラを許可してください。';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'カメラが見つかりません。';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'カメラをほかのアプリが使用中の可能性があります。使用中のアプリを閉じて再度お試しください。';
  return 'カメラを起動できませんでした。カメラの許可・HTTPS接続を確認してください。';
};

const VIDEO_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

const findSupportedVideoMimeType = () => {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined' || !window.MediaRecorder.isTypeSupported) return '';
  return VIDEO_MIME_CANDIDATES.find(type => {
    try { return window.MediaRecorder.isTypeSupported(type); } catch { return false; }
  }) || '';
};

const safeStopRecorder = (recorder) => {
  if (!recorder || recorder.state === 'inactive') return;
  try { recorder.stop(); } catch { return; }
};

const acquireCameraStream = async () => {
  const videoAttempts = [
    { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    { facingMode: { ideal: 'environment' } },
  ];
  let lastError = null;
  for (const videoConstraints of videoAttempts) {
    for (const audio of [true, false]) {
      try { return await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio }); }
      catch (e) { lastError = e; }
    }
  }
  throw lastError || new Error('CameraUnavailable');
};

const formatDuration = (totalSeconds) => `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;

const AR_MODEL_URL = '/models/mascot.glb';
const AR_MIN_SCALE = 0.2;
const AR_MAX_SCALE = 3;
const AR_SCALE_STEP = 0.05;

const clampARScale = (value) => Math.min(AR_MAX_SCALE, Math.max(AR_MIN_SCALE, value));
const getPointerDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const disposeThreeScene = (root) => {
  if (!root) return;
  root.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    const materials = node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
    materials.forEach(material => {
      Object.values(material).forEach(value => { if (value && value.isTexture) value.dispose(); });
      material.dispose();
    });
  });
};

const drawVideoCover = (ctx, video, outW, outH) => {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const outputAspect = outW / outH;
  const videoAspect = vw / vh;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (videoAspect > outputAspect) {
    sw = vh * outputAspect;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / outputAspect;
    sy = (vh - sh) / 2;
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
};

export function CruiseCameraModal({ spot, onClose, onSave, initialAction = null, approachSpot = null, onOpenQuiz, onDismissApproach }) {
  const { t } = useTranslation();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const [mode, setMode] = useState(initialAction === 'video' ? 'video' : 'photo');
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [captureFeedback, setCaptureFeedback] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const switchingCameraRef = useRef(false);

  const arCanvasRef = useRef(null);
  const arRendererRef = useRef(null);
  const arSceneRef = useRef(null);
  const arCameraRef = useRef(null);
  const arPivotRef = useRef(null);
  const arFrameRef = useRef(null);
  const arScaleRef = useRef(1);
  const arRotationRef = useRef(0);
  const arEnabledRef = useRef(false);
  const arPointersRef = useRef(new Map());
  const arDragRef = useRef(null);
  const arPinchRef = useRef(null);
  const arCompositeRafRef = useRef(null);
  const arCompositeStreamRef = useRef(null);
  const [arEnabled, setArEnabled] = useState(false);
  const [arScale, setArScale] = useState(1);
  const [arRotation, setArRotation] = useState(0);
  const [arError, setArError] = useState('');

  const stopStream = () => {
    const stream = streamRef.current;
    if (stream) { stream.getTracks().forEach(track => track.stop()); streamRef.current = null; }
  };

  const stopArCompositeStream = () => {
    if (arCompositeRafRef.current !== null) { window.cancelAnimationFrame(arCompositeRafRef.current); arCompositeRafRef.current = null; }
    const stream = arCompositeStreamRef.current;
    if (stream) { stream.getVideoTracks().forEach(track => track.stop()); arCompositeStreamRef.current = null; }
  };

  const clearRecordTimer = () => { if (recordTimerRef.current) { clearInterval(recordTimerRef.current); recordTimerRef.current = null; } };

  const emitMemory = (blob, type) => {
    if (!blob) return;
    onSave?.({
      id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
      spot: spot?.name || '水上バスクルーズ',
      type,
      blob,
      url: URL.createObjectURL(blob),
      mimeType: blob.type || (type === 'photo' ? 'image/jpeg' : 'video/webm'),
      capturedAt: new Date().toISOString(),
    });
  };

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('この環境ではカメラを利用できません。HTTPS接続とカメラの許可を確認してください。'); return; }
      try {
        const stream = await acquireCameraStream();
        if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play?.().catch(() => {}); }
        if (mountedRef.current) { setReady(true); setError(''); }
      } catch (e) { if (mountedRef.current) setError(cameraErrorMessage(e)); }
    };
    start();
    return () => {
      active = false; mountedRef.current = false;
      clearRecordTimer();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; recorder.ondataavailable = null; safeStopRecorder(recorder); }
      stopArCompositeStream();
      stopStream();
    };
  }, []);

  const switchCamera = async () => {
    if (switchingCameraRef.current || recording) return;
    switchingCameraRef.current = true;
    setIsSwitchingCamera(true);
    const previousFacingMode = facingMode;
    const nextFacingMode = previousFacingMode === 'environment' ? 'user' : 'environment';
    const video = videoRef.current;
    const previousStream = streamRef.current;
    setReady(false);
    if (previousStream) previousStream.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (video) video.srcObject = null;
    await new Promise(resolve => window.setTimeout(resolve, 100));
    const attach = async (stream) => {
      if (!mountedRef.current || !videoRef.current) { stream.getTracks().forEach(track => track.stop()); return false; }
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      return true;
    };
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacingMode }, audio: false });
      } catch (firstError) {
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const videoInputs = devices.filter(device => device.kind === 'videoinput');
        const oldDeviceId = previousStream?.getVideoTracks?.()[0]?.getSettings?.().deviceId;
        const alternate = videoInputs.find(device => device.deviceId && device.deviceId !== oldDeviceId) || videoInputs.find(device => device.deviceId);
        try {
          stream = alternate
            ? await navigator.mediaDevices.getUserMedia({ video: { deviceId: { ideal: alternate.deviceId } }, audio: false })
            : await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
      }
      if (await attach(stream)) { setFacingMode(nextFacingMode); setReady(true); setError(''); }
    } catch {
      try {
        const restored = await navigator.mediaDevices.getUserMedia({ video: { facingMode: previousFacingMode }, audio: false });
        if (await attach(restored)) { setFacingMode(previousFacingMode); setReady(true); setError(''); }
      } catch (restoreError) {
        if (mountedRef.current) { setReady(false); setError(cameraErrorMessage(restoreError)); }
      }
    } finally {
      switchingCameraRef.current = false;
      if (mountedRef.current) setIsSwitchingCamera(false);
    }
  };

  useEffect(() => { arEnabledRef.current = arEnabled; }, [arEnabled]);
  useEffect(() => { arScaleRef.current = arScale; }, [arScale]);
  useEffect(() => { arRotationRef.current = arRotation; }, [arRotation]);

  useEffect(() => {
    if (!arEnabled) return undefined;
    const canvas = arCanvasRef.current;
    if (!canvas) return undefined;

    let disposed = false;
    let loadedModel = null;
    const arPointers = arPointersRef.current;
    setArError('');

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.pointerEvents = 'auto';
    renderer.domElement.style.touchAction = 'none';
    arRendererRef.current = renderer;

    const scene = new THREE.Scene();
    arSceneRef.current = scene;

    scene.add(new THREE.AmbientLight(0xffffff, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-2.5, 4.5, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 20;
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -3;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xe0f2fe, 0.9);
    fill.position.set(3, 2, -2);
    scene.add(fill);

    const pivot = new THREE.Group();
    pivot.scale.setScalar(1);
    scene.add(pivot);
    arPivotRef.current = pivot;

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);
    arCameraRef.current = camera;

    const syncSize = () => {
      if (disposed) return;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width || window.innerWidth || 1;
      const height = rect.height || window.innerHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };

    syncSize();
    window.addEventListener('resize', syncSize);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(canvas);
    }

    const loader = new GLTFLoader();
    loader.load(AR_MODEL_URL, gltf => {
      if (disposed) { disposeThreeScene(gltf.scene); return; }
      loadedModel = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(loadedModel);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
      const scale = 1 / maxDimension;
      loadedModel.scale.setScalar(scale);
      loadedModel.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      loadedModel.traverse(node => {
        if (!node.isMesh) return;
        node.castShadow = true;
        node.receiveShadow = true;
      });
      pivot.add(loadedModel);

      const shadowReceiver = new THREE.Mesh(
        new THREE.PlaneGeometry(4, 4),
        new THREE.ShadowMaterial({ opacity: 0.22 })
      );
      shadowReceiver.rotation.x = -Math.PI / 2;
      shadowReceiver.position.y = -((size.y * scale) / 2) - 0.02;
      shadowReceiver.receiveShadow = true;
      pivot.add(shadowReceiver);
    }, undefined, error => {
      if (!disposed) {
        console.error('AR mascot model failed to load', error);
        setArError('ARマスコットを読み込めませんでした。');
      }
    });

    const renderFrame = () => {
      if (disposed) return;
      pivot.scale.setScalar(arScaleRef.current);
      pivot.rotation.y = THREE.MathUtils.degToRad(arRotationRef.current);
      renderer.render(scene, camera);
      arFrameRef.current = window.requestAnimationFrame(renderFrame);
    };
    renderFrame();

    return () => {
      disposed = true;
      if (arFrameRef.current !== null) { window.cancelAnimationFrame(arFrameRef.current); arFrameRef.current = null; }
      window.removeEventListener('resize', syncSize);
      resizeObserver?.disconnect();
      disposeThreeScene(scene);
      renderer.dispose();
      arRendererRef.current = null;
      arSceneRef.current = null;
      arCameraRef.current = null;
      arPivotRef.current = null;
      arPointers.clear();
      arDragRef.current = null;
      arPinchRef.current = null;
    };
  }, [arEnabled]);

  const getARWorldPoint = (clientX, clientY, planeZ = 0) => {
    const canvas = arCanvasRef.current;
    const camera = arCameraRef.current;
    if (!canvas || !camera) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1)
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ);
    const point = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, point) ? point : null;
  };

  const beginARDragFromRemainingPointer = () => {
    const pivot = arPivotRef.current;
    const entries = [...arPointersRef.current.entries()];
    if (!pivot || entries.length !== 1) return;
    const [pointerId, pointer] = entries[0];
    const startWorld = getARWorldPoint(pointer.x, pointer.y, pivot.position.z);
    if (!startWorld) return;
    arDragRef.current = { pointerId, startWorld, startPos: pivot.position.clone() };
  };

  const handleARPointerDown = (event) => {
    event.preventDefault();
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { }
    arPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (arPointersRef.current.size === 1) beginARDragFromRemainingPointer();
    else if (arPointersRef.current.size === 2) {
      const [a, b] = [...arPointersRef.current.values()];
      arPinchRef.current = { startDistance: getPointerDistance(a, b) || 1, startScale: arScaleRef.current };
      arDragRef.current = null;
    }
  };

  const updateARScale = (value) => {
    const next = clampARScale(Number(value) || AR_MIN_SCALE);
    arScaleRef.current = next;
    setArScale(next);
  };

  const updateARRotation = (value) => {
    const next = Number(value) || 0;
    arRotationRef.current = next;
    setArRotation(next);
  };

  const handleARPointerMove = (event) => {
    if (!arPointersRef.current.has(event.pointerId)) return;
    event.preventDefault();
    arPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pivot = arPivotRef.current;
    if (!pivot) return;

    if (arPointersRef.current.size >= 2 && arPinchRef.current) {
      const [a, b] = [...arPointersRef.current.values()];
      const distance = getPointerDistance(a, b);
      if (distance > 0) updateARScale(arPinchRef.current.startScale * (distance / arPinchRef.current.startDistance));
      return;
    }

    const drag = arDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const currentWorld = getARWorldPoint(event.clientX, event.clientY, pivot.position.z);
    if (!currentWorld) return;
    const delta = currentWorld.clone().sub(drag.startWorld);
    pivot.position.x = drag.startPos.x + delta.x;
    pivot.position.y = drag.startPos.y + delta.y;
    pivot.position.z = drag.startPos.z;
  };

  const handleARPointerUp = (event) => {
    arPointersRef.current.delete(event.pointerId);
    try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { }
    arPinchRef.current = null;
    arDragRef.current = null;
    beginARDragFromRemainingPointer();
  };

  const toggleARMascot = () => {
    const next = !arEnabledRef.current;
    arEnabledRef.current = next;
    setArEnabled(next);
    if (next) return;
    arScaleRef.current = 1;
    arRotationRef.current = 0;
    setArScale(1);
    setArRotation(0);
    arPointersRef.current.clear();
    arDragRef.current = null;
    arPinchRef.current = null;
    setArError('');
  };

  const composeCameraFrame = (targetCanvas) => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) return false;
    const rect = video.getBoundingClientRect();
    const stageWidth = rect.width || video.videoWidth;
    const stageHeight = rect.height || video.videoHeight;
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    const outputWidth = Math.max(1, Math.round(stageWidth * outputScale));
    const outputHeight = Math.max(1, Math.round(stageHeight * outputScale));
    if (targetCanvas.width !== outputWidth) targetCanvas.width = outputWidth;
    if (targetCanvas.height !== outputHeight) targetCanvas.height = outputHeight;
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return false;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, outputWidth, outputHeight);
    if (facingMode === 'user') {
      ctx.save(); ctx.translate(outputWidth, 0); ctx.scale(-1, 1);
      drawVideoCover(ctx, video, outputWidth, outputHeight); ctx.restore();
    } else drawVideoCover(ctx, video, outputWidth, outputHeight);
    const arCanvas = arCanvasRef.current;
    if (arEnabledRef.current && arCanvas && arCanvas.width > 0 && arCanvas.height > 0) {
      ctx.drawImage(arCanvas, 0, 0, outputWidth, outputHeight);
    }
    return true;
  };

  const takePhoto = () => {
    const v = videoRef.current;
    if (!v?.videoWidth || !v?.videoHeight) { setError('映像の準備ができていません。少し待ってからお試しください。'); return; }
    if (arEnabledRef.current) {
      const canvas = document.createElement('canvas');
      if (!composeCameraFrame(canvas)) { setError('写真を保存できませんでした。'); return; }
      playShutterSound();
      canvas.toBlob(blob => { if (blob) { emitMemory(blob, 'photo'); if (mountedRef.current) { setError(''); setCaptureFeedback(true); window.setTimeout(() => setCaptureFeedback(false), 1050); } } }, 'image/jpeg', 0.98);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth; canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) { setError('写真を保存できませんでした。'); return; }
    if (facingMode === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    playShutterSound();
    canvas.toBlob(blob => { if (blob) { emitMemory(blob, 'photo'); if (mountedRef.current) { setError(''); setCaptureFeedback(true); window.setTimeout(() => setCaptureFeedback(false), 1050); } } }, 'image/jpeg', 0.95);
  };

  const startRecording = () => {
    const stream = streamRef.current;
    if (!stream || !ready) { setError('カメラの準備ができていません。少し待ってからお試しください。'); return; }
    if (typeof window === 'undefined' || !window.MediaRecorder) { setError('このブラウザーでは動画撮影に対応していません。写真撮影をお試しください。'); return; }
    const mimeType = findSupportedVideoMimeType();
    let recorder;
    let recorderStream = stream;

    if (arEnabledRef.current) {
      const canvas = document.createElement('canvas');
      if (!composeCameraFrame(canvas)) { setError('動画撮影を開始できませんでした。'); return; }
      if (typeof canvas.captureStream !== 'function') { setError('このブラウザーではAR動画の合成録画に対応していません。'); return; }
      const renderStream = canvas.captureStream(30);
      stream.getAudioTracks().forEach(track => renderStream.addTrack(track));
      arCompositeStreamRef.current = renderStream;
      recorderStream = renderStream;
      const renderComposite = () => {
        composeCameraFrame(canvas);
        arCompositeRafRef.current = window.requestAnimationFrame(renderComposite);
      };
      arCompositeRafRef.current = window.requestAnimationFrame(renderComposite);
    }

    try { recorder = new MediaRecorder(recorderStream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 8000000 }); }
    catch {
      try { recorder = new MediaRecorder(recorderStream, { videoBitsPerSecond: 8000000 }); }
      catch { stopArCompositeStream(); setError('動画撮影を開始できませんでした。このブラウザーが動画録画に対応しているか確認してください。'); return; }
    }
    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (event) => { if (event.data && event.data.size) chunksRef.current.push(event.data); };
    recorder.onstop = () => {
      clearRecordTimer();
      stopArCompositeStream();
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || 'video/webm' });
      chunksRef.current = [];
      if (mountedRef.current) { setRecording(false); setElapsedSeconds(0); setError(''); }
      if (blob.size) emitMemory(blob, 'video');
    };
    recorder.onerror = () => { if (mountedRef.current) setError('動画撮影中にエラーが発生しました。'); };
    try { recorder.start(); }
    catch { stopArCompositeStream(); setError('動画撮影を開始できませんでした。'); return; }
    setRecording(true); setElapsedSeconds(0); setError('');
    const startedAt = Date.now();
    clearRecordTimer();
    recordTimerRef.current = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
  };

  const stopRecording = () => { clearRecordTimer(); safeStopRecorder(recorderRef.current); };

  const handleClose = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; recorder.ondataavailable = null; safeStopRecorder(recorder); }
    clearRecordTimer();
    stopArCompositeStream();
    stopStream();
    onClose?.();
  };

  const shutterAction = mode === 'photo' ? takePhoto : recording ? stopRecording : startRecording;

  return (
      <div role="dialog" aria-modal="true" className="cruise-camera-overlay">
      {captureFeedback && <div className="camera-capture-flash" aria-hidden="true"/>}
      <video ref={videoRef} autoPlay playsInline muted className="cruise-camera-video" style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : 'scaleX(1)' }} />
      {arEnabled && (
        <canvas
          ref={arCanvasRef}
          className="cruise-ar-canvas"
          preserveDrawingBuffer="true"
          aria-label={t('ARマスコット')}
          onPointerDown={handleARPointerDown}
          onPointerMove={handleARPointerMove}
          onPointerUp={handleARPointerUp}
          onPointerCancel={handleARPointerUp}
        />
      )}
      <div className="cruise-camera-scrim-top" aria-hidden="true" />
      <div className="cruise-camera-scrim-bottom" aria-hidden="true" />
      <div className="cruise-camera-top">
        {approachSpot && (
          <div className="cruise-camera-approach" role="status">
            <button type="button" className="cruise-camera-approach-open" onClick={() => onOpenQuiz?.(approachSpot)}>
              <span aria-hidden="true">✨</span> {t(approachSpot.name)}{t('エリアに接近中！')} <span className="cruise-camera-approach-cta">{t('クイズに挑戦')} →</span>
            </button>
            {onDismissApproach && <button type="button" className="cruise-camera-approach-close" aria-label={t('通知を閉じる')} onClick={() => onDismissApproach(approachSpot.id)}>×</button>}
          </div>
        )}
        {recording && (
          <div className="cruise-camera-rec" aria-live="polite">
            <span className="cruise-camera-rec-dot" aria-hidden="true" />
            <span className="cruise-camera-rec-label">REC</span>
            <span className="cruise-camera-timer">{formatDuration(elapsedSeconds)}</span>
          </div>
        )}
        {!ready && !error && <p className="cruise-camera-status">{t('カメラを起動しています…')}</p>}
        {error && <p className="cruise-camera-error" role="alert">{t(error)}</p>}
      </div>
      <p className="cruise-camera-spot">{t(spot?.name || '水上バスクルーズ')}</p>
      <div className="cruise-camera-bottom">
        <div className="cruise-camera-modes" role="tablist" aria-label={t('撮影モード')}>
          <button type="button" role="tab" aria-selected={mode === 'photo'} className={`cruise-camera-mode${mode === 'photo' ? ' is-active' : ''}`} disabled={recording} onClick={() => setMode('photo')}>{t('写真')}</button>
          <button type="button" role="tab" aria-selected={mode === 'video'} className={`cruise-camera-mode${mode === 'video' ? ' is-active' : ''}`} disabled={recording} onClick={() => setMode('video')}>{t('動画')}</button>
        </div>
        <div className="cruise-camera-controls">
          <button type="button" className="cruise-camera-switch" aria-label={t('カメラ切り替え')} title={t('カメラ切り替え')} disabled={!ready || isSwitchingCamera || recording} onClick={switchCamera}>
            <svg className={`cruise-camera-switch-icon${isSwitchingCamera ? ' is-spinning' : ''}`} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
              <path d="M17 13h-4a4 4 0 0 0-4 4v14a4 4 0 0 0 4 4h22a4 4 0 0 0 4-4V17a4 4 0 0 0-4-4h-4l-3-4h-8l-3 4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <circle cx="24" cy="24" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M10 10a18 18 0 0 1 27 4m1-7v7h-7M38 38a18 18 0 0 1-27-4m-1 7v-7h7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className={`cruise-camera-ar-toggle${arEnabled ? ' is-active' : ''}`} aria-label="AR" aria-pressed={arEnabled} title={t('ARマスコット')} onClick={toggleARMascot}>AR</button>
          <button type="button" className={`cruise-camera-shutter${recording ? ' is-recording' : ''}${mode === 'video' ? ' is-video' : ''}`} aria-label={recording ? t('録画停止') : mode === 'video' ? t('録画開始') : t('撮影する')} disabled={!ready} onClick={shutterAction}>
            <span className="cruise-camera-shutter-core" aria-hidden="true" />
          </button>
          <button type="button" className="cruise-camera-close" aria-label={t('閉じる')} onClick={handleClose}>×</button>
        </div>
      </div>
      {arEnabled && (
        <div className="cruise-ar-panel">
          <label className="cruise-ar-control cruise-ar-size-control">
            <span>{t('大きさ')}</span>
            <input type="range" min={AR_MIN_SCALE} max={AR_MAX_SCALE} step={AR_SCALE_STEP} value={arScale} onChange={(event) => updateARScale(event.target.value)} />
          </label>
          <label className="cruise-ar-control cruise-ar-rotation-control">
            <span>{t('向き')}</span>
            <input type="range" min={-180} max={180} step={1} value={arRotation} onChange={(event) => updateARRotation(event.target.value)} />
          </label>
          {arError && <p className="cruise-ar-error" role="alert">{t(arError)}</p>}
        </div>
      )}
    </div>
  );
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
  const { t } = useTranslation();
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

  return <div className="cruise-present-stage" role="button" tabIndex={0} aria-label={t('プレゼントを開ける')} onClick={handleTap} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); handleTap(); } }}><div ref={containerRef} className="cruise-present-canvas" /><p className="cruise-present-hint" style={{ opacity: tapping ? 0 : 1 }}>{t('タップしてプレゼントを開ける')} <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 2v5m0 10v5M2 12h5m10 0h5M4.9 4.9l3.5 3.5m7.2 7.2 3.5 3.5m0-14.2-3.5 3.5m-7.2 7.2-3.5 3.5" /></svg></p></div>;
}

export function CruiseGiftModal({ memories, route, onClose, onRegisterCard }) {
  const { language, t } = useTranslation();
  const canvasRef = useRef(null), videoRef = useRef(null), registeredRef = useRef(false);
  const urlRef = useRef(''), digestPromiseRef = useRef(null);
  const [busy, setBusy] = useState(false), [url, setUrl] = useState(''), [error, setError] = useState(''), [step, setStep] = useState('present');
  const [orientation, setOrientation] = useState('portrait');
  const photos = memories.filter(memory => memory.type === 'photo');
  const videos = memories.filter(memory => memory.type === 'video');
  const today = new Date();
  const localeByLanguage = { ja: 'ja-JP', en: 'en-US', zh: 'zh-CN', ko: 'ko-KR' };
  const dateLabel = today.toLocaleDateString(localeByLanguage[language] || 'ja-JP');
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
  const videoExtension = (memory) => {
    const mime = String(memory.mimeType || memory.blob?.type || '').toLowerCase();
    if (mime.includes('mp4')) return 'mp4';
    if (mime.includes('ogg')) return 'ogv';
    if (mime.includes('webm')) return 'webm';
    if (mime.includes('quicktime')) return 'mov';
    return 'webm';
  };
  const downloadAllVideos = () => {
    videos.forEach((video, index) => window.setTimeout(() => triggerDownload(video.url, `suito-cruise-video-${index + 1}.${videoExtension(video)}`), index * 250));
  };
  const generate = () => {
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = ''; setUrl(''); }
    if (digestPromiseRef.current) return digestPromiseRef.current;
    const promise = (async () => {
    setBusy(true); setError('');
    try {
      const canvas = canvasRef.current;
      canvas.width = orientation === 'portrait' ? 720 : 1280;
      canvas.height = orientation === 'portrait' ? 1280 : 720;
      const ctx = canvas.getContext('2d'), stream = canvas.captureStream(30);
      const audio = new AudioContext(), dest = audio.createMediaStreamDestination(), osc = audio.createOscillator(); osc.frequency.value = 1; osc.connect(dest); osc.start(); dest.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
      const done = new Promise(resolve => { rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType || 'video/webm' })); }); rec.start();
      const wrapText = (text, maxWidth, font, maxLines = 2) => { ctx.font = font; const words = String(text || '').split(/\s+/); const lines = []; let line = ''; for (const word of words) { const next = line ? `${line} ${word}` : word; if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next; } if (line) lines.push(line); return lines.slice(0, maxLines); };
      const watercolor = () => { ctx.fillStyle = '#FCFAF5'; ctx.fillRect(0, 0, canvas.width, canvas.height); for (const [x,y,r,color] of [[150,130,260,'rgba(130,208,248,.24)'],[1100,600,320,'rgba(168,237,224,.24)'],[640,360,220,'rgba(248,220,148,.20)']]) { const g=ctx.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,color); g.addColorStop(1,'rgba(255,255,255,0)'); ctx.fillStyle=g; ctx.fillRect(0,0,canvas.width,canvas.height); } };
      const draw = (title, sub, color = '#1B5E7A') => { watercolor(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const lines = wrapText(title, canvas.width - 120, 'bold 48px sans-serif'); ctx.fillStyle = color; lines.forEach((line,i)=>ctx.fillText(line,canvas.width/2,canvas.height/2-35+(i-(lines.length-1)/2)*58)); ctx.font='26px sans-serif'; wrapText(sub,canvas.width-140,'26px sans-serif',2).forEach((line,i)=>ctx.fillText(line,canvas.width/2,canvas.height/2+65+i*34)); };
      const frame = async (title, sub, media) => { draw(title, sub); if (media) { const el = document.createElement(media.type === 'photo' ? 'img' : 'video'); el.src = media.url; if (media.type === 'video') { el.muted = true; el.playsInline = true; await new Promise(resolve => { el.onloadeddata = resolve; el.onerror = resolve; setTimeout(resolve, 2000); }); el.play().catch(() => {}); } else await new Promise(resolve => { el.onload = resolve; el.onerror = resolve; setTimeout(resolve, 1500); }); const start = Date.now(); await new Promise(resolve => { const tick = () => { watercolor(); const w = media.type === 'photo' ? el.naturalWidth : el.videoWidth, h = media.type === 'photo' ? el.naturalHeight : el.videoHeight; const box={x:36,y:36,w:canvas.width-72,h:canvas.height-72}; if(w&&h){const scale=Math.min(box.w/w,box.h/h),dw=w*scale,dh=h*scale,x=(canvas.width-dw)/2,y=(canvas.height-dh)/2;ctx.shadowColor='rgba(27,94,122,.18)';ctx.shadowBlur=24;ctx.fillStyle='rgba(255,255,255,.52)';ctx.fillRect(x-14,y-14,dw+28,dh+28);ctx.shadowBlur=0;ctx.drawImage(el,x,y,dw,dh);} if(Date.now()-start<Math.max(3000,media.type==='video'?Math.min(el.duration||3,30)*1000:3000))requestAnimationFrame(tick);else resolve();};tick(); }); } else await new Promise(resolve => setTimeout(resolve, 1800)); };
      await frame(t('旅の思い出'), t('今回のクルーズの思い出'));
      if (memories.length) { for (const memory of memories) await frame('', '', memory); }
      else { await new Promise(resolve => { const points = route.map(p => Array.isArray(p) ? p : [p.lng, p.lat]), lngs = points.map(p => p[0]).filter(Number.isFinite), lats = points.map(p => p[1]).filter(Number.isFinite), minX = Math.min(...lngs, 0), maxX = Math.max(...lngs, 1), minY = Math.min(...lats, 0), maxY = Math.max(...lats, 1), start = Date.now(); const tick = () => { draw(t('旅の思い出'), 'Suito Time-Walk'); if (points.length > 1) { ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); const steps = Math.max(1, Math.ceil((points.length - 1) * Math.min((Date.now() - start) / 2200, 1))); for (let i = 0; i <= Math.min(steps, points.length - 1); i++) { const x = 100 + (points[i][0] - minX) / (maxX - minX || 1) * (canvas.width - 200), y = canvas.height - 120 - (points[i][1] - minY) / (maxY - minY || 1) * (canvas.height - 260); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); } if (Date.now() - start < 2200) requestAnimationFrame(tick); else resolve(); }; tick(); }); }
      await frame(t('水上バス限定'), t('大阪水上バス限定記念カード')); rec.stop(); const blob = await done, resultUrl = URL.createObjectURL(blob); setUrl(resultUrl); urlRef.current = resultUrl; if (videoRef.current) videoRef.current.src = resultUrl; osc.stop(); await audio.close();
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
  }, [step, orientation]);
  const downloadDigest = async () => {
    try {
      const href = await generate();
      triggerDownload(href, 'suito-cruise-digest.webm');
    } catch { /* エラーは generate 内で表示済み */ }
  };
  const saveCard = async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
    const x = c.getContext('2d');
    const image = new Image(); image.src = '/images/water-bus/congratulations.jpeg';
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
    const scale = Math.min(900 / image.naturalWidth, 1200 / image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    x.drawImage(image, (900 - width) / 2, (1200 - height) / 2, width, height);
    triggerDownload(c.toDataURL('image/png'), 'suito-cruise-card.png');
  };
  const shareCard = async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
    const x = c.getContext('2d');
    try {
      const image = new Image(); image.src = '/images/water-bus/congratulations.jpeg';
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
      const scale = Math.min(900 / image.naturalWidth, 1200 / image.naturalHeight);
      const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
      x.drawImage(image, (900 - width) / 2, (1200 - height) / 2, width, height);
      const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
      const file = blob && new File([blob], 'suito-cruise-card.png', { type: 'image/png' });
      const data = { title: t('大阪水上バス乗船記念'), text: t('大阪水上バス乗船記念') };
      if (file && navigator.share && navigator.canShare?.({ files: [file] })) { await navigator.share({ ...data, files: [file] }); return; }
      if (navigator.share) { await navigator.share({ ...data, url: window.location.href }); return; }
      if (blob) { const objectUrl = URL.createObjectURL(blob); triggerDownload(objectUrl, 'suito-cruise-card.png'); setTimeout(() => URL.revokeObjectURL(objectUrl), 1000); }
      window.alert(t('共有に対応していないため、記念カードを保存しました。保存した画像を共有してください。'));
    } catch (error) {
      if (error?.name === 'AbortError') return;
      try { await saveCard(); } catch { /* fall through to guidance */ }
      window.alert(t('共有に失敗しました。記念カードを保存して共有してください。'));
    }
  };
  /*
    const g = x.createLinearGradient(0, 0, 900, 1200);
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
  */
  return (
    
    <div role="dialog" aria-modal="true" className="aquatic-modal-overlay" style={{ zIndex: 12000, padding: 12, alignItems: 'center' }}>
      <section className="aquatic-modal-content cruise-gift-modal" style={{ width: 'min(500px, 100%)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', padding: '18px 16px 16px', textAlign: 'left' }}>
        <header className="cruise-gift-head">
          <p className="cruise-gift-eyebrow">{t('DISEMBARK COMPLETE')}</p>
          <h2 className="cruise-gift-title">{t('乗船記念プレゼント')}</h2>
          <div className="cruise-gift-steps" aria-label={`${t('ステップ')} ${stepIndex + 1} / ${steps.length}`}>
            {steps.map((key, index) => <span key={key} className={`cruise-gift-dot${index < stepIndex ? ' done' : ''}${step === key ? ' active' : ''}`} aria-hidden="true" />)}
          </div>
        </header>
        <canvas ref={canvasRef} width="1280" height="720" hidden />
        {step === 'present' && (
          <div className="cruise-present-step">
            <PresentBox3D onOpened={() => setStep('card')} />
          </div>
        )}
        {step === 'card' && (
          <div className="cruise-present-reveal cruise-card-step">
            <article className="cruise-gift-card">
              <img src="/images/water-bus/congratulations.jpeg" alt={t('水都クルーズ記念カード')} style={{ display: 'block', width: 'min(100%, 250px)', aspectRatio: '3 / 4', objectFit: 'contain', objectPosition: 'center', margin: '0 auto 8px', borderRadius: 12 }} />
              <h3>{t('大阪水上バス乗船記念')}</h3>
              <span className="cruise-gift-card-date">{dateLabel}</span>
            </article>
            <div className="cruise-registered-badge" role="status">{t('図鑑に登録されました！')}</div>
            <div className="cruise-card-actions">
              <div className="cruise-card-icon-actions">
                <button type="button" onClick={saveCard} aria-label={t('乗船記念カードを保存')} title={t('乗船記念カードを保存')}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3" /></svg></button>
                <button type="button" onClick={shareCard} aria-label={t('乗船記念カードを共有')} title={t('乗船記念カードを共有')}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4" /></svg></button>
              </div>
              <button type="button" onClick={() => setStep('media')} className="cruise-btn-primary">{t('次へ')} →</button>
            </div>
          </div>
        )}
        {step === 'media' && (
          <div className="cruise-present-reveal cruise-media-step">
            <section className="cruise-media-panel">
              <h3>{t('ダイジェスト動画')}</h3>
              <p className="cruise-media-sub">{t('今回のクルーズの思い出を1本の動画にまとめました')}</p>
              <div className="cruise-orientation-toggle" role="group" aria-label={t('動画の向き')}>
                <button type="button" aria-pressed={orientation === 'portrait'} className={orientation === 'portrait' ? 'active' : ''} onClick={() => setOrientation('portrait')}>{t('縦（9:16）')}</button>
                <button type="button" aria-pressed={orientation === 'landscape'} className={orientation === 'landscape' ? 'active' : ''} onClick={() => setOrientation('landscape')}>{t('横（16:9）')}</button>
              </div>
              {url && <video ref={videoRef} src={url} controls playsInline className={`cruise-digest-preview ${orientation}`} />}
              {busy && !url && <p className="cruise-media-preparing" role="status">{t('ダイジェスト動画を準備しています…')}</p>}
              {error && <p role="alert" className="cruise-media-error">{t(error)}</p>}
              <div className="cruise-media-actions">
                <button type="button" onClick={downloadDigest} className="cruise-btn-primary" style={{ gap: 8 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3v12" />
                    <path d="m7 10 5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  <span>{t('動画をダウンロード')}</span>
                </button>
              </div>
            </section>
            <section className="cruise-media-panel">
              <h3>{t('撮影した写真')} <span className="cruise-media-count">{photos.length}{t('枚')}</span></h3>
              {photos.length ? (
                <>
                  <div className="cruise-photo-grid">
                    {photos.map((photo, index) => (
                      <figure key={photo.id} className="cruise-photo-thumb">
                        <img src={photo.url} alt={`${t(photo.spot)} ${index + 1}`} />
                        <button type="button" onClick={() => triggerDownload(photo.url, `suito-cruise-photo-${index + 1}.jpg`)}>{t('保存')}</button>
                      </figure>
                    ))}
                  </div>
                  <button type="button" onClick={downloadAllPhotos} className="cruise-btn-secondary cruise-btn-block">{t('すべての写真をダウンロード')}</button>
                </>
              ) : <p className="cruise-media-empty">{t('今回の乗船では写真の撮影が')}<br />{t('ありませんでした。')}</p>}
            </section>
            <section className="cruise-media-panel">
              <h3>{t('撮影した動画')} <span className="cruise-media-count">{videos.length}{t('本')}</span></h3>
              {videos.length ? (
                <>
                  <div className="cruise-video-grid">
                    {videos.map((video, index) => (
                      <figure key={video.id} className="cruise-video-thumb">
                        <video src={video.url} controls playsInline preload="metadata" />
                        <button type="button" onClick={() => triggerDownload(video.url, `suito-cruise-video-${index + 1}.${videoExtension(video)}`)}>{t('保存')}</button>
                      </figure>
                    ))}
                  </div>
                  <button type="button" onClick={downloadAllVideos} className="cruise-btn-secondary cruise-btn-block">{t('すべての動画をダウンロード')}</button>
                </>
              ) : <p className="cruise-media-empty">{t('今回の乗船では動画の撮影が')}<br />{t('ありませんでした。')}</p>}
            </section>
            <button type="button" onClick={onClose} className="cruise-btn-primary cruise-btn-complete">{t('戻る')}</button>
          </div>
        )}
      </section>
    </div>
  );
}
