import { useEffect, useCallback, useRef } from 'react';
import { SPOTS_DATA } from '../constants/spots';
import { isNearOsakaRiver } from '../utils/waterRoute';

export const BUDDY_MEMBER_COLORS = [
  { solid: '#7ac6e8', rgba: 'rgba(122, 198, 232, 0.34)' },
  { solid: '#f6d56c', rgba: 'rgba(246, 213, 108, 0.36)' },
  { solid: '#f4ae98', rgba: 'rgba(244, 174, 152, 0.34)' },
  { solid: '#f59e0b', rgba: 'rgba(245, 158, 11, 0.32)' },
  { solid: '#06b6d4', rgba: 'rgba(6, 182, 212, 0.32)' },
  { solid: '#ec4899', rgba: 'rgba(236, 72, 153, 0.32)' },
  { solid: '#eab308', rgba: 'rgba(234, 179, 8, 0.32)' },
  { solid: '#14b8a6', rgba: 'rgba(20, 184, 166, 0.32)' },
  { solid: '#f97316', rgba: 'rgba(249, 115, 22, 0.32)' }
];

export const BUDDY_OVERLAY_ALPHA = 0.42;

export const getBuddyMemberColor = index => {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return BUDDY_MEMBER_COLORS[safeIndex % BUDDY_MEMBER_COLORS.length];
};

const BUDDY_STATE_COLORS = {
  1: ['rgba(122, 198, 232, 0.34)', 'rgba(246, 213, 108, 0.36)', 'rgba(244, 174, 152, 0.34)'],
  2: 'rgba(128, 210, 172, 0.42)',
  3: 'rgba(88, 194, 154, 0.50)'
};

const pointInRing = (point, ring) => {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    const crosses = ((a[1] > point[1]) !== (b[1] > point[1]))
      && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / ((b[1] - a[1]) || Number.EPSILON) + a[0];
    if (crosses) inside = !inside;
  }
  return inside;
};

const pointInWaterGeometry = (point, geometry) => {
  if (geometry?.type === 'Polygon') {
    const [outer, ...holes] = geometry.coordinates || [];
    return pointInRing(point, outer) && !holes.some(ring => pointInRing(point, ring));
  }
  if (geometry?.type === 'MultiPolygon') return (geometry.coordinates || []).some(polygon => {
    const [outer, ...holes] = polygon || [];
    return pointInRing(point, outer) && !holes.some(ring => pointInRing(point, ring));
  });
  return false;
};

