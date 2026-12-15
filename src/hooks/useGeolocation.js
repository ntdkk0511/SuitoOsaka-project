import { useState, useEffect } from 'react';

const getGeolocationErrorMessage = error => {
  if (error?.code === 1) return '位置情報の利用が許可されていません。ブラウザーの設定で位置情報を許可してください。';
  if (error?.code === 2) return '現在地を取得できませんでした。周囲の電波状況を確認して再度お試しください。';
  if (error?.code === 3) return '現在地の取得に時間がかかっています。もう一度お試しください。';
  return '位置情報を取得できませんでした。';
};

export const useGeolocation = () => {
  const [location, setLocation] = useState(null);
  const [positionInfo, setPositionInfo] = useState(null);
  const [error, setError] = useState(null);
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    if (!navigator.geolocation) {
      setError('お使いのブラウザは位置情報をサポートしていません。');
      setResolved(true);
      return;
    }

    let cancelled = false;
    let watchId = null;
    let watchStarted = false;

    const handlePosition = (position) => {
      if (cancelled) return;
      setLocation([position.coords.longitude, position.coords.latitude]);
      setPositionInfo({
        timestamp: Number.isFinite(position.timestamp) ? position.timestamp : Date.now(),
        speed: Number.isFinite(position.coords.speed) && position.coords.speed >= 0
          ? position.coords.speed
          : null,
      });
      setError(null);
      setResolved(true);
    };

    const handleError = (err) => {
      if (cancelled) return;
      setError(getGeolocationErrorMessage(err));
      setResolved(true);
    };

    // 初回の概算位置を反映したあと、裏側で高精度な現在地追従へ切り替える。
    const startWatch = () => {
      if (cancelled || watchStarted) return;
      watchStarted = true;
      try {
        watchId = navigator.geolocation.watchPosition(
          handlePosition,
          (err) => {
            if (!cancelled) setError(getGeolocationErrorMessage(err));
          },
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 15000
          }
        );
      } catch (err) {
        if (!cancelled) setError(getGeolocationErrorMessage(err));
      }
    };

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          handlePosition(position);
          startWatch();
        },
        (err) => {
          handleError(err);
          startWatch();
        },
        {
          enableHighAccuracy: false,
          maximumAge: 60000,
          timeout: 5000
        }
      );
    } catch (err) {
      handleError(err);
      startWatch();
    }

    return () => {
      cancelled = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, []);

  return { location, positionInfo, error, resolved, setLocation };
};
