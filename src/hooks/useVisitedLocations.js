import { useState, useEffect } from 'react';
import { isWithinRadius } from '../utils/geo';
import { normalizeLocations } from '../utils/buddyData';
import { isNearOsakaRiver } from '../utils/waterRoute';

/**
 * GPS現在地を監視し、移動に応じて徒歩/水上バスの軌跡を記録・保存するフック
 */
export function useVisitedLocations(userLocation, isCruising, mapRef) {
  // 🚶 徒歩の軌跡
  const [visitedLocations, setVisitedLocations] = useState(() => {
    const localTrail = normalizeLocations(JSON.parse(localStorage.getItem('tw_visited_locations') || '[]')).map(point => [point.lng, point.lat]);
    const cloudTrail = normalizeLocations(JSON.parse(localStorage.getItem('tw_cloud_visited_locations') || '[]')).map(point => [point.lng, point.lat]);
    return [...new Map([...cloudTrail, ...localTrail].map(point => [`${point[0]}:${point[1]}`, point])).values()];
  });

  // 🚢 水上バスの軌跡 (新たに追加)
  const [cruisedLocations, setCruisedLocations] = useState(() => {
    const stored = JSON.parse(localStorage.getItem('tw_cruised_locations') || '[]');
    return (Array.isArray(stored) ? stored : []).map(point => {
      if (Array.isArray(point)) return { lng: Number(point[0]), lat: Number(point[1]), radius: 90 };
      return { ...point, radius: Number(point?.radius) || 90 };
    }).filter(point => Number.isFinite(point.lng) && Number.isFinite(point.lat));
  });

  // LocalStorageに自動保存
  useEffect(() => {
    localStorage.setItem('tw_visited_locations', JSON.stringify(visitedLocations));
  }, [visitedLocations]);

  useEffect(() => {
    localStorage.setItem('tw_cruised_locations', JSON.stringify(cruisedLocations));
  }, [cruisedLocations]);

  // 移動するごとに軌跡を追加
  useEffect(() => {
    if (!userLocation) return;

    if (isCruising) {
      // ✨ 水上バス乗船中: cruisedLocations に記録 (20m移動ごと)
      setCruisedLocations(prev => {
        const cruisePoint = { lng: userLocation[0], lat: userLocation[1], radius: 90 };
        if (prev.length === 0) return [cruisePoint];
        const lastLoc = prev[prev.length - 1];
        const lastCoordinate = Array.isArray(lastLoc) ? lastLoc : [lastLoc.lng, lastLoc.lat];
        const { isNear } = isWithinRadius(userLocation, lastCoordinate, 20);
        if (!isNear) {
          return [...prev, cruisePoint];
        }
        return prev;
      });
    } else {
      // 🚶 徒歩中: visitedLocations に記録 (10m移動ごと)
      const map = mapRef?.current;
      if (map?.isStyleLoaded?.()) {
        const point = map.project(userLocation);
        const features = map.queryRenderedFeatures(point);
        for (const feature of features) {
          const id = String(feature.layer?.id || '').toLowerCase();
          if (id.includes('bridge') || id.includes('road')) break;
          if (id.includes('water')) return;
        }
      } else if (isNearOsakaRiver(userLocation)) return;
      setVisitedLocations(prev => {
        if (prev.length === 0) return [userLocation];
        const lastLoc = prev[prev.length - 1];
        const { isNear } = isWithinRadius(userLocation, lastLoc, 10);
        if (!isNear) {
          return [...prev, userLocation];
        }
        return prev;
      });
    }
  }, [userLocation, isCruising, mapRef]);

  return { visitedLocations, setVisitedLocations, cruisedLocations };
}
