import { useEffect, useCallback, useRef } from 'react';
import { SPOTS_DATA } from '../constants/spots';
import { isNearOsakaRiver } from '../utils/waterRoute';

export const BUDDY_MEMBER_COLORS = [
  { solid: '#3b82f6', rgba: 'rgba(59, 130, 246, 0.32)' },
  { solid: '#ef4444', rgba: 'rgba(239, 68, 68, 0.32)' },
  { solid: '#22c55e', rgba: 'rgba(34, 197, 94, 0.32)' },
  { solid: '#8b5cf6', rgba: 'rgba(139, 92, 246, 0.32)' },
  { solid: '#f59e0b', rgba: 'rgba(245, 158, 11, 0.32)' },
  { solid: '#06b6d4', rgba: 'rgba(6, 182, 212, 0.32)' },
  { solid: '#ec4899', rgba: 'rgba(236, 72, 153, 0.32)' },
  { solid: '#eab308', rgba: 'rgba(234, 179, 8, 0.32)' },
  { solid: '#14b8a6', rgba: 'rgba(20, 184, 166, 0.32)' },
  { solid: '#f97316', rgba: 'rgba(249, 115, 22, 0.32)' }
];

export const BUDDY_OVERLAY_ALPHA = 0.32;

const RAINBOW_GRADIENT_STOPS = [
  '#ff1744',
  '#ff9100',
  '#ffea00',
  '#00e676',
  '#00b0ff',
  '#651fff',
  '#d500f9',
  '#ff1744'
];

export const getBuddyMemberColor = index => {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return BUDDY_MEMBER_COLORS[safeIndex % BUDDY_MEMBER_COLORS.length];
};

const createRainbowGradient = (ctx, width, height) => {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  const lastStop = RAINBOW_GRADIENT_STOPS.length - 1;
  RAINBOW_GRADIENT_STOPS.forEach((color, index) => gradient.addColorStop(index / lastStop, color));
  return gradient;
};

const renderedWaterStatus = (map, lngLat) => {
  if (!map?.isStyleLoaded?.()) return 'unknown';
  try {
    const features = map.queryRenderedFeatures(map.project(lngLat));
    for (const feature of features) {
      const id = String(feature.layer?.id || '').toLowerCase();
      if (id.includes('bridge') || id.includes('road')) return 'walkable';
      if (id.includes('water')) return 'water';
    }
    return 'land';
  } catch { return 'unknown'; }
};

const EARTH_CIRCUMFERENCE_METERS = 40075016.686;

const getMetersPerPixel = map => {
  if (!map) return 0;
  const center = typeof map.getCenter === 'function' ? map.getCenter() : null;
  const lat = Number.isFinite(center?.lat) ? center.lat : 0;
  const zoom = typeof map.getZoom === 'function' && Number.isFinite(map.getZoom()) ? map.getZoom() : 0;
  const metersPerPixel = (EARTH_CIRCUMFERENCE_METERS * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom + 8);
  return Number.isFinite(metersPerPixel) ? metersPerPixel : 0;
};

const getPixelRadiusFromMeters = (map, radiusMeters) => {
  if (!map || !Number.isFinite(radiusMeters) || radiusMeters <= 0) return 0;
  const metersPerPixel = getMetersPerPixel(map);
  if (!metersPerPixel || metersPerPixel <= 0) return 0;
  const radiusPx = radiusMeters / metersPerPixel;
  return Number.isFinite(radiusPx) ? radiusPx : 0;
};

const haversineMeters = (a, b) => {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
};

// Keep the route shape while dropping GPS jitter that is too small to affect a 28 m reveal band.
const simplifyTrail = (points, minDistanceMeters = 4) => {
  const result = [];
  for (const point of points) {
    if (!point) continue;
    if (!result.length || haversineMeters(result[result.length - 1], point) >= minDistanceMeters) result.push(point);
  }
  return result;
};

