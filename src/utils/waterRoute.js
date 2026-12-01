// Aqua Liner route and river-area geometry used by the fog overlay.
// Coordinates are [longitude, latitude] in WGS84.
export const AQUA_LINER_ROUTE_A = [
  [135.5315, 34.6913], // Osaka Castle Port
  [135.5290, 34.6918],
  [135.5270, 34.6921],
  [135.5255, 34.6922], // Neyagawa Bridge
  [135.5230, 34.6919],
  [135.5205, 34.6915],
  [135.5180, 34.6918], // Okawa confluence, east of Temmabashi
  [135.5152, 34.6914], // Beneath Temmabashi
];

export const AQUA_LINER_ROUTE_B = [
  [135.5152, 34.6914], // Temmabashi
  [135.5112, 34.6915], // Tenjinbashi
  [135.5067, 34.6914], // Naniwabashi
  [135.5015, 34.6913], // Yodoyabashi Port
];

export const AQUA_LINER_ROUTE_C = [
  [135.5180, 34.6918], // Okawa confluence, east of Temmabashi
  [135.5215, 34.6946], // Kawasaki Bridge
  [135.5234, 34.6975], // Sakuranomiya Bridge (Route 1)
  [135.5240, 34.7005], // OAP Port turnaround
];

export const AQUA_LINER_ROUTE = [...AQUA_LINER_ROUTE_A, ...AQUA_LINER_ROUTE_B.slice(1)];

// Reference points used when the corresponding Mapbox water feature is not rendered.
export const WATER_ROUTE_FALLBACK_POINTS = [
  [135.5228, 34.6980], // Okawa northbound
  [135.5071, 34.6922], // Naniwabashi
  [135.5045, 34.6924], // Tosa-bori River center
];

// River centerlines and half-widths; bridge walking zones are excluded below.
export const OSAKA_RIVER_LINES = [
  { coordinates: AQUA_LINER_ROUTE_A, halfWidthMeters: 42 },
  { coordinates: AQUA_LINER_ROUTE_B, halfWidthMeters: 36 },
  { coordinates: AQUA_LINER_ROUTE_C, halfWidthMeters: 52 },
  { coordinates: [[135.500,34.695],[135.498,34.692],[135.496,34.689],[135.494,34.686]], halfWidthMeters: 35 },
  { coordinates: [[135.503,34.692],[135.501,34.689],[135.500,34.686],[135.499,34.683]], halfWidthMeters: 35 },
];

const EARTH_RADIUS_METERS = 6371000;

export function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const toRad = degrees => degrees * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointToSegmentMeters(point, start, end) {
  const [lng, lat] = point;
  const meanLat = (lat + start[1] + end[1]) / 3 * Math.PI / 180;
  const metersPerLng = 111320 * Math.cos(meanLat);
  const px = lng * metersPerLng;
  const py = lat * 111320;
  const ax = start[0] * metersPerLng;
  const ay = start[1] * 111320;
  const bx = end[0] * metersPerLng;
  const by = end[1] * 111320;
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distanceToOsakaRiverMeters(point) {
  if (!Array.isArray(point) || point.length < 2 || !point.every(Number.isFinite)) return Infinity;
  let minimum = Infinity;
  for (const { coordinates } of OSAKA_RIVER_LINES) {
    for (let i = 1; i < coordinates.length; i += 1) {
      minimum = Math.min(minimum, pointToSegmentMeters(point, coordinates[i - 1], coordinates[i]));
    }
  }
  return minimum;
}

const BRIDGE_CENTERS = [
  [135.5012, 34.6913], // Yodoyabashi
  [135.5067, 34.6914], // Naniwabashi
  [135.5112, 34.6915], // Tenjinbashi
  [135.5152, 34.6914], // Temmabashi
  [135.5215, 34.6946], // Kawasaki Bridge
  [135.5234, 34.6975], // Sakuranomiya Bridge
];

export function isNearBridge(point, toleranceMeters = 18) {
  return Array.isArray(point) && BRIDGE_CENTERS.some(([lng, lat]) =>
    getDistanceMeters(point[1], point[0], lat, lng) <= toleranceMeters);
}

export function isNearOsakaRiver(point, toleranceMeters = 0) {
  if (isNearBridge(point)) return false;
  if (!Array.isArray(point) || point.length < 2 || !point.every(Number.isFinite)) return false;
  return OSAKA_RIVER_LINES.some(({ coordinates, halfWidthMeters }) => {
    let distance = Infinity;
    for (let i = 1; i < coordinates.length; i += 1) {
      distance = Math.min(distance, pointToSegmentMeters(point, coordinates[i - 1], coordinates[i]));
    }
    return distance <= halfWidthMeters + toleranceMeters;
  });
}

// Classify the rendered Mapbox features at a coordinate. Rendered feature order
// is top-to-bottom, so a road/bridge drawn above water makes the point walkable.
export function classifyRenderedWater(map, lngLat) {
  if (!map || !Array.isArray(lngLat) || !map.isStyleLoaded?.()) return 'unknown';
  try {
    const point = map.project(lngLat);
    const features = map.queryRenderedFeatures(point);
    let water = false;
    for (const feature of features) {
      const id = String(feature.layer?.id || '').toLowerCase();
      if (id.includes('bridge') || id.includes('road')) return 'walkable';
      if (id.includes('water')) water = true;
    }
    return water ? 'water' : 'land';
  } catch {
    return 'unknown';
  }
}

export function calculateSpeedKmH(prevPos, currentPos, timeIntervalSec) {
  if (!prevPos || !currentPos || timeIntervalSec <= 0) return 0;
  return getDistanceMeters(prevPos[1], prevPos[0], currentPos[1], currentPos[0]) / timeIntervalSec * 3.6;
}

export function isValidWaterBusSpeed(speedKmH) {
  return speedKmH >= 6 && speedKmH <= 30;
}
