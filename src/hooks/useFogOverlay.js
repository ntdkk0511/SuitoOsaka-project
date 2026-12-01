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
  isCruising = false
}) {
  const canvasRef = useRef(null);
  const frameRef = useRef(null);

  const updateFogPosition = useCallback(() => {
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
    }

    const canvas = canvasRef.current;
    const rect = overlay.getBoundingClientRect();
    const width = rect.width || map.getCanvas().clientWidth;
    const height = rect.height || map.getCanvas().clientHeight;

    if (width === 0 || height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. 画面全体を水都らしい淡い白霧で塗りつぶす
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(173, 194, 218, 0.65)';
    //241, 248, 255, 0.80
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

    const clearedSpotsData = SPOTS_DATA
      .filter(spot => clearedSpots.includes(spot.id))
      .map(spot => ({
        lngLat: spot.lngLat,
        radiusMeters: fogRadiiRef.current[spot.id] ?? 90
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
    const buddyTrailRevealPoints = buddyActive
      ? [
          ...(ownVisitedLocations || []),
          ...peerTrails.flatMap(peer => peer.points || [])
        ].map(trailToLngLat)
          .filter(lngLat => lngLat && isVisible(lngLat) && !isWalkingWater(lngLat))
          .map(lngLat => ({ lngLat, radiusMeters: 32 }))
      : [];
    const walkingPoints = (visitedLocations || [])
      .filter(lngLat => !isWalkingWater(lngLat))
      .map(lngLat => ({
      lngLat,
      radiusMeters: 32
    }));

    const cruisingPoints = (cruisedLocations || []).map(lngLat => ({
      lngLat,
      radiusMeters: 80,
      waterBusReveal: true
    }));

    const currentStatus = userLocation ? renderedWaterStatus(map, userLocation) : 'unknown';
    const isCurrentWater = userLocation && (currentStatus === 'water' || (currentStatus === 'unknown' && isNearOsakaRiver(userLocation, 32)));
    const currentLocPoint = userLocation && (isCruising || !isCurrentWater)
      ? [{ lngLat: userLocation, radiusMeters: isCruising ? 80 : 32, waterBusReveal: isCruising }]
      : [];

    const allRevealPoints = [
      ...clearedSpotsData,
      ...walkingPoints,
      ...buddyTrailRevealPoints,
      ...cruisingPoints,
      ...currentLocPoint
    ].filter(item => isVisible(item.lngLat)
      // 歩行・スポットの解除円が河川にかかる場合は円ごと除外する。
      // 水上バスの記録点だけが河川上の霧を解除できる。
      && (item.waterBusReveal || !isWalkingWater(item.lngLat)));

    // 2. クリア済み・歩行軌跡・現在地の霧を円形グラデーションでくり抜く
    ctx.globalCompositeOperation = 'destination-out';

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

    ctx.globalCompositeOperation = 'source-over';
    if (buddyActive) {
      const trails = [
        { points: ownVisitedLocations, color: 'rgba(59, 130, 246, 0.28)' },
        ...peerTrails.map(peer => ({
          points: peer.points,
          color: peer.color === 'green' ? 'rgba(34, 197, 94, 0.36)' : 'rgba(239, 68, 68, 0.36)'
        }))
      ];
      const masks = trails.map(({ points }) => {
        const mask = document.createElement('canvas'); mask.width = canvas.width; mask.height = canvas.height;
        const maskCtx = mask.getContext('2d'); maskCtx.scale(dpr, dpr); maskCtx.fillStyle = '#fff';
        const pixels = (points || []).map(trailToLngLat).filter(point => point && isVisible(point)).map(point => ({ point, pixel: map.project(point) })).filter(item => item.pixel && Number.isFinite(item.pixel.x) && Number.isFinite(item.pixel.y));
        const radiusPx = pixels[0] ? getPixelRadiusFromMeters(map, pixels[0].point, 32) : 0;
        maskCtx.lineWidth = radiusPx * 2;
        maskCtx.lineCap = 'round'; maskCtx.lineJoin = 'round'; maskCtx.strokeStyle = '#fff';
        if (pixels.length > 1) { maskCtx.beginPath(); maskCtx.moveTo(pixels[0].pixel.x, pixels[0].pixel.y); pixels.slice(1).forEach(item => maskCtx.lineTo(item.pixel.x, item.pixel.y)); maskCtx.stroke(); }
        pixels.forEach(({ point, pixel }) => {
          const radiusPx = getPixelRadiusFromMeters(map, point, 32);
          if (radiusPx < 0.5) return;
          maskCtx.beginPath(); maskCtx.arc(pixel.x, pixel.y, radiusPx, 0, Math.PI * 2); maskCtx.fill();
        });
        return mask;
      });
      const paint = (mask, color, subtractMasks = []) => {
        const layer = document.createElement('canvas'); layer.width = canvas.width; layer.height = canvas.height;
        const layerCtx = layer.getContext('2d'); layerCtx.fillStyle = color; layerCtx.fillRect(0, 0, layer.width, layer.height);
        layerCtx.globalCompositeOperation = 'destination-in'; layerCtx.drawImage(mask, 0, 0);
        subtractMasks.forEach(other => { layerCtx.globalCompositeOperation = 'destination-out'; layerCtx.drawImage(other, 0, 0); });
        layerCtx.globalCompositeOperation = 'source-over';
        ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(layer, 0, 0, width, height); ctx.restore();
      };
      masks.forEach((mask, index) => paint(mask, trails[index].color, masks.filter((_, otherIndex) => otherIndex !== index)));

      if (masks.length > 1) {
        const overlapCanvas = document.createElement('canvas');
        overlapCanvas.width = canvas.width;
        overlapCanvas.height = canvas.height;
        const overlapCtx = overlapCanvas.getContext('2d');
        const peerCanvas = document.createElement('canvas');
        peerCanvas.width = canvas.width;
        peerCanvas.height = canvas.height;
        const peerCtx = peerCanvas.getContext('2d');
        if (overlapCtx && peerCtx) {
          peerCtx.globalCompositeOperation = 'source-over';
          masks.slice(1).forEach(peerMask => peerCtx.drawImage(peerMask, 0, 0));
          overlapCtx.globalCompositeOperation = 'source-over';
          overlapCtx.drawImage(masks[0], 0, 0);
          overlapCtx.globalCompositeOperation = 'source-in';
          overlapCtx.drawImage(peerCanvas, 0, 0);
          const anchor = map.project([0, 0]);
          const axisPoint = map.project([0.00076, 0.00076]);
          const vx = axisPoint.x - anchor.x;const vy = axisPoint.y - anchor.y;
          const axisLength = Math.hypot(vx, vy) || 1;
          const ux = vx / axisLength;
          const uy = vy / axisLength;
          const corners = [[0, 0], [width, 0], [0, height], [width, height]];
          const projections = corners.map(([x, y]) => (x - anchor.x) * ux + (y - anchor.y) * uy);
          const minProjection = Math.min(...projections);
          const maxProjection = Math.max(...projections);
          const cyclePixels = axisLength;
          const firstCycle = Math.floor(minProjection / cyclePixels) - 1;
          const lastCycle = Math.ceil(maxProjection / cyclePixels) + 1;
          const cycleCount = lastCycle - firstCycle + 1;
          const startDistance = firstCycle * cyclePixels;
          const endDistance = (lastCycle + 1) * cyclePixels;
          const rainbow = overlapCtx.createLinearGradient(
            (anchor.x + ux * startDistance) * dpr, (anchor.y + uy * startDistance) * dpr,
            (anchor.x + ux * endDistance) * dpr, (anchor.y + uy * endDistance) * dpr
          );
          const colors = ['#ff7eb3', '#ffbe76', '#fff275', '#7bed9f', '#70a1ff', '#a29bfe'];
          for (let cycle = 0; cycle <= cycleCount; cycle++) {
            colors.forEach((color, index) => rainbow.addColorStop(
              Math.min(1, (cycle + index / colors.length) / cycleCount), color
            ));
          }
          overlapCtx.globalCompositeOperation = 'source-in';
          overlapCtx.globalAlpha = 0.78;
          overlapCtx.fillStyle = rainbow;
          overlapCtx.fillRect(0, 0, canvas.width, canvas.height);
          overlapCtx.globalAlpha = 1;
          overlapCtx.globalCompositeOperation = 'source-over';
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(overlapCanvas, 0, 0, width, height);
        }
      }
    }
    ctx.restore();
  }, [clearedSpots, visitedLocations, ownVisitedLocations, peerTrails, cruisedLocations, userLocation, fogRadiiRef, buddyActive, isCruising, mapRef, fogOverlayRef]);

  useEffect(() => {
    if (!mapRef.current) return;
    const map = mapRef.current;

    const scheduleDraw = () => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        updateFogPosition();
      });
    };
    const events = ['render', 'resize', 'move', 'zoom', 'pitch', 'rotate'];
    events.forEach(event => map.on(event, scheduleDraw));
    scheduleDraw();

    return () => {
      events.forEach(event => map.off(event, scheduleDraw));
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [updateFogPosition, mapRef]);

  return { updateFogPosition };
}
