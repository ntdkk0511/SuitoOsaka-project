import { useState, useEffect, useRef } from 'react';
import { calculateDistance } from '../utils/geo';

const MAX_WALKING_SPEED_MPS = 4; // 約14.4km/hを超える移動は歩行として扱わない

export function useStepCounter(userLocation, isCruising = false, positionInfo = null) {
  const [steps, setSteps] = useState(() => {
    const savedDate = localStorage.getItem('tw_step_date');
    const today = new Date().toDateString();
    if (savedDate !== today) {
      localStorage.setItem('tw_step_date', today);
      localStorage.setItem('tw_today_steps', '0');
      return 0;
    }
    return parseInt(localStorage.getItem('tw_today_steps') || '0', 10);
  });
  const lastLocationRef = useRef(null);
  const previousCruisingRef = useRef(isCruising);

  useEffect(() => { localStorage.setItem('tw_today_steps', String(steps)); }, [steps]);

  useEffect(() => {
    if (!userLocation) return;
    const timestamp = Number.isFinite(positionInfo?.timestamp) ? positionInfo.timestamp : Date.now();
    const previous = lastLocationRef.current;
    if (previousCruisingRef.current !== isCruising) {
      previousCruisingRef.current = isCruising;
      lastLocationRef.current = { location: userLocation, timestamp };
      return;
    }
    if (isCruising) {
      // Keep the baseline fresh while cruising so the trip is not counted after disembarking.
      lastLocationRef.current = { location: userLocation, timestamp };
      return;
    }
    if (previous) {
      const elapsedSeconds = (timestamp - previous.timestamp) / 1000;
      const distance = calculateDistance(previous.location[1], previous.location[0], userLocation[1], userLocation[0]);
      const derivedSpeed = elapsedSeconds > 0 ? distance / elapsedSeconds : Infinity;
      const reportedSpeed = Number.isFinite(positionInfo?.speed) ? positionInfo.speed : null;
      const isTooFast = (reportedSpeed !== null && reportedSpeed > MAX_WALKING_SPEED_MPS) || derivedSpeed > MAX_WALKING_SPEED_MPS;
      // Ignore GPS jitter below 3m, implausible jumps, and motorized-speed movement.
      if (!isTooFast && distance >= 3 && distance < 100) {
        setSteps(value => Math.min(value + Math.floor(distance / 0.7), 10000));
      }
      // Rebase even after rejected movement so a vehicle trip cannot be counted later.
      lastLocationRef.current = { location: userLocation, timestamp };
    } else {
      lastLocationRef.current = { location: userLocation, timestamp };
    }
  }, [userLocation, isCruising, positionInfo]);

  return { steps, setSteps };
}
