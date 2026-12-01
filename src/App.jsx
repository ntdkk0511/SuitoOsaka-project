import React, { useEffect, useRef, useState } from 'react';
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
import { doc, setDoc, updateDoc, getDoc, collection, query, orderBy, limit, onSnapshot, runTransaction } from 'firebase/firestore';

import { SPOTS_DATA } from './constants/spots';
import { isWithinRadius } from './utils/geo';
import { useGeolocation } from './hooks/useGeolocation';
import { useVisitedLocations } from './hooks/useVisitedLocations';
import { useFogOverlay } from './hooks/useFogOverlay';
import { useStepCounter } from './hooks/useStepCounter';
import { canClaimSpotPoints, recordSpotClaim } from './utils/cooldown';
import { calculateSpeedKmH, isValidWaterBusSpeed } from './utils/waterRoute';
import { isUsableCoordinate, locationForMap, mapCoordinate, normalizeLocation, normalizeLocations, sanitizeBuddyData } from './utils/buddyData';

const isWaterBusPier = (spot) => Boolean(spot && (
  spot.id === 'osaka-castle-pier' ||
  spot.name === '\u5927\u962a\u57ce\u6e2f\uff08\u6c34\u4e0a\u30d0\u30b9\u4e57\u308a\u5834\uff09'
));

import Splash from './components/Splash';
import Header from './components/Header';
import BottomDock from './components/BottomDock';
import QuizModal from './components/QuizModal';
//import ARViewport from './components/ARViewport';
import BottomTabBar from './components/BottomTabBar';
import MyPageView from './components/MyPageView';
import LiquidLoader from './components/LiquidLoader';
import { EncyclopediaModal } from './components/EncyclopediaModal';
import CouponUseModal from './components/CouponUseModal';
import WaterBusCruiseEffect from './components/WaterBusCruiseEffect';
import WaterBusQRModal from './components/WaterBusQRModal';
import { CruiseCameraModal, CruiseGiftModal, CRUISE_SPOTS } from './components/CruiseExperience';
import { getDistanceMeters } from './utils/waterRoute';
import CardPackModal from './components/CardPackModal';
import BuddyShakeModal from './components/BuddyShakeModal';

mapboxgl.setAccessToken(import.meta.env.VITE_MAPBOX_TOKEN);

const DEFAULT_CENTER = [135.5036, 34.6932];

// 大阪市から枚方市までをカバーする表示領域を設定
const OSAKA_HIRAKATA_BOUNDS = [
  [135.42, 34.50], // 堺市南西部
  [135.78, 34.87]  // 枚方市・京都市東部
];

const COUPONS_DATA = [
  { id: 'cosmos-50', title: 'ドラッグストア コスモス 50円引き', description: '対象店舗でのお買い物に使えるクーポン', price: 100, icon: '🛍️' },
  { id: 'cafe-100', title: '水都カフェ 100円OFFクーポン', description: '中之島・北浜エリアの提携カフェでドリンク100円引き', price: 100, icon: '☕' },
  { id: 'aqualiner-10', title: '大阪水上バス（アクアライナー）乗船料 10%OFF', description: '大阪城港・八軒家浜船着場窓口で提示', price: 300, icon: '🛳️' },
  { id: 'hirakata-sweets', title: '枚方宿 歴史街道 お土産・和菓子 1品プレゼント', description: '枚方公園〜枚方市駅周辺の提携和菓子店で使用可能', price: 200, icon: '🍡' },
];

