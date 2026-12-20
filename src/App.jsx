import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as mapboxgl from 'mapbox-gl/esm';
import 'mapbox-gl/dist/mapbox-gl.css';

import { auth, db, googleProvider } from './firebase';
import { 
  signInAnonymously, 
  onAuthStateChanged, 
  linkWithPopup, 
  EmailAuthProvider, 
  linkWithCredential,
  unlink,
  reload,
  signInWithEmailAndPassword,
  signOut
} from 'firebase/auth';
import { doc, setDoc, updateDoc, getDoc, collection, query, where, orderBy, limit, onSnapshot, runTransaction } from 'firebase/firestore';

import { SPOTS_DATA } from './constants/spots';
import { isWithinRadius } from './utils/geo';
import { useGeolocation } from './hooks/useGeolocation';
import { normalizeCruisedLocations, useVisitedLocations } from './hooks/useVisitedLocations';
import { getBuddyMemberColor, useFogOverlay } from './hooks/useFogOverlay';
import { useStepCounter } from './hooks/useStepCounter';
import { canClaimSpotPoints, recordSpotClaim } from './utils/cooldown';
import { AQUA_LINER_ROUTE, AQUA_LINER_ROUTE_B, AQUA_LINER_ROUTE_C, calculateSpeedKmH, isValidWaterBusSpeed } from './utils/waterRoute';
import { isUsableCoordinate, locationForMap, mapCoordinate, normalizeLocation, normalizeLocations, sanitizeBuddyData } from './utils/buddyData';
import { playSpotArrivalFeedback } from './utils/feedbackSound';
import { createMascotLayer } from './utils/createMascotLayer';
import { applyCozyMapStyle } from './utils/mapStyle';
import { drawBuildingArtLayer } from './utils/createBuildingArtLayer';

const isWaterBusPier = (spot) => Boolean(spot && (
  spot.id === 'osaka-castle-pier' ||
  spot.name === '\u5927\u962a\u57ce\u6e2f\uff08\u6c34\u4e0a\u30d0\u30b9\u4e57\u308a\u5834\uff09'
));

import Splash from './components/Splash';
import Header from './components/Header';
import BottomDock from './components/BottomDock';
import QuizModal from './components/QuizModal';
//import ARViewport from './components/ARViewport';
import LiquidGlassDock from './components/LiquidGlassDock';
import MyPageView from './components/MyPageView';
import { EncyclopediaModal } from './components/EncyclopediaModal';
import CouponUseModal from './components/CouponUseModal';
import WaterBusCruiseEffect from './components/WaterBusCruiseEffect';
import WaterBusQRModal from './components/WaterBusQRModal';
import { CruiseCameraModal, CruiseGiftModal, CRUISE_SPOTS } from './components/CruiseExperience';
import { getDistanceMeters } from './utils/waterRoute';
import CardPackModal from './components/CardPackModal';
import ZoheikyokuSurvey from './components/ZoheikyokuSurvey';
import { ENABLE_COUPON_FEATURE, ENABLE_ZOHEIKYOKU_SURVEY } from './config/debugFlags';
import { SURVEY_DONE_KEY, SURVEY_SESSION_KEY } from './utils/surveyStorage';
import BuddyShakeModal from './components/BuddyShakeModal';
import RankRosette from './components/RankRosette';
import CruiseTimeline from './components/CruiseTimeline';
import CornerMascotOverlay from './components/CornerMascotOverlay';
import CruiseDebugPanel from './components/CruiseRouteDebugPanel';
import { useTranslation } from './contexts/LanguageContext.jsx';
import { SHOW_CRUISE_DEBUG_PANEL, SHOW_DISTANCE_LIMIT_TOGGLE } from './config/debugFlags';

mapboxgl.setAccessToken(import.meta.env.VITE_MAPBOX_TOKEN);

const DEFAULT_CENTER = [135.5036, 34.6932];
const DEFAULT_WALK_ZOOM = 16.5;
const LAST_KNOWN_LOCATION_KEY = 'last_known_location';
const isWithinOsakaMapBounds = coordinate => Array.isArray(coordinate) && coordinate.length >= 2
  && Number.isFinite(Number(coordinate[0])) && Number.isFinite(Number(coordinate[1]))
  && Number(coordinate[0]) >= OSAKA_HIRAKATA_BOUNDS[0][0] && Number(coordinate[0]) <= OSAKA_HIRAKATA_BOUNDS[1][0]
  && Number(coordinate[1]) >= OSAKA_HIRAKATA_BOUNDS[0][1] && Number(coordinate[1]) <= OSAKA_HIRAKATA_BOUNDS[1][1];

// 前回起動時に保存した現在地があれば、中央公会堂ではなくその座標を初期中心にする。
const readLastKnownLocation = () => {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_LOCATION_KEY);
    if (!raw) return DEFAULT_CENTER;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length >= 2) {
      const lng = Number(parsed[0]);
      const lat = Number(parsed[1]);
      if (isUsableCoordinate(lat, lng) && isWithinOsakaMapBounds([lng, lat])) return [lng, lat];
    }
  } catch {
    // 壊れたキャッシュは無視してフォールバックする
  }
  return DEFAULT_CENTER;
};
const readStoredUserLocation = () => {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length < 2) return null;
    const lng = Number(parsed[0]);
    const lat = Number(parsed[1]);
    if (isUsableCoordinate(lat, lng) && isWithinOsakaMapBounds([lng, lat])) return [lng, lat];
  } catch {
    return null;
  }
  return null;
};
const CRUISE_ROUTE_CHECKPOINTS = [
  { id: 'route-osaka-castle', name: '大阪城', location: [135.5265001, 34.6915609] },
  { id: 'route-hachikenya', name: '八軒屋船着き場', location: [135.51637, 34.6911375] },
  { id: 'route-nakanoshima', name: '中之島公園', location: [135.5092, 34.6912] },
  { id: 'route-central-hall', name: '中央公会堂', location: [135.5040, 34.6923] },
  { id: 'route-mint', name: '造幣局', location: [135.5228, 34.6950] }
];
const CRUISE_QUIZ_CHECKPOINT_IDS = new Set([
  'route-osaka-castle',
  'route-hachikenya',
  'route-mint',
]);
const CRUISE_AUTO_CLEAR_CHECKPOINT_IDS = new Set([
  'route-nakanoshima',
  'route-central-hall',
]);
const CRUISE_ROUTE_ID_BY_LEGACY_SPOT = {
  'castle-water-view': 'route-osaka-castle',
  'hall-water-view': 'route-central-hall',
  'oap-water-view': 'route-mint'
};
const checkpointAreaName = (name) => String(name || '').replace(/\s*[（(][^）)]*[）)]\s*$/u, '');
const CRUISE_ROUTE_QUIZ_SPOT_IDS = {
  'route-osaka-castle': 'cruise-osaka-castle',
  'route-hachikenya': 'cruise-hachikenya-pier',
  'route-nakanoshima': 'cruise-nakanishima-park',
  'route-central-hall': 'cruise-central-hall',
  'route-mint': 'cruise-zouheikyoku',
};
const CRUISE_ROUTE_SOURCE_SPOT_IDS = {
  'route-osaka-castle': 'osaka-castle',
  'route-hachikenya': 'hachikenya-pier',
  'route-nakanoshima': 'nakanishima-park',
  'route-central-hall': 'central-hall',
  'route-mint': 'zouheikyoku',
};
const CRUISE_SPOTS_DATA = Object.entries(CRUISE_ROUTE_SOURCE_SPOT_IDS).map(([checkpointId, sourceId]) => {
  const source = SPOTS_DATA.find(spot => spot.id === sourceId);
  const waterBusCardImages = {
    'route-osaka-castle': '/images/water-bus/osaka-castle_bus.jpeg',
    'route-hachikenya': '/images/water-bus/hachikenya_bus.jpeg',
    'route-mint': '/images/water-bus/zouhei-bus.jpeg',
  };
  const cruiseImages = {
    'route-osaka-castle': 'osaka-castle-pier.webp',
    'route-nakanoshima': 'nakanoshimapark.webp',
    'route-central-hall': 'osakacentralhall.webp',
    'route-mint': 'zouheikyoku.webp',
  };
  return {
    ...source,
    id: CRUISE_ROUTE_QUIZ_SPOT_IDS[checkpointId],
    checkpointId,
    ...(waterBusCardImages[checkpointId] ? { waterBusCardImage: waterBusCardImages[checkpointId] } : {}),
    ...(cruiseImages[checkpointId] ? { ukiyoeImage: `/images/spots-illust/${cruiseImages[checkpointId]}` } : {}),
  };
}).filter(spot => spot.name && Array.isArray(spot.lngLat));
const CRUISE_DEBUG_SPOT_NAMES = {
  'route-osaka-castle': '\u5927\u962a\u57ce',
  'route-hachikenya': '\u516b\u8ed2\u5bb6\u8239\u7740\u304d\u5834',
  'route-nakanoshima': '\u4e2d\u4e4b\u5cf6\u516c\u5712',
  'route-central-hall': '\u4e2d\u592e\u516c\u4f1a\u5802',
  'route-mint': '\u9020\u5e63\u5c40',
};
const CRUISE_DEBUG_SPOTS = CRUISE_ROUTE_CHECKPOINTS.map(point => ({
  id: point.id,
  name: CRUISE_DEBUG_SPOT_NAMES[point.id] || point.name,
  lngLat: point.location,
  checkpointId: point.id,
}));
const CRUISE_DEBUG_ROUTE = [
  ...AQUA_LINER_ROUTE,
  ...AQUA_LINER_ROUTE_B.slice(0, -1).reverse(),
  [135.5180, 34.6918],
  ...AQUA_LINER_ROUTE_C.slice(1),
];
// Keep cruise checkpoint instances out of the normal map. The source landmarks
// remain ordinary spots; cruise mode uses separate `cruise-*` ids for them.
const CRUISE_CHECKPOINT_SPOT_IDS = new Set(Object.values(CRUISE_ROUTE_QUIZ_SPOT_IDS));
const MAIN_SPOTS_DATA = SPOTS_DATA.filter(spot =>
  !CRUISE_CHECKPOINT_SPOT_IDS.has(spot.id) && spot.id !== 'hachikenya-pier'
);
const CRUISE_ROUTE_ID_BY_QUIZ_SPOT = Object.fromEntries(
  Object.entries(CRUISE_ROUTE_QUIZ_SPOT_IDS).map(([checkpointId, spotId]) => [spotId, checkpointId])
);

// 大阪市から枚方市までをカバーする表示領域を設定
const OSAKA_HIRAKATA_BOUNDS = [
  [135.30, 34.48], // 堺市南西部
  [135.78, 34.80]  // 枚方市・京都市東部
];

// スプラッシュは最短1.5秒演出し、位置確定＋移動後描画完了（または最大6秒）でフェードアウトする。
const SPLASH_MIN_DURATION_MS = 1500;
const CRUISE_VIEWPOINT_RADIUS_METERS = 100;
const CRUISE_FEATURED_SPOT_RADIUS_METERS = 100;
const SPLASH_MAX_DURATION_MS = 8500;
const SPLASH_FADE_DURATION_MS = 500;

const SPLASH_PRELOAD_IMAGES = [
  '/images/spot-locked.png',
  '/images/spot-cleared.png',
  '/images/ikarimark.png',
  '/images/user-pin.png',
  '/images/aqualiner.png'
];
const SPLASH_PRELOAD_MODEL = '/models/mascot.glb';

const COUPONS_DATA = [
  { id: 'cosmos-50', title: 'ドラッグストア コスモス 50円引き', description: '対象店舗でのお買い物に使えるクーポン', price: 100, icon: '🛍️' },
  { id: 'cafe-100', title: '水都カフェ 100円OFFクーポン', description: '中之島・北浜エリアの提携カフェでドリンク100円引き', price: 100, icon: '☕' },
  { id: 'aqualiner-10', title: '大阪水上バス（アクアライナー）乗船料 10%OFF', description: '大阪城港・八軒家浜船着場窓口で提示', price: 300, icon: '🛳️' },
  { id: 'hirakata-sweets', title: '枚方宿 歴史街道 お土産・和菓子 1品プレゼント', description: '枚方公園〜枚方市駅周辺の提携和菓子店で使用可能', price: 200, icon: '🍡' },
];