const renderedWaterStatus = (lngLat, waterGeometries) => {
  if (!Array.isArray(lngLat) || !Array.isArray(waterGeometries)) return 'unknown';
  return waterGeometries.some(geometry => pointInWaterGeometry(lngLat, geometry)) ? 'water' : 'land';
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
// Cruise-only along-route reveal radius; shoreline width is supplied by the water polygon mask.
export const CRUISE_REVEAL_RADIUS_M = 140;

let causticsPatternUrl = null;
const getCausticsPatternUrl = () => {
  if (causticsPatternUrl || typeof document === 'undefined') return causticsPatternUrl;
  const tile = document.createElement('canvas');
  tile.width = 192;
  tile.height = 192;
  const ctx = tile.getContext('2d');
  if (!ctx) return null;
  // A cached, seamless pair of soft caustic loops; animation moves this tile
  // with CSS, so no per-frame noise generation or map redraw is needed.
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 2;
  for (let y = -48; y < 240; y += 48) {
    for (let x = -48; x < 240; x += 48) {
      ctx.beginPath();
      ctx.ellipse(x + 24, y + 24, 18, 8, Math.PI / 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x + 24, y + 24, 9, 4, -Math.PI / 5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  causticsPatternUrl = tile.toDataURL('image/png');
  return causticsPatternUrl;
};

const coordinateRandom = (point, salt = 0) => {
  let seed = (Math.round(point[0] * 1e6) ^ Math.round(point[1] * 1e6) ^ salt) >>> 0;
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
};

// A trail point has stable, coordinate-derived watercolor edges. Keep the
// normalized geometry so camera moves only need to scale and position it.
const blobGeometryCache = new Map();
const getBlobGeometry = (point, salt) => {
  const key = `${Math.round(point[0] * 1e6)}:${Math.round(point[1] * 1e6)}:${salt}`;
  const cached = blobGeometryCache.get(key);
  if (cached) return cached;
  const random = coordinateRandom(point, salt);
  const geometry = [];
  for (let i = 0; i < 5; i++) {
    const angle = random() * Math.PI * 2;
    const distance = i === 0 ? 0 : 0.38 + random() * 0.48;
    const rx = i === 0 ? 0.78 + random() * 0.22 : 0.22 + random() * 0.22;
    const ry = i === 0 ? 0.76 + random() * 0.24 : 0.20 + random() * 0.20;
    const rotation = random() * Math.PI;
    geometry.push([
      Math.cos(angle) * distance, Math.sin(angle) * distance,
      Math.cos(rotation), Math.sin(rotation), rx, ry
    ]);
  }
  // Bound memory for long sessions while keeping recently visited points hot.
  if (blobGeometryCache.size >= 12000) blobGeometryCache.delete(blobGeometryCache.keys().next().value);
  blobGeometryCache.set(key, geometry);
  return geometry;
};

const stampWatercolorBlob = (ctx, x, y, radius, point, salt = 0) => {
  for (const [offsetX, offsetY, cos, sin, rxRatio, ryRatio] of getBlobGeometry(point, salt)) {
    const rx = radius * rxRatio, ry = radius * ryRatio;
    ctx.save();
    ctx.transform(cos * rx, sin * rx, -sin * ry, cos * ry, x + radius * offsetX, y + radius * offsetY);
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
};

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

  ctx.strokeStyle = strokeStyle;
  ctx.fillStyle = fillStyle;
  subpaths.forEach(subpath => subpath.forEach((item, index) => {
    stampWatercolorBlob(ctx, item.pixel.x, item.pixel.y, lineWidthPx / 2, item.point, index);
  }));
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

const drawWaterPolygons = (ctx, map, features = []) => {
  if (!ctx) return;
  const path = (ring) => {
    if (!Array.isArray(ring) || ring.length < 3) return;
    ring.forEach((coordinate, index) => {
      const pixel = map.project(coordinate);
      if (!Number.isFinite(pixel?.x) || !Number.isFinite(pixel?.y)) return;
      if (index === 0) ctx.moveTo(pixel.x, pixel.y); else ctx.lineTo(pixel.x, pixel.y);
    });
    ctx.closePath();
  };
  features.forEach(feature => {
    const geometry = feature.geometry || feature;
    if (geometry?.type === 'Polygon') {
      ctx.beginPath(); geometry.coordinates.forEach(path); ctx.fill('evenodd');
    } else if (geometry?.type === 'MultiPolygon') {
      geometry.coordinates.forEach(polygon => { ctx.beginPath(); polygon.forEach(path); ctx.fill('evenodd'); });
    }
  });
};

const drawPencilLinework = (ctx, map, features = []) => {
  if (!ctx) return;
  const showBuildingDetails = map.getZoom() >= 16.2;
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#55585A';
  ctx.lineWidth = 0.65;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const drawPath = coordinates => {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return;
    const first = coordinates[0];
    if (!Array.isArray(first) || !Number.isFinite(first[0]) || !Number.isFinite(first[1])) return;
    const firstPixel = map.project(first);
    if (!Number.isFinite(firstPixel?.x) || !Number.isFinite(firstPixel?.y)) return;
    ctx.beginPath();
    ctx.moveTo(firstPixel.x, firstPixel.y);
    for (let index = 1; index < coordinates.length; index++) {
      const coordinate = coordinates[index];
      if (!Array.isArray(coordinate) || !Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])) continue;
      const pixel = map.project(coordinate);
      if (Number.isFinite(pixel?.x) && Number.isFinite(pixel?.y)) ctx.lineTo(pixel.x, pixel.y);
    }
    ctx.stroke();
  };

  for (const feature of features) {
    const layerId = String(feature.layer?.id || '').toLowerCase();
    if (!/(building|road|bridge|waterway)/.test(layerId)) continue;
    const geometry = feature.geometry;
    if (!geometry) continue;
    if (geometry.type === 'LineString') drawPath(geometry.coordinates);
    else if (geometry.type === 'MultiLineString') geometry.coordinates.forEach(drawPath);
    else if (geometry.type === 'Polygon') geometry.coordinates.forEach(drawPath);
    else if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach(polygon => polygon.forEach(drawPath));
  }
  ctx.restore();
};

export function useFogOverlay({
  mapRef,
  fogOverlayRef,
  clearedSpots,
  mainClearedSpots = clearedSpots,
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
  isActive = true,
  onInitialDraw
}) {
  const canvasRef = useRef(null);
  const paperTextureLayerRef = useRef(null);
  const causticsLayerRef = useRef(null);
  const composeCanvasRef = useRef(null);
  const buddyCanvasesRef = useRef([]);
  const frameRef = useRef(null);
  const drawRef = useRef(null);
  const lastViewRef = useRef(null);
  const resizeObserverRef = useRef(null);
  const glowMaskRef = useRef(null);
  const cruiseMaskRef = useRef(null);
  const glowBlurRef = useRef(null);
  const glowEdgeRef = useRef(null);
  const initialDrawReportedRef = useRef(false);
  const isInteractingRef = useRef(false);
  const featureCacheRef = useRef({ water: [], lines: [] });
  const needsQueryRef = useRef(true);

  const scheduleDraw = useCallback((force = false) => {
    if (force) lastViewRef.current = null;
    if (frameRef.current !== null) return;
    // Read the latest camera and draw once in the next paint frame. This keeps
    // the overlay in lockstep with map movement without a timer-induced lag.
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      drawRef.current?.();
    });
  }, []);
  const finishCameraGesture = useCallback(() => {
    scheduleDraw(true);
  }, [scheduleDraw]);


  const updateFogPosition = useCallback(() => {
    scheduleDraw(true);
  }, [scheduleDraw]);

  const scheduleMapDrawForced = useCallback(() => scheduleDraw(true), [scheduleDraw]);

  const refreshFeatureCache = useCallback(map => {
    if (isInteractingRef.current || !map?.isStyleLoaded?.()) return;
    const layers = map.getStyle()?.layers || [];
    const waterLayers = layers.filter(layer => layer.type === 'fill' && (layer.id === 'water' || layer.id.endsWith('-water'))).map(layer => layer.id);
    const zoom = map.getZoom();
    const lineLayers = layers.filter(layer => ['line', 'fill'].includes(layer.type)
      && /(building|road|bridge|waterway)/i.test(layer.id)
      && (zoom >= 16.2 || !/building/i.test(layer.id))).map(layer => layer.id);
    try {
      const nextCache = {
        water: waterLayers.length ? map.queryRenderedFeatures({ layers: waterLayers }).map(({ geometry }) => geometry).filter(Boolean) : [],
        lines: lineLayers.length ? map.queryRenderedFeatures({ layers: lineLayers }).map(({ layer, geometry }) => ({ layerId: layer?.id || '', geometry })).filter(item => item.geometry) : []
      };
      featureCacheRef.current = nextCache;
      // An empty query before vector tiles arrive is not a valid cache. Keep
      // querying until the map has rendered features (or there are no eligible layers).
      needsQueryRef.current = (lineLayers.length > 0 && nextCache.lines.length === 0)
        || (waterLayers.length > 0 && nextCache.water.length === 0);
    } catch { needsQueryRef.current = true; }
  }, []);

  const renderFog = useCallback(() => {
    if (!mapRef.current || !fogOverlayRef.current) return;
    const map = mapRef.current;
    if (!isInteractingRef.current && (needsQueryRef.current || (!featureCacheRef.current.water.length && !featureCacheRef.current.lines.length))) refreshFeatureCache(map);
    const overlay = fogOverlayRef.current;

    // Keep the overlay transparent and positioned over the map during rendering.
    overlay.style.pointerEvents = 'none';
    overlay.style.background = 'none';
    overlay.style.webkitMaskImage = 'none';
    overlay.style.maskImage = 'none';
    overlay.style.position = 'absolute';
    overlay.style.inset = '0';
    overlay.style.zIndex = '5';

    // Load the supplied watercolor paper once, then redraw when it is ready.
    // Create the rendering canvas only once.
    if (!canvasRef.current) {
      const canvas = document.createElement('canvas');
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      canvas.style.mixBlendMode = 'normal';
      canvas.style.opacity = '1';
      overlay.innerHTML = '';
      overlay.appendChild(canvas);
      const paperTextureLayer = document.createElement('div');
      paperTextureLayer.style.position = 'absolute';
      paperTextureLayer.style.inset = '0';
      paperTextureLayer.style.pointerEvents = 'none';
      paperTextureLayer.style.backgroundImage = "url('/images/paper-texture.jpg')";
      paperTextureLayer.style.backgroundSize = '420px auto';
      paperTextureLayer.style.backgroundRepeat = 'repeat';
      paperTextureLayer.style.mixBlendMode = 'multiply';
      paperTextureLayer.style.opacity = '0.36';
      overlay.appendChild(paperTextureLayer);
      paperTextureLayerRef.current = paperTextureLayer;
      const causticsLayer = document.createElement('div');
      causticsLayer.style.position = 'absolute';
      causticsLayer.style.inset = '0';
      causticsLayer.style.pointerEvents = 'none';
      causticsLayer.style.opacity = '0';
      causticsLayer.style.mixBlendMode = 'screen';
      const causticsUrl = getCausticsPatternUrl();
      causticsLayer.style.backgroundImage = `url("${causticsUrl}"), url("${causticsUrl}")`;
      causticsLayer.style.backgroundSize = '192px 192px, 286px 286px';
      causticsLayer.style.animation = 'cruise-caustics-drift 24s linear infinite';
      causticsLayer.style.zIndex = '2';
      overlay.appendChild(causticsLayer);
      causticsLayerRef.current = causticsLayer;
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

    const dpr = window.devicePixelRatio || 1;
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
    const view = {
      x: center.lng, y: center.lat, zoom: map.getZoom(),
      bearing: map.getBearing?.() || 0, pitch: map.getPitch?.() || 0,
      width, height
    };
    const previousView = lastViewRef.current;
    if (previousView && view.zoom === previousView.zoom
      && view.x === previousView.x
      && view.y === previousView.y
      && view.width === previousView.width && view.height === previousView.height) return;
    lastViewRef.current = view;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bounds = map.getBounds();
    const latMargin = (bounds.getNorth() - bounds.getSouth()) * 0.25;
    const lngMargin = (bounds.getEast() - bounds.getWest()) * 0.25;
    const north = bounds.getNorth() + latMargin, south = bounds.getSouth() - latMargin;
    const east = bounds.getEast() + lngMargin, west = bounds.getWest() - lngMargin;
    const isVisible = lngLat => Array.isArray(lngLat) && lngLat[1] <= north && lngLat[1] >= south && lngLat[0] <= east && lngLat[0] >= west;
    const activeSpotData = isCruising ? cruiseSpots : mainSpots;
    const officialSpotIds = new Set(activeSpotData.map(spot => spot.id));
    const clearedIds = new Set((Array.isArray(clearedSpots) ? clearedSpots : []).filter(id => typeof id === 'string' && officialSpotIds.has(id)));
    const isWalkingWater = lngLat => {
      const status = renderedWaterStatus(lngLat, featureCacheRef.current.water);
      return status === 'water' || (status === 'unknown' && isNearOsakaRiver(lngLat, 32));
    };

    // Union GPS trails into one opaque silhouette before cutting the paper veil.
    const revealCanvas = ensureSizedCanvas(glowMaskRef, pixelWidth, pixelHeight);
    const revealCtx = revealCanvas.getContext('2d');
    if (!revealCtx) return;
    revealCtx.setTransform(1, 0, 0, 1, 0, 0);
    revealCtx.globalCompositeOperation = 'source-over';
    revealCtx.globalAlpha = 1;
    revealCtx.clearRect(0, 0, pixelWidth, pixelHeight);
    revealCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    revealCtx.fillStyle = '#fff';
    revealCtx.strokeStyle = '#fff';
    const tracks = buddyActive ? [{ points: ownVisitedLocations || [] }, ...peerTrails.map(peer => ({ points: peer.points || [] }))] : [{ points: visitedLocations || [] }];
    tracks.forEach(track => renderContinuousTrail(revealCtx, track.points, {
      map, revealRadiusMeters: 28, isVisible, isWalkingWater, strokeStyle: '#fff', fillStyle: '#fff'
    }));
    const walkIds = new Set((Array.isArray(mainClearedSpots) ? mainClearedSpots : []).filter(id => typeof id === 'string' && mainSpots.some(spot => spot.id === id)));
    mainSpots.filter(spot => walkIds.has(spot.id) && isVisible(spot.lngLat) && !isWalkingWater(spot.lngLat)).forEach(spot => {
      const point = map.project(spot.lngLat), radius = getPixelRadiusFromMeters(map, 80);
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y) || !(radius > 0)) return;
      stampWatercolorBlob(revealCtx, point.x, point.y, radius, spot.lngLat, 80);
    });
    const cruiseRevealCanvas = ensureSizedCanvas(cruiseMaskRef, pixelWidth, pixelHeight);
    const cruiseRevealCtx = cruiseRevealCanvas.getContext('2d');
    if (isCruising && cruiseRevealCtx) {
      cruiseRevealCtx.setTransform(1, 0, 0, 1, 0, 0);
      cruiseRevealCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      cruiseRevealCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cruiseRevealCtx.fillStyle = '#fff';
      cruiseRevealCtx.strokeStyle = '#fff';
      renderContinuousTrail(cruiseRevealCtx, cruisedLocations || [], {
        // Keep the along-route buffer compact; the rendered water polygon mask
        // still fills the river width and trims the reveal to the shoreline.
        map, revealRadiusMeters: CRUISE_REVEAL_RADIUS_M, isVisible, warpGapMeters: 500, strokeStyle: '#fff', fillStyle: '#fff'
      });
      activeSpotData.filter(spot => clearedIds.has(spot.id) && isVisible(spot.lngLat)).forEach(spot => {
        const point = map.project(spot.lngLat), radius = getPixelRadiusFromMeters(map, 80);
        if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y) || !(radius > 0)) return;
        stampWatercolorBlob(cruiseRevealCtx, point.x, point.y, radius, spot.lngLat, 80);
      });
    }
    const waterMask = ensureSizedCanvas(glowEdgeRef, pixelWidth, pixelHeight);
    const waterCtx = waterMask.getContext('2d');
    if (waterCtx) {
      waterCtx.setTransform(1, 0, 0, 1, 0, 0);
      waterCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      waterCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      waterCtx.fillStyle = '#fff';
      drawWaterPolygons(waterCtx, map, featureCacheRef.current.water);
      if (isCruising && cruiseRevealCtx) {
        cruiseRevealCtx.setTransform(1, 0, 0, 1, 0, 0);
        cruiseRevealCtx.globalCompositeOperation = 'destination-in';
        cruiseRevealCtx.drawImage(waterMask, 0, 0);
        cruiseRevealCtx.globalCompositeOperation = 'source-over';
        const causticsLayer = causticsLayerRef.current;
        if (causticsLayer) {
          const maskUrl = cruiseRevealCanvas.toDataURL('image/png');
          causticsLayer.style.opacity = '0.19';
          causticsLayer.style.webkitMaskImage = `url("${maskUrl}")`;
          causticsLayer.style.maskImage = `url("${maskUrl}")`;
          causticsLayer.style.webkitMaskSize = `${width}px ${height}px`;
          causticsLayer.style.maskSize = `${width}px ${height}px`;
          causticsLayer.style.webkitMaskRepeat = 'no-repeat';
          causticsLayer.style.maskRepeat = 'no-repeat';
        }
        revealCtx.setTransform(1, 0, 0, 1, 0, 0);
        revealCtx.drawImage(cruiseRevealCanvas, 0, 0);
        revealCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else {
        if (causticsLayerRef.current) causticsLayerRef.current.style.opacity = '0';
        revealCtx.setTransform(1, 0, 0, 1, 0, 0);
        revealCtx.globalCompositeOperation = 'destination-out';
        revealCtx.drawImage(waterMask, 0, 0);
        revealCtx.globalCompositeOperation = 'source-over';
        revealCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }


    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.fillStyle = 'rgba(252, 250, 245, 0.98)';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPencilLinework(ctx, map, featureCacheRef.current.lines.map(item => ({ geometry: item.geometry, layer: { id: item.layerId } })));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(revealCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (isCruising) {
      const washCanvas = ensureSizedCanvas(glowBlurRef, pixelWidth, pixelHeight);
      const washCtx = washCanvas.getContext('2d');
      if (washCtx) {
        washCtx.setTransform(1, 0, 0, 1, 0, 0);
        washCtx.clearRect(0, 0, pixelWidth, pixelHeight);
        washCtx.fillStyle = 'rgba(156, 220, 248, 0.65)';
        washCtx.fillRect(0, 0, pixelWidth, pixelHeight);
        washCtx.globalCompositeOperation = 'destination-in';
        washCtx.drawImage(cruiseRevealCanvas, 0, 0);
        washCtx.globalCompositeOperation = 'source-over';
        ctx.drawImage(washCanvas, 0, 0);
      }
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (buddyActive) {
      const members = [
        { uid: '__self__', points: ownVisitedLocations || [], clearedSpotIds: [...clearedIds] },
        ...peerTrails.slice(0, 2).map(peer => ({ uid: peer.uid, points: peer.points || [], clearedSpotIds: [...isOfficialCleared(peer.clearedSpotIds)] }))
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
          const pixel = map.project(spot.lngLat), radiusPx = getPixelRadiusFromMeters(map, 80);
          if (!pixel || !Number.isFinite(pixel.x) || !Number.isFinite(pixel.y) || !Number.isFinite(radiusPx) || radiusPx <= 0) return;
          maskCtx.beginPath(); maskCtx.arc(pixel.x, pixel.y, radiusPx, 0, Math.PI * 2); maskCtx.fill();
        });
      };
      const trailLayerCanvas = getBuddyCanvas(0), trailCtx = trailLayerCanvas.getContext('2d');
      if (trailCtx) {
        resetMaskCanvas(trailCtx);
        const masks = members.map((member, index) => {
          const mask = getBuddyCanvas(index + 1), maskCtx = mask.getContext('2d');
          if (!maskCtx) return mask;
          resetMaskCanvas(maskCtx);
          maskCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderContinuousTrail(maskCtx, member.points, { map, revealRadiusMeters: 28, isVisible, isWalkingWater, strokeStyle: '#fff', fillStyle: '#fff' });
          renderMemberClearedSpots(maskCtx, member.clearedSpotIds);
          maskCtx.setTransform(1, 0, 0, 1, 0, 0);
          maskCtx.globalCompositeOperation = 'destination-out'; maskCtx.drawImage(waterMask, 0, 0);
          maskCtx.globalCompositeOperation = 'source-over';
          return mask;
        });

        // Classify each pixel by its exact membership bitmask before applying a single wash.
        let classIndex = masks.length + 1;
        for (let state = 1; state < (1 << masks.length); state++) {
          const included = masks.map((_, index) => index).filter(index => state & (1 << index));
          const count = included.length;
          const classMask = getBuddyCanvas(classIndex++), classCtx = classMask.getContext('2d');
          if (!classCtx) continue;
          resetMaskCanvas(classCtx); classCtx.drawImage(masks[included[0]], 0, 0);
          for (const index of included.slice(1)) { classCtx.globalCompositeOperation = 'source-in'; classCtx.drawImage(masks[index], 0, 0); }
          for (let index = 0; index < masks.length; index++) if (!(state & (1 << index))) { classCtx.globalCompositeOperation = 'destination-out'; classCtx.drawImage(masks[index], 0, 0); }
          classCtx.globalCompositeOperation = 'source-over';
          const wash = getBuddyCanvas(classIndex++), washCtx = wash.getContext('2d');
          if (!washCtx) continue;
          resetMaskCanvas(washCtx);
          washCtx.fillStyle = count === 1 ? BUDDY_STATE_COLORS[1][included[0]] : BUDDY_STATE_COLORS[count];
          washCtx.fillRect(0, 0, pixelWidth, pixelHeight);
          washCtx.globalCompositeOperation = 'destination-in'; washCtx.drawImage(classMask, 0, 0);
          trailCtx.drawImage(wash, 0, 0);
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
      if (!initialDrawReportedRef.current) {
        initialDrawReportedRef.current = true;
        onInitialDraw?.();
      }
    }
  }, [clearedSpots, mainClearedSpots, visitedLocations, ownVisitedLocations, peerTrails, cruisedLocations, mainSpots, cruiseSpots, userLocation, fogRadiiRef, buddyActive, isCruising, mapRef, fogOverlayRef, onInitialDraw]);

  useEffect(() => {
    let attachFrame = null;
    let cancelled = false;
    let attachedMap = null;
    const gestureStartEvents = ['movestart', 'zoomstart', 'rotatestart', 'pitchstart'];
    const gestureEvents = ['move', 'zoom', 'rotate', 'pitch'];
    const forcedEvents = ['resize'];
    const gestureEndEvents = ['moveend', 'zoomend', 'pitchend', 'rotateend'];
    const onGestureStart = () => { isInteractingRef.current = true; };
    const onReady = () => scheduleMapDrawForced();
    const onIdle = () => {
      isInteractingRef.current = false;
      needsQueryRef.current = true;
      scheduleDraw(true);
    };
    const onSourceData = event => {
      if (event?.isSourceLoaded) {
        needsQueryRef.current = true;
        scheduleDraw(true);
      }
    };
    const attachToMap = () => {
      if (cancelled) return;
      if (!mapRef.current) {
        attachFrame = requestAnimationFrame(attachToMap);
        return;
      }
    const map = mapRef.current;
    attachedMap = map;

    drawRef.current = renderFog;
    gestureStartEvents.forEach(event => map.on(event, onGestureStart));
    gestureEvents.forEach(event => map.on(event, scheduleDraw));
    forcedEvents.forEach(event => map.on(event, scheduleMapDrawForced));
    gestureEndEvents.forEach(event => map.on(event, finishCameraGesture));
    map.on('load', onReady);
    map.on('idle', onIdle);
    map.on('sourcedata', onSourceData);
    scheduleDraw(true);
    if (map.loaded?.()) scheduleMapDrawForced();

    };
    attachToMap();

    return () => {
      cancelled = true;
      if (attachFrame !== null) cancelAnimationFrame(attachFrame);
      const map = attachedMap;
      if (!map) return;
      gestureEvents.forEach(event => map.off(event, scheduleDraw));
      forcedEvents.forEach(event => map.off(event, scheduleMapDrawForced));
    gestureEndEvents.forEach(event => map.off(event, finishCameraGesture));
      gestureStartEvents.forEach(event => map.off(event, onGestureStart));
      map.off('load', onReady);
      map.off('idle', onIdle);
      map.off('sourcedata', onSourceData);
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      drawRef.current = null;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [renderFog, scheduleDraw, scheduleMapDrawForced, mapRef, finishCameraGesture]);

  useEffect(() => {
    if (isActive) scheduleDraw(true);
  }, [isActive, scheduleDraw]);

  // Trail/profile changes must redraw even when the map camera has not moved.
  useEffect(() => {
    scheduleDraw(true);
  }, [clearedSpots, mainClearedSpots, visitedLocations, ownVisitedLocations, peerTrails, cruisedLocations, mainSpots, cruiseSpots, buddyActive, isCruising, fogRadiiRef, scheduleDraw]);

  return { updateFogPosition };
}


