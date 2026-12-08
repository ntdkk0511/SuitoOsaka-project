import { useEffect, useCallback, useRef } from 'react';
import { SPOTS_DATA } from '../constants/spots';
import { isNearOsakaRiver } from '../utils/waterRoute';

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

const getPixelRadiusFromMeters = (map, lngLat, meters) => {
  if (!map || !lngLat) return 0;
  const centerPixel = map.project(lngLat);
  const lat = lngLat[1];
  const deltaLng = meters / (111320 * Math.cos((lat * Math.PI) / 180));
  const edgePixel = map.project([lngLat[0] + deltaLng, lat]);

  const dx = edgePixel.x - centerPixel.x;
  const dy = edgePixel.y - centerPixel.y;
  const radius = Math.sqrt(dx * dx + dy * dy);

  return isNaN(radius) ? 0 : radius;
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
    if (previousView && Math.abs(view.zoom - previousView.zoom) < 0.012
      && Math.abs(view.x - previousView.x) < 0.000015
      && Math.abs(view.y - previousView.y) < 0.000015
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

    const officialSpotIds = new Set(SPOTS_DATA.map(spot => spot.id));
    const isOfficialCleared = ids => new Set((Array.isArray(ids) ? ids : [])
      .filter(id => typeof id === 'string' && officialSpotIds.has(id)));
    const clearedIds = isOfficialCleared(clearedSpots);
    const clearedSpotsData = SPOTS_DATA
      .filter(spot => clearedIds.has(spot.id))
      .map(spot => ({
        lngLat: spot.lngLat,
        radiusMeters: 80
      }));

    const isWalkingWater = lngLat => {
      const status = renderedWaterStatus(map, lngLat);
      return status === 'water' || (status === 'unknown' && isNearOsakaRiver(lngLat, 32));
    };
    const trailToLngLat = point => Array.isArray(point)
      ? point
      : point && Number.isFinite(Number(point.lng)) && Number.isFinite(Number(point.lat))
        ? [Number(point.lng), Number(point.lat)]
        : null;
    const walkingTracks = buddyActive
      ? [
          { points: ownVisitedLocations || [] },
          ...peerTrails.map(peer => ({ points: peer.points || [] }))
        ]
      : [{ points: visitedLocations || [] }];

    const cruisingPoints = (cruisedLocations || []).map(lngLat => ({
      lngLat,
      radiusMeters: 28,
      waterBusReveal: true
    }));

    const currentStatus = userLocation ? renderedWaterStatus(map, userLocation) : 'unknown';
    const isCurrentWater = userLocation && (currentStatus === 'water' || (currentStatus === 'unknown' && isNearOsakaRiver(userLocation, 32)));
    const currentLocPoint = userLocation && (isCruising || !isCurrentWater)
      ? [{ lngLat: userLocation, radiusMeters: isCruising ? 28 : 32, waterBusReveal: isCruising }]
      : [];

    const allRevealPoints = [
      ...clearedSpotsData,
      ...cruisingPoints,
      ...currentLocPoint
    ].filter(item => isVisible(item.lngLat)
      // 歩行・スポットの解除円が河川にかかる場合は円ごと除外する。
      // 水上バスの記録点だけが河川上の霧を解除できる。
      && (item.waterBusReveal || !isWalkingWater(item.lngLat)));

    // 2. クリア済み・歩行軌跡・現在地の霧を円形グラデーションでくり抜く
    ctx.globalCompositeOperation = 'destination-out';

    // Punch walking paths as continuous 28 m bands instead of one circle per sample.
    for (const track of walkingTracks) {
      const pixels = simplifyTrail((track.points || [])
        .map(trailToLngLat)
        .filter(point => point && isVisible(point) && !isWalkingWater(point)))
        .map(point => ({ point, pixel: map.project(point) }))
        .filter(item => item.pixel && Number.isFinite(item.pixel.x) && Number.isFinite(item.pixel.y));
      ctx.strokeStyle = 'rgba(0, 0, 0, 1)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < pixels.length; i++) {
        const previous = pixels[i - 1];
        const current = pixels[i];
        if (haversineMeters(previous.point, current.point) >= 80) continue;
        const midpoint = [
          (previous.point[0] + current.point[0]) / 2,
          (previous.point[1] + current.point[1]) / 2
        ];
        ctx.lineWidth = 2 * getPixelRadiusFromMeters(map, midpoint, 28);
        ctx.beginPath();
        ctx.moveTo(previous.pixel.x, previous.pixel.y);
        ctx.lineTo(current.pixel.x, current.pixel.y);
        ctx.stroke();
      }
    }

    for (const item of allRevealPoints) {
      const pixelPos = map.project(item.lngLat);
      if (!pixelPos || isNaN(pixelPos.x) || isNaN(pixelPos.y)) continue;

      const radiusPx = getPixelRadiusFromMeters(map, item.lngLat, item.radiusMeters);
      if (radiusPx < 0.5) continue;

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
      const trails = [
        { points: ownVisitedLocations, clearedIds: [...clearedIds], color: 'rgba(59, 130, 246, 0.16)' },
        ...peerTrails.map(peer => ({
          points: peer.points,
          clearedIds: [...isOfficialCleared(peer.clearedSpotIds)],
          color: peer.color === 'green' ? 'rgba(34, 197, 94, 0.18)' : 'rgba(239, 68, 68, 0.18)'
        }))
      ];
      const getBuddyCanvas = index => {
        if (!buddyCanvasesRef.current[index]) buddyCanvasesRef.current[index] = document.createElement('canvas');
        const item = buddyCanvasesRef.current[index];
        if (item.width !== pixelWidth || item.height !== pixelHeight) { item.width = pixelWidth; item.height = pixelHeight; }
        return item;
      };
      const trailLayerCanvas = getBuddyCanvas(0);
      const trailLayerCtx = trailLayerCanvas.getContext('2d');
      trailLayerCtx?.clearRect(0, 0, pixelWidth, pixelHeight);
      const trailCtx = trailLayerCtx;
      const masks = trails.map(({ points }, index) => {
        const mask = getBuddyCanvas(index + 1);
        const maskCtx = mask.getContext('2d');
        if (!maskCtx) return mask;
        maskCtx.clearRect(0, 0, pixelWidth, pixelHeight);
        maskCtx.scale(dpr, dpr);
        maskCtx.fillStyle = '#fff';
        const pixels = simplifyTrail((points || []).map(trailToLngLat).filter(point => point && isVisible(point)))
          .map(point => ({ point, pixel: map.project(point) }))
          .filter(item => item.pixel && Number.isFinite(item.pixel.x) && Number.isFinite(item.pixel.y));
        maskCtx.lineCap = 'round';
        maskCtx.lineJoin = 'round';
        maskCtx.strokeStyle = '#fff';
        for (let i = 1; i < pixels.length; i++) {
          const previous = pixels[i - 1], current = pixels[i];
          if (haversineMeters(previous.point, current.point) >= 80) continue;
          const midpoint = [
            (previous.point[0] + current.point[0]) / 2,
            (previous.point[1] + current.point[1]) / 2
          ];
          maskCtx.lineWidth = 2 * getPixelRadiusFromMeters(map, midpoint, 28);
          maskCtx.beginPath();
          maskCtx.moveTo(previous.pixel.x, previous.pixel.y);
          maskCtx.lineTo(current.pixel.x, current.pixel.y);
          maskCtx.stroke();
        }
        return mask;
      });

      if (trailCtx) {
        masks.forEach((mask, index) => {
          const layer = getBuddyCanvas(trails.length + index + 1);
          const layerCtx = layer.getContext('2d');
          if (!layerCtx) return;
          layerCtx.clearRect(0, 0, pixelWidth, pixelHeight);
          layerCtx.fillStyle = trails[index].color;
          layerCtx.fillRect(0, 0, layer.width, layer.height);
          layerCtx.globalCompositeOperation = 'destination-in';
          layerCtx.drawImage(mask, 0, 0);
          masks.forEach((other, otherIndex) => {
            if (otherIndex === index) return;
            layerCtx.globalCompositeOperation = 'destination-out';
            layerCtx.drawImage(other, 0, 0);
          });
          trailCtx.globalCompositeOperation = 'source-over';
          trailCtx.drawImage(layer, 0, 0);
        });

        if (masks.length > 1) {
          const overlap = getBuddyCanvas(trails.length * 2 + 1);
          const overlapCtx = overlap.getContext('2d');
          if (overlapCtx) {
            const peers = getBuddyCanvas(trails.length * 2 + 2);
            const peersCtx = peers.getContext('2d');
            if (peersCtx) {
              overlapCtx.clearRect(0, 0, pixelWidth, pixelHeight);
              peersCtx.clearRect(0, 0, pixelWidth, pixelHeight);
              masks.slice(1).forEach(mask => peersCtx.drawImage(mask, 0, 0));
              overlapCtx.drawImage(masks[0], 0, 0);
              overlapCtx.globalCompositeOperation = 'source-in';
              overlapCtx.drawImage(peers, 0, 0);
              overlapCtx.globalCompositeOperation = 'source-in';
              const anchor = map.project([0, 0]);
              const axisPoint = map.project([0.00076, 0.00076]);
              const vx = axisPoint.x - anchor.x, vy = axisPoint.y - anchor.y;
              const axisLength = Math.hypot(vx, vy) || 1;
              const ux = vx / axisLength, uy = vy / axisLength;
              const corners = [[0, 0], [width, 0], [0, height], [width, height]];
              const projections = corners.map(([x, y]) => (x - anchor.x) * ux + (y - anchor.y) * uy);
              const minProjection = Math.min(...projections), maxProjection = Math.max(...projections);
              const cyclePixels = axisLength;
              const firstCycle = Math.floor(minProjection / cyclePixels) - 1;
              const lastCycle = Math.ceil(maxProjection / cyclePixels) + 1;
              const cycleCount = lastCycle - firstCycle + 1;
              const rainbow = overlapCtx.createLinearGradient(
                (anchor.x + ux * firstCycle * cyclePixels) * dpr,
                (anchor.y + uy * firstCycle * cyclePixels) * dpr,
                (anchor.x + ux * (lastCycle + 1) * cyclePixels) * dpr,
                (anchor.y + uy * (lastCycle + 1) * cyclePixels) * dpr
              );
              const colors = ['#ff6b8b', '#ffa502', '#ffd32a', '#2ed573', '#1e90ff', '#a55eea'];
              for (let cycle = 0; cycle <= cycleCount; cycle++) colors.forEach((color, index) =>
                rainbow.addColorStop(Math.min(1, (cycle + index / colors.length) / cycleCount), color));
              overlapCtx.globalAlpha = 0.30;
              overlapCtx.fillStyle = rainbow;
              overlapCtx.fillRect(0, 0, canvas.width, canvas.height);
              overlapCtx.globalAlpha = 1;
              trailCtx.globalCompositeOperation = 'source-over';
              trailCtx.drawImage(overlap, 0, 0);
            }
          }
        }

        const spotLayerCanvas = getBuddyCanvas(trails.length * 2 + 3);
        const spotCtx = spotLayerCanvas.getContext('2d');
        const spotIds = new Set(trails.flatMap(trail => trail.clearedIds));
        if (spotCtx) {
          spotCtx.clearRect(0, 0, pixelWidth, pixelHeight);
          spotCtx.scale(dpr, dpr);
          SPOTS_DATA.filter(spot => spotIds.has(spot.id) && isVisible(spot.lngLat)).forEach(spot => {
            const pixel = map.project(spot.lngLat);
            const radiusPx = getPixelRadiusFromMeters(map, spot.lngLat, 80);
            if (!pixel || !Number.isFinite(pixel.x) || !Number.isFinite(pixel.y) || radiusPx < 0.5) return;
            const owners = trails.reduce((list, trail, index) => trail.clearedIds.includes(spot.id) ? [...list, index] : list, []);
            spotCtx.globalAlpha = owners.length > 1 ? 0.28 : 1;
            if (owners.length > 1) {
              const gradient = spotCtx.createLinearGradient(pixel.x - radiusPx, pixel.y - radiusPx, pixel.x + radiusPx, pixel.y + radiusPx);
              gradient.addColorStop(0, '#ff9eb5');
              gradient.addColorStop(0.33, '#ffe38a');
              gradient.addColorStop(0.66, '#a5f3c5');
              gradient.addColorStop(1, '#a8c7ff');
              spotCtx.fillStyle = gradient;
            } else spotCtx.fillStyle = trails[owners[0]]?.color || trails[0].color;
            spotCtx.beginPath();
            spotCtx.arc(pixel.x, pixel.y, radiusPx, 0, Math.PI * 2);
            spotCtx.fill();
          });
          trailCtx.globalCompositeOperation = 'destination-out';
          spotIds.forEach(id => {
            const spot = SPOTS_DATA.find(item => item.id === id);
            if (!spot || !isVisible(spot.lngLat)) return;
            const pixel = map.project(spot.lngLat);
            const radiusPx = getPixelRadiusFromMeters(map, spot.lngLat, 80);
            if (!pixel || !Number.isFinite(pixel.x) || !Number.isFinite(pixel.y) || radiusPx < 0.5) return;
            trailCtx.fillStyle = '#000000';
            trailCtx.beginPath();
            trailCtx.arc(pixel.x, pixel.y, radiusPx, 0, Math.PI * 2);
            trailCtx.fill();
          });
          trailCtx.globalCompositeOperation = 'source-over';
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(trailLayerCanvas, 0, 0, width, height);
          ctx.drawImage(spotLayerCanvas, 0, 0, width, height);
        }
      }
    }    ctx.restore();
    const mainCtx = canvas.getContext('2d');
    if (mainCtx) {
      mainCtx.setTransform(1, 0, 0, 1, 0, 0);
      mainCtx.globalCompositeOperation = 'source-over';
      mainCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      mainCtx.drawImage(composeCanvas, 0, 0);
    }
  }, [clearedSpots, visitedLocations, ownVisitedLocations, peerTrails, cruisedLocations, userLocation, fogRadiiRef, buddyActive, isCruising, mapRef, fogOverlayRef]);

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

  return { updateFogPosition };
}