function CruiseCameraTrigger({ onClick }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="cruise-camera-trigger"
      onClick={onClick}
      aria-label={t('撮影する')}
    >
      <img
        src="/images/camerabutton.png"
        alt=""
        aria-hidden="true"
        className="cruise-camera-trigger-img"
        draggable={false}
      />
    </button>
  );
}
export default function App() {
  const { t, language } = useTranslation();
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const fogOverlayRef = useRef(null);
  const buildingArtCanvasRef = useRef(null);
  const buildingPaperRef = useRef(null);
  const markersRef = useRef({});
  const userMarkerRef = useRef(null);
  const mascotLayerRef = useRef(null);
  const cruiseRouteMarkersRef = useRef([]);
  const preloadedImagesRef = useRef([]);

  const initialCenterRef = useRef(null);
  if (!initialCenterRef.current) initialCenterRef.current = readLastKnownLocation();
  const initialPositionSettledRef = useRef(false);
  const postMoveIdleRef = useRef(false);
  const splashVisibleRef = useRef(true);
  const isFirstRenderRef = useRef(true);

  // 初回は概算位置を素早く取得し、その後は高精度なwatchPositionで追従する。
  const { location: gpsLocation, positionInfo, resolved: initialGeolocationResolved, setLocation: setGpsLocation } = useGeolocation();
  const [testLocation, setTestLocation] = useState(null);
  const userLocation = testLocation || gpsLocation;

  // 歩数を計測
  const [isCruising, setIsCruising] = useState(() => localStorage.getItem('tw_is_cruising') === 'true');
  const { steps } = useStepCounter(userLocation, isCruising, positionInfo);

  const prevProcessedStepsRef = useRef(
    parseInt(localStorage.getItem('tw_processed_steps') || '0', 10)
  );

  // 保存データを読み込み
  const [score, setScore] = useState(() => parseInt(localStorage.getItem('tw_score') || '420', 10));
  const scoreRef = useRef(score);
  const [mainClearedSpots, setMainClearedSpots] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tw_cleared_spots') || '[]').filter(id => MAIN_SPOTS_DATA.some(spot => spot.id === id)); }
    catch { return []; }
  });
  const [cruiseClearedSpots, setCruiseClearedSpots] = useState(() => JSON.parse(localStorage.getItem('tw_cruise_cleared_spots') || '[]'));
  const clearedSpots = isCruising ? cruiseClearedSpots : mainClearedSpots;
  const setClearedSpots = updater => (isCruising ? setCruiseClearedSpots : setMainClearedSpots)(updater);
  const [obtainedCards, setObtainedCards] = useState(() => {
    const saved = JSON.parse(localStorage.getItem('tw_obtained_cards') || '{}');
    const legacyCleared = JSON.parse(localStorage.getItem('tw_cleared_spots') || '["central-hall"]');
    const today = new Date();
    const date = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
    legacyCleared.forEach(id => { if (!saved[id]) saved[id] = { obtainedAt: date, isBuddyClear: false }; });
    return saved;
  });
  const [nickname, setNickname] = useState(() => localStorage.getItem('tw_nickname') || `水都冒険者_${Math.floor(1000 + Math.random() * 9000)}`);
  const [userPoints, setUserPoints] = useState(() => Number(localStorage.getItem('tw_user_points') ?? 120));

  // 水上バスの状態
  const [isFollowingUser, setIsFollowingUser] = useState(true);
  const isFollowingUserRef = useRef(true);
  const lastCruiseFollowRef = useRef({ center: null, time: 0 });
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [showWaterBusQR, setShowWaterBusQR] = useState(false);
  const [cruiseStartedAt,setCruiseStartedAt]=useState(() => Number(localStorage.getItem('tw_cruise_started_at')) || null);
  const [cruiseMemories,setCruiseMemories]=useState(() => { try { return JSON.parse(localStorage.getItem('tw_cruise_memories') || '[]'); } catch { return []; } });
  const [activeCruiseSpot,setActiveCruiseSpot]=useState(null);
  const [showCruiseCamera,setShowCruiseCamera]=useState(false);
  const [showCruiseGift,setShowCruiseGift]=useState(false);
  const [showDisembarkConfirm,setShowDisembarkConfirm]=useState(false);
  const [visitedCruiseSpots,setVisitedCruiseSpots]=useState(() => { try { return JSON.parse(localStorage.getItem('tw_cruise_visited_spots') || '[]'); } catch { return []; } });
  const [selectedCruiseCameraSpot,setSelectedCruiseCameraSpot]=useState(null);
  const [selectedCruiseCameraAction,setSelectedCruiseCameraAction]=useState(null);
  const [dismissedApproachSpotId,setDismissedApproachSpotId]=useState(null);
  const [approachSwipeX, setApproachSwipeX] = useState(0);
  const approachSwipeRef = useRef(null);
  const [cruiseToast,setCruiseToast]=useState(null);
  const cruiseAudioContextRef = useRef(null);
  const cruiseNotifiedCheckpointsRef = useRef(new Set((() => { try { return JSON.parse(localStorage.getItem('tw_cruise_notified_checkpoints') || '[]'); } catch { return []; } })()));
  useEffect(() => {
    if (!cruiseToast) return undefined;
    const timer = window.setTimeout(() => setCruiseToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [cruiseToast]);
  const prevLocationRef = useRef(null);
  const prevTimeRef = useRef(Date.now());
  const returningFromCruiseRef = useRef(false);
  const wasCruisingRef = useRef(false);
  const prevSelectedSpotIdRef = useRef(MAIN_SPOTS_DATA[0]?.id || 'central-hall');

  // タブの状態
  const [activeTab, setActiveTab] = useState('map');

  // スプラッシュはメイン画面をブロックせず、最前面オーバーレイとして重ねる。
  const [showSplash, setShowSplash] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const mapReadyRef = useRef(false);
  const mapLoadReadyRef = useRef(false);
  const mapIdleReadyRef = useRef(false);
  const watercolorReadyRef = useRef(false);
  const spotPinsReadyRef = useRef(false);
  const mascotReadyRef = useRef(false);
  const latestUserLocationRef = useRef(null);
  const returnToCruiseLocationRef = useRef(false);
  const splashMinElapsedRef = useRef(false);
  const splashTimedOutRef = useRef(false);
  const splashExitStartedRef = useRef(false);
  const splashCheckRef = useRef(null);
  const initialGeolocationResolvedRef = useRef(false);

  const [selectedSpotId, setSelectedSpotId] = useState(MAIN_SPOTS_DATA[0]?.id || 'central-hall');
  const [isManuallySelected, setIsManuallySelected] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const answerLockRef = useRef(false);
  const [feedbackCorrect, setFeedbackCorrect] = useState(false);
  const [dockDismissed, setDockDismissed] = useState(false);
  const [distanceLimitEnabled, setDistanceLimitEnabled] = useState(SHOW_DISTANCE_LIMIT_TOGGLE ? true : true);
  const [packSpotId, setPackSpotId] = useState(null);
  const [packBuddyClear, setPackBuddyClear] = useState(false);
  const [showCardPack, setShowCardPack] = useState(false);
  const [showZoheikyokuSurvey, setShowZoheikyokuSurvey] = useState(false);
  const [showAR, setShowAR] = useState(false);
  const [isEncyclopediaOpen, setIsEncyclopediaOpen] = useState(false);
  const [quizSelected, setQuizSelected] = useState(null);
  const [quizFeedback, setQuizFeedback] = useState('');
  const [isFlash, setIsFlash] = useState(false);
  const [showARSuccess, setShowARSuccess] = useState(false);

  // クーポン選択モーダルの状態
  const [selectedCoupon, setSelectedCoupon] = useState(null);
  const [pendingCoupon, setPendingCoupon] = useState(null);
  const [showCouponHistory, setShowCouponHistory] = useState(false);

  // Firebase
  const [user, setUser] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const authUidRef = useRef(null);
  const loadedProfileUidRef = useRef(null);
  const [ranking, setRanking] = useState([]);
  const isRegisteredUser = Boolean(user && !user.isAnonymous && user.providerData?.length);
  const [showBuddyModal, setShowBuddyModal] = useState(false);
  const [buddy, setBuddy] = useState(null);
  const [initialJoinRoom, setInitialJoinRoom] = useState('');

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'encyclopedia') {
      setIsEncyclopediaOpen(true);
    } else {
      setIsEncyclopediaOpen(false);
    }
  };

  // 歩数をポイントに換算
  const addScore = (amount) => {
    const previousScore = scoreRef.current;
    const nextScore = previousScore + amount;
    scoreRef.current = nextScore;
    setScore(nextScore);
    const milestonesCrossed = Math.floor(nextScore / 100) - Math.floor(previousScore / 100);
    if (milestonesCrossed > 0) setUserPoints((points) => points + milestonesCrossed * 10);
  };

  useEffect(() => {
    const STEPS_PER_SCORE = 10;
    const currentDiff = steps - prevProcessedStepsRef.current;
    if (currentDiff >= STEPS_PER_SCORE) {
      const scoreUnits = Math.floor(currentDiff / STEPS_PER_SCORE);
      prevProcessedStepsRef.current += scoreUnits * STEPS_PER_SCORE;
      localStorage.setItem('tw_processed_steps', prevProcessedStepsRef.current.toString());
      addScore(scoreUnits * (buddy ? 5 : 1));
    }
  }, [steps, buddy]);

  const { visitedLocations, setVisitedLocations, cruisedLocations, setCruisedLocations } = useVisitedLocations(userLocation, isCruising, mapRef);
  const officialSpotIds = useMemo(() => new Set(MAIN_SPOTS_DATA.map(spot => spot.id)), []);
  const clearedCheckpointIds = useMemo(() => [...new Set((Array.isArray(mainClearedSpots) ? mainClearedSpots : [])
    .filter(id => typeof id === 'string' && officialSpotIds.has(id)))], [mainClearedSpots, officialSpotIds]);

  const fogRadiiRef = useRef({
    'central-hall': clearedSpots.includes('central-hall') ? 80 : 0,
    'nakanishima-park': clearedSpots.includes('nakanishima-park') ? 80 : 0,
    'osaka-castle-pier': clearedSpots.includes('osaka-castle-pier') ? 80 : 0
  });
  useEffect(() => {
    fogRadiiRef.current = Object.fromEntries([...MAIN_SPOTS_DATA, ...CRUISE_SPOTS_DATA].map(spot => [spot.id, clearedSpots.includes(spot.id) ? 80 : 0]));
    updateFogPosition?.();
  }, [clearedSpots]);

  // 霧の表示を更新
  const markWatercolorReady = useCallback(() => {
    if (watercolorReadyRef.current) return;
    watercolorReadyRef.current = true;
    splashCheckRef.current?.();
  }, []);

  const { updateFogPosition } = useFogOverlay({
    mapRef,
    fogOverlayRef,
    clearedSpots,
    mainClearedSpots,
    mainSpots: MAIN_SPOTS_DATA,
    cruiseSpots: CRUISE_SPOTS_DATA,
    visitedLocations,
    ownVisitedLocations: visitedLocations,
    peerTrails: buddy?.peers?.slice(0, 2).map((peer, index) => ({
      uid: peer.uid,
      color: getBuddyMemberColor(index + 1).solid,
      points: normalizeLocations(peer.visitedLocations).length
        ? normalizeLocations(peer.visitedLocations)
        : (normalizeLocation(peer.location) ? [normalizeLocation(peer.location)] : []),
      clearedSpotIds: (Array.isArray(peer.clearedSpotIds) ? peer.clearedSpotIds : (Array.isArray(peer.clearedSpots) ? peer.clearedSpots : []))
        .filter(id => typeof id === 'string' && officialSpotIds.has(id))
    })) || [],
    cruisedLocations,
    userLocation: userLocation || readStoredUserLocation(),
    fogRadiiRef,
    buddyActive: Boolean(buddy),
    isActive: activeTab === 'map',
    isCruising,
    onInitialDraw: markWatercolorReady
  });

  useEffect(() => {
    let stopped = false;
    let frame = 0;
    let plateauFeatures = [];
    let attachedMap = null;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:4;width:100%;height:100%';
    const paper = document.createElement('div');
    paper.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:7;background-image:url('/images/paper-texture.jpg');background-size:420px auto;background-repeat:repeat;mix-blend-mode:multiply;opacity:.36";
    buildingArtCanvasRef.current = canvas;
    buildingPaperRef.current = paper;
    const draw = () => {
      if (stopped) return;
      const container = mapRef.current?.getCanvasContainer();
      if (container && paper.parentElement === container && paper.nextSibling) {
        container.appendChild(canvas); container.appendChild(paper);
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => drawBuildingArtLayer(canvas, mapRef.current, visitedLocations,
        MAIN_SPOTS_DATA.filter(spot => clearedSpots.includes(spot.id)).map(spot => spot.lngLat), plateauFeatures));
    };
    const attach = () => {
      const map = mapRef.current;
      if (!map) { frame = requestAnimationFrame(attach); return; }
      attachedMap = map;
      const container = map.getCanvasContainer();
      if (fogOverlayRef.current?.parentElement !== container) container.appendChild(fogOverlayRef.current);
      container.appendChild(canvas); container.appendChild(paper);
      const drawEvents = ['render','move','resize','moveend','zoomend','style.load','idle','load'];
      drawEvents.forEach(event => map.on(event, draw));
      draw();
    };
    fetch('/research/plateau-osaka-2025/plateau-buildings-evaluation.json').then(r => r.ok ? r.json() : null)
      .then(data => { if (!stopped) { plateauFeatures = Array.isArray(data) ? data : data?.features || []; draw(); } }).catch(() => {});
    attach();
    return () => {
      stopped = true; cancelAnimationFrame(frame);
      if (attachedMap) {
        const drawEvents = ['render','move','resize','moveend','zoomend','style.load','idle','load'];
        drawEvents.forEach(event => attachedMap.off(event, draw));
      }
      canvas.remove(); paper.remove();
      buildingArtCanvasRef.current = null; buildingPaperRef.current = null;
    };
  }, [visitedLocations, clearedSpots, isCruising]);

  // 地図の初回描画・霧の初回描画が終わったらスプラッシュ終了判定を進める。
  const markMapReady = useCallback(() => {
    if (!mapLoadReadyRef.current || !mapIdleReadyRef.current) return;
    if (mapReadyRef.current) return;
    mapReadyRef.current = true;
    setMapReady(true);
    splashCheckRef.current?.();
  }, []);

  const markMascotReady = useCallback(() => {
    if (mascotReadyRef.current) return;
    mascotReadyRef.current = true;
    splashCheckRef.current?.();
  }, []);

  useEffect(() => {
    latestUserLocationRef.current = userLocation;
  }, [userLocation]);

  const enableUserFollowing = useCallback(() => {
    isFollowingUserRef.current = true;
    setIsFollowingUser(true);
  }, []);

  useEffect(() => {
    isFollowingUserRef.current = isFollowingUser;
  }, [isFollowingUser]);

  // Keep the current location centered while preserving the user's camera settings.
  useEffect(() => {
    const map = mapRef.current;
    const center = mapCoordinate(userLocation);
    if (!map || !center || !isFollowingUserRef.current || !mapReady) return;
    const now = Date.now();
    if (isCruising) {
      const previous = lastCruiseFollowRef.current;
      const movedMeters = previous.center ? map.getCenter().distanceTo(center) : Infinity;
      if (movedMeters < 8 && now - previous.time < 1000) return;
      lastCruiseFollowRef.current = { center, time: now };
      if (map.getCenter().distanceTo(center) < 0.5) return;
      map.easeTo({ center, duration: 700, essential: true });
      return;
    }
    if (map.getCenter().distanceTo(center) < 0.5) return;
    map.easeTo({ center, duration: 500, essential: true });
  }, [userLocation, mapReady, isCruising]);

  useEffect(() => {
    initialGeolocationResolvedRef.current = initialGeolocationResolved;
    if (initialGeolocationResolved) splashCheckRef.current?.();
  }, [initialGeolocationResolved]);

  // 取得した現在地を保存し、次回起動時の初期中心として即座に利用する。
  useEffect(() => {
    const coordinate = mapCoordinate(gpsLocation);
    if (!coordinate) return;
    try {
      localStorage.setItem(LAST_KNOWN_LOCATION_KEY, JSON.stringify(coordinate));
    } catch {
      // ストレージ不可の環境では保存をスキップ
    }
  }, [gpsLocation]);

  // スプラッシュのフェード開始。開始時に念のため map.resize() してレイアウトズレを防ぐ。
  const beginSplashExit = useCallback(() => {
    if (splashExitStartedRef.current) return;
    splashExitStartedRef.current = true;
    const map = mapRef.current;
    if (map) {
      map.resize();
      map.triggerRepaint();
    }
    updateFogPosition();
    setSplashExiting(true);
  }, [updateFogPosition]);

  useEffect(() => {
    const check = () => {
      if (splashExitStartedRef.current) return;
      // 1) 最小演出時間 2) 初回位置の確定と移動 3) 移動後の描画完了
      const positionReady = mapLoadReadyRef.current
        && mapIdleReadyRef.current
        && mapReadyRef.current
        && initialGeolocationResolvedRef.current
        && initialPositionSettledRef.current
        && postMoveIdleRef.current
        && watercolorReadyRef.current
        && spotPinsReadyRef.current
        && mascotReadyRef.current;
      if (splashMinElapsedRef.current && ((positionReady && watercolorReadyRef.current) || splashTimedOutRef.current)) {
        beginSplashExit();
      }
    };
    splashCheckRef.current = check;
    const minTimer = window.setTimeout(() => {
      splashMinElapsedRef.current = true;
      check();
    }, SPLASH_MIN_DURATION_MS);
    const maxTimer = window.setTimeout(() => {
      splashTimedOutRef.current = true;
      check();
    }, SPLASH_MAX_DURATION_MS);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, [beginSplashExit]);

  useEffect(() => {
    if (!splashExiting) return undefined;
    const timer = window.setTimeout(() => setShowSplash(false), SPLASH_FADE_DURATION_MS + 40);
    return () => window.clearTimeout(timer);
  }, [splashExiting]);

  // スプラッシュ表示中の空き時間でマップ用アセットを先読みしておく。
  useEffect(() => {
    preloadedImagesRef.current = SPLASH_PRELOAD_IMAGES.map(src => {
      const image = new Image();
      image.decoding = 'async';
      image.src = src;
      return image;
    });
    fetch(SPLASH_PRELOAD_MODEL).catch(() => {});
  }, []);

  // スプラッシュ表示中に現在地を地図中心へ移動し、移動後の描画完了まで待ってからスプラッシュを閉じる。
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !initialGeolocationResolved) return;
    if (initialPositionSettledRef.current) return;

    const target = (isWithinOsakaMapBounds(userLocation) && mapCoordinate(userLocation))
      || mapCoordinate(initialCenterRef.current)
      || mapCoordinate(DEFAULT_CENTER);
    if (!target) return;

    initialPositionSettledRef.current = true;
    map.jumpTo({
      center: target,
      zoom: DEFAULT_WALK_ZOOM,
      pitch: 0,
      bearing: 0
    });
    const mascotLocation = mapCoordinate(target);
    if (mascotLayerRef.current && mascotLocation) mascotLayerRef.current.setLocation(mascotLocation, false);
    map.triggerRepaint();
    updateFogPosition();

    // 移動後の位置でタイル描画が終わる idle を待ってからスプラッシュ終了を許可する。
    map.once('idle', () => {
      postMoveIdleRef.current = true;
      updateFogPosition();
      splashCheckRef.current?.();
    });
  }, [userLocation, mapReady, initialGeolocationResolved, updateFogPosition]);

  useEffect(() => {
    splashVisibleRef.current = showSplash;
  }, [showSplash]);

  // 水上バスの速度を確認
  useEffect(() => {
    if (!userLocation || !isCruising) return;

    const now = Date.now();
    const timeDiffSec = (now - prevTimeRef.current) / 1000;

    if (prevLocationRef.current && timeDiffSec > 2) {
      const speed = calculateSpeedKmH(prevLocationRef.current, userLocation, timeDiffSec);
      setCurrentSpeed(speed);
    }

    prevLocationRef.current = userLocation;
    prevTimeRef.current = now;
  }, [userLocation, isCruising]);

  const startCruise=()=>{
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        cruiseAudioContextRef.current ||= new AudioContextClass();
        cruiseAudioContextRef.current.resume();
      }
    } catch { /* Audio may be unavailable on this device. */ }
    enableUserFollowing();
    const location = mapCoordinate(isWithinOsakaMapBounds(userLocation) ? userLocation : DEFAULT_CENTER);
    if (location && mapRef.current) mapRef.current.easeTo({ center: location, duration: 500, essential: true });
    returningFromCruiseRef.current=false;
    setCruiseMemories([]);
    setVisitedCruiseSpots([]);
    setCruiseClearedSpots([]);
    cruiseNotifiedCheckpointsRef.current = new Set();
    localStorage.setItem('tw_cruise_notified_checkpoints', '[]');
    setDismissedApproachSpotId(null);
    setCruiseToast(null);
    setShowQuiz(false);
    setCruiseStartedAt(Date.now());
    localStorage.setItem('tw_cruise_started_at', String(Date.now()));
    setCurrentSpeed(0);
    prevLocationRef.current=userLocation;
    prevTimeRef.current=Date.now();
    setIsCruising(true);
    localStorage.setItem('tw_is_cruising', 'true');
  };
  const resetCruiseSpotState=()=>{setActiveCruiseSpot(null);setShowCruiseCamera(false);setSelectedCruiseCameraSpot(null);setSelectedCruiseCameraAction(null);};
  const finishCruise=()=>{
    enableUserFollowing();
    const location = mapCoordinate(isWithinOsakaMapBounds(userLocation) ? userLocation : DEFAULT_CENTER);
    if (location && mapRef.current) mapRef.current.easeTo({ center: location, duration: 500, essential: true });
    returningFromCruiseRef.current=true;
    setShowDisembarkConfirm(false);
    setIsCruising(false);
    localStorage.setItem('tw_is_cruising', 'false');
    localStorage.removeItem('tw_cruise_started_at');
    setCruiseStartedAt(null);
    setSelectedSpotId(previous => MAIN_SPOTS_DATA.some(spot => spot.id === previous) ? previous : (MAIN_SPOTS_DATA[0]?.id || 'central-hall'));
    resetCruiseSpotState();
    setDismissedApproachSpotId(null);
    setCruiseToast(null);
    setShowQuiz(false);
    setCurrentSpeed(0);
    const today=new Date();
    const date=`${today.getFullYear()}.${String(today.getMonth()+1).padStart(2,'0')}.${String(today.getDate()).padStart(2,'0')}`;
    setObtainedCards(previous=>({...previous,'suito-cruise-card':previous['suito-cruise-card']||{obtainedAt:date,isBuddyClear:false}}));
    setShowCruiseGift(true);
  };
  useEffect(() => { localStorage.setItem('tw_is_cruising', String(isCruising)); }, [isCruising]);
  useEffect(() => { localStorage.setItem('tw_cruise_cleared_spots', JSON.stringify(cruiseClearedSpots)); }, [cruiseClearedSpots]);
  useEffect(() => { localStorage.setItem('tw_cruise_visited_spots', JSON.stringify(visitedCruiseSpots)); }, [visitedCruiseSpots]);
  useEffect(() => {
    const savedMemories = cruiseMemories.map(({ id, spot, type, mimeType, capturedAt }) => ({ id, spot, type, mimeType, capturedAt }));
    localStorage.setItem('tw_cruise_memories', JSON.stringify(savedMemories));
  }, [cruiseMemories]);
  useEffect(()=>{const params=new URLSearchParams(window.location.search);if(params.get('mode')==='cruise'){startCruise();params.delete('mode');const q=params.toString();window.history.replaceState({},'',window.location.pathname+(q?'?'+q:'')+window.location.hash);}},[]);
  useEffect(()=>{if(!isCruising){resetCruiseSpotState();return;}if(!userLocation)return;const near=CRUISE_SPOTS.find(spot=>!visitedCruiseSpots.includes(spot.id)&&getDistanceMeters(userLocation[1],userLocation[0],spot.location[1],spot.location[0])<=CRUISE_VIEWPOINT_RADIUS_METERS);setActiveCruiseSpot(near||null);},[userLocation,isCruising,visitedCruiseSpots]);
  const closestCruiseCheckpoint = useMemo(() => {
    if (!userLocation) return null;
    return CRUISE_ROUTE_CHECKPOINTS.map((point, index) => ({
      ...point,
      index,
      distance: getDistanceMeters(userLocation[1], userLocation[0], point.location[1], point.location[0])
    })).sort((a, b) => a.distance - b.distance)[0] || null;
  }, [userLocation]);
  const completedCruiseCheckpointIds = useMemo(() => new Set(
    (Array.isArray(visitedCruiseSpots) ? visitedCruiseSpots : [])
      .filter(id => CRUISE_ROUTE_CHECKPOINTS.some(point => point.id === id))
  ), [visitedCruiseSpots]);
  const nextCruiseCheckpoint = useMemo(() => {
    if (!userLocation) return null;
    return CRUISE_ROUTE_CHECKPOINTS.filter(point => !completedCruiseCheckpointIds.has(point.id)).map(point => ({
      ...point,
      distance: getDistanceMeters(userLocation[1], userLocation[0], point.location[1], point.location[0])
    })).sort((a, b) => a.distance - b.distance)[0] || null;
  }, [userLocation, completedCruiseCheckpointIds]);
  const nearCruiseCheckpoint = closestCruiseCheckpoint && closestCruiseCheckpoint.distance <= CRUISE_FEATURED_SPOT_RADIUS_METERS && !completedCruiseCheckpointIds.has(closestCruiseCheckpoint.id)
    ? closestCruiseCheckpoint
    : null;
  const featuredCruiseSpot = nearCruiseCheckpoint || activeCruiseSpot;
  const timelineCurrentCheckpointId = closestCruiseCheckpoint && !completedCruiseCheckpointIds.has(closestCruiseCheckpoint.id)
    ? closestCruiseCheckpoint.id
    : nextCruiseCheckpoint?.id;

  const challengeRadius = isCruising ? 150 : 40;
  const moveCruiseDebug = useCallback(coordinate => {
    if (!coordinate) return;
    enableUserFollowing();
    // Feed simulated coordinates through the same location state as GPS.
    setTestLocation(coordinate);
  }, [enableUserFollowing]);

  const resetCruiseDebug = useCallback(() => {
    setTestLocation(null);
    setCruisedLocations([]);
    setVisitedCruiseSpots([]);
    setCruiseClearedSpots([]);
    cruiseNotifiedCheckpointsRef.current = new Set();
    try {
      localStorage.removeItem('tw_cruise_notified_checkpoints');
      localStorage.removeItem('tw_cruised_locations');
      localStorage.removeItem('tw_cruise_visited_spots');
      localStorage.removeItem('tw_cruise_cleared_spots');
    } catch {
      // Storage may be unavailable; in-memory debug state is still reset.
    }
    for (const spot of CRUISE_SPOTS_DATA) fogRadiiRef.current[spot.id] = 0;
    updateFogPosition();
  }, [setCruisedLocations, updateFogPosition]);

  useEffect(() => {
    if (!isCruising || !userLocation) return;
    const userLat = userLocation[1];
    const userLng = userLocation[0];
    const passedCheckpoint = CRUISE_ROUTE_CHECKPOINTS.find(point => {
      if (!CRUISE_AUTO_CLEAR_CHECKPOINT_IDS.has(point.id) && !CRUISE_QUIZ_CHECKPOINT_IDS.has(point.id)) return false;
      const distance = getDistanceMeters(userLat, userLng, point.location[1], point.location[0]);
      return distance <= challengeRadius;
    });
    if (!passedCheckpoint) return;

    const checkpointId = passedCheckpoint.id;
    if (CRUISE_QUIZ_CHECKPOINT_IDS.has(checkpointId) && !cruiseNotifiedCheckpointsRef.current.has(checkpointId)) {
      cruiseNotifiedCheckpointsRef.current.add(checkpointId);
      localStorage.setItem('tw_cruise_notified_checkpoints', JSON.stringify([...cruiseNotifiedCheckpointsRef.current]));
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        const audio = cruiseAudioContextRef.current || (AudioContextClass ? new AudioContextClass() : null);
        cruiseAudioContextRef.current = audio;
        audio?.resume().then(() => [1046, 1318].forEach((frequency, index) => {
          const oscillator = audio.createOscillator(); const gain = audio.createGain();
          oscillator.type = 'sine'; oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0.0001, audio.currentTime + index * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.16, audio.currentTime + index * 0.16 + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + index * 0.16 + 0.32);
          oscillator.connect(gain); gain.connect(audio.destination);
          oscillator.start(audio.currentTime + index * 0.16); oscillator.stop(audio.currentTime + index * 0.16 + 0.34);
        }));
      } catch { /* Audio may be unavailable on this device. */ }
    }
    if (CRUISE_QUIZ_CHECKPOINT_IDS.has(checkpointId)) {
      return;
    }
    const spotId = CRUISE_ROUTE_QUIZ_SPOT_IDS[checkpointId];
    if (!spotId) return;

    const checkpointCompleted = completedCruiseCheckpointIds.has(checkpointId);
    const spotCleared = Array.isArray(clearedSpots) && clearedSpots.includes(spotId);
    if (checkpointCompleted && spotCleared) return;

    setVisitedCruiseSpots(items => {
      const current = Array.isArray(items) ? items : [];
      return current.includes(checkpointId) ? current : [...current, checkpointId];
    });
    setClearedSpots(items => {
      const current = Array.isArray(items) ? items : [];
      return current.includes(spotId) ? current : [...current, spotId];
    });
    fogRadiiRef.current[spotId] = Math.max(Number(fogRadiiRef.current[spotId]) || 0, 80);
    setCruiseToast({ id: `${checkpointId}-${Date.now()}`, name: passedCheckpoint.name });
    updateFogPosition();
  }, [isCruising, userLocation, completedCruiseCheckpointIds, clearedSpots, challengeRadius, updateFogPosition]);

  const approachingSpot = useMemo(() => {
    if (!userLocation) return null;
    const spotsById = new Map(CRUISE_SPOTS_DATA.map(spot => [spot.id, spot]));
    const userLat = userLocation[1];
    const userLng = userLocation[0];
    const checkpoint = CRUISE_ROUTE_CHECKPOINTS
      .map(point => ({ point, distance: getDistanceMeters(userLat, userLng, point.location[1], point.location[0]) }))
      .filter(item => item.distance <= challengeRadius)
      .sort((a, b) => a.distance - b.distance)[0];
    if (checkpoint) {
      const checkpointId = checkpoint.point.id;
      const mappedSpotId = CRUISE_ROUTE_QUIZ_SPOT_IDS[checkpointId];
      const mappedSpot = mappedSpotId ? spotsById.get(mappedSpotId) : null;
      if (mappedSpot) {
        return {
          ...mappedSpot,
          approachName: checkpoint.point.name,
          checkpointId,
          checkpointName: checkpoint.point.name,
          checkpointDistance: checkpoint.distance,
          isQuizCheckpoint: CRUISE_QUIZ_CHECKPOINT_IDS.has(checkpointId),
          isAutoClearCheckpoint: CRUISE_AUTO_CLEAR_CHECKPOINT_IDS.has(checkpointId),
        };
      }
    }
    if (isCruising) return null;
    return MAIN_SPOTS_DATA
      .filter(spot => !spot.testOnly && Array.isArray(spot.lngLat))
      .map(spot => ({ spot, distance: getDistanceMeters(userLat, userLng, spot.lngLat[1], spot.lngLat[0]) }))
      .filter(item => item.distance <= challengeRadius)
      .sort((a, b) => a.distance - b.distance)[0]?.spot || null;
  }, [userLocation, challengeRadius, isCruising]);
  const approachSpotName = approachingSpot ? checkpointAreaName(approachingSpot.approachName || approachingSpot.name) : '';
  const showApproachBanner = Boolean(
    isCruising
    && approachingSpot?.isQuizCheckpoint
    && !completedCruiseCheckpointIds.has(approachingSpot.checkpointId)
    && dismissedApproachSpotId !== approachingSpot.id
  );

  useEffect(() => {
    if (!approachingSpot) { if (dismissedApproachSpotId) setDismissedApproachSpotId(null); return; }
    if (dismissedApproachSpotId && dismissedApproachSpotId !== approachingSpot.id) setDismissedApproachSpotId(null);
  }, [approachingSpot, dismissedApproachSpotId]);

  const activeSpotsData = isCruising ? CRUISE_SPOTS_DATA : MAIN_SPOTS_DATA;
  const currentSpot = activeSpotsData.find(s => s.id === selectedSpotId) || activeSpotsData[0];
  const isCurrentCleared = clearedSpots.includes(selectedSpotId);

  const currentSpotDistance = isWithinRadius(userLocation, currentSpot.lngLat, challengeRadius);
  const canAttemptMission = !distanceLimitEnabled || currentSpotDistance.isNear || (isCruising && approachingSpot?.id === currentSpot.id);
  const remainingMissionDistance = currentSpotDistance.distance === null ? null : Math.max(0, currentSpotDistance.distance - challengeRadius);
  const isNearCurrentSpot = currentSpotDistance.isNear;
  const cruiseCameraSpot = selectedCruiseCameraSpot || activeCruiseSpot;
  const cameraSpotForRender = cruiseCameraSpot || featuredCruiseSpot || (nextCruiseCheckpoint ? { name: nextCruiseCheckpoint.name } : null) || { name: '水上バスクルーズ' };
  const approachSpotForCamera = approachingSpot?.isQuizCheckpoint && dismissedApproachSpotId !== approachingSpot.id
    ? { id: approachingSpot.id, name: approachSpotName }
    : null;
  const autoOpenedSpotRef = useRef(null);

  const openCruiseCamera = () => {
    setSelectedCruiseCameraSpot(featuredCruiseSpot || null);
    setSelectedCruiseCameraAction(null);
    setShowCruiseCamera(true);
  };
  const closeCruiseCamera = () => { setShowCruiseCamera(false); setSelectedCruiseCameraSpot(null); setSelectedCruiseCameraAction(null); };
  const openApproachQuiz = (spot) => {
    if (!spot?.id || spot?.isAutoClearCheckpoint) return;
    const checkpointId = spot?.checkpointId || CRUISE_ROUTE_ID_BY_QUIZ_SPOT[spot.id];
    if (checkpointId && !CRUISE_QUIZ_CHECKPOINT_IDS.has(checkpointId)) return;
    setSelectedSpotId(spot.id);
    setQuizFeedback('');
    setQuizSelected(null);
    setFeedbackCorrect(false);
    setIsSubmittingAnswer(false);
    answerLockRef.current = false;
    setDismissedApproachSpotId(spot.id);
    setShowCruiseCamera(false);
    setSelectedCruiseCameraSpot(null);
    setSelectedCruiseCameraAction(null);
    setShowQuiz(true);
  };
  const handleCruiseMemorySave = (memory) => {
    setCruiseMemories(items => [...items, memory]);
    const spotId = cruiseCameraSpot?.id || selectedCruiseCameraSpot?.id || activeCruiseSpot?.id;
    if (!spotId) return;
    setVisitedCruiseSpots(items => {
      const checkpointId = CRUISE_ROUTE_CHECKPOINTS.some(point => point.id === spotId)
        ? spotId
        : CRUISE_ROUTE_ID_BY_LEGACY_SPOT[spotId];
      const checkpointAddition = checkpointId && !CRUISE_QUIZ_CHECKPOINT_IDS.has(checkpointId) ? checkpointId : null;
      const spotAddition = CRUISE_ROUTE_CHECKPOINTS.some(point => point.id === spotId) ? null : spotId;
      return Array.from(new Set([...items, spotAddition, checkpointAddition].filter(Boolean)));
    });
    if (activeCruiseSpot?.id === spotId) setActiveCruiseSpot(null);
  };

  useEffect(() => {
    if (!userLocation) {
      autoOpenedSpotRef.current = null;
      return;
    }
    const nearSpot = MAIN_SPOTS_DATA.filter(spot => !distanceLimitEnabled || !spot.testOnly).find((spot) => {
      const { isNear } = isWithinRadius(userLocation, spot.lngLat, 40);
      return isNear;
    });

    if (nearSpot) {
      setSelectedSpotId(nearSpot.id);
      if (!clearedSpots.includes(nearSpot.id) && autoOpenedSpotRef.current !== nearSpot.id) {
        playSpotArrivalFeedback();
      }
      autoOpenedSpotRef.current = nearSpot.id;
    } else {
      autoOpenedSpotRef.current = null;
    }
  }, [userLocation, buddy, distanceLimitEnabled, clearedSpots]);

  const shouldShowDock = (isManuallySelected || isNearCurrentSpot) && !dockDismissed;

  useEffect(() => localStorage.setItem('tw_score', score.toString()), [score]);
  useEffect(() => localStorage.setItem('tw_cleared_spots', JSON.stringify(mainClearedSpots)), [mainClearedSpots]);
  useEffect(() => localStorage.setItem('tw_obtained_cards', JSON.stringify(obtainedCards)), [obtainedCards]);
  useEffect(() => localStorage.setItem('tw_nickname', nickname), [nickname]);
  useEffect(() => localStorage.setItem('tw_user_points', String(userPoints)), [userPoints]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinRoom = params.get('joinRoom');
    if (!joinRoom) return;
    params.delete('joinRoom');
    const queryString = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (queryString ? `?${queryString}` : '') + window.location.hash);
    sessionStorage.setItem('tw_pending_join_room', joinRoom);
  }, []);

  useEffect(() => {
    if (!profileLoaded || !user?.uid) return;
    const pending = sessionStorage.getItem('tw_pending_join_room');
    if (!pending) return;
    sessionStorage.removeItem('tw_pending_join_room');
    setInitialJoinRoom(pending);
    setShowBuddyModal(true);
  }, [profileLoaded, user?.uid]);

  useEffect(() => {
    const roomId = buddy?.roomId;
    const uid = user?.uid;
    if (!roomId || !uid || auth.currentUser?.uid !== uid) return undefined;
    const roomRef = doc(db, 'buddies', roomId);
    const unsubscribe = onSnapshot(roomRef, snapshot => {
      if (!snapshot.exists()) { localStorage.removeItem('tw_active_room_id'); setBuddy(null); return; }
      const data = snapshot.data();
      const participants = data.participants || [];
      const members = data.members || {};
      const peers = participants.filter(id => id !== uid).slice(0, 2).map(id => members[id]).filter(Boolean);
      const host = members[data.hostUid];
      const hostIsActiveMember = Boolean(data.hostUid && participants.includes(data.hostUid) && host?.uid === data.hostUid && Date.now() - Number(host.lastSeen || data.updatedAt || 0) <= 15000);
      const nextHost = participants
        .filter(id => id !== data.hostUid && members[id]?.uid === id)
        .sort((a, b) => Number(members[a]?.joinedAt || 0) - Number(members[b]?.joinedAt || 0) || a.localeCompare(b))[0];
      if (!hostIsActiveMember && nextHost === uid) {
        runTransaction(db, async tx => {
          const latest = await tx.get(roomRef);
          if (!latest.exists()) return;
          const room = latest.data();
          const roomParticipants = room.participants || [];
          const currentHost = room.members?.[room.hostUid];
          const roomHostIsActiveMember = Boolean(room.hostUid && roomParticipants.includes(room.hostUid) && currentHost?.uid === room.hostUid && Date.now() - Number(currentHost.lastSeen || room.updatedAt || 0) <= 15000);
          if (roomHostIsActiveMember) return;
          const electedHost = roomParticipants
            .filter(id => id !== room.hostUid && room.members?.[id]?.uid === id)
            .sort((a, b) => Number(room.members?.[a]?.joinedAt || 0) - Number(room.members?.[b]?.joinedAt || 0) || a.localeCompare(b))[0];
          if (electedHost === uid) tx.update(roomRef, { hostUid: uid, updatedAt: Date.now() });
        }).catch(async error => {
          if (error.code === 'failed-precondition') {
            try {
              const latest = await getDoc(roomRef);
              if (!latest.exists() || latest.data().hostUid !== data.hostUid) return;
            } catch (readError) {
              console.error('Buddy host failover verification failed', readError);
              return;
            }
          }
          console.error('Buddy host failover failed', error);
        });
      }
      if (!participants.includes(uid)) {
        localStorage.removeItem('tw_active_room_id');
        setBuddy(null);
        return;
      }
      const peer = peers[0];
      setBuddy(current => current?.roomId === roomId ? {
        ...current,
        ...(peer || {}),
        hostUid: data.hostUid || participants[0],
        peers,
        participants,
        members,
        roomCode: data.roomCode || roomId,
        location: locationForMap(peer?.location),
        roomId
      } : current);
    }, error => {
      if (error.code !== 'permission-denied') console.error('Buddy room listener failed', error);
    });
    return unsubscribe;
  }, [buddy?.roomId, user?.uid]);

  useEffect(() => {
    if (!buddy?.roomId || !user?.uid) return undefined;
    const roomRef = doc(db, 'buddies', buddy.roomId);
    const heartbeat = setInterval(() => updateDoc(roomRef, { [`members.${user.uid}.lastSeen`]: Date.now() }).catch(error => console.warn('Buddy heartbeat failed', error)), 5000);
    return () => clearInterval(heartbeat);
  }, [buddy?.roomId, user?.uid]);

  useEffect(() => {
    if (!user?.uid || !profileLoaded || auth.currentUser?.uid !== user.uid || loadedProfileUidRef.current !== user.uid) return;
    const savedRoomId = localStorage.getItem('tw_active_room_id');
    if (!savedRoomId) return;
    getDoc(doc(db, 'buddies', savedRoomId)).then(snapshot => {
      if (auth.currentUser?.uid !== user.uid || loadedProfileUidRef.current !== user.uid) return;
      if (!snapshot.exists() || !(snapshot.data().participants || []).includes(user.uid)) {
        localStorage.removeItem('tw_active_room_id');
        setDoc(doc(db, 'users', user.uid), { uid: user.uid, activeRoomId: '', lastUpdated: new Date() }, { merge: true }).catch(error => console.warn('Active room cleanup failed', error));
        return;
      }
      const data = snapshot.data();
      setBuddy({ roomId: savedRoomId, roomCode: data.roomCode || savedRoomId, hostUid: data.hostUid || data.participants[0], participants: data.participants || [], members: data.members || {} });
    }).catch(error => console.error('Buddy room restore failed', error));
  }, [user?.uid, profileLoaded]);

  useEffect(() => {
    if (!user?.uid || !profileLoaded || auth.currentUser?.uid !== user.uid || loadedProfileUidRef.current !== user.uid) return;
    const activeRoomId = buddy?.roomId || '';
    if (activeRoomId) localStorage.setItem('tw_active_room_id', activeRoomId);
    else localStorage.removeItem('tw_active_room_id');
    setDoc(doc(db, 'users', user.uid), { uid: user.uid, activeRoomId, lastUpdated: new Date() }, { merge: true }).catch(error => console.warn('Active room sync failed', error));
  }, [buddy?.roomId, user?.uid, profileLoaded]);

  useEffect(() => {
    if (!buddy?.roomId || !user?.uid) return;
    const now = Date.now();
    const trail = normalizeLocations(visitedLocations).slice(-300).map(point => ({ lat: Number(point.lat), lng: Number(point.lng) }));
    updateDoc(doc(db, 'buddies', buddy.roomId), sanitizeBuddyData({ [`members.${user.uid}.uid`]: user.uid, [`members.${user.uid}.nickname`]: nickname, ...(normalizeLocation(userLocation) ? { [`members.${user.uid}.location`]: normalizeLocation(userLocation) } : {}), [`members.${user.uid}.visitedLocations`]: trail, [`members.${user.uid}.clearedSpotIds`]: clearedCheckpointIds, updatedAt: now }))
      .catch(error => console.error('Buddy trail sync failed', error));
  }, [buddy?.roomId, user?.uid, userLocation, nickname, visitedLocations, clearedCheckpointIds]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      const nextUid = currentUser?.uid || null;
      if (authUidRef.current !== nextUid) {
        const previousUid = authUidRef.current;
        authUidRef.current = nextUid;
        loadedProfileUidRef.current = null;
        setProfileLoaded(false);
        if (previousUid) {
          setVisitedLocations([]);
          setCruisedLocations([]);
          setMainClearedSpots([]);
          setCruiseClearedSpots([]);
          setObtainedCards({});
          scoreRef.current = 0;
          setScore(0);
          setUserPoints(0);
          fogRadiiRef.current = {};
          for (const key of ['tw_visited_locations', 'tw_cloud_visited_locations', 'tw_cruised_locations', 'tw_cleared_spots', 'tw_cruise_cleared_spots', 'tw_cruise_visited_spots', 'tw_obtained_cards']) localStorage.removeItem(key);
          updateFogPosition();
        }
      }
      setUser(null);
      setProfileLoaded(false);
      if (currentUser) {
        const userDocRef = doc(db, "users", currentUser.uid);
        let userDoc;
        try { userDoc = await getDoc(userDocRef); }
        catch (error) {
          if (error.code !== 'permission-denied') console.error('User profile load failed', error);
          // Keep profile saving disabled until a successful read establishes the
          // state for this UID. A failed read must never turn cleared defaults
          // into a Firestore overwrite.
          if (active && auth.currentUser?.uid === currentUser.uid) setUser(currentUser);
          return;
        }
        if (!active || auth.currentUser?.uid !== currentUser.uid) return;
        if (userDoc.exists()) {
          const data = userDoc.data();
          if (data.activeRoomId) localStorage.setItem('tw_active_room_id', data.activeRoomId);
          setUser({ ...currentUser, userId: data.userId || '' });
          if (data.isGuest !== currentUser.isAnonymous) {
            try { await setDoc(userDocRef, { isGuest: currentUser.isAnonymous, lastUpdated: new Date() }, { merge: true }); }
            catch (error) { console.warn('User guest status sync failed', error); }
          }
          scoreRef.current = Number.isFinite(data.score) ? data.score : 0;
          setScore(scoreRef.current);
          if (Number.isFinite(data.userPoints)) setUserPoints(data.userPoints);
          setMainClearedSpots(Array.isArray(data.clearedSpots) ? data.clearedSpots : []);
          setObtainedCards(data.obtainedCards && typeof data.obtainedCards === 'object' ? data.obtainedCards : {});
          if (data.nickname) setNickname(data.nickname);
          if (Array.isArray(data.visitedLocations)) {
            const cloudTrail = normalizeLocations(data.visitedLocations).map(point => [point.lng, point.lat]);
            localStorage.setItem('tw_cloud_visited_locations', JSON.stringify(cloudTrail));
            setVisitedLocations(previous => [...new Map([...cloudTrail, ...normalizeLocations(previous).map(point => [point.lng, point.lat])].map(point => [`${point[0]}:${point[1]}`, point])).values()]);
          }
          const cloudCruiseTrail = normalizeCruisedLocations(data.cruisedLocations);
          localStorage.setItem('tw_cruised_locations', JSON.stringify(cloudCruiseTrail));
          setCruisedLocations(cloudCruiseTrail);
          updateFogPosition();
        } else {
          setUser(currentUser);
          try { await setDoc(userDocRef, sanitizeBuddyData({ uid: currentUser.uid, nickname, isGuest: currentUser.isAnonymous, score, userPoints, clearedSpots: mainClearedSpots, obtainedCards, visitedLocations: [], cruisedLocations: [], lastUpdated: new Date() })); }
          catch (error) { console.warn('User profile creation failed', error); }
        }
        if (!active || auth.currentUser?.uid !== currentUser.uid) return;
        loadedProfileUidRef.current = currentUser.uid;
        setProfileLoaded(true);
      } else {
        loadedProfileUidRef.current = null;
        setUser(null);
        setProfileLoaded(false);
        signInAnonymously(auth).catch((err) => console.error(err));
      }
      updateFogPosition();
    });

    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!user?.uid || auth.currentUser?.uid !== user.uid) { setRanking([]); return undefined; }
    const rankingQuery = query(collection(db, "users"), where("isGuest", "==", false), orderBy("score", "desc"), limit(50));
    return onSnapshot(rankingQuery, snapshot => {
      setRanking(snapshot.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.isGuest === false));
    }, error => {
      if (error.code !== 'permission-denied') console.error('Ranking listener failed', error);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (user?.uid && profileLoaded && loadedProfileUidRef.current === user.uid && auth.currentUser?.uid === user.uid) {
      setDoc(doc(db, "users", user.uid), sanitizeBuddyData({ uid: user.uid, nickname, isGuest: user.isAnonymous, score, userPoints, clearedSpots: mainClearedSpots, obtainedCards, visitedLocations: normalizeLocations(visitedLocations).slice(-500).map(point => ({ lat: Number(point.lat), lng: Number(point.lng) })), cruisedLocations: normalizeCruisedLocations(cruisedLocations).slice(-500), lastUpdated: new Date() }), { merge: true })
        .catch(error => console.error('User profile save failed', error));
    }
  }, [score, userPoints, mainClearedSpots, obtainedCards, nickname, visitedLocations, cruisedLocations, user, profileLoaded]);

  useEffect(() => {
    if (mapRef.current || !mapContainerRef.current) return;

    mapRef.current = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: initialCenterRef.current,
      zoom: DEFAULT_WALK_ZOOM,
      pitch: 0,
      bearing: 0,
      maxPitch: 0,
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      scrollZoom: true,
      touchZoomRotate: true,
      // ズーム範囲と移動範囲を設定し、地図を表示領域内に保つ
      minZoom: 10.5,
      maxBounds: OSAKA_HIRAKATA_BOUNDS,
      pixelRatio: window.devicePixelRatio || 1
    });

    if (fogOverlayRef.current && mapRef.current.getCanvasContainer()) {
      mapRef.current.getCanvasContainer().appendChild(fogOverlayRef.current);
    }

    mapRef.current.on('style.load', () => {
      applyCozyMapStyle(mapRef.current);
    });

    mapRef.current.on('dragstart', () => {
      isFollowingUserRef.current = false;
      setIsFollowingUser(false);
    });

    mapRef.current.on('load', () => {
      mapLoadReadyRef.current = true;
      applyCozyMapStyle(mapRef.current);
      mapRef.current.touchZoomRotate.disableRotation();
      mapRef.current.dragRotate.disable();
      mapRef.current.setBearing(0);
      if (fogOverlayRef.current && mapRef.current.getCanvasContainer()) {
        mapRef.current.getCanvasContainer().appendChild(fogOverlayRef.current);
      }
      if (!mascotLayerRef.current) {
        const mascotLayer = createMascotLayer('current-location-mascot', {
          onModelLoaded: markMascotReady,
          onModelError: markMascotReady
        });
        mapRef.current.addLayer(mascotLayer);
        mascotLayerRef.current = mascotLayer;
        mascotLayer.visible = !isCruising;
        const candidateMascotLocation = latestUserLocationRef.current || userLocation;
        const initialMascotLocation = mapCoordinate(isWithinOsakaMapBounds(candidateMascotLocation) ? candidateMascotLocation : DEFAULT_CENTER);
        if (initialMascotLocation) mascotLayer.setLocation(initialMascotLocation, false);
      }
      MAIN_SPOTS_DATA.forEach(spot => {
        const el = document.createElement('div');
        const isCleared = clearedSpots.includes(spot.id);
        const isSpecialPier = isWaterBusPier(spot) && !isCleared;
        const labelsVisible = mapRef.current.getZoom() >= 16;
        el.className = `map-native-marker ${isCleared ? 'cleared' : 'locked'} ${isSpecialPier ? 'special-pier' : ''} ${labelsVisible ? 'labels-visible' : ''}`;
        el.style.display = spot.testOnly && distanceLimitEnabled ? 'none' : '';
  
        const iconSrc = isCleared ? '/images/spot-cleared.png' : '/images/spot-locked.png';

        el.title = isCleared ? t(spot.name) : '???';
        el.setAttribute('aria-label', isCleared ? t(spot.name) : t('未発見のスポット (???)'));
        el.innerHTML = `${isSpecialPier ? '<span class="special-pier-aura" aria-hidden="true"></span>' : ''}
        <img src="${iconSrc}" class="marker-icon-img" style="width: 36px; height: 36px; object-fit: contain; display: block; margin: 0 auto;" />
        <div class="marker-core-label">${isCleared ? t(spot.name) : ''}</div>
        `;
        
        el.addEventListener('click', (e) => { 
          e.stopPropagation(); 
          setSelectedSpotId(spot.id);
          setIsManuallySelected(true);
        });

        const spotLngLat = mapCoordinate(spot.lngLat);
        el.style.display = isCruising ? 'none' : (spot.testOnly && distanceLimitEnabled ? 'none' : '');
        if (spotLngLat) new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat(spotLngLat).addTo(mapRef.current);
        markersRef.current[spot.id] = { element: el };
      });

      const markerImages = Object.values(markersRef.current)
        .map(marker => marker.element?.querySelector('.marker-icon-img'))
        .filter(Boolean);
      Promise.allSettled(markerImages.map(image => (
        typeof image.decode === 'function'
          ? image.decode()
          : new Promise(resolve => {
            if (image.complete) resolve();
            else {
              image.addEventListener('load', resolve, { once: true });
              image.addEventListener('error', resolve, { once: true });
            }
          })
      ))).then(() => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
          spotPinsReadyRef.current = true;
          splashCheckRef.current?.();
        }));
      });

      const updateLabelVisibility = () => {
        const labelsVisible = mapRef.current.getZoom() >= 16;
        Object.values(markersRef.current).forEach(({ element }) => {
          if (element?.classList.contains('map-native-marker')) {
            element.classList.toggle('labels-visible', labelsVisible);
          }
        });
      };
      updateLabelVisibility();
      mapRef.current.on('zoom', updateLabelVisibility);

      mapRef.current.on('click', () => {
        setIsManuallySelected(false);
      });

      mapRef.current.on('click', (event) => {
        if (distanceLimitEnabled || !event.originalEvent?.shiftKey) return;
        const location = [event.lngLat.lng, event.lngLat.lat];
        setTestLocation(location);
        mapRef.current.jumpTo({ center: location });
      });

      setTimeout(updateFogPosition, 200);
      // マップ本体の load と初回タイル描画完了 idle の両方が揃ってから準備完了にする。
      mapRef.current.once('idle', () => {
        mapIdleReadyRef.current = true;
        updateFogPosition();
        markMapReady();
      });
    });
  }, [obtainedCards, clearedSpots, distanceLimitEnabled, markMapReady, markMascotReady, updateFogPosition, isCruising, language]);

  // マップコンテナのあらゆるサイズ変化（モード切替・ウィンドウリサイズ・
  // モバイルのアドレスバー開閉など）に追従して地図下部の白抜けを防ぐ。
  useEffect(() => {
    let observer = null;
    let attachFrame = null;
    let resizeFrame = null;
    let cancelled = false;
    let lastWidth = 0;
    let lastHeight = 0;

    const resizeMap = () => {
      if (resizeFrame !== null) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = null;
        const map = mapRef.current;
        if (!map) return;
        map.resize();
        updateFogPosition();
        map.triggerRepaint();
      });
    };

    const attach = () => {
      if (cancelled) return;
      const container = mapContainerRef.current;
      if (!mapRef.current || !container) {
        attachFrame = window.requestAnimationFrame(attach);
        return;
      }
      attachFrame = null;
      const rect = container.getBoundingClientRect();
      lastWidth = rect.width;
      lastHeight = rect.height;
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(entries => {
          const entry = entries[0];
          if (!entry) return;
          const width = entry.contentRect.width;
          const height = entry.contentRect.height;
          const changed = Math.abs(width - lastWidth) >= 0.5 || Math.abs(height - lastHeight) >= 0.5;
          if (!changed) return;
          lastWidth = width;
          lastHeight = height;
          if (width > 0 && height > 0) resizeMap();
        });
        observer.observe(container);
      }
      resizeMap();
    };
    attach();

    return () => {
      cancelled = true;
      if (attachFrame !== null) window.cancelAnimationFrame(attachFrame);
      if (resizeFrame !== null) window.cancelAnimationFrame(resizeFrame);
      observer?.disconnect();
      observer = null;
    };
  }, [updateFogPosition]);

  useEffect(() => {
    const validUserLocation = mapCoordinate(isWithinOsakaMapBounds(userLocation) ? userLocation : DEFAULT_CENTER);
    if (!validUserLocation || !mapRef.current) return;

    const markerSrc = isCruising ? '/images/aqualiner.png' : '/images/user-pin.png';
    let element;

    if (!userMarkerRef.current) {
      element = document.createElement('div');
      element.className = 'cruise-user-marker';
      element.innerHTML = '<span class="cruise-user-marker-pulse" aria-hidden="true"></span><img alt="" /><span class="cruise-user-marker-fallback" hidden>🛥️</span>';
      const image = element.querySelector('img');
      image.src = markerSrc;
      image.onerror = () => {
        image.hidden = true;
        const fallback = element.querySelector('.cruise-user-marker-fallback');
        if (fallback) fallback.hidden = false;
      };
      element.style.display = isCruising ? '' : 'none';
      element.style.zIndex = '900';
      element.classList.toggle('is-cruising', isCruising);
      userMarkerRef.current = new mapboxgl.Marker({ element })
        .setLngLat(validUserLocation)
        .addTo(mapRef.current);
    } else {
      userMarkerRef.current.setLngLat(validUserLocation);
      element = userMarkerRef.current.getElement();
      element.style.display = isCruising ? '' : 'none';
      element.style.zIndex = '900';
      element.classList.toggle('is-cruising', isCruising);
    }

    const image = element.querySelector('img');
    const fallback = element.querySelector('.cruise-user-marker-fallback');
    if (image && image.getAttribute('src') !== markerSrc) {
      image.hidden = false;
      if (fallback) fallback.hidden = true;
      image.src = markerSrc;
    }

    if (image) {
      image.style.transform = isCruising ? 'rotate(0deg)' : '';
    }
  }, [userLocation, isCruising]);

  useEffect(() => {
    const layer = mascotLayerRef.current;
    const map = mapRef.current;
    const location = mapCoordinate(isWithinOsakaMapBounds(userLocation) ? userLocation : DEFAULT_CENTER);
    if (!layer || !map || !location) return;
    layer.visible = !isCruising;
    layer.setLocation(location, false);
    map.triggerRepaint();
  }, [userLocation, isCruising]);

  const recenterToCurrentLocation = useCallback(({ reacquireGps = true } = {}) => {
    if (!mapRef.current) return;

    const applyLocationToMap = (target) => {
      const location = mapCoordinate(target);
      const map = mapRef.current;
      if (!location || !map) return false;

      map.easeTo({ center: location, duration: 500, essential: true });
      mascotLayerRef.current?.setLocation(location, false);
      userMarkerRef.current?.setLngLat(location);
      latestUserLocationRef.current = location;
      setGpsLocation(location);
      map.triggerRepaint();
      updateFogPosition();
      return true;
    };

    const currentTarget = (isWithinOsakaMapBounds(latestUserLocationRef.current) && mapCoordinate(latestUserLocationRef.current))
      || readStoredUserLocation()
      || mapCoordinate(initialCenterRef.current);
    if (currentTarget) applyLocationToMap(currentTarget);
    else updateFogPosition();

    if (!reacquireGps || typeof navigator === 'undefined' || !navigator.geolocation?.getCurrentPosition) return;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = Number(position.coords?.latitude);
        const longitude = Number(position.coords?.longitude);
        if (!isUsableCoordinate(latitude, longitude) || !isWithinOsakaMapBounds([longitude, latitude])) return;
        applyLocationToMap([longitude, latitude]);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  }, [setGpsLocation, updateFogPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;

    const prepareCruiseMap = () => {
      if (!isCruising || !map.isStyleLoaded()) return;
      map.resize();
      const location = mapCoordinate(latestUserLocationRef.current);
      if (location && isFollowingUserRef.current) map.easeTo({ center: location, duration: 500, essential: true });
    };

    // Mapbox の内部キャンバスと霧オーバーレイを現在のコンテナサイズへ合わせる
    const resizeMapAndFog = () => {
      map.resize();
      updateFogPosition();
      map.triggerRepaint();
    };

    const resizeMapAndRecenterToUser = (reacquireGps = true) => {
      map.resize();
      recenterToCurrentLocation({ reacquireGps });
    };

    if (isCruising) {
      wasCruisingRef.current = true;
      map.dragPan.enable();
      map.scrollZoom.enable();
      map.touchZoomRotate.enable();
      map.touchZoomRotate.disableRotation();
      resizeMapAndFog();
      if (map.isStyleLoaded()) prepareCruiseMap();
      else map.once('load', prepareCruiseMap);
      // 黒いステータスバー廃止で地図が上へ広がるため、描画直後とレイアウト確定後の両方でリサイズする。
      const frame = window.requestAnimationFrame(() => { resizeMapAndFog(); prepareCruiseMap(); });
      const timer = window.setTimeout(() => { resizeMapAndFog(); prepareCruiseMap(); }, 400);
      return () => {
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        map.off('load', prepareCruiseMap);
        map.dragPan.enable();
        map.scrollZoom.enable();
        map.touchZoomRotate.enable();
      };
    }

    const justDisembarked = wasCruisingRef.current;
    wasCruisingRef.current = false;

    if (justDisembarked) {
      // 水上バスモード終了直後: 3分割レイアウトから全面表示へ広がったコンテナへ追従する。
      // 状態切替直後とCSSトランジション完了後の両方でリサイズして下部の白抜けを防ぐ。
      const frame = window.requestAnimationFrame(() => resizeMapAndRecenterToUser(false));
      const timer = window.setTimeout(() => {
        resizeMapAndRecenterToUser();
        returningFromCruiseRef.current = false;
      }, 400);
      return () => {
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
      };
    }

    const frame = window.requestAnimationFrame(resizeMapAndFog);
    const timer = window.setTimeout(resizeMapAndFog, 400);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [isCruising, recenterToCurrentLocation, updateFogPosition]);

  useEffect(() => {
    if (!isCruising || activeTab !== 'map') return undefined;
    const map = mapRef.current;
    if (!map) return undefined;
    const frame = window.requestAnimationFrame(() => {
      map.resize();
      updateFogPosition();
      map.triggerRepaint();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isCruising, activeTab, showApproachBanner, updateFogPosition]);

  useEffect(() => {
    if (!isCruising || activeTab !== 'map') return undefined;
    const map = mapRef.current;
    const container = mapContainerRef.current?.parentElement;
    if (!map || !container || typeof ResizeObserver === 'undefined') return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        map.resize();
        updateFogPosition();
        map.triggerRepaint();
      });
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [isCruising, activeTab, updateFogPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isCruising) {
      cruiseRouteMarkersRef.current.forEach(marker => marker.remove());
      cruiseRouteMarkersRef.current = [];
      return undefined;
    }

    let markers = [];
    const addMarkers = () => {
      markers = CRUISE_ROUTE_CHECKPOINTS.map(point => {
        const passed = completedCruiseCheckpointIds.has(point.id);
        const current = !passed && timelineCurrentCheckpointId === point.id;
        const element = document.createElement('div');
        element.className = `cruise-route-marker${passed ? ' is-passed' : ''}${current ? ' is-current' : ''}`;
        element.setAttribute('aria-label', `${t(point.name)} ${t(passed ? '通過済み' : current ? '次の目的地' : '未通過')}`);
        const inner = document.createElement('div');
        inner.className = 'cruise-route-marker-inner';
        const icon = document.createElement('span');
        icon.className = 'cruise-route-marker-icon';
        const image = document.createElement('img');
        image.src = passed ? '/images/spot-cleared.png' : '/images/ikarimark.png';
        image.alt = '';
        image.onerror = () => {
          image.remove();
          icon.textContent = passed ? '★' : '⚓';
        };
        icon.appendChild(image);
        const label = document.createElement('span');
        label.className = 'cruise-route-marker-label';
        label.textContent = t(point.name);
        inner.append(icon, label);
        element.appendChild(inner);
        return new mapboxgl.Marker({ element, anchor: 'bottom' }).setLngLat(point.location).addTo(map);
      });
      cruiseRouteMarkersRef.current = markers;
    };
    if (map.isStyleLoaded()) addMarkers();
    else map.once('load', addMarkers);
    return () => {
      map.off('load', addMarkers);
      markers.forEach(marker => marker.remove());
      if (cruiseRouteMarkersRef.current === markers) cruiseRouteMarkersRef.current = [];
    };
  }, [isCruising, completedCruiseCheckpointIds, timelineCurrentCheckpointId, language]);

  useEffect(() => {
    const map = mapRef.current;
    const peers = buddy?.roomId ? (buddy.peers || []).slice(0, 2) : [];
    const activeIds = new Set();
    peers.forEach((peer, index) => {
      const location = locationForMap(peer.location);
      if (!location || !map || !isUsableCoordinate(location[1], location[0])) return;
      const id = `buddy-${peer.uid}`;
      activeIds.add(id);
      let marker = markersRef.current[id];
      if (!marker) {
        const color = getBuddyMemberColor(index + 1).solid;
        const element = document.createElement('div');
        element.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;pointer-events:none;';
        element.innerHTML = `<img src="/user-pin2.png" alt="" style="width:40px;height:40px;object-fit:contain;filter:drop-shadow(0 2px 4px #0f172a88);border:2px solid ${color};border-radius:50%;background:#fff"/><span style="font:600 11px sans-serif;color:#0f172a;background:#ffffffdd;border-radius:8px;padding:1px 5px;white-space:nowrap;box-shadow:0 1px 4px #0003"></span>`;
        element.setAttribute('aria-label', `${peer.nickname || t('メンバー')}${t('の現在地')}`);
        element.querySelector('span').textContent = peer.nickname || t('メンバー');
        marker = new mapboxgl.Marker({ element, anchor: 'bottom' }).setLngLat(location).addTo(map);
        markersRef.current[id] = marker;
      }
      const markerElement = marker.getElement();
      markerElement.setAttribute('aria-label', `${peer.nickname || t('メンバー')}${t('の現在地')}`);
      const pinImage = markerElement.querySelector('img');
      if (pinImage) pinImage.style.borderColor = getBuddyMemberColor(index + 1).solid;
      const label = markerElement.querySelector('span');
      if (label) label.textContent = peer.nickname || t('メンバー');
      marker.setLngLat(location);
    });
    Object.keys(markersRef.current).filter(id => id.startsWith('buddy-') && !activeIds.has(id)).forEach(id => {
      markersRef.current[id].remove();
      delete markersRef.current[id];
    });
  }, [buddy, language]);

  useEffect(() => {
    if (!mapReady) return;

    Object.keys(markersRef.current).forEach(id => {
      const { element } = markersRef.current[id];
      const spot = MAIN_SPOTS_DATA.find(s => s.id === id);
      const isCleared = clearedSpots.includes(id);
      const isSpecialPier = isWaterBusPier(spot) && !isCleared;
      const isSelected = id === selectedSpotId;
      if (element) {
        element.style.display = isCruising || (spot?.testOnly && distanceLimitEnabled) ? 'none' : '';
        const labelsVisible = mapRef.current?.getZoom() >= 16;
        element.className = `map-native-marker mapboxgl-marker ${isCleared ? 'cleared' : 'locked'} ${isSpecialPier ? 'special-pier' : ''} ${isSelected ? 'active' : ''} ${labelsVisible ? 'labels-visible' : ''}`;
        const labelEl = element.querySelector('.marker-core-label');
        const iconEl = element.querySelector('.marker-icon-img');
        if (iconEl) iconEl.src = isCleared ? '/images/spot-cleared.png' : '/images/spot-locked.png';
        let aura = element.querySelector('.special-pier-aura');
        if (isSpecialPier && !aura) {
          aura = document.createElement('span'); aura.className = 'special-pier-aura'; aura.setAttribute('aria-hidden', 'true');
          element.prepend(aura);
        } else if (!isSpecialPier) { aura?.remove(); }
        if (labelEl) labelEl.textContent = isCleared ? t(spot.name) : '';
        if (spot) {
          element.title = isCleared ? t(spot.name) : '???';
          element.setAttribute('aria-label', isCleared ? t(spot.name) : t('未発見のスポット (???)'));
        }
      }
    });

    if (mapRef.current) {
      const spotChanged = prevSelectedSpotIdRef.current !== selectedSpotId;
      if (isFirstRenderRef.current) {
        isFirstRenderRef.current = false;
      } else if (spotChanged && !isFollowingUserRef.current && !splashVisibleRef.current && !isCruising && !returningFromCruiseRef.current) {
        mapRef.current.easeTo({ center: currentSpot.lngLat, pitch: 0, duration: 600 });
      }
      prevSelectedSpotIdRef.current = selectedSpotId;
      setTimeout(updateFogPosition, 650);
    }
  }, [selectedSpotId, clearedSpots, obtainedCards, mapReady, distanceLimitEnabled, isCruising, language]);

  const handleRecenter = () => {
    enableUserFollowing();
    recenterToCurrentLocation();
  };

  const toggleTestMode = () => {
    if (!distanceLimitEnabled && currentSpot.testOnly) {
      setSelectedSpotId(MAIN_SPOTS_DATA.find(spot => !spot.testOnly)?.id || MAIN_SPOTS_DATA[0]?.id || 'central-hall');
      setIsManuallySelected(false);
    }
    setDistanceLimitEnabled(enabled => !enabled);
  };

  const animateFogReveal = (spotId) => {
    let currentRad = 0;
    const step = () => {
      if (currentRad < 90) {
        currentRad += 5;
        fogRadiiRef.current[spotId] = currentRad;
        updateFogPosition();
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  };

  const handleAnswerSubmit = (selectedIdx) => {
    if (answerLockRef.current) return;
    const activeCheckpointId = CRUISE_ROUTE_ID_BY_QUIZ_SPOT[currentSpot.id];
    if (isCruising && activeCheckpointId && !CRUISE_QUIZ_CHECKPOINT_IDS.has(activeCheckpointId)) return;
    const checkpointCompleted = Boolean(activeCheckpointId && visitedCruiseSpots.includes(activeCheckpointId));
    if (clearedSpots.includes(currentSpot.id) && (!activeCheckpointId || checkpointCompleted || !isCruising)) return;
    if (!canAttemptMission) {
      setShowQuiz(false);
      setQuizFeedback('チェックポイントに近づくとミッションに挑戦できます。');
      return;
    }
    if (selectedIdx === currentSpot.quiz.ans) {
      answerLockRef.current = true;
      setFeedbackCorrect(true);
      setIsSubmittingAnswer(true);
      const canClaim = canClaimSpotPoints(currentSpot.id);

      if (canClaim) {
        recordSpotClaim(currentSpot.id);
        const reward = buddy ? 150 : 100;
        addScore(reward);
        setQuizFeedback('正解！エリアの霧が晴れました。100pt獲得！');
      } else {
        setQuizFeedback('正解！本日のポイントは獲得済みです。');
      }

      setTimeout(() => {
        const rewardSpot = isCruising
          ? CRUISE_SPOTS_DATA.find(spot => spot.checkpointId === activeCheckpointId) || currentSpot
          : currentSpot;
        const spotId = rewardSpot.id;
        const today = new Date();
        const obtainedAt = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
        const isBuddyClear = Boolean(buddy);
        setObtainedCards(previous => ({ ...previous, [spotId]: { ...(previous[spotId] || {}), obtainedAt: previous[spotId]?.obtainedAt || obtainedAt, isBuddyClear: Boolean(previous[spotId]?.isBuddyClear || isBuddyClear), discovered: true } }));
        setPackSpotId(spotId);
        setPackBuddyClear(isBuddyClear);
        fogRadiiRef.current[spotId] = 0;
        if (mapRef.current) mapRef.current.flyTo({ center: rewardSpot.lngLat, zoom: 18, pitch: 0 });
        animateFogReveal(spotId);
        setClearedSpots(prev => Array.from(new Set([...prev, spotId])));
        if (activeCheckpointId) setVisitedCruiseSpots(items => Array.from(new Set([...items, activeCheckpointId])));
        setShowQuiz(false);
        setQuizSelected(null);
        setQuizFeedback('');
        setIsSubmittingAnswer(false);
        returnToCruiseLocationRef.current = isCruising;
        setShowCardPack(true);
      }, 1500);
    } else {
      setFeedbackCorrect(false);
      answerLockRef.current = true;
      setQuizFeedback('不正解。もう一度考えてみましょう。');
      setTimeout(() => {
        setQuizSelected(null);
        setQuizFeedback('');
        setIsSubmittingAnswer(false);
        answerLockRef.current = false;
      }, 2000);
    }
  };

  const handleStartBuddy = () => {
    setShowBuddyModal(true);
  };
  const handleBuddyPaired = info => {
    if (!info?.roomId) return;
    setBuddy(current => {
      const previous = current?.roomId === info.roomId ? current : null;
      const members = info.members || previous?.members || {};
      const participants = Array.isArray(info.participants)
        ? info.participants
        : (previous?.participants || Object.keys(members));
      const peers = Array.isArray(info.peers)
        ? info.peers
        : participants.filter(id => id !== user?.uid).map(id => members[id]).filter(Boolean);
      const peer = peers[0] || null;
      return {
        ...(previous || {}),
        ...info,
        ...(peer || {}),
        hostUid: info.hostUid || previous?.hostUid || participants[0],
        participants,
        members,
        peers,
        roomCode: info.roomCode || previous?.roomCode || info.roomId,
        location: locationForMap(peer?.location),
        roomId: info.roomId
      };
    });
    localStorage.setItem('tw_active_room_id', info.roomId);
  };
  const handleLeaveBuddy = async ({ roomId: requestedRoomId, deleteRoom = false } = {}) => {
    const roomId = requestedRoomId || buddy?.roomId;
    setBuddy(null);
    localStorage.removeItem('tw_active_room_id');
    if (user?.uid && auth.currentUser?.uid === user.uid) setDoc(doc(db, 'users', user.uid), { uid: user.uid, activeRoomId: '', lastUpdated: new Date() }, { merge: true }).catch(error => console.warn('Active room cleanup failed', error));
    setShowBuddyModal(false);
    Object.keys(markersRef.current).filter(id => id.startsWith('buddy-')).forEach(id => { markersRef.current[id].remove(); delete markersRef.current[id]; });
  };

  const handleARShutter = () => {
    setIsFlash(true);
    setTimeout(() => { setIsFlash(false); setShowARSuccess(true); }, 200);
  };

  const handleLinkGoogle = async () => {
    try {
      if (!auth.currentUser) return alert(t('ログイン状態を確認できません。'));
      const result = await linkWithPopup(auth.currentUser, googleProvider);
      setUser(result.user);
      alert(t('Googleアカウントと連携しました。'));
    } catch (error) { alert(t('Google連携に失敗しました。時間をおいて再度お試しください。')); }
  };
  const handleUnlinkProvider = async providerId => {
    try { const current=auth.currentUser; if (!current) return; await unlink(current, providerId); await reload(current); setUser({ ...current }); alert(t('連携を解除しました。')); }
    catch (error) { alert(t('連携解除に失敗しました。時間をおいて再度お試しください。')); }
  };
  const [authMessage, setAuthMessage] = useState('');
  const authErrorMessage = error => {
    if (['auth/email-already-in-use', 'auth/credential-already-in-use'].includes(error.code)) return 'このユーザーIDはすでに他の人に使われています。別のIDを入力してください。';
    if (error.code === 'auth/weak-password') return 'パスワードは6文字以上で設定してください。';
    if (['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password', 'auth/invalid-email'].includes(error.code)) return 'ユーザーIDまたはパスワードが正しくありません。';
    if (error.code === 'auth/network-request-failed') return '通信エラーが発生しました。電波の良い場所で再度お試しください。';
    return '処理に失敗しました。入力内容と通信環境をご確認ください。';
  };
  const handleLinkEmail = async ({ nickname: nextNickname, userId, password }) => {
    try {
      setAuthMessage('');
      const normalizedId = userId.trim().toLowerCase();
      if (!/^[a-z0-9_-]{3,20}$/.test(normalizedId)) { setAuthMessage('ユーザーIDは半角英数字・_・-の3〜20文字で入力してください。'); return; }
      if (nextNickname.trim().length < 2 || nextNickname.trim().length > 15 || /[<>&"'\u0000-\u001f\u007f]/.test(nextNickname.trim()) || /\s{2,}/.test(nextNickname.trim())) { setAuthMessage('ユーザー名は2〜15文字で、記号や連続した空白を含めず入力してください。'); return; }
      if (password.length < 6) { setAuthMessage('パスワードは6文字以上で設定してください。'); return; }
      if (!auth.currentUser?.isAnonymous) { setAuthMessage('ゲスト状態を確認できません。画面を再読み込みしてください。'); return; }
      const credential = EmailAuthProvider.credential(`${normalizedId}@suito-app.local`, password);
      const result = await linkWithCredential(auth.currentUser, credential);
      const cleanName = nextNickname.trim();
      await updateDoc(doc(db, 'users', result.user.uid), { userId: normalizedId, nickname: cleanName, isGuest: false, lastUpdated: new Date() });
      setNickname(cleanName);
      setUser({ ...result.user, userId: normalizedId });
    } catch (error) { setAuthMessage(authErrorMessage(error)); }
  };
  const handleLogin = async (userId, password) => {
    try {
      setAuthMessage('');
      const normalizedId = userId.trim().toLowerCase();
      if (!/^[a-z0-9_-]{3,20}$/.test(normalizedId)) { setAuthMessage('ユーザーIDは半角英数字・_・-の3〜20文字で入力してください。'); return; }
      const result = await signInWithEmailAndPassword(auth, `${normalizedId}@suito-app.local`, password);
      const profile = await getDoc(doc(db, 'users', result.user.uid));
      const data = profile.data() || {};
      setUser({ ...result.user, userId: data.userId || normalizedId });
      if (data.nickname) setNickname(data.nickname);
      setActiveTab('map');
    } catch (error) { setAuthMessage(authErrorMessage(error)); }
  };
  const handleLogout = async () => {
    await signOut(auth);
    setVisitedLocations([]);
    setCruisedLocations([]);
    setMainClearedSpots([]);
    setCruiseClearedSpots([]);
    setObtainedCards({});
    setBuddy(null);
    fogRadiiRef.current = {};
    for (const key of ['tw_visited_locations', 'tw_cloud_visited_locations', 'tw_cruised_locations', 'tw_cleared_spots', 'tw_obtained_cards']) localStorage.removeItem(key);
    updateFogPosition();
    setActiveTab('map');
  };
  const handleNicknameSave = async nextNickname => {
    const cleanName = String(nextNickname).trim();
    if (cleanName.length < 2 || cleanName.length > 15 || /[<>&"'\u0000-\u001f\u007f]/.test(cleanName) || /\s{2,}/.test(cleanName)) throw new Error('Invalid nickname');
    if (!auth.currentUser || auth.currentUser.uid !== user?.uid) throw new Error('Authentication required');
    await updateDoc(doc(db, 'users', auth.currentUser.uid), { nickname: cleanName, lastUpdated: new Date() });
    setNickname(cleanName);
  };
  const closeCruiseGift=()=>{
    setShowCruiseGift(false);
    const map=mapRef.current;
    if (!map) return;
    map.resize();
    recenterToCurrentLocation();
  };
  return (
    <div className="app-shell" style={{ width: '100%', height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', backgroundColor: '#f9fafb' }}>
      {showSplash && <Splash exiting={splashExiting} />}

      <>
          <Header userScore={score} userName={nickname} />

          <div className={`app-page-viewport${isCruising ? ' cruise-viewport' : ''}`} style={{ position: 'absolute', top: '48px', bottom: '82px', left: 0, right: 0, overflowY: 'auto', zIndex: 20, pointerEvents: 'auto' }}>
            
            {/* マップタブ */}
            <div className={isCruising ? 'cruise-map-layout' : ''} style={{ width: '100%', height: '100%', position: 'relative', display: activeTab === 'map' ? 'block' : 'none' }}>
              
              {isCruising && (
                <section className="cruise-top-panel">
                  <CruiseTimeline checkpoints={CRUISE_ROUTE_CHECKPOINTS} visitedIds={[...completedCruiseCheckpointIds]} currentCheckpointId={timelineCurrentCheckpointId} />
                  {showApproachBanner && approachingSpot && (
                    <div
                      className={`cruise-approach-banner${Math.abs(approachSwipeX) >= 60 ? ' is-dismissing' : ''}`}
                      role="status"
                      aria-live="polite"
                      onPointerDown={event => { if (event.button !== undefined && event.button !== 0) return; approachSwipeRef.current = { pointerId: event.pointerId, startX: event.clientX }; event.currentTarget.setPointerCapture?.(event.pointerId); }}
                      onPointerMove={event => { if (approachSwipeRef.current?.pointerId === event.pointerId) setApproachSwipeX(event.clientX - approachSwipeRef.current.startX); }}
                      onPointerUp={event => { if (approachSwipeRef.current?.pointerId !== event.pointerId) return; const delta = event.clientX - approachSwipeRef.current.startX; approachSwipeRef.current = null; if (Math.abs(delta) >= 60) { setApproachSwipeX(Math.sign(delta) * Math.max(window.innerWidth, 320)); window.setTimeout(() => { setDismissedApproachSpotId(approachingSpot.id); setApproachSwipeX(0); }, 230); } else setApproachSwipeX(0); }}
                      onPointerCancel={() => { approachSwipeRef.current = null; setApproachSwipeX(0); }}
                      style={{ '--approach-swipe-x': `${approachSwipeX}px` }}
                    >
                      <p className="cruise-approach-message">
                        <span className="cruise-approach-icon" aria-hidden="true">✦</span> <strong>{t(approachSpotName)}{t('エリアに接近中！')}</strong>
                      </p>
                      <div className="cruise-approach-actions">
                        <span className="cruise-approach-hint">← {t('スワイプで閉じる')}</span>
                      </div>
                    </div>
                  )}
                  {cruiseToast && (
                    <div className="cruise-pass-toast" role="status" aria-live="polite" key={cruiseToast.id}>
                      <span aria-hidden="true">✨</span> {t(cruiseToast.name)}{t('を通過しました！')}
                    </div>
                  )}
                </section>
              )}

              <div className="cruise-map-controls" style={{ position: 'absolute', top: isCruising ? '76px' : '16px', right: '16px', display: 'flex', flexDirection: 'column', gap: '12px', zIndex: 42 }}>
                {!isCruising && <button onClick={handleStartBuddy} aria-label={t('友達通信モード')} title={t('友達通信モード')} style={{ position: 'relative', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', padding: 0, borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1.5px solid #bae6fd', boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', cursor: 'pointer' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.4-3 2.3-4.5 5.5-4.5s5.1 1.5 5.5 4.5M16 5.5a3 3 0 0 1 0 5.8M17 14.7c2.2.4 3.4 1.8 3.7 4.3"/></svg>
                  {buddy && <span aria-label={t('オンライン')} style={{ position: 'absolute', top: '0px', right: '0px', width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#22c55e', border: '2px solid #ffffff' }} />}
                </button>}
                {!isCruising && (
                  <button onClick={() => { try { const AudioContextClass = window.AudioContext || window.webkitAudioContext; if (AudioContextClass) { cruiseAudioContextRef.current ||= new AudioContextClass(); cruiseAudioContextRef.current.resume(); } } catch { /* Audio may be unavailable. */ } setShowWaterBusQR(true); }} aria-label={t('水上バス乗船')} title={t('水上バス乗船')} style={{ position: 'relative', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', padding: 0, borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1.5px solid #bae6fd', boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', cursor: 'pointer' }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 16.5 5 9h14l2 7.5-4 3-5-3-5 3-4-3Z"/><path d="M8 9V5h8v4M2 21c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0"/></svg>
                  </button>
                )}
                {!isCruising && <button onClick={handleRecenter} title={t('現在地へ移動')} aria-label={t('現在地へ移動')} style={{ position: 'relative', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', padding: 0, borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1.5px solid #bae6fd', boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', cursor: 'pointer' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
                </button>}
              </div>

              {SHOW_DISTANCE_LIMIT_TOGGLE && !isCruising && <button
                type="button"
                aria-pressed={!distanceLimitEnabled}
                onClick={toggleTestMode}
                style={{ position: 'absolute', top: '58px', left: '12px', zIndex: 25, border: '1px solid #bae6fd', borderRadius: 999, padding: '7px 10px', background: distanceLimitEnabled ? 'rgba(255,255,255,.94)' : '#fef3c7', color: distanceLimitEnabled ? '#075985' : '#92400e', boxShadow: '0 3px 10px #07598522', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
              >
                {distanceLimitEnabled ? t('距離制限: ON') : t('距離制限: OFF (テスト用)')}
              </button>}

              <main className={`map-stage-aquatic${isCruising ? ' cruise-route-map' : ''}`} style={{ width: '100%', height: '100%' }}>
                <div ref={mapContainerRef} className="mapbox-container" style={{ width: '100%', height: '100%' }} />
                <div ref={fogOverlayRef} className="map-fog-overlay" />
                {buddy && !isCruising && (() => {
                  const memberCount = Math.min(3, (buddy.peers?.length || 0) + 1);
                  const legend = [
                    { key: '自分', color: '#7ac6e8' },
                    ...(memberCount > 1 ? [{ key: memberCount === 2 ? '友達' : '友達1', color: '#f6d56c' }] : []),
                    ...(memberCount > 2 ? [{ key: '友達2', color: '#f4ae98' }] : []),
                    ...(memberCount > 1 ? [{ key: '重なり', color: '#80d2ac' }] : []),
                    ...(memberCount > 2 ? [{ key: '全員', color: '#58c29a' }] : [])
                  ];
                  return <div className="buddy-map-legend" aria-label={t('友達通信モード')}>
                    {legend.map(item => <span className="buddy-map-legend-item" key={item.key}>
                      <i className="buddy-map-legend-dot" style={{ backgroundColor: item.color }} aria-hidden="true" />
                      <span>{t(item.key)}</span>
                    </span>)}
                  </div>;
                })()}
                {isCruising && (
                  <button
                    type="button"
                    onClick={() => setShowDisembarkConfirm(true)}
                    className="cruise-disembark-button"
                    aria-label={t('下船する')}
                    title={t('下船する')}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="4.5" r="1.8" />
                      <path d="M12 7v13M8 10h8M4 15c0 3.3 3.6 6 8 6s8-2.7 8-6" />
                      <path d="m2.6 12.6 1.4 2.6 2.5-1.4M21.4 12.6 20 15.2l-2.5-1.4" />
                    </svg>
                    <span>{t('下船')}</span>
                  </button>
                )}
                {isCruising && (
                  <button type="button" onClick={handleRecenter} className="cruise-recenter-button" title={t('現在地へ移動')} aria-label={t('現在地へ移動')}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
                  </button>
                )}
              </main>

              {isCruising && <section id="cruise-bottom-panel" className="cruise-bottom-panel" aria-live="polite">
                <div className="cruise-bottom-panel-row">
                {featuredCruiseSpot ? (
                  <>
                    <div className="cruise-feature-copy">
                      <span>{t('注目スポット！')}</span>
                      <strong>{t(featuredCruiseSpot.name)}</strong>
                      <WaterBusCruiseEffect isActive speed={currentSpeed} startedAt={cruiseStartedAt} memoryCount={cruiseMemories.length} onEndCruise={finishCruise} compact />
                    </div>
                    <CruiseCameraTrigger onClick={openCruiseCamera} />
                  </>
                ) : (
                  <>
                    <div className="cruise-next-copy">
                      <span>{t('航行中')}</span>
                      {nextCruiseCheckpoint ? (
                        <>
                          <span className="cruise-next-label">{t('次の注目スポット')}</span>
                          <strong>{t(nextCruiseCheckpoint.name)}</strong>
                        </>
                      ) : <strong>{t('全チェックポイントを通過しました')}</strong>}
                      <small>{nextCruiseCheckpoint ? <>{t('あと')} {Math.round(nextCruiseCheckpoint.distance).toLocaleString()} {t('m')}</> : t('下船してクルーズを完了できます')}</small>
                      <WaterBusCruiseEffect isActive speed={currentSpeed} startedAt={cruiseStartedAt} memoryCount={cruiseMemories.length} onEndCruise={finishCruise} compact />
                    </div>
                    <CruiseCameraTrigger onClick={openCruiseCamera} />
                  </>
                )}
                </div>
                {approachingSpot?.isQuizCheckpoint && !completedCruiseCheckpointIds.has(approachingSpot.checkpointId) && (
                  <button type="button" className="cruise-approach-quiz" onClick={() => openApproachQuiz(approachingSpot)}>{t('✦ クイズに挑戦')}</button>
                )}
              </section>}

              {!isCruising && shouldShowDock && (
                <BottomDock
                  currentSpot={currentSpot}
                  isCurrentCleared={isCurrentCleared}
                  isSpecialPier={isWaterBusPier(currentSpot) && !isCurrentCleared}
                  isNearSpot={canAttemptMission}
                  distanceLimitEnabled={distanceLimitEnabled}
                  remainingDistance={remainingMissionDistance}
                  onRecenter={handleRecenter}
                  onOpenQuiz={() => { if (!isCruising && canAttemptMission) { setQuizFeedback(''); setShowQuiz(true); } }}
                  onOpenAR={() => setShowAR(true)}
                  onClose={() => { setDockDismissed(true); setIsManuallySelected(false); }}
                />
              )}
              {!isCruising && !shouldShowDock && (isNearCurrentSpot || isManuallySelected) && <button type="button" aria-label={t('スポット情報を再表示')} onClick={() => setDockDismissed(false)} style={{position:'fixed',right:14,bottom:'calc(88px + env(safe-area-inset-bottom))',zIndex:31,border:'1px solid #bae6fd',borderRadius:999,padding:'8px 12px',background:'#fff',color:'#075985',boxShadow:'0 4px 14px #07598533'}}>{t('スポット情報')}</button>}
            </div>

            {/* 特典・クーポンタブ */}
            {activeTab === 'rewards' && (
              <div className="rewards-page-shell">
              <div className="rewards-page page-watercolor" inert={isRegisteredUser && !ENABLE_COUPON_FEATURE}>
                <style>{`.rewards-page{max-width:520px;margin:0 auto;padding:20px 16px 28px}.rewards-page h2{letter-spacing:.02em}.rewards-page h3{margin:2px 0 0}.rewards-page .points-card{border:1px solid #ffffff80;background:radial-gradient(circle at 88% 12%,#ffffff55 0 2%,transparent 2.5% 100%),linear-gradient(135deg,rgba(2,132,199,.96),rgba(14,165,233,.93) 58%,rgba(125,211,252,.96));backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 18px 40px rgba(2,132,199,.24),inset 0 1px 0 #ffffff80}.rewards-page .coupon-ticket{background:linear-gradient(135deg,rgba(255,255,255,.88),rgba(240,249,255,.68));backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.94);box-shadow:0 10px 26px rgba(3,105,161,.12),inset 0 1px 0 #fff;transition:transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s}.rewards-page .coupon-ticket:hover{transform:translateY(-2px);box-shadow:0 15px 30px rgba(3,105,161,.17),inset 0 1px 0 #fff}.rewards-page .coupon-ticket button{box-shadow:0 5px 14px rgba(2,132,199,.25)}.rewards-page h2{color:#075985;margin:0 0 16px;font-size:22px}.points-card{position:relative;overflow:hidden;padding:22px;border-radius:23px;background:linear-gradient(135deg,#0284c7,#0ea5e9 58%,#7dd3fc);color:#fff;box-shadow:0 16px 30px #0284c733;margin-bottom:22px}.points-card:after{content:'';position:absolute;width:170px;height:170px;border-radius:50%;right:-48px;top:-70px;background:#ffffff25}.points-card *{color:#fff!important}.coupon-ticket{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px;background:linear-gradient(120deg,#fff,#f0f9ff);border:1px solid #bae6fd;border-radius:17px;box-shadow:0 7px 18px #0369a115}.coupon-ticket:before,.coupon-ticket:after{content:'';position:absolute;top:50%;width:18px;height:18px;background:#e0f2fe;border:1px solid #bae6fd;border-radius:50%;transform:translateY(-50%)}.coupon-ticket:before{left:-10px}.coupon-ticket:after{right:-10px}.coupon-ticket button{transition:transform .18s,background .18s}.coupon-ticket button:hover{background:#0369a1!important;transform:translateY(-1px)}.coupon-ticket button:active{transform:scale(.96)}`}</style>
                <h2>{t('特典・クーポン')}</h2>
                {!isRegisteredUser ? <section className="unregistered-card" style={{ margin: '18px 0', padding: 24, borderRadius: 20, background: 'linear-gradient(145deg,#fff,#effaff)', border: '1px solid #bae6fd', textAlign: 'center', color: '#0c4a6e' }}>
                  <div className="watercolor-icon-bubble" aria-hidden="true"><svg viewBox="0 0 32 32" role="img"><path d="M5 9.5A2.5 2.5 0 0 1 7.5 7h17A2.5 2.5 0 0 1 27 9.5v3a3.5 3.5 0 0 0 0 7v3a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 5 22.5v-3a3.5 3.5 0 0 0 0-7z"/><path d="M12 11v2m0 3v2m0 3v1m5-11h5m-5 4h5m-5 4h5"/></svg></div>
                  <h3 style={{ margin: '0 0 10px', color: '#075985' }}>{t('アカウント登録して')}<br/>{t('クーポンを利用しよう')}</h3>
                  <p style={{ margin: '0 0 18px', lineHeight: 1.7, color: '#475569' }}>{t('登録するとクーポンを利用できるよ！')}<br/>{t('データを引き継いで')}<br/>{t('別の端末でも続きから遊べるよ')}</p>
                  <button className="watercolor-cta" type="button" onClick={() => handleTabChange('mypage')} style={{ minHeight: 46, padding: '11px 18px', border: 0, borderRadius: 12, background: '#0284c7', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{t('登録・データ引き継ぎへ')}</button>
                </section> : <>
                <div className="points-card"><p style={{fontSize:13,margin:0,fontWeight:600,opacity:.9}}>{t('現在のポイント残高')}</p><p style={{fontSize:34,fontWeight:800,margin:'6px 0 2px'}}>{userPoints} <span style={{fontSize:15,fontWeight:500}}>{t('pt')}</span></p><span style={{fontSize:11,letterSpacing:'.12em',opacity:.85}}>SUITO MEMBER</span></div>
                <div style={{display:'flex',flexDirection:'column',gap:12}}><h3 style={{fontSize:16,fontWeight:800,color:'#075985',margin:0}}>{t('利用できるクーポン')}</h3>
                  {COUPONS_DATA.map(coupon=><div key={coupon.id} className="coupon-ticket"><div style={{display:'flex',gap:12,alignItems:'center'}}><span aria-hidden="true" style={{fontSize:27,background:'#e0f2fe',borderRadius:12,padding:8}}>{coupon.icon}</span><div><p style={{fontWeight:800,fontSize:15,margin:0,color:'#0c4a6e'}}>{t(coupon.title)}</p><p style={{fontSize:12,color:'#64748b',margin:'5px 0 0'}}>{t(coupon.description)}</p><p style={{fontSize:12,color:'#64748b',margin:'5px 0 0'}}>{t('必要ポイント')} <b style={{color:'#0284c7'}}>{coupon.price} {t('pt')}</b></p></div></div><button disabled={userPoints < coupon.price} onClick={()=>setPendingCoupon(coupon)} style={{background:userPoints < coupon.price ? '#94a3b8' : '#0284c7',color:'#fff',border:0,padding:'9px 14px',borderRadius:10,fontSize:12,fontWeight:800,cursor:userPoints < coupon.price?'not-allowed':'pointer',flexShrink:0}}>{userPoints < coupon.price ? <>{t('あと')}{coupon.price-userPoints}{t('pt')}</> : t('使う')}</button></div>)}
                  {COUPONS_DATA.some(coupon => Number(localStorage.getItem(`tw_coupon_used_${coupon.id}`) || 0) > Date.now()) && <button type="button" onClick={() => setShowCouponHistory(true)} style={{alignSelf:'flex-start',border:'1px solid #7dd3fc',borderRadius:12,padding:'11px 14px',background:'#fff',color:'#075985',fontWeight:700,cursor:'pointer'}}>{t('使用中のクーポンを再表示')}</button>}
                </div>
                </>}
              </div>
              {isRegisteredUser && !ENABLE_COUPON_FEATURE && (
                <div className="coupon-unavailable-overlay" role="status" aria-live="polite">
                  {({
                    ja: '現在開発中のため使えません',
                    en: 'Currently under development and unavailable',
                    zh: '目前正在开发中，暂无法使用',
                    ko: '현재 개발 중으로 이용할 수 없습니다',
                  })[language] || '現在開発中のため使えません'}
                </div>
              )}
              </div>
            )}
            {/* ランキングタブ */}
            {activeTab === 'ranking' && (
              <div className="leaderboard page-watercolor">
                <h2>{t('スコアランキング')}</h2>
                {!isRegisteredUser ? <section className="unregistered-card" style={{ margin: '18px 0', padding: 24, borderRadius: 20, background: 'linear-gradient(145deg,#fff,#effaff)', border: '1px solid #bae6fd', textAlign: 'center', color: '#0c4a6e' }}>
                  <div className="watercolor-icon-bubble trophy-icon" aria-hidden="true"><svg viewBox="0 0 32 32" role="img"><path d="M10 5h12v7a6 6 0 0 1-12 0z"/><path d="M10 8H6v3a5 5 0 0 0 5 5m11-8h4v3a5 5 0 0 1-5 5M16 18v6m-5 3h10m-8-3h6"/><path className="gold-stroke" d="m16 7 .8 1.7 1.9.3-1.4 1.3.3 1.9-1.6-.9-1.6.9.3-1.9-1.4-1.3 1.9-.3z"/></svg></div>
                  <h3 style={{ margin: '0 0 10px', color: '#075985' }}>{t('アカウント登録して')}<br/>{t('ランキングに参加しよう')}</h3>
                  <p style={{ margin: '0 0 18px', lineHeight: 1.7, color: '#475569' }}>{t('登録するとランキングに参加できるよ！')}<br/>{t('データを引き継いで')}<br/>{t('別の端末でも続きから遊べるよ')}</p>
                  <button className="watercolor-cta" type="button" onClick={() => handleTabChange('mypage')} style={{ minHeight: 46, padding: '11px 18px', border: 0, borderRadius: 12, background: '#0284c7', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{t('登録・データ引き継ぎへ')}</button>
                </section> : <div className="leader-list">{ranking.map((item,index)=>{const rank=index+1;const isMe=Boolean(user?.uid)&&item.uid===user.uid;return <div key={item.id||item.uid||index} className={`leader-row ${rank<=3?`leader-row-podium podium-${rank}`:'leader-row-standard'}${isMe?' me':''}`}>
                  {rank<=3&&<span className="leader-medal"><RankRosette rank={rank} /></span>}
                  <span className="leader-rank">{rank}</span><span className="leader-name" title={item.nickname||t('名無し')}>{item.nickname||t('名無し')}</span>{isMe&&<span className="you-badge">{t('あなた')}</span>}<span className="leader-score">{Number(item.score||0).toLocaleString()} <small>pt</small></span>
                  {rank>3&&<svg className="leader-ornament" viewBox="0 0 96 58" aria-hidden="true"><path d="M4 45C19 41 20 23 34 23c9 0 8 12 17 11 10-1 12-17 23-17 6 0 8 5 17 2M29 47c11-8 12-19 20-19m18 10c7-1 11-8 16-14"/><path d="m82 8 1.4 3.2 3.6.3-2.8 2.2.9 3.5-3.1-1.9-3 1.9.8-3.5-2.7-2.2 3.5-.3zM56 7l1 2.2 2.4.2-1.8 1.5.6 2.3-2.2-1.3-2 1.3.5-2.3-1.8-1.5 2.4-.2z"/><circle cx="16" cy="18" r="1.5"/><circle cx="9１" cy="3２" r="１.２"/></svg>}
                </div>})}</div>}
              </div>
            )}
            {/* マイページタブ */}
            {activeTab === 'mypage' && (
              <MyPageView
                userName={nickname}
                setUserName={handleNicknameSave}
                userScore={score}
                userPoints={userPoints}
                steps={steps}
                onLinkAccount={handleLinkEmail}
                onLogin={handleLogin}
                onLogout={handleLogout}
                authMessage={authMessage}
                user={user}
              />
            )}
          </div>

          {SHOW_CRUISE_DEBUG_PANEL && isCruising && <CruiseDebugPanel spots={CRUISE_DEBUG_SPOTS} routeCoordinates={CRUISE_DEBUG_ROUTE} onJump={moveCruiseDebug} onAnimate={moveCruiseDebug} onReset={resetCruiseDebug} />}
          {isCruising && showCruiseCamera && <CruiseCameraModal spot={cameraSpotForRender} initialAction={selectedCruiseCameraAction} onClose={closeCruiseCamera} onSave={handleCruiseMemorySave} approachSpot={approachSpotForCamera} onOpenQuiz={openApproachQuiz} onDismissApproach={(id) => setDismissedApproachSpotId(id || approachingSpot?.id || null)} />}
          {showCruiseGift && <CruiseGiftModal memories={cruiseMemories} route={cruisedLocations} onRegisterCard={()=>{const today=new Date(),date=`${today.getFullYear()}.${String(today.getMonth()+1).padStart(2,'0')}.${String(today.getDate()).padStart(2,'0')}`;setObtainedCards(previous=>({...previous,'suito-cruise-card':previous['suito-cruise-card']||{obtainedAt:date,isBuddyClear:false}}));}} onClose={closeCruiseGift} />}

          {(!showSplash || splashExiting) && !isCruising && <LiquidGlassDock key={!showSplash ? 'dock-ready' : 'dock-init'} activeTab={activeTab} setActiveTab={handleTabChange} />}

          {(!showSplash || splashExiting) && activeTab === 'map' && <CornerMascotOverlay isCruiseMode={isCruising} />}

          <EncyclopediaModal 
            isOpen={isEncyclopediaOpen} 
            onClose={() => { setIsEncyclopediaOpen(false); setActiveTab('map'); }} 
            obtainedCards={obtainedCards}
          />

          {showCardPack && packSpotId && (
            <CardPackModal
              spot={[...MAIN_SPOTS_DATA, ...CRUISE_SPOTS_DATA].find(spot => spot.id === packSpotId) || MAIN_SPOTS_DATA[0]}
              isBuddyClear={packBuddyClear}
              onCollect={async () => {
                const today = new Date();
                const obtainedAt = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
                const nextCards = {
                  ...obtainedCards,
                  [packSpotId]: {
                    ...(obtainedCards[packSpotId] || {}),
                    obtainedAt: obtainedCards[packSpotId]?.obtainedAt || obtainedAt,
                    isBuddyClear: Boolean(obtainedCards[packSpotId]?.isBuddyClear || packBuddyClear),
                    discovered: true,
                  },
                };
                const nextClearedSpots = clearedSpots.includes(packSpotId) ? clearedSpots : [...clearedSpots, packSpotId];
                localStorage.setItem('tw_obtained_cards', JSON.stringify(nextCards));
                localStorage.setItem(isCruising ? 'tw_cruise_cleared_spots' : 'tw_cleared_spots', JSON.stringify(nextClearedSpots));
                setObtainedCards(nextCards);
                setClearedSpots(nextClearedSpots);
                if (user?.uid) {
                  try { await setDoc(doc(db, 'users', user.uid), sanitizeBuddyData({ uid: user.uid, obtainedCards: nextCards, clearedSpots: isCruising ? mainClearedSpots : nextClearedSpots, lastUpdated: new Date() }), { merge: true }); }
                  catch (error) { console.warn('Card progress save failed', error); }
                }
              }}
              onComplete={() => {
                setShowCardPack(false);
                // tekuteku_zoheikyoku_survey_shown_session prevents duplicate prompts this boarding session;
                // tekuteku_zoheikyoku_survey_done prevents showing again after a submitted response.
                const shouldShowSurvey = ENABLE_ZOHEIKYOKU_SURVEY && isCruising && packSpotId === 'cruise-zouheikyoku'
                  && !localStorage.getItem(SURVEY_DONE_KEY) && !sessionStorage.getItem(SURVEY_SESSION_KEY);
                if (shouldShowSurvey) {
                  sessionStorage.setItem(SURVEY_SESSION_KEY, 'true');
                  window.setTimeout(() => setShowZoheikyokuSurvey(true), 250);
                }
                if (!returnToCruiseLocationRef.current) return;
                returnToCruiseLocationRef.current = false;
                const map = mapRef.current;
                const latest = latestUserLocationRef.current || userLocation || readStoredUserLocation();
                const location = mapCoordinate(isWithinOsakaMapBounds(latest) ? latest : null);
                if (map && location) map.easeTo({ center: location, duration: 1000, essential: true });
                else if (map && !map.isMoving()) map.easeTo({ center: map.getCenter(), duration: 300, essential: true });
              }}
            />
          )}

          {ENABLE_ZOHEIKYOKU_SURVEY && showZoheikyokuSurvey && <ZoheikyokuSurvey language={language} onClose={() => setShowZoheikyokuSurvey(false)} />}

          <CouponUseModal
            isOpen={ENABLE_COUPON_FEATURE && !!selectedCoupon}
            onClose={() => setSelectedCoupon(null)}
            coupon={selectedCoupon}
          />

          {ENABLE_COUPON_FEATURE && pendingCoupon && <div role="dialog" aria-modal="true" aria-labelledby="coupon-confirm-title" style={{position:'fixed',inset:0,zIndex:12000,display:'grid',placeItems:'center',background:'#082f4988',padding:20}}><div style={{background:'white',padding:24,borderRadius:20,maxWidth:360,width:'100%',boxSizing:'border-box',textAlign:'center',boxShadow:'0 18px 48px #082f4940'}}><h3 id="coupon-confirm-title">{t('このクーポンを使用しますか？')}<br/>{t(pendingCoupon.title)}</h3><p>{t('クーポン消費案内', { price: pendingCoupon.price, balance: userPoints })}</p><div style={{display:'flex',gap:10,marginTop:20}}><button style={{flex:1,minHeight:48,padding:'12px 14px',border:0,borderRadius:12,background:'#0284c7',color:'#fff',fontSize:15,fontWeight:800,cursor:'pointer',boxShadow:'0 4px 12px #0284c744'}} onClick={()=>{if(userPoints < pendingCoupon.price)return;const now=Date.now();localStorage.setItem(`tw_coupon_used_${pendingCoupon.id}`,String(now+5*60*1000));localStorage.setItem(`tw_coupon_used_at_${pendingCoupon.id}`,new Date(now).toISOString());setUserPoints(points=>points-pendingCoupon.price);setSelectedCoupon(pendingCoupon);setPendingCoupon(null);}}>{t('確認して使う')}</button><button style={{flex:1,minHeight:48,padding:'12px 14px',border:'1px solid #94a3b8',borderRadius:12,background:'#fff',color:'#334155',fontSize:15,fontWeight:700,cursor:'pointer'}} onClick={()=>setPendingCoupon(null)}>{t('キャンセル')}</button></div></div></div>}

          <WaterBusQRModal
            isOpen={showWaterBusQR}
            onClose={() => setShowWaterBusQR(false)}
            onStartCruise={startCruise}
          />

          {isCruising && showDisembarkConfirm && <div className="cruise-disembark-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setShowDisembarkConfirm(false); }} style={{ position: 'fixed', inset: 0, zIndex: 13000, display: 'grid', placeItems: 'center', background: 'rgba(8,47,73,.55)', padding: 20 }}>
            <section className="cruise-disembark-modal" role="alertdialog" aria-modal="true" aria-labelledby="disembark-title" style={{ width: 'min(380px,100%)', boxSizing: 'border-box', padding: 24, borderRadius: 20, background: '#fff', border: '1px solid #bae6fd', boxShadow: '0 20px 60px #0f172a40', textAlign: 'center' }}>
              <div className="cruise-disembark-icon" aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 54, height: 54, margin: '0 auto 12px', borderRadius: '50%', background: '#e0f2fe', color: '#0284c7' }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="4.5" r="1.8" />
                  <path d="M12 7v13M8 10h8M4 15c0 3.3 3.6 6 8 6s8-2.7 8-6" />
                  <path d="m2.6 12.6 1.4 2.6 2.5-1.4M21.4 12.6 20 15.2l-2.5-1.4" />
                </svg>
              </div>
              <h3 id="disembark-title" style={{ margin: '0 0 10px', color: '#0f172a', fontSize: 19 }}>{t('水上バスから降りますか？')}</h3>
              <p style={{ margin: '0 0 20px', color: '#475569', fontSize: 13, lineHeight: 1.7 }}>{t('下船すると通常モードに戻ります。')}<br />{t('撮影した思い出は記念カードとして受け取れます。')}</p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={() => setShowDisembarkConfirm(false)} style={{ flex: 1, minHeight: 48, padding: '12px 14px', border: '1px solid #94a3b8', borderRadius: 12, background: '#fff', color: '#334155', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>{t('キャンセル')}</button>
                <button type="button" onClick={finishCruise} style={{ flex: 1, minHeight: 48, padding: '12px 14px', border: 0, borderRadius: 12, background: 'linear-gradient(145deg,#0284c7,#0369a1)', color: '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer', boxShadow: '0 4px 12px #0284c744' }}>{t('下船する')}</button>
              </div>
            </section>
          </div>}

          <BuddyShakeModal isOpen={showBuddyModal} currentRoomId={buddy?.roomId} initialJoinRoom={initialJoinRoom} groupInfo={buddy} uid={user?.uid} nickname={nickname} location={userLocation} visitedLocations={visitedLocations} clearedSpotIds={clearedSpots} onClose={() => setShowBuddyModal(false)} onPaired={handleBuddyPaired} onLeave={handleLeaveBuddy} />

          {ENABLE_COUPON_FEATURE && activeTab === 'rewards' && isRegisteredUser && showCouponHistory && <div role="dialog" aria-modal="true" aria-labelledby="coupon-history-title" style={{position:'fixed',inset:0,zIndex:12001,display:'grid',placeItems:'center',background:'#082f4988',padding:20}}><div style={{background:'#fff',padding:20,borderRadius:18,width:'min(360px,90vw)'}}><h3 id="coupon-history-title">{t('使用中・有効なクーポン')}</h3>{COUPONS_DATA.filter(coupon => Number(localStorage.getItem(`tw_coupon_used_${coupon.id}`) || 0) > Date.now()).map(coupon=><button key={coupon.id} onClick={()=>{setSelectedCoupon(coupon);setShowCouponHistory(false);}} style={{display:'block',width:'100%',padding:12,margin:'8px 0',border:'1px solid #bae6fd',borderRadius:10,background:'#effaff'}}>{t('再表示')}: {t(coupon.title)}</button>)}<button onClick={()=>setShowCouponHistory(false)}>{t('閉じる')}</button></div></div>}
          {showQuiz && (
            <QuizModal
              currentSpot={currentSpot}
              isCurrentCleared={isCurrentCleared}
              quizSelected={quizSelected}
              setQuizSelected={setQuizSelected}
              quizFeedback={quizFeedback}
              feedbackCorrect={feedbackCorrect}
              buddyActive={Boolean(buddy)}
              isSubmitting={isSubmittingAnswer}
              onClose={() => { setShowQuiz(false); setQuizSelected(null); setQuizFeedback(''); setIsSubmittingAnswer(false); answerLockRef.current = false; if (!clearedSpots.includes(currentSpot.id)) setDismissedApproachSpotId(null); }}
              onSubmit={handleAnswerSubmit}
            />
          )}

          
          {/*showAR && (
            <ARViewport
              currentSpot={currentSpot}
              isFlash={isFlash}
              showARSuccess={showARSuccess}
              onShutter={handleARShutter}
              onClose={() => setShowAR(false)}
              onCloseSuccess={() => { setShowARSuccess(false); setShowAR(false); }}
            />
          )*/}
          
        </>
    </div>
  );
}