export default function App() {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const fogOverlayRef = useRef(null);
  const markersRef = useRef({});
  const userMarkerRef = useRef(null);

  const hasCenteredOnUserRef = useRef(false);
  const isFirstRenderRef = useRef(true);

  // GPSで現在地を取得
  const { location: gpsLocation } = useGeolocation();
  const [testLocation, setTestLocation] = useState(null);
  const userLocation = testLocation || gpsLocation;

  // 歩数を計測
  const { steps } = useStepCounter(userLocation);

  const prevProcessedStepsRef = useRef(
    parseInt(localStorage.getItem('tw_processed_steps') || '0', 10)
  );

  // 保存データを読み込み
  const [score, setScore] = useState(() => parseInt(localStorage.getItem('tw_score') || '420', 10));
  const [clearedSpots, setClearedSpots] = useState(() => JSON.parse(localStorage.getItem('tw_cleared_spots') || '["central-hall"]'));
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
  const [isCruising, setIsCruising] = useState(false);
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [showWaterBusQR, setShowWaterBusQR] = useState(false);
  const [cruiseStartedAt,setCruiseStartedAt]=useState(null);
  const [cruiseMemories,setCruiseMemories]=useState([]);
  const [activeCruiseSpot,setActiveCruiseSpot]=useState(null);
  const [showCruiseCamera,setShowCruiseCamera]=useState(false);
  const [showCruiseGift,setShowCruiseGift]=useState(false);
  const [visitedCruiseSpots,setVisitedCruiseSpots]=useState([]);
  const prevLocationRef = useRef(null);
  const prevTimeRef = useRef(Date.now());

  // タブの状態
  const [activeTab, setActiveTab] = useState('map');

  // UI迥ｶ諷・
  const [showSplash, setShowSplash] = useState(true);
  const [showLiquidLoader, setShowLiquidLoader] = useState(false);
  const [waterProgress, setWaterProgress] = useState(0);

  const [selectedSpotId, setSelectedSpotId] = useState('central-hall');
  const [isManuallySelected, setIsManuallySelected] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const answerLockRef = useRef(false);
  const [feedbackCorrect, setFeedbackCorrect] = useState(false);
  const [dockDismissed, setDockDismissed] = useState(false);
  const [distanceLimitEnabled, setDistanceLimitEnabled] = useState(true);
  const [packSpotId, setPackSpotId] = useState(null);
  const [packBuddyClear, setPackBuddyClear] = useState(false);
  const [showCardPack, setShowCardPack] = useState(false);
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
  const [ranking, setRanking] = useState([]);
  const [showBuddyModal, setShowBuddyModal] = useState(false);
  const [buddy, setBuddy] = useState(null);
  const [buddyTrail, setBuddyTrail] = useState([]);
  const [buddyMemberTrails, setBuddyMemberTrails] = useState([]);
  const [initialJoinRoom, setInitialJoinRoom] = useState('');
  const lastBuddySyncRef = useRef({ location: null, at: 0 });

  const isAppLoading = showSplash || showLiquidLoader;

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'encyclopedia') {
      setIsEncyclopediaOpen(true);
    } else {
      setIsEncyclopediaOpen(false);
    }
  };

  // 歩数をポイントに換算
  useEffect(() => {
    const STEP_PER_POINT = 10;
    const currentDiff = steps - prevProcessedStepsRef.current;

    if (currentDiff >= STEP_PER_POINT) {
      const earnedPoints = Math.floor(currentDiff / STEP_PER_POINT);
      const consumedSteps = earnedPoints * STEP_PER_POINT;

      setUserPoints((prev) => prev + earnedPoints);
      prevProcessedStepsRef.current += consumedSteps;
      localStorage.setItem('tw_processed_steps', prevProcessedStepsRef.current.toString());
    }
  }, [steps]);

  const { visitedLocations, setVisitedLocations, cruisedLocations } = useVisitedLocations(userLocation, isCruising, mapRef);

  const fogRadiiRef = useRef({
    'central-hall': clearedSpots.includes('central-hall') ? 90 : 0,
    'nakanishima-park': clearedSpots.includes('nakanishima-park') ? 90 : 0,
    'osaka-castle-pier': clearedSpots.includes('osaka-castle-pier') ? 90 : 0
  });

  // 霧の表示を更新
  const sharedTrail = buddy?.roomId
    ? [...new Map([...visitedLocations, ...buddyTrail].map(point => [`${point[0]}:${point[1]}`, point])).values()]
    : visitedLocations;
  const { updateFogPosition } = useFogOverlay({
    mapRef,
    fogOverlayRef,
    clearedSpots,
    visitedLocations: sharedTrail,
    ownVisitedLocations: visitedLocations,
    buddyVisitedLocations: buddyTrail,
    participantTrails: buddyMemberTrails,
    cruisedLocations,
    userLocation,
    fogRadiiRef,
    buddyActive: Boolean(buddy),
    isCruising
  });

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

  const startCruise=()=>{setCruiseMemories([]);setVisitedCruiseSpots([]);setCruiseStartedAt(Date.now());setCurrentSpeed(0);prevLocationRef.current=userLocation;prevTimeRef.current=Date.now();setIsCruising(true);};
  const resetCruiseSpotState=()=>{setActiveCruiseSpot(null);setShowCruiseCamera(false);};
  const finishCruise=()=>{setIsCruising(false);resetCruiseSpotState();setCurrentSpeed(0);const today=new Date(),date=`${today.getFullYear()}.${String(today.getMonth()+1).padStart(2,'0')}.${String(today.getDate()).padStart(2,'0')}`;setObtainedCards(previous=>({...previous,'suito-cruise-card':previous['suito-cruise-card']||{obtainedAt:date,isBuddyClear:false}}));setShowCruiseGift(true);};
  useEffect(()=>{const params=new URLSearchParams(window.location.search);if(params.get('mode')==='cruise'){startCruise();params.delete('mode');const q=params.toString();window.history.replaceState({},'',window.location.pathname+(q?'?'+q:'')+window.location.hash);}},[]);
  useEffect(()=>{if(!isCruising){resetCruiseSpotState();return;}if(!userLocation)return;const near=CRUISE_SPOTS.find(spot=>!visitedCruiseSpots.includes(spot.id)&&getDistanceMeters(userLocation[1],userLocation[0],spot.location[1],spot.location[0])<=150);setActiveCruiseSpot(near||null);},[userLocation,isCruising,visitedCruiseSpots]);

  const currentSpot = SPOTS_DATA.find(s => s.id === selectedSpotId) || SPOTS_DATA[0];
  const isCurrentCleared = clearedSpots.includes(selectedSpotId);

  const challengeRadius = 40;
  const currentSpotDistance = isWithinRadius(userLocation, currentSpot.lngLat, challengeRadius);
  const canAttemptMission = !distanceLimitEnabled || currentSpotDistance.isNear;
  const remainingMissionDistance = currentSpotDistance.distance === null ? null : Math.max(0, currentSpotDistance.distance - challengeRadius);
  const isNearCurrentSpot = currentSpotDistance.isNear;

  useEffect(() => {
    if (!userLocation) return;
    const nearSpot = SPOTS_DATA.filter(spot => !distanceLimitEnabled || !spot.testOnly).find((spot) => {
      const { isNear } = isWithinRadius(userLocation, spot.lngLat, 40);
      return isNear;
    });

    if (nearSpot) {
      setSelectedSpotId(nearSpot.id);
    }
  }, [userLocation, buddy, distanceLimitEnabled]);

  const shouldShowDock = (isManuallySelected || isNearCurrentSpot) && !dockDismissed;

  useEffect(() => localStorage.setItem('tw_score', score.toString()), [score]);
  useEffect(() => localStorage.setItem('tw_cleared_spots', JSON.stringify(clearedSpots)), [clearedSpots]);
  useEffect(() => localStorage.setItem('tw_obtained_cards', JSON.stringify(obtainedCards)), [obtainedCards]);
  useEffect(() => localStorage.setItem('tw_nickname', nickname), [nickname]);
  useEffect(() => localStorage.setItem('tw_user_points', String(userPoints)), [userPoints]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
      setShowLiquidLoader(true);
    }, 2200);
    return () => clearTimeout(timer);
  }, []);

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
    if (!buddy?.roomId || !user?.uid || auth.currentUser?.uid !== user.uid) { setBuddyTrail([]); setBuddyMemberTrails([]); return undefined; }
    const roomRef = doc(db, 'buddies', buddy.roomId);
    const unsubscribe = onSnapshot(roomRef, snapshot => {
      if (!snapshot.exists()) { localStorage.removeItem('tw_active_room_id'); setBuddy(null); setBuddyTrail([]); return; }
      const data = snapshot.data();
      const peers = (data.participants || []).filter(id => id !== user?.uid).map(id => data.members?.[id]).filter(Boolean);
      const host = data.members?.[data.hostUid];
      const participants = data.participants || [];
      const hostIsActiveMember = Boolean(data.hostUid && participants.includes(data.hostUid) && host?.uid === data.hostUid && Date.now() - Number(host.lastSeen || data.updatedAt || 0) <= 15000);
      const nextHost = participants
        .filter(id => id !== data.hostUid && data.members?.[id]?.uid === id)
        .sort((a, b) => Number(data.members?.[a]?.joinedAt || 0) - Number(data.members?.[b]?.joinedAt || 0) || a.localeCompare(b))[0];
      if (!hostIsActiveMember && nextHost === user.uid) {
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
          if (electedHost === user.uid) tx.update(roomRef, { hostUid: user.uid, updatedAt: Date.now() });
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
      if (!snapshot.exists() || !(data.participants || []).includes(user.uid)) {
        localStorage.removeItem('tw_active_room_id');
        setBuddy(null); setBuddyTrail([]); setBuddyMemberTrails([]);
        return;
      }
      const peer = peers[0];
      setBuddy(current => current?.roomId === buddy.roomId ? { ...current, ...(peer || {}), hostUid: data.hostUid || data.participants?.[0], peers, participants: data.participants || [], members: data.members || {}, roomCode: data.roomCode || buddy.roomId, location: locationForMap(peer?.location), roomId: buddy.roomId } : current);
      const sharedPoints = peers.flatMap(member => normalizeLocations(member.visitedLocations)).concat(normalizeLocations(data.visitedLocations));
      setBuddyTrail([...new Map(sharedPoints.map(point => [`${point.lng}:${point.lat}`, [point.lng, point.lat]])).values()]);
      setBuddyMemberTrails(peers.map(member => normalizeLocations(member.visitedLocations).map(point => [point.lng, point.lat])));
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
    if (!user?.uid || !profileLoaded) return;
    const savedRoomId = localStorage.getItem('tw_active_room_id');
    if (!savedRoomId) return;
    getDoc(doc(db, 'buddies', savedRoomId)).then(snapshot => {
      if (!snapshot.exists() || !(snapshot.data().participants || []).includes(user.uid)) {
        localStorage.removeItem('tw_active_room_id');
        updateDoc(doc(db, 'users', user.uid), { activeRoomId: '' }).catch(error => console.warn('Active room cleanup failed', error));
        return;
      }
      const data = snapshot.data();
      setBuddy({ roomId: savedRoomId, roomCode: data.roomCode || savedRoomId, hostUid: data.hostUid || data.participants[0], participants: data.participants || [], members: data.members || {} });
    }).catch(error => console.error('Buddy room restore failed', error));
  }, [user?.uid, profileLoaded]);

  useEffect(() => {
    if (!user?.uid || !profileLoaded) return;
    const activeRoomId = buddy?.roomId || '';
    if (activeRoomId) localStorage.setItem('tw_active_room_id', activeRoomId);
    else localStorage.removeItem('tw_active_room_id');
    updateDoc(doc(db, 'users', user.uid), { activeRoomId }).catch(error => console.warn('Active room sync failed', error));
  }, [buddy?.roomId, user?.uid, profileLoaded]);

  useEffect(() => {
    if (!buddy?.roomId || !user?.uid) return;
    const now = Date.now();
    const previous = lastBuddySyncRef.current;
    const movedEnough = userLocation && (!previous.location || isWithinRadius(userLocation, previous.location, 5).isNear === false);
    if (!movedEnough && now - previous.at < 4000) return;
    lastBuddySyncRef.current = { location: userLocation, at: now };
    const trail = normalizeLocations(visitedLocations).slice(-500).map(point => ({ lat: Number(point.lat), lng: Number(point.lng) }));
    updateDoc(doc(db, 'buddies', buddy.roomId), sanitizeBuddyData({ [`members.${user.uid}.uid`]: user.uid, [`members.${user.uid}.nickname`]: nickname, ...(normalizeLocation(userLocation) ? { [`members.${user.uid}.location`]: normalizeLocation(userLocation) } : {}), [`members.${user.uid}.visitedLocations`]: trail, updatedAt: now }))
      .catch(error => console.error('Buddy trail sync failed', error));
  }, [buddy?.roomId, user?.uid, userLocation, nickname, visitedLocations]);

  useEffect(() => {
    if (!showLiquidLoader) return;

    const interval = setInterval(() => {
      setWaterProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setTimeout(() => setShowLiquidLoader(false), 400);
          return 100;
        }
        return prev + 4;
      });
    }, 40);

    return () => clearInterval(interval);
  }, [showLiquidLoader]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(null);
      setProfileLoaded(false);
      if (currentUser) {
        const userDocRef = doc(db, "users", currentUser.uid);
        let userDoc;
        try { userDoc = await getDoc(userDocRef); }
        catch (error) {
          if (error.code !== 'permission-denied') console.error('User profile load failed', error);
          if (active && auth.currentUser?.uid === currentUser.uid) { setUser(currentUser); setProfileLoaded(true); }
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
          if (data.score > score) setScore(data.score);
          if (Number.isFinite(data.userPoints)) setUserPoints(data.userPoints);
          if (data.clearedSpots && data.clearedSpots.length > clearedSpots.length) setClearedSpots(data.clearedSpots);
          if (data.obtainedCards) setObtainedCards(previous => ({ ...previous, ...data.obtainedCards }));
          if (data.nickname) setNickname(data.nickname);
          if (Array.isArray(data.visitedLocations) && data.visitedLocations.length) {
            const cloudTrail = normalizeLocations(data.visitedLocations).map(point => [point.lng, point.lat]);
            localStorage.setItem('tw_cloud_visited_locations', JSON.stringify(cloudTrail));
            setVisitedLocations(previous => [...new Map([...cloudTrail, ...normalizeLocations(previous).map(point => [point.lng, point.lat])].map(point => [`${point[0]}:${point[1]}`, point])).values()]);
          }
        } else {
          setUser(currentUser);
          try { await setDoc(userDocRef, sanitizeBuddyData({ uid: currentUser.uid, nickname, isGuest: currentUser.isAnonymous, score, userPoints, clearedSpots, obtainedCards, visitedLocations: normalizeLocations(visitedLocations).slice(-500).map(point => ({ lat: Number(point.lat), lng: Number(point.lng) })), lastUpdated: new Date() })); }
          catch (error) { console.warn('User profile creation failed', error); }
        }
        setProfileLoaded(true);
      } else {
        setUser(null);
        setProfileLoaded(false);
        signInAnonymously(auth).catch((err) => console.error(err));
      }
    });

    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!user?.uid || auth.currentUser?.uid !== user.uid) { setRanking([]); return undefined; }
    const rankingQuery = query(collection(db, "users"), orderBy("score", "desc"), limit(10));
    return onSnapshot(rankingQuery, snapshot => {
      setRanking(snapshot.docs.map(item => ({ id: item.id, ...item.data() })));
    }, error => {
      if (error.code !== 'permission-denied') console.error('Ranking listener failed', error);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (user && profileLoaded) {
      setDoc(doc(db, "users", user.uid), sanitizeBuddyData({ uid: user.uid, nickname, isGuest: user.isAnonymous, score, userPoints, clearedSpots, obtainedCards, visitedLocations: normalizeLocations(visitedLocations).slice(-500).map(point => ({ lat: Number(point.lat), lng: Number(point.lng) })), lastUpdated: new Date() }), { merge: true })
        .catch(error => console.error('User profile save failed', error));
    }
  }, [score, userPoints, clearedSpots, obtainedCards, nickname, visitedLocations, user, profileLoaded]);

  useEffect(() => {
    if (isAppLoading || mapRef.current || !mapContainerRef.current) return;

    mapRef.current = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: DEFAULT_CENTER,
      zoom: 17,
      pitch: 0,
      bearing: 0,
      maxPitch: 0,
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      // ズーム範囲と移動範囲を設定し、地図を表示領域内に保つ
      minZoom: 10.5,
      maxBounds: OSAKA_HIRAKATA_BOUNDS
    });

    mapRef.current.on('load', () => {
      mapRef.current.touchZoomRotate.disableRotation();
      mapRef.current.dragRotate.disable();
      mapRef.current.setPitch(0);
      mapRef.current.setBearing(0);
      if (fogOverlayRef.current && mapRef.current.getCanvasContainer()) {
        mapRef.current.getCanvasContainer().appendChild(fogOverlayRef.current);
      }
      SPOTS_DATA.forEach(spot => {
        const el = document.createElement('div');
        const isCleared = clearedSpots.includes(spot.id) || Boolean(obtainedCards[spot.id]);
        const isSpecialPier = isWaterBusPier(spot) && !isCleared;
        const labelsVisible = mapRef.current.getZoom() >= 16;
        el.className = `map-native-marker ${isCleared ? 'cleared' : 'locked'} ${isSpecialPier ? 'special-pier' : ''} ${labelsVisible ? 'labels-visible' : ''}`;
        el.style.display = spot.testOnly && distanceLimitEnabled ? 'none' : '';
  
        const iconSrc = isCleared ? '/images/spot-cleared.png' : '/images/spot-locked.png';

        el.title = isCleared ? spot.name : '???';
        el.setAttribute('aria-label', isCleared ? spot.name : '未発見のスポット (???)');
        el.innerHTML = `${isSpecialPier ? '<span class="special-pier-aura" aria-hidden="true"></span>' : ''}
        <img src="${iconSrc}" class="marker-icon-img" style="width: 36px; height: 36px; object-fit: contain; display: block; margin: 0 auto;" />
        <div class="marker-core-label">${isCleared ? spot.name : ''}</div>
        `;
        
        el.addEventListener('click', (e) => { 
          e.stopPropagation(); 
          setSelectedSpotId(spot.id);
          setIsManuallySelected(true);
        });

        const spotLngLat = mapCoordinate(spot.lngLat);
        if (spotLngLat) new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat(spotLngLat).addTo(mapRef.current);
        markersRef.current[spot.id] = { element: el };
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
    });
  }, [isAppLoading, obtainedCards, clearedSpots, distanceLimitEnabled]);

  useEffect(() => {
    const validUserLocation = mapCoordinate(userLocation);
    if (isAppLoading || !validUserLocation || !mapRef.current) return;

    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.innerHTML = `<img src="/images/user-pin.png" style="width: 32px; height: 32px; object-fit: contain;" />`;

      userMarkerRef.current = new mapboxgl.Marker({ element: el })
      .setLngLat(validUserLocation)
      .addTo(mapRef.current);
    } else {
      userMarkerRef.current.setLngLat(validUserLocation);
    }

    if (!hasCenteredOnUserRef.current) {
      hasCenteredOnUserRef.current = true;
      mapRef.current.flyTo({ center: validUserLocation, zoom: 17, pitch: 0, bearing: 0, duration: 1200 });
    }
  }, [userLocation, isAppLoading]);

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
        const color = index === 0 ? '#ef4444' : '#22c55e';
        const element = document.createElement('div');
        element.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;pointer-events:none;';
        element.innerHTML = `<img src="/user-pin2.png" alt="" style="width:40px;height:40px;object-fit:contain;filter:drop-shadow(0 2px 4px #0f172a88);border:2px solid ${color};border-radius:50%;background:#fff"/><span style="font:600 11px sans-serif;color:#0f172a;background:#ffffffdd;border-radius:8px;padding:1px 5px;white-space:nowrap;box-shadow:0 1px 4px #0003"></span>`;
        element.setAttribute('aria-label', `${peer.nickname || 'メンバー'}の現在地`);
        element.querySelector('span').textContent = peer.nickname || 'メンバー';
        marker = new mapboxgl.Marker({ element, anchor: 'bottom' }).setLngLat(location).addTo(map);
        markersRef.current[id] = marker;
      }
      const markerElement = marker.getElement();
      markerElement.setAttribute('aria-label', `${peer.nickname || 'メンバー'}の現在地`);
      const label = markerElement.querySelector('span');
      if (label) label.textContent = peer.nickname || 'メンバー';
      marker.setLngLat(location);
    });
    Object.keys(markersRef.current).filter(id => id.startsWith('buddy-') && !activeIds.has(id)).forEach(id => {
      markersRef.current[id].remove();
      delete markersRef.current[id];
    });
  }, [buddy, isAppLoading]);

  useEffect(() => {
    if (isAppLoading) return;

    Object.keys(markersRef.current).forEach(id => {
      const { element } = markersRef.current[id];
      const spot = SPOTS_DATA.find(s => s.id === id);
      const isCleared = clearedSpots.includes(id) || Boolean(obtainedCards[id]);
      const isSpecialPier = isWaterBusPier(spot) && !isCleared;
      const isSelected = id === selectedSpotId;
      if (element) {
        element.style.display = spot?.testOnly && distanceLimitEnabled ? 'none' : '';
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
        if (labelEl) labelEl.textContent = isCleared ? spot.name : '';
        if (spot) {
          element.title = isCleared ? spot.name : '???';
          element.setAttribute('aria-label', isCleared ? spot.name : '未発見のスポット (???)');
        }
      }
    });

    if (mapRef.current) {
      if (isFirstRenderRef.current) {
        isFirstRenderRef.current = false;
      } else {
        mapRef.current.easeTo({ center: currentSpot.lngLat, duration: 600 });
      }
      setTimeout(updateFogPosition, 650);
    }
  }, [selectedSpotId, clearedSpots, obtainedCards, isAppLoading, distanceLimitEnabled]);

  const handleRecenter = () => {
    if (mapRef.current) {
      const target = userLocation || currentSpot.lngLat;
      mapRef.current.flyTo({ center: target, zoom: 17, pitch: 0, bearing: 0 });
    }
  };

  const toggleTestMode = () => {
    if (!distanceLimitEnabled && currentSpot.testOnly) {
      setSelectedSpotId(SPOTS_DATA.find(spot => !spot.testOnly)?.id || 'central-hall');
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
    if (answerLockRef.current || clearedSpots.includes(currentSpot.id)) return;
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
        setScore(prev => prev + reward);
        setUserPoints(prev => prev + (buddy ? 75 : 50));
        setQuizFeedback('正解！エリアの霧が晴れました。100pt獲得！');
      } else {
        setQuizFeedback('正解！本日のポイントは獲得済みです。');
      }

      setTimeout(() => {
        const spotId = currentSpot.id;
        const today = new Date();
        const obtainedAt = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
        const isBuddyClear = Boolean(buddy);
        setObtainedCards(previous => ({ ...previous, [spotId]: { ...(previous[spotId] || {}), obtainedAt: previous[spotId]?.obtainedAt || obtainedAt, isBuddyClear: Boolean(previous[spotId]?.isBuddyClear || isBuddyClear) } }));
        setPackSpotId(spotId);
        setPackBuddyClear(isBuddyClear);
        fogRadiiRef.current[currentSpot.id] = 0;
        if (mapRef.current) mapRef.current.flyTo({ center: currentSpot.lngLat, zoom: 18, pitch: 0, bearing: 0 });
        animateFogReveal(currentSpot.id);
        setClearedSpots(prev => Array.from(new Set([...prev, currentSpot.id])));
        setShowQuiz(false);
        setQuizSelected(null);
        setQuizFeedback('');
        setIsSubmittingAnswer(false);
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
    const peer = info.peers?.[0] || Object.values(info.members || {}).find(member => member.uid !== user?.uid) || null;
    setBuddy({ ...info, ...(peer || {}), location: locationForMap(peer?.location), roomId: info.roomId });
    localStorage.setItem('tw_active_room_id', info.roomId);
  };
  const handleLeaveBuddy = async ({ roomId: requestedRoomId, deleteRoom = false } = {}) => {
    const roomId = requestedRoomId || buddy?.roomId;
    setBuddy(null);
    if (roomId && user?.uid) {
      const roomRef = doc(db, 'buddies', roomId);
      try {
        await runTransaction(db, async tx => {
          const room = await tx.get(roomRef);
          if (!room.exists()) return;
          const data = room.data();
          if (deleteRoom) { if (data.hostUid !== user.uid) throw new Error('Only host can dissolve this room'); tx.delete(roomRef); return; }
          const participants = (data.participants || []).filter(id => id !== user.uid);
          const members = { ...(data.members || {}) }; delete members[user.uid];
          const hostUid = data.hostUid === user.uid ? participants.slice().sort((a, b) => Number(members[a]?.joinedAt || 0) - Number(members[b]?.joinedAt || 0))[0] : data.hostUid;
          if (participants.length) tx.update(roomRef, { participants, members, hostUid: hostUid || participants[0], status: participants.length > 1 ? 'matched' : 'waiting', updatedAt: Date.now() });
          else tx.delete(roomRef);
        });
      } catch (error) { console.error('Buddy room cleanup failed', error); }
    }
    localStorage.removeItem('tw_active_room_id');
    if (user?.uid) updateDoc(doc(db, 'users', user.uid), { activeRoomId: '' }).catch(error => console.warn('Active room cleanup failed', error));
    setShowBuddyModal(false);
    Object.keys(markersRef.current).filter(id => id.startsWith('buddy-')).forEach(id => { markersRef.current[id].remove(); delete markersRef.current[id]; });
  };

  const handleARShutter = () => {
    setIsFlash(true);
    setTimeout(() => { setIsFlash(false); setShowARSuccess(true); }, 200);
  };

  const handleLinkGoogle = async () => {
    try {
      if (!auth.currentUser) return alert('ログイン状態を確認できません。');
      const result = await linkWithPopup(auth.currentUser, googleProvider);
      setUser(result.user);
      alert('Googleアカウントと連携しました。');
    } catch (error) { alert(`Google連携に失敗しました: ${error.message}`); }
  };
  const handleUnlinkProvider = async providerId => {
    try { const current=auth.currentUser; if (!current) return; await unlink(current, providerId); await reload(current); setUser({ ...current }); alert('連携を解除しました。'); }
    catch (error) { alert(`連携解除に失敗しました: ${error.message}`); }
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
    setActiveTab('map');
  };
  const handleNicknameSave = async nextNickname => {
    const cleanName = String(nextNickname).trim();
    if (cleanName.length < 2 || cleanName.length > 15 || /[<>&"'\u0000-\u001f\u007f]/.test(cleanName) || /\s{2,}/.test(cleanName)) throw new Error('Invalid nickname');
    if (!auth.currentUser || auth.currentUser.uid !== user?.uid) throw new Error('Authentication required');
    await updateDoc(doc(db, 'users', auth.currentUser.uid), { nickname: cleanName, lastUpdated: new Date() });
    setNickname(cleanName);
  };
  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative', overflow: 'hidden', backgroundColor: '#f9fafb' }}>
      {showSplash && <Splash />}

      <LiquidLoader
        show={showLiquidLoader}
        progress={waterProgress}
        message="水都のマップを読み込んでいます..."
      />

      {!isAppLoading && (
        <>
          <Header userScore={score} userName={nickname} />

          <div style={{ position: 'absolute', top: '48px', bottom: '82px', left: 0, right: 0, overflowY: 'auto' }}>
            
            {/* マップタブ */}
            <div style={{ width: '100%', height: '100%', position: 'relative', display: activeTab === 'map' ? 'block' : 'none' }}>
              
              <WaterBusCruiseEffect
                isActive={isCruising}
                speed={currentSpeed}
                startedAt={cruiseStartedAt}
                memoryCount={cruiseMemories.length}
                onEndCruise={finishCruise}
              />

              <div style={{ position: 'absolute', top: '72px', right: '14px', display: 'flex', flexDirection: 'column', gap: '12px', zIndex: 20 }}>
                <button onClick={handleStartBuddy} aria-label="友達通信モード" title="友達通信モード" style={{ position: 'relative', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', padding: 0, borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1.5px solid #bae6fd', boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', cursor: 'pointer' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.4-3 2.3-4.5 5.5-4.5s5.1 1.5 5.5 4.5M16 5.5a3 3 0 0 1 0 5.8M17 14.7c2.2.4 3.4 1.8 3.7 4.3"/></svg>
                  {buddy && <span aria-label="オンライン" style={{ position: 'absolute', top: '0px', right: '0px', width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#22c55e', border: '2px solid #ffffff' }} />}
                </button>
                {!isCruising && (
                  <button onClick={() => setShowWaterBusQR(true)} aria-label="水上バス乗船" title="水上バス乗船" style={{ position: 'relative', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', padding: 0, borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1.5px solid #bae6fd', boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', cursor: 'pointer' }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 16.5 5 9h14l2 7.5-4 3-5-3-5 3-4-3Z"/><path d="M8 9V5h8v4M2 21c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0"/></svg>
                  </button>
                )}
                <button onClick={handleRecenter} title="現在地へ移動" aria-label="現在地へ移動" style={{ position: 'relative', width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', padding: 0, borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.95)', border: '1.5px solid #bae6fd', boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', cursor: 'pointer' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
                </button>
              </div>

              <button
                type="button"
                aria-pressed={!distanceLimitEnabled}
                onClick={toggleTestMode}
                style={{ position: 'absolute', top: '58px', left: '12px', zIndex: 25, border: '1px solid #bae6fd', borderRadius: 999, padding: '7px 10px', background: distanceLimitEnabled ? 'rgba(255,255,255,.94)' : '#fef3c7', color: distanceLimitEnabled ? '#075985' : '#92400e', boxShadow: '0 3px 10px #07598522', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
              >
                {distanceLimitEnabled ? '距離制限: ON' : '距離制限: OFF (テスト用)'}
              </button>

              <main className="map-stage-aquatic" style={{ width: '100%', height: '100%' }}>
                <div ref={mapContainerRef} className="mapbox-container" style={{ width: '100%', height: '100%' }} />
                <div ref={fogOverlayRef} className="map-fog-overlay" />
              </main>

              {shouldShowDock && (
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
              {!shouldShowDock && (isNearCurrentSpot || isManuallySelected) && <button type="button" aria-label="スポット情報を再表示" onClick={() => setDockDismissed(false)} style={{position:'fixed',right:14,bottom:'calc(88px + env(safe-area-inset-bottom))',zIndex:31,border:'1px solid #bae6fd',borderRadius:999,padding:'8px 12px',background:'#fff',color:'#075985',boxShadow:'0 4px 14px #07598533'}}>スポット情報</button>}
            </div>

            {/* 特典・クーポンタブ */}
            {activeTab === 'rewards' && (
              <div className="rewards-page">
                <style>{`.rewards-page{max-width:520px;margin:0 auto;padding:20px 16px 28px}.rewards-page h2{letter-spacing:.02em}.rewards-page h3{margin:2px 0 0}.rewards-page .points-card{border:1px solid #ffffff80;background:radial-gradient(circle at 88% 12%,#ffffff55 0 2%,transparent 2.5% 100%),linear-gradient(135deg,rgba(2,132,199,.96),rgba(14,165,233,.93) 58%,rgba(125,211,252,.96));backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 18px 40px rgba(2,132,199,.24),inset 0 1px 0 #ffffff80}.rewards-page .coupon-ticket{background:linear-gradient(135deg,rgba(255,255,255,.88),rgba(240,249,255,.68));backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.94);box-shadow:0 10px 26px rgba(3,105,161,.12),inset 0 1px 0 #fff;transition:transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s}.rewards-page .coupon-ticket:hover{transform:translateY(-2px);box-shadow:0 15px 30px rgba(3,105,161,.17),inset 0 1px 0 #fff}.rewards-page .coupon-ticket button{box-shadow:0 5px 14px rgba(2,132,199,.25)}.rewards-page h2{color:#075985;margin:0 0 16px;font-size:22px}.points-card{position:relative;overflow:hidden;padding:22px;border-radius:23px;background:linear-gradient(135deg,#0284c7,#0ea5e9 58%,#7dd3fc);color:#fff;box-shadow:0 16px 30px #0284c733;margin-bottom:22px}.points-card:after{content:'';position:absolute;width:170px;height:170px;border-radius:50%;right:-48px;top:-70px;background:#ffffff25}.points-card *{color:#fff!important}.coupon-ticket{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px;background:linear-gradient(120deg,#fff,#f0f9ff);border:1px solid #bae6fd;border-radius:17px;box-shadow:0 7px 18px #0369a115}.coupon-ticket:before,.coupon-ticket:after{content:'';position:absolute;top:50%;width:18px;height:18px;background:#e0f2fe;border:1px solid #bae6fd;border-radius:50%;transform:translateY(-50%)}.coupon-ticket:before{left:-10px}.coupon-ticket:after{right:-10px}.coupon-ticket button{transition:transform .18s,background .18s}.coupon-ticket button:hover{background:#0369a1!important;transform:translateY(-1px)}.coupon-ticket button:active{transform:scale(.96)}`}</style>
                <h2>特典・クーポン</h2>
                <div className="points-card"><p style={{fontSize:13,margin:0,fontWeight:600,opacity:.9}}>現在のポイント残高</p><p style={{fontSize:34,fontWeight:800,margin:'6px 0 2px'}}>{userPoints} <span style={{fontSize:15,fontWeight:500}}>pt</span></p><span style={{fontSize:11,letterSpacing:'.12em',opacity:.85}}>SUITO MEMBER</span></div>
                <div style={{display:'flex',flexDirection:'column',gap:12}}><h3 style={{fontSize:16,fontWeight:800,color:'#075985',margin:0}}>利用できるクーポン</h3>
                  {COUPONS_DATA.map(coupon=><div key={coupon.id} className="coupon-ticket"><div style={{display:'flex',gap:12,alignItems:'center'}}><span aria-hidden="true" style={{fontSize:27,background:'#e0f2fe',borderRadius:12,padding:8}}>{coupon.icon}</span><div><p style={{fontWeight:800,fontSize:15,margin:0,color:'#0c4a6e'}}>{coupon.title}</p><p style={{fontSize:12,color:'#64748b',margin:'5px 0 0'}}>{coupon.description}</p><p style={{fontSize:12,color:'#64748b',margin:'5px 0 0'}}>必要ポイント <b style={{color:'#0284c7'}}>{coupon.price} pt</b></p></div></div><button disabled={userPoints < coupon.price} onClick={()=>setPendingCoupon(coupon)} style={{background:userPoints < coupon.price ? '#94a3b8' : '#0284c7',color:'#fff',border:0,padding:'9px 14px',borderRadius:10,fontSize:12,fontWeight:800,cursor:userPoints < coupon.price?'not-allowed':'pointer',flexShrink:0}}>{userPoints < coupon.price ? `あと${coupon.price-userPoints}pt` : '使う'}</button></div>)}
                  {COUPONS_DATA.some(coupon => Number(localStorage.getItem(`tw_coupon_used_${coupon.id}`) || 0) > Date.now()) && <button type="button" onClick={() => setShowCouponHistory(true)} style={{alignSelf:'flex-start',border:'1px solid #7dd3fc',borderRadius:12,padding:'11px 14px',background:'#fff',color:'#075985',fontWeight:700,cursor:'pointer'}}>使用中のクーポンを再表示</button>}
                </div>
              </div>
            )}
            {/* ランキングタブ */}
            {activeTab === 'ranking' && (
              <div className="leaderboard">
                <style>{`.leaderboard{max-width:520px;margin:0 auto;padding:20px 16px 28px}.leaderboard h2{letter-spacing:.02em}.leaderboard .leader-row{background:linear-gradient(140deg,rgba(255,255,255,.88),rgba(240,249,255,.68));border:1px solid rgba(255,255,255,.9);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);box-shadow:0 9px 22px rgba(3,105,161,.1),inset 0 1px 0 #fff;transition:transform .2s,box-shadow .2s}.leaderboard .leader-row:hover{transform:translateY(-1px);box-shadow:0 13px 26px rgba(3,105,161,.15)}.leaderboard .leader-row.me{background:linear-gradient(135deg,rgba(224,242,254,.96),rgba(186,230,253,.76));border-color:rgba(125,211,252,.9);box-shadow:0 8px 24px rgba(2,132,199,.16),inset 0 1px 0 #fff}.leaderboard .leader-rank{box-shadow:inset 0 1px 0 rgba(255,255,255,.9)}.leaderboard h2{margin:0 0 16px;color:#075985;font-size:22px}.leader-list{display:flex;flex-direction:column;gap:9px}.leader-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 14px;background:#fff;border:1px solid #dbeafe;border-radius:16px;box-shadow:0 4px 12px #0369a10b}.leader-row.me{background:#e0f2fe;border-color:#7dd3fc;box-shadow:0 5px 16px #0284c71c}.leader-rank{min-width:52px;height:36px;padding:6px 10px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border-radius:12px;background:#f1f5f9;color:#475569;font-weight:800;flex:none;flex-shrink:0;white-space:nowrap}.leader-rank.gold{background:#fef3c7;color:#b45309}.leader-rank.silver{background:#e2e8f0;color:#475569}.leader-rank.bronze{background:#ffedd5;color:#9a3412}.leader-name{min-width:0;flex:1;font-weight:700;color:#0c4a6e;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.leader-score{flex-shrink:0;color:#0284c7;font-weight:800;white-space:nowrap}.you-badge{flex-shrink:0;white-space:nowrap;padding:4px 8px;border-radius:99px;background:#bae6fd;color:#0369a1;font-size:10px;font-weight:800}`}</style>
                <h2>スコアランキング</h2>
                <div className="leader-list">{ranking.map((item,index)=>{const isMe=Boolean(user?.uid)&&item.uid===user.uid;const medal=['🥇','🥈','🥉'][index];return <div key={item.id||item.uid||index} className={'leader-row'+(isMe?' me':'')}><span className={'leader-rank'+(index===0?' gold':index===1?' silver':index===2?' bronze':'')}>{index<3?'👑 '+(index+1):index+1}</span><span className="leader-name">{item.nickname||'名無し'}</span>{isMe&&<span className="you-badge">あなた</span>}<span className="leader-score">{item.score||0} pt</span></div>})}</div>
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

          {isCruising && activeCruiseSpot && <button className="cruise-spot-approach-banner" onClick={()=>setShowCruiseCamera(true)}>絶景スポット接近！思い出を撮影しよう</button>}
          {isCruising && showCruiseCamera && activeCruiseSpot && <CruiseCameraModal spot={activeCruiseSpot} onClose={()=>setShowCruiseCamera(false)} onSave={memory=>{setCruiseMemories(items=>[...items,memory]);setVisitedCruiseSpots(items=>[...items,activeCruiseSpot.id]);setShowCruiseCamera(false);setActiveCruiseSpot(null);}} />}
          {showCruiseGift && <CruiseGiftModal memories={cruiseMemories} route={cruisedLocations} onClose={()=>setShowCruiseGift(false)} />}

          <BottomTabBar activeTab={activeTab} setActiveTab={handleTabChange} />

          <EncyclopediaModal 
            isOpen={isEncyclopediaOpen} 
            onClose={() => { setIsEncyclopediaOpen(false); setActiveTab('map'); }} 
            obtainedCards={obtainedCards}
          />

          {showCardPack && packSpotId && (
            <CardPackModal
              spot={SPOTS_DATA.find(spot => spot.id === packSpotId) || SPOTS_DATA[0]}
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
                localStorage.setItem('tw_cleared_spots', JSON.stringify(nextClearedSpots));
                setObtainedCards(nextCards);
                setClearedSpots(nextClearedSpots);
                if (user?.uid) {
                  try { await setDoc(doc(db, 'users', user.uid), sanitizeBuddyData({ uid: user.uid, obtainedCards: nextCards, clearedSpots: nextClearedSpots, lastUpdated: new Date() }), { merge: true }); }
                  catch (error) { console.warn('Card progress save failed', error); }
                }
              }}
              onComplete={() => setShowCardPack(false)}
            />
          )}

          <CouponUseModal
            isOpen={!!selectedCoupon}
            onClose={() => setSelectedCoupon(null)}
            coupon={selectedCoupon}
          />

          {pendingCoupon && <div role="dialog" aria-modal="true" style={{position:'fixed',inset:0,zIndex:12000,display:'grid',placeItems:'center',background:'#082f4988',padding:20}}><div style={{background:'white',padding:24,borderRadius:20,maxWidth:360,width:'100%',boxSizing:'border-box',textAlign:'center',boxShadow:'0 18px 48px #082f4940'}}><h3>{pendingCoupon.title}を使用しますか？</h3><p>{pendingCoupon.price}ptを消費します。現在の保有ポイントは{userPoints}ptです。</p><div style={{display:'flex',gap:10,marginTop:20}}><button style={{flex:1,minHeight:48,padding:'12px 14px',border:0,borderRadius:12,background:'#0284c7',color:'#fff',fontSize:15,fontWeight:800,cursor:'pointer',boxShadow:'0 4px 12px #0284c744'}} onClick={()=>{if(userPoints < pendingCoupon.price)return;const now=Date.now();localStorage.setItem(`tw_coupon_used_${pendingCoupon.id}`,String(now+5*60*1000));localStorage.setItem(`tw_coupon_used_at_${pendingCoupon.id}`,new Date(now).toISOString());setUserPoints(points=>points-pendingCoupon.price);setSelectedCoupon(pendingCoupon);setPendingCoupon(null);}}>確認して使う</button><button style={{flex:1,minHeight:48,padding:'12px 14px',border:'1px solid #94a3b8',borderRadius:12,background:'#fff',color:'#334155',fontSize:15,fontWeight:700,cursor:'pointer'}} onClick={()=>setPendingCoupon(null)}>キャンセル</button></div></div></div>}

          <WaterBusQRModal
            isOpen={showWaterBusQR}
            onClose={() => setShowWaterBusQR(false)}
            onStartCruise={startCruise}
          />

          <BuddyShakeModal isOpen={showBuddyModal} currentRoomId={buddy?.roomId} initialJoinRoom={initialJoinRoom} groupInfo={buddy} uid={user?.uid} nickname={nickname} location={userLocation} visitedLocations={visitedLocations} onClose={() => setShowBuddyModal(false)} onPaired={handleBuddyPaired} onLeave={handleLeaveBuddy} />

          {activeTab === 'rewards' && showCouponHistory && <div role="dialog" aria-modal="true" style={{position:'fixed',inset:0,zIndex:12001,display:'grid',placeItems:'center',background:'#082f4988',padding:20}}><div style={{background:'#fff',padding:20,borderRadius:18,width:'min(360px,90vw)'}}><h3>使用済み・有効なクーポン</h3>{COUPONS_DATA.filter(coupon => Number(localStorage.getItem(`tw_coupon_used_${coupon.id}`) || 0) > Date.now()).map(coupon=><button key={coupon.id} onClick={()=>{setSelectedCoupon(coupon);setShowCouponHistory(false);}} style={{display:'block',width:'100%',padding:12,margin:'8px 0',border:'1px solid #bae6fd',borderRadius:10,background:'#effaff'}}>再表示：{coupon.title}</button>)}<button onClick={()=>setShowCouponHistory(false)}>閉じる</button></div></div>}
          {showQuiz && (
            <QuizModal
              currentSpot={currentSpot}
              isCurrentCleared={isCurrentCleared}
              quizSelected={quizSelected}
              setQuizSelected={setQuizSelected}
              quizFeedback={quizFeedback}
              feedbackCorrect={feedbackCorrect}
              isSubmitting={isSubmittingAnswer}
              onClose={() => { setShowQuiz(false); setQuizSelected(null); setQuizFeedback(''); setIsSubmittingAnswer(false); answerLockRef.current = false; }}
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
      )}
    </div>
  );
}
