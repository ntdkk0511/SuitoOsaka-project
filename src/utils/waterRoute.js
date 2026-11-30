// src/utils/waterRoute.js

// 大川〜中之島周辺の川エリア（ポリゴン近似座標）
export const WATER_ZONE_POLYGON = [
  [135.5000, 34.6950],
  [135.5300, 34.6980],
  [135.5350, 34.6900],
  [135.5050, 34.6880]
];

/**
 * 2点間の距離(メートル)を計算 (Haversine Formula)
 */
export function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // 地球の半径 (m)
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * 2地点間の移動速度 (km/h) を計算
 */
export function calculateSpeedKmH(prevPos, currentPos, timeIntervalSec) {
  if (!prevPos || !currentPos || timeIntervalSec <= 0) return 0;
  const distMeters = getDistanceMeters(
    prevPos[1], prevPos[0],
    currentPos[1], currentPos[0]
  );
  const speedMPS = distMeters / timeIntervalSec; // m/s
  return speedMPS * 3.6; // km/h に変換
}

/**
 * 水上バスの速度域か判定 (時速 6km/h 〜 30km/h)
 */
export function isValidWaterBusSpeed(speedKmH) {
  return speedKmH >= 6 && speedKmH <= 30;
}

// Approximate river centerlines keep walking fog on Osaka waterways.
export const OSAKA_RIVER_LINES = [
 [[135.500,34.695],[135.504,34.6945],[135.508,34.694],[135.512,34.6935],[135.516,34.693],[135.520,34.692],[135.5245,34.6915]],
 [[135.500,34.695],[135.501,34.697],[135.504,34.699],[135.508,34.700],[135.512,34.701]],
 [[135.500,34.695],[135.498,34.692],[135.496,34.689],[135.494,34.686]],
 [[135.503,34.692],[135.501,34.689],[135.500,34.686],[135.499,34.683]]
];
export function isNearOsakaRiver(point, toleranceMeters=42) {
 if(!Array.isArray(point)) return false; const [lng,lat]=point;
 for(const line of OSAKA_RIVER_LINES) for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],m=(lat+a[1]+b[1])/3,sx=111320*Math.cos(m*Math.PI/180),sy=111320,px=lng*sx,py=lat*sy,ax=a[0]*sx,ay=a[1]*sy,bx=b[0]*sx,by=b[1]*sy,t=Math.max(0,Math.min(1,((px-ax)*(bx-ax)+(py-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2||1)));if(Math.hypot(px-ax-t*(bx-ax),py-ay-t*(by-ay))<=toleranceMeters)return true;}return false;
}