const trailToLngLat = point => Array.isArray(point)
  ? point
  : point && Number.isFinite(Number(point.lng)) && Number.isFinite(Number(point.lat))
    ? [Number(point.lng), Number(point.lat)]
    : null;

const WARP_GAP_METERS = 80;

const renderContinuousTrail = (ctx, rawPoints, options = {}) => {
  const {
    map,
    revealRadiusMeters,
    isVisible = () => true,
    isWalkingWater = null,
    strokeStyle = 'rgba(0, 0, 0, 1)',
    fillStyle = strokeStyle,
    warpGapMeters = WARP_GAP_METERS
  } = options;
  if (!ctx || !map || !Number.isFinite(revealRadiusMeters) || revealRadiusMeters <= 0) return;

  const lineWidthPx = 2 * getPixelRadiusFromMeters(map, revealRadiusMeters);
  if (!Number.isFinite(lineWidthPx) || lineWidthPx <= 0) return;

  const pixels = simplifyTrail((Array.isArray(rawPoints) ? rawPoints : [])
    .map(trailToLngLat)
    .filter(point => point
      && Number.isFinite(point[0])
      && Number.isFinite(point[1])
      && isVisible(point)
      && !(isWalkingWater ? isWalkingWater(point) : false)))
    .map(point => {
      const pixel = map.project(point);
      return { point, pixel };
    })
    .filter(item => item.pixel && Number.isFinite(item.pixel.x) && Number.isFinite(item.pixel.y));

  const subpaths = [];
  let current = [];
  for (const pixel of pixels) {
    if (!current.length) {
      current.push(pixel);
      continue;
    }
    if (haversineMeters(current[current.length - 1].point, pixel.point) >= warpGapMeters) {
      subpaths.push(current);
      current = [pixel];
    } else current.push(pixel);
  }
  if (current.length) subpaths.push(current);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidthPx;
  ctx.strokeStyle = strokeStyle;
  ctx.fillStyle = fillStyle;

  const strokedSubpaths = subpaths.filter(subpath => subpath.length >= 2);
  if (strokedSubpaths.length) {
    ctx.beginPath();
    for (const subpath of strokedSubpaths) {
      const first = subpath[0].pixel;
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < subpath.length; i++) {
        const pixel = subpath[i].pixel;
        ctx.lineTo(pixel.x, pixel.y);
      }
    }
    ctx.stroke();
  }

  for (const subpath of subpaths) {
    if (subpath.length !== 1) continue;
    const pixel = subpath[0].pixel;
    ctx.beginPath();
    ctx.arc(pixel.x, pixel.y, lineWidthPx / 2, 0, Math.PI * 2);
    ctx.fill();
  }
};

const ensureSizedCanvas = (ref, width, height) => {
  if (!ref.current) ref.current = document.createElement('canvas');
  const canvas = ref.current;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
};

export function useFogOverlay({
  mapRef,
  fogOverlayRef,
  clearedSpots,
  visitedLocations,
  ownVisitedLocations = [],
  peerTrails = [],
  cruisedLocations,
  mainSpots = SPOTS_DATA,
  cruiseSpots = [],
  userLocation,
  fogRadiiRef,
  buddyActive = false,
  isCruising = false,
  isActive = true
}) {
  const canvasRef = useRef(null);
  const composeCanvasRef = useRef(null);
  const buddyCanvasesRef = useRef([]);
  const frameRef = useRef(null);
  const drawRef = useRef(null);
  const lastViewRef = useRef(null);
  const resizeObserverRef = useRef(null);
  const glowMaskRef = useRef(null);
  const glowBlurRef = useRef(null);
  const glowEdgeRef = useRef(null);

  const scheduleDraw = useCallback((force = false) => {
    if (force) lastViewRef.current = null;
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      drawRef.current?.();
    });
  }, []);

  const updateFogPosition = useCallback(() => {
    scheduleDraw(true);
  }, [scheduleDraw]);

  const scheduleMapDraw = useCallback(() => scheduleDraw(), [scheduleDraw]);
  const scheduleMapDrawForced = useCallback(() => scheduleDraw(true), [scheduleDraw]);

  const renderFog = useCallback(() => {
    if (!mapRef.current || !fogOverlayRef.current) return;
    const map = mapRef.current;
    const overlay = fogOverlayRef.current;

    // オーバーレイ要素のCSS干渉を無効化し、クリック透過・全面配置を保証
    overlay.style.pointerEvents = 'none';
    overlay.style.background = 'none';
    overlay.style.webkitMaskImage = 'none';
    overlay.style.maskImage = 'none';
    overlay.style.position = 'absolute';
    overlay.style.inset = '0';
    overlay.style.zIndex = '5';

    // 内部に描画用Canvasを1度だけ生成
    if (!canvasRef.current) {
      const canvas = document.createElement('canvas');
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      overlay.innerHTML = '';
      overlay.appendChild(canvas);
      canvasRef.current = canvas;
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserverRef.current?.disconnect();
        resizeObserverRef.current = new ResizeObserver(entries => {
          const { width, height } = entries[0]?.contentRect || {};
          if (width > 0 && height > 0) scheduleDraw(true);
        });
        resizeObserverRef.current.observe(canvas);
      }
    }

    const canvas = canvasRef.current;
    const rect = overlay.getBoundingClientRect();
    const width = rect.width || map.getCanvas().clientWidth;
    const height = rect.height || map.getCanvas().clientHeight;

    if (!(width > 0 && height > 0)) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    if (!(pixelWidth > 0 && pixelHeight > 0)) return;
    if (!composeCanvasRef.current) composeCanvasRef.current = document.createElement('canvas');
    const composeCanvas = composeCanvasRef.current;
    if (composeCanvas.width !== pixelWidth || composeCanvas.height !== pixelHeight) {
      composeCanvas.width = pixelWidth;
      composeCanvas.height = pixelHeight;
    }
    const ctx = composeCanvas.getContext('2d');
    if (!ctx) return;

    const center = map.getCenter();
    const view = { x: center.lng, y: center.lat, zoom: map.getZoom(), width, height };
    const previousView = lastViewRef.current;
    if (previousView && view.zoom === previousView.zoom
      && view.x === previousView.x
      && view.y === previousView.y
      && view.width === previousView.width && view.height === previousView.height) return;
    lastViewRef.current = view;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. 画面全体を落ち着いたブルーグレーの霧で塗りつぶし、解放後の鮮やかな色との差を強める
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(176, 198, 222, 0.88)';
    ctx.fillRect(0, 0, width, height);

    // 表示領域の簡易カリング
    const bounds = map.getBounds();
    const latMargin = (bounds.getNorth() - bounds.getSouth()) * 0.25;
    const lngMargin = (bounds.getEast() - bounds.getWest()) * 0.25;
    const north = bounds.getNorth() + latMargin;
    const south = bounds.getSouth() - latMargin;
    const east = bounds.getEast() + lngMargin;
    const west = bounds.getWest() - lngMargin;

    const isVisible = (lngLat) => {
      if (!Array.isArray(lngLat) || lngLat.length < 2) return false;
      const [lng, lat] = lngLat;
      return lat <= north && lat >= south && lng <= east && lng >= west;
    };

    const activeSpotData = isCruising ? cruiseSpots : mainSpots;
    const officialSpotIds = new Set(activeSpotData.map(spot => spot.id));
    const isOfficialCleared = ids => new Set((Array.isArray(ids) ? ids : [])
      .filter(id => typeof id === 'string' && officialSpotIds.has(id)));
    const clearedIds = isOfficialCleared(clearedSpots);
    const clearedSpotsData = activeSpotData
      .filter(spot => clearedIds.has(spot.id))
      .map(spot => ({
        lngLat: spot.lngLat,
        radiusMeters: 80
      }));

    const isWalkingWater = lngLat => {
      const status = renderedWaterStatus(map, lngLat);
      return status === 'water' || (status === 'unknown' && isNearOsakaRiver(lngLat, 32));
    };
    const walkingTracks = isCruising ? [] : buddyActive
      ? [
          { points: ownVisitedLocations || [] },
          ...peerTrails.map(peer => ({ points: peer.points || [] }))
        ]
      : [{ points: visitedLocations || [] }];

    const memberClearedSpots = buddyActive
      ? peerTrails.flatMap(peer => {
          const ids = isOfficialCleared(peer.clearedSpotIds);
          return mainSpots
            .filter(spot => ids.has(spot.id))
            .map(spot => ({ lngLat: spot.lngLat, radiusMeters: 80 }));
        })
      : [];

    const currentStatus = userLocation ? renderedWaterStatus(map, userLocation) : 'unknown';
    const isCurrentWater = userLocation && (currentStatus === 'water' || (currentStatus === 'unknown' && isNearOsakaRiver(userLocation, 32)));
    const currentLocPoint = userLocation && (isCruising || !isCurrentWater)
      ? [{ lngLat: userLocation, radiusMeters: isCruising ? 90 : 32, waterBusReveal: isCruising }]
      : [];

    const allRevealPoints = [
      ...clearedSpotsData,
      ...memberClearedSpots,
      ...currentLocPoint
    ].filter(item => isVisible(item.lngLat)
      // 歩行・スポットの解除円が河川にかかる場合は円ごと除外する。
      // 水上バスの記録点だけが河川上の霧を解除できる。
      && (item.waterBusReveal || !isWalkingWater(item.lngLat)));

    // 2. クリア済み・歩行軌跡・現在地の霧を円形グラデーションでくり抜く
    ctx.globalCompositeOperation = 'destination-out';

    if (isCruising) {
      // Clip cruise reveals to rendered Mapbox water polygons so the riverbank stays fogged.
      try {
        const waterFeatures = map.queryRenderedFeatures().filter(feature => {
          const layerId = String(feature.layer?.id || '').toLowerCase();
          return layerId.includes('water') && feature.geometry?.type && feature.geometry.coordinates;
        });
        if (waterFeatures.length) {
          ctx.save();
          ctx.beginPath();
          const addRing = ring => ring.forEach((coordinate, index) => {
            const point = map.project(coordinate);
            if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
            if (index === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
          });
          waterFeatures.forEach(feature => {
            const { type, coordinates } = feature.geometry;
            const polygons = type === 'Polygon' ? [coordinates] : type === 'MultiPolygon' ? coordinates : [];
            polygons.forEach(polygon => polygon.forEach(addRing));
          });
          ctx.clip();
          renderContinuousTrail(ctx, cruisedLocations || [], {
            map, revealRadiusMeters: 95, warpGapMeters: 500,
            isVisible, strokeStyle: 'rgba(0, 0, 0, 1)', fillStyle: 'rgba(0, 0, 0, 1)'
          });
          for (const item of currentLocPoint) {
            const pixel = map.project(item.lngLat);
            const radius = getPixelRadiusFromMeters(map, item.radiusMeters);
            if (!pixel || !Number.isFinite(pixel.x) || !Number.isFinite(radius) || radius <= 0) continue;
            ctx.beginPath(); ctx.arc(pixel.x, pixel.y, radius, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
          }
          ctx.restore();
        }
      } catch { /* Keep the regular fog rendering if the current style has no queryable water. */ }
    }

    for (const track of walkingTracks) {
      renderContinuousTrail(ctx, track.points || [], {
        map,
        revealRadiusMeters: 28,
        isVisible,
        isWalkingWater,
        strokeStyle: 'rgba(0, 0, 0, 1)',
        fillStyle: 'rgba(0, 0, 0, 1)'
      });
    }

    if (!isCruising) renderContinuousTrail(ctx, cruisedLocations || [], {
      map, revealRadiusMeters: 90, warpGapMeters: 500, isVisible,
      strokeStyle: 'rgba(0, 0, 0, 1)', fillStyle: 'rgba(0, 0, 0, 1)'
    });

    for (const item of allRevealPoints) {
      if (isCruising) continue;
      const pixelPos = map.project(item.lngLat);
      if (!pixelPos || isNaN(pixelPos.x) || isNaN(pixelPos.y)) continue;

      const radiusPx = getPixelRadiusFromMeters(map, item.radiusMeters);
      if (!Number.isFinite(radiusPx) || radiusPx <= 0) continue;

      const grad = ctx.createRadialGradient(
        pixelPos.x,
        pixelPos.y,
        radiusPx * 0.45,
        pixelPos.x,
        pixelPos.y,
        radiusPx
      );
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pixelPos.x, pixelPos.y, radiusPx, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. クリア領域の境界に淡い光彩を重ね、切り開いたエリアを立体的に際立たせる
    const glowScale = 0.5;
    const glowWidth = Math.max(1, Math.round(pixelWidth * glowScale));
    const glowHeight = Math.max(1, Math.round(pixelHeight * glowScale));
    const glowMask = ensureSizedCanvas(glowMaskRef, glowWidth, glowHeight);
    const glowBlur = ensureSizedCanvas(glowBlurRef, glowWidth, glowHeight);
    const glowEdge = ensureSizedCanvas(glowEdgeRef, glowWidth, glowHeight);
    const glowMaskCtx = glowMask.getContext('2d');
    const glowBlurCtx = glowBlur.getContext('2d');
    const glowEdgeCtx = glowEdge.getContext('2d');
    if (glowMaskCtx && glowBlurCtx && glowEdgeCtx) {
      // クリア領域（穴の部分）を白で抽出する
      glowMaskCtx.setTransform(1, 0, 0, 1, 0, 0);
      glowMaskCtx.globalCompositeOperation = 'source-over';
      glowMaskCtx.clearRect(0, 0, glowWidth, glowHeight);
      glowMaskCtx.fillStyle = '#FFFFFF';
      glowMaskCtx.fillRect(0, 0, glowWidth, glowHeight);
      glowMaskCtx.globalCompositeOperation = 'destination-out';
      glowMaskCtx.drawImage(composeCanvas, 0, 0, glowWidth, glowHeight);
      glowMaskCtx.globalCompositeOperation = 'source-over';

      // ぼかしたマスクとの差分で境界の内側だけをリング状に残す
      glowBlurCtx.setTransform(1, 0, 0, 1, 0, 0);
      glowBlurCtx.globalCompositeOperation = 'source-over';
      glowBlurCtx.clearRect(0, 0, glowWidth, glowHeight);
      if ('filter' in glowBlurCtx) glowBlurCtx.filter = 'blur(5px)';
      glowBlurCtx.drawImage(glowMask, 0, 0);
      glowBlurCtx.filter = 'none';

      glowEdgeCtx.setTransform(1, 0, 0, 1, 0, 0);
      glowEdgeCtx.globalCompositeOperation = 'source-over';
      glowEdgeCtx.clearRect(0, 0, glowWidth, glowHeight);
      glowEdgeCtx.drawImage(glowMask, 0, 0);
      glowEdgeCtx.globalCompositeOperation = 'destination-out';
      glowEdgeCtx.drawImage(glowBlur, 0, 0);
      glowEdgeCtx.globalCompositeOperation = 'source-in';
      glowEdgeCtx.fillStyle = '#DDF2FF';
      glowEdgeCtx.fillRect(0, 0, glowWidth, glowHeight);
      glowEdgeCtx.globalCompositeOperation = 'source-over';

      // 画面端の直線的な光彩を避けるため、わずかに内側へクリップして描画する
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      const glowInset = 4;
      ctx.beginPath();
      ctx.rect(glowInset, glowInset, Math.max(0, width - glowInset * 2), Math.max(0, height - glowInset * 2));
      ctx.clip();
      ctx.globalAlpha = 0.7;
      ctx.drawImage(glowEdge, 0, 0, width, height);
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    if (buddyActive) {
      const members = [
        { uid: '__self__', points: ownVisitedLocations || [], clearedSpotIds: [...clearedIds] },
        ...peerTrails.map(peer => ({
          uid: peer.uid,
          points: peer.points || [],
          clearedSpotIds: [...isOfficialCleared(peer.clearedSpotIds)]
        }))
      ];
      const getBuddyCanvas = index => {
        if (!buddyCanvasesRef.current[index]) buddyCanvasesRef.current[index] = document.createElement('canvas');
        const item = buddyCanvasesRef.current[index];
        if (item.width !== pixelWidth || item.height !== pixelHeight) { item.width = pixelWidth; item.height = pixelHeight; }
        return item;
      };
      const resetMaskCanvas = maskCtx => {
        maskCtx.setTransform(1, 0, 0, 1, 0, 0);
        maskCtx.clearRect(0, 0, pixelWidth, pixelHeight);
        maskCtx.globalCompositeOperation = 'source-over';
        maskCtx.globalAlpha = 1;
      };
      const renderMemberClearedSpots = (maskCtx, spotIds) => {
        const ids = isOfficialCleared(spotIds);
        maskCtx.fillStyle = '#fff';
        mainSpots.filter(spot => ids.has(spot.id) && isVisible(spot.lngLat)).forEach(spot => {
          const pixel = map.project(spot.lngLat);
          const radiusPx = getPixelRadiusFromMeters(map, 80);
          if (!pixel || !Number.isFinite(pixel.x) || !Number.isFinite(pixel.y) || !Number.isFinite(radiusPx) || radiusPx <= 0) return;
          maskCtx.beginPath();
          maskCtx.arc(pixel.x, pixel.y, radiusPx, 0, Math.PI * 2);
          maskCtx.fill();
        });
      };

      const trailLayerCanvas = getBuddyCanvas(0);
      const trailCtx = trailLayerCanvas.getContext('2d');
      if (trailCtx) {
        resetMaskCanvas(trailCtx);
        const masks = members.map((member, index) => {
          const mask = getBuddyCanvas(index + 1);
          const maskCtx = mask.getContext('2d');
          if (!maskCtx) return mask;
          resetMaskCanvas(maskCtx);
          maskCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderContinuousTrail(maskCtx, member.points || [], {
            map,
            revealRadiusMeters: 28,
            isVisible,
            isWalkingWater,
            strokeStyle: '#fff',
            fillStyle: '#fff'
          });
          renderMemberClearedSpots(maskCtx, member.clearedSpotIds);
          return mask;
        });

        const memberCount = masks.length;
        let allMask = null;
        if (memberCount > 1) {
          allMask = getBuddyCanvas(memberCount + 1);
          const allMaskCtx = allMask.getContext('2d');
          if (allMaskCtx) {
            resetMaskCanvas(allMaskCtx);
            allMaskCtx.drawImage(masks[0], 0, 0);
            allMaskCtx.globalCompositeOperation = 'source-in';
            for (let i = 1; i < memberCount; i++) allMaskCtx.drawImage(masks[i], 0, 0);
            allMaskCtx.globalCompositeOperation = 'source-over';
          } else allMask = null;
        }

        const memberLayer = getBuddyCanvas(memberCount + 2);
        const memberLayerCtx = memberLayer.getContext('2d');
        if (memberLayerCtx) {
          masks.forEach((mask, index) => {
            resetMaskCanvas(memberLayerCtx);
            memberLayerCtx.fillStyle = getBuddyMemberColor(index).rgba;
            memberLayerCtx.fillRect(0, 0, pixelWidth, pixelHeight);
            memberLayerCtx.globalCompositeOperation = 'destination-in';
            memberLayerCtx.drawImage(mask, 0, 0);
            if (allMask) {
              memberLayerCtx.globalCompositeOperation = 'destination-out';
              memberLayerCtx.drawImage(allMask, 0, 0);
            }
            memberLayerCtx.globalCompositeOperation = 'source-over';
            trailCtx.globalCompositeOperation = 'source-over';
            trailCtx.drawImage(memberLayer, 0, 0);
          });
        }

        if (allMask) {
          const overlap = getBuddyCanvas(memberCount + 3);
          const overlapCtx = overlap.getContext('2d');
          if (overlapCtx) {
            resetMaskCanvas(overlapCtx);
            overlapCtx.drawImage(allMask, 0, 0);
            overlapCtx.globalCompositeOperation = 'source-in';
            overlapCtx.fillStyle = createRainbowGradient(overlapCtx, pixelWidth, pixelHeight);
            overlapCtx.fillRect(0, 0, pixelWidth, pixelHeight);
            overlapCtx.globalCompositeOperation = 'source-over';
            trailCtx.globalCompositeOperation = 'source-over';
            trailCtx.globalAlpha = BUDDY_OVERLAY_ALPHA;
            trailCtx.drawImage(overlap, 0, 0);
            trailCtx.globalAlpha = 1;
          }
        }

        trailCtx.globalCompositeOperation = 'source-over';
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(trailLayerCanvas, 0, 0, width, height);
      }
    }
    ctx.restore();
    const mainCtx = canvas.getContext('2d');
    if (mainCtx) {
      mainCtx.setTransform(1, 0, 0, 1, 0, 0);
      mainCtx.globalCompositeOperation = 'source-over';
      mainCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      mainCtx.drawImage(composeCanvas, 0, 0);
    }
  }, [clearedSpots, visitedLocations, ownVisitedLocations, peerTrails, cruisedLocations, mainSpots, cruiseSpots, userLocation, fogRadiiRef, buddyActive, isCruising, mapRef, fogOverlayRef]);

  useEffect(() => {
    let attachFrame = null;
    let cancelled = false;
    let attachedMap = null;
    const throttledEvents = ['render', 'move'];
    const forcedEvents = ['resize', 'moveend', 'zoomend', 'pitchend', 'rotateend'];
    const onReady = () => scheduleMapDrawForced();
    const attachToMap = () => {
      if (cancelled) return;
      if (!mapRef.current) {
        attachFrame = requestAnimationFrame(attachToMap);
        return;
      }
    const map = mapRef.current;
    attachedMap = map;

    drawRef.current = renderFog;
    throttledEvents.forEach(event => map.on(event, scheduleMapDraw));
    forcedEvents.forEach(event => map.on(event, scheduleMapDrawForced));
    map.on('load', onReady);
    map.on('idle', onReady);
    scheduleDraw(true);
    if (map.loaded?.()) scheduleMapDrawForced();

    };
    attachToMap();

    return () => {
      cancelled = true;
      if (attachFrame !== null) cancelAnimationFrame(attachFrame);
      const map = attachedMap;
      if (!map) return;
      throttledEvents.forEach(event => map.off(event, scheduleMapDraw));
      forcedEvents.forEach(event => map.off(event, scheduleMapDrawForced));
      map.off('load', onReady);
      map.off('idle', onReady);
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      drawRef.current = null;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [renderFog, scheduleDraw, scheduleMapDraw, scheduleMapDrawForced, mapRef]);

  useEffect(() => {
    if (isActive) scheduleDraw(true);
  }, [isActive, scheduleDraw]);

  // Trail/profile changes must redraw even when the map camera has not moved.
  useEffect(() => {
    scheduleDraw(true);
  }, [clearedSpots, visitedLocations, ownVisitedLocations, peerTrails, cruisedLocations, mainSpots, cruiseSpots, buddyActive, isCruising, fogRadiiRef, scheduleDraw]);

  return { updateFogPosition };
}
