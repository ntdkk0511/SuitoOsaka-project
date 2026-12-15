import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const scannerError = error => {
  if (!window.isSecureContext) return 'QRスキャンにはHTTPS接続が必要です（localhostを除く）。';
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'カメラへのアクセスが許可されていません。ブラウザーのサイト設定でカメラを許可してください。';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'カメラが見つかりません。カメラのある端末でお試しください。';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'カメラをほかのアプリが使用中の可能性があります。使用中のアプリを閉じて再度お試しください。';
  return 'QRカメラを起動できませんでした。カメラの許可とHTTPS接続を確認してください。';
};

export default function WaterBusQRModal({ isOpen, onClose, onStartCruise }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [isBoardingComplete, setIsBoardingComplete] = useState(false);
  const [boatImageFailed, setBoatImageFailed] = useState(false);
  const scanner = useRef(null);
  const didStartCruise = useRef(false);
  const scanAccepted = useRef(false);
  const onCloseRef = useRef(onClose);
  const onStartCruiseRef = useRef(onStartCruise);
  onCloseRef.current = onClose;
  onStartCruiseRef.current = onStartCruise;

  const completeBoarding = () => {
    if (didStartCruise.current) return;
    didStartCruise.current = true;
    setError('');
    setActive(false);
    setIsBoardingComplete(true);
    onStartCruiseRef.current?.();
  };

  useEffect(() => {
    if (!isOpen) {
      didStartCruise.current = false;
      scanAccepted.current = false;
      setActive(false);
      setIsBoardingComplete(false);
      setBoatImageFailed(false);
      setError('');
      return undefined;
    }
    if (!active || isBoardingComplete) return undefined;

    let alive = true;
    const qr = new Html5Qrcode('qr-reader');
    scanner.current = qr;
    qr.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, value => {
      if (!alive || scanAccepted.current) return;
      const valid = value.includes('SUITO_CRUISE_START') || (() => { try { return new URL(value).searchParams.get('mode') === 'cruise'; } catch { return false; } })();
      if (!valid) {
        setError('読み取ったQRコードは水上バス乗船用ではありません。乗船券のQRコードをお使いください。');
        return;
      }
      scanAccepted.current = true;
      qr.stop().catch(() => {}).finally(() => {
        if (!alive) return;
        try { qr.clear(); } catch { /* Scanner may already be cleared by teardown. */ }
        completeBoarding();
      });
    }, () => {}).catch(e => {
      if (alive) {
        setError(scannerError(e));
        setActive(false);
      }
    });
    return () => {
      alive = false;
      if (qr.isScanning) qr.stop().catch(() => {}).finally(() => { try { qr.clear(); } catch { /* Already cleared. */ } });
    };
  }, [isOpen, active, isBoardingComplete]);

  useEffect(() => {
    if (!isOpen || !isBoardingComplete) return undefined;
    const timer = window.setTimeout(() => onCloseRef.current?.(), 3400);
    return () => window.clearTimeout(timer);
  }, [isOpen, isBoardingComplete]);

  if (!isOpen) return null;

  const begin = () => {
    setError('');
    scanAccepted.current = false;
    setActive(true);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={t('水上バスチェックイン')} className="waterbus-checkin-overlay">
      <section className={`waterbus-checkin-card${isBoardingComplete ? ' boarding-complete' : ''}`}>
        <svg className="waterbus-waves waterbus-wave-back" viewBox="0 0 2400 260" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 96 C150 82 250 112 400 96 S650 82 800 96 1050 112 1200 94 V260 H0Z" />
          <path d="M0 96 C150 82 250 112 400 96 S650 82 800 96 1050 112 1200 94 V260 H0Z" transform="translate(1200 0)" />
        </svg>
        <svg className="waterbus-waves waterbus-wave-front" viewBox="0 0 2400 260" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 116 C130 106 250 128 390 116 S650 103 790 116 1040 130 1200 114 V260 H0Z" />
          <path d="M0 116 C130 106 250 128 390 116 S650 103 790 116 1040 130 1200 114 V260 H0Z" transform="translate(1200 0)" />
        </svg>

        {!isBoardingComplete && <button className="waterbus-checkin-close" type="button" onClick={() => onCloseRef.current?.()} aria-label={t('閉じる')}>×</button>}
        <div className={`waterbus-boarding-ui${isBoardingComplete ? ' boarding-ui-exit' : ''}`} aria-hidden={isBoardingComplete}>
          <header className="waterbus-checkin-heading">
            <span>{t('大阪水上バス')}</span>
            <h2>AQUALINER</h2>
          </header>
          <div className={`waterbus-finder${active ? ' finder-active' : ''}`}>
            <div className="waterbus-finder-corners" aria-hidden="true"><i /><i /><i /><i /></div>
            {active ? <div id="qr-reader" className="waterbus-camera-view" /> : <div className="waterbus-finder-placeholder"><svg className="waterbus-qr-glyph" viewBox="0 0 64 64" aria-hidden="true"><path d="M5 5h20v20H5zM10 10v10h10V10zM39 5h20v20H39zM44 10v10h10V10zM5 39h20v20H5zM10 44v10h10V44zM33 5h4v8h-4zM29 17h8v4h-8zM33 25h4v8h-4zM29 33h8v4h-8zM41 33h6v6h-6zM51 31h8v4h-8zM29 41h4v8h-4zM37 43h8v4h-8zM49 41h4v8h-4zM33 53h8v4h-8zM45 51h4v8h-4zM53 53h6v6h-6z" fill="currentColor" fillRule="evenodd" /></svg><span>{t('乗船券のQRコードを読み込む')}</span></div>}
            {active && <div className="waterbus-scan-line" aria-hidden="true" />}
          </div>
          {error && <p className="waterbus-checkin-error" role="alert">{t(error)}</p>}
          <div className="waterbus-checkin-actions">
            {active ? (
              <button type="button" className="waterbus-primary-button" onClick={() => setActive(false)}>{t('カメラを閉じる')}</button>
            ) : (
              <button type="button" className="waterbus-primary-button" onClick={begin}>{t('カメラでQRスキャンを開始')}</button>
            )}
            <button type="button" className="waterbus-test-button" onClick={completeBoarding}>{t('【テスト用】ワンタップで乗船')}</button>
          </div>
        </div>

        {isBoardingComplete && (
          <div className="waterbus-arrival-scene" aria-live="polite">
            <h2 className="waterbus-complete-title">{t('乗船完了！')}</h2>
            <p>{t('水都大阪の水辺へ出発します')}</p>
            <div className="waterbus-sail-lane">
              {!boatImageFailed ? (
                <img className="waterbus-boat" src="/images/aqualiner.png" alt={`${t('水上バス')} AQUALINER`} onError={() => setBoatImageFailed(true)} />
              ) : (
                <svg className="waterbus-boat waterbus-boat-fallback" viewBox="0 0 240 100" role="img" aria-label={`${t('水上バス')} AQUALINER`}>
                  <path d="M24 58h194l-18 25H48z" fill="#164b78" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
                  <path d="M45 55 61 28q4-7 14-7h91q10 0 17 8l18 26z" fill="#f7fdff" stroke="#d7f5ff" strokeWidth="4" strokeLinejoin="round" />
                  <path d="m71 29-12 22h35V29zm31 0v22h30V29zm37 0v22h35l-15-19q-2-3-8-3z" fill="#4ba9d5" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
                  <rect x="104" y="14" width="42" height="7" rx="2" fill="#087db7" />
                  <path d="M15 89q25-9 49 0t49 0 49 0 49 0 30 0" fill="none" stroke="#fff" strokeOpacity=".82" strokeWidth="4" strokeLinecap="round" />
                </svg>
              )}
            </div>
          </div>
        )}
      </section>
      <style>{waterBusModalStyles}</style>
    </div>
  );
}

const waterBusModalStyles = `
.waterbus-checkin-overlay{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:12px;background:rgba(5,34,58,.48);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}
.waterbus-checkin-card{position:relative;isolation:isolate;width:min(420px,100%);min-height:min(570px,calc(100dvh - 32px));max-height:calc(100dvh - 24px);box-sizing:border-box;overflow:hidden;padding:32px 24px 22px;border:1px solid rgba(255,255,255,.88);border-radius:24px;background-color:#FCFAF5;background-image:radial-gradient(circle at 18% 20%,rgba(126,204,226,.08),transparent 42%),url('/images/paper-texture.jpg');background-size:auto,420px auto;background-repeat:no-repeat,repeat;box-shadow:0 22px 60px rgba(4,41,67,.3),inset 0 1px 0 rgba(255,255,255,.92);color:#2C3E4C}
.waterbus-boarding-ui{position:relative;z-index:2;transition:opacity .28s ease,transform .28s ease}
.waterbus-boarding-ui.boarding-ui-exit{opacity:0;transform:translateY(-8px) scale(.97);pointer-events:none}
.waterbus-waves{position:absolute;z-index:1;left:0;bottom:0;width:200%;height:48%;pointer-events:none}
.waterbus-wave-back{fill:rgba(126,204,226,.38);filter:drop-shadow(0 -2px 5px rgba(255,255,255,.5));animation:waterbus-wave-back-drift 12s ease-in-out infinite}
.waterbus-wave-front{bottom:-3%;fill:rgba(168,228,245,.22);filter:drop-shadow(0 -2px 4px rgba(255,255,255,.35));animation:waterbus-wave-front-drift 9s ease-in-out infinite}
.waterbus-checkin-card:after{content:'';position:absolute;z-index:0;inset:auto 0 0;height:48%;pointer-events:none;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:inset 0 2px 6px rgba(255,255,255,.75)}
@keyframes waterbus-wave-back-drift{0%{transform:translate(0,0)}50%{transform:translate(-25%,-2px)}100%{transform:translate(-50%,0)}}
@keyframes waterbus-wave-front-drift{0%{transform:translate(-50%,0)}50%{transform:translate(-25%,2px)}100%{transform:translate(0,0)}}
.waterbus-checkin-close{position:absolute;z-index:3;top:16px;right:16px;width:38px;height:38px;border:1px solid rgba(255,255,255,.72);border-radius:50%;background:rgba(255,255,255,.32);color:#075477;font-size:27px;line-height:1;cursor:pointer}
.waterbus-checkin-heading{position:relative;z-index:1;margin:10px 0 20px;text-align:center;color:#2C3E4C;text-shadow:0 1px 0 rgba(255,255,255,.75)}
.waterbus-checkin-heading span{display:block;font-size:15px;font-weight:700;letter-spacing:.18em}
.waterbus-checkin-heading h2{margin:3px 0 0;font-family:Arial,sans-serif;font-size:clamp(27px,8vw,36px);font-weight:900;letter-spacing:.2em;line-height:1.1}
.waterbus-finder{position:relative;z-index:1;display:grid;width:min(276px,100%);aspect-ratio:1/1;margin:0 auto 20px;place-items:center;overflow:hidden;border:1px solid rgba(44,62,76,.18);border-radius:0;background:rgba(255,255,255,.42);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7)}
.waterbus-finder-corners{position:absolute;z-index:2;inset:15px;pointer-events:none}
.waterbus-finder-corners i{position:absolute;width:34px;height:34px;border-color:#2C3E4C;border-style:solid;filter:drop-shadow(0 1px 1px rgba(255,255,255,.7))}
.waterbus-finder-corners i:nth-child(1){top:0;left:0;border-width:2px 0 0 2px}
.waterbus-finder-corners i:nth-child(2){top:0;right:0;border-width:2px 2px 0 0}
.waterbus-finder-corners i:nth-child(3){right:0;bottom:0;border-width:0 2px 2px 0}
.waterbus-finder-corners i:nth-child(4){bottom:0;left:0;border-width:0 0 2px 2px}
.waterbus-finder-placeholder{display:flex;flex-direction:column;align-items:center;gap:10px;color:#2C3E4C;font-size:13px;font-weight:700;text-shadow:0 1px 0 rgba(255,255,255,.8)}
.waterbus-qr-glyph{width:70px;height:70px;opacity:.9}
.waterbus-camera-view,.waterbus-camera-view #qr-reader{position:absolute;inset:0;width:100%;height:100%;border:0!important}
.waterbus-camera-view video{width:100%!important;height:100%!important;object-fit:cover;border-radius:20px}
.waterbus-camera-view #qr-reader__scan_region{min-height:100%!important}
.waterbus-camera-view #qr-reader__dashboard,.waterbus-camera-view #qr-reader__status_span{display:none!important}
.waterbus-scan-line{position:absolute;z-index:3;left:12%;right:12%;top:20%;height:2px;background:linear-gradient(90deg,transparent,#fff 18%,#b8faff 50%,#fff 82%,transparent);box-shadow:0 0 12px 2px rgba(212,255,255,.8);animation:waterbus-scan 2s ease-in-out infinite alternate;pointer-events:none}
@keyframes waterbus-scan{to{top:80%}}
.waterbus-checkin-error{position:relative;z-index:2;margin:-8px 0 12px;padding:10px 12px;border:1px solid rgba(255,255,255,.65);border-radius:12px;background:rgba(255,245,245,.88);color:#9f1239;font-size:13px;line-height:1.5}
.waterbus-checkin-actions{position:relative;z-index:2;display:grid;gap:9px;width:min(320px,100%);margin:0 auto}
.waterbus-primary-button,.waterbus-test-button{min-height:48px;padding:11px 14px;border-radius:14px;font-size:14px;font-weight:800;cursor:pointer;touch-action:manipulation}
.waterbus-primary-button{border:1px solid rgba(255,255,255,.96);background:rgba(255,255,255,.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#1E5B70;box-shadow:0 5px 14px rgba(44,62,76,.16),inset 0 1px 0 #fff}
.waterbus-test-button{min-height:40px;border:1px solid rgba(255,255,255,.85);background:rgba(235,248,252,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#2C3E4C;font-size:12px}
.waterbus-cancel-button{justify-self:center;padding:5px 14px;border:0;background:transparent;color:#fff;font-size:13px;font-weight:700;text-decoration:underline;text-underline-offset:3px;cursor:pointer;text-shadow:0 1px 4px rgba(0,52,80,.36)}
.boarding-complete{display:flex;align-items:flex-start;justify-content:center;padding-top:48px}
.waterbus-arrival-scene{position:absolute;z-index:2;inset:42px 18px auto;text-align:center}
.waterbus-complete-title{margin:5px 0 8px;color:#fff;font-size:clamp(30px,9vw,42px);font-weight:900;letter-spacing:.08em;text-shadow:0 3px 9px rgba(0,75,115,.35);animation:waterbus-title-pop .55s cubic-bezier(.2,1.5,.45,1) both}
.waterbus-arrival-scene>p{margin:0;color:#fff;font-size:14px;font-weight:700;text-shadow:0 2px 5px rgba(0,73,112,.35)}
@keyframes waterbus-title-pop{from{opacity:0;transform:scale(.72) translateY(8px)}to{opacity:1;transform:scale(1) translateY(0)}}
.waterbus-sail-lane{position:absolute;top:clamp(170px,38vh,245px);left:-24px;width:calc(100% + 48px);height:145px;pointer-events:none}
.waterbus-boat{position:absolute;left:0;top:10px;width:min(420px,118vw);height:auto;max-height:136px;object-fit:contain;filter:drop-shadow(0 9px 8px rgba(0,54,91,.26));animation:waterbus-sail 3.4s ease-in-out forwards,waterbus-pitch 1.4s ease-in-out infinite alternate}
.waterbus-boat-fallback{width:min(300px,100%);left:50%;transform:translateX(-50%);animation:waterbus-sail-fallback 3.4s ease-in-out forwards,waterbus-pitch 1.4s ease-in-out infinite alternate}
@keyframes waterbus-sail{0%{left:-115%;transform:translateY(0) rotate(-1deg)}45%{transform:translateY(-2px) rotate(1deg)}100%{left:115%;transform:translateY(0) rotate(0)}}
@keyframes waterbus-pitch{from{margin-top:0}to{margin-top:2px}}
@keyframes waterbus-sail-fallback{0%{left:-90%;transform:translateX(0) translateY(0) rotate(-1deg)}45%{transform:translateX(0) translateY(-2px) rotate(1deg)}100%{left:115%;transform:translateX(0) translateY(0) rotate(0)}}
@media(max-width:420px){.waterbus-checkin-card{min-height:min(540px,calc(100dvh - 24px));padding:27px 18px 17px}.waterbus-checkin-heading{margin:12px 0 15px}.waterbus-finder{width:min(250px,100%);margin-bottom:16px}.waterbus-sail-lane{top:clamp(165px,36vh,218px)}.waterbus-boat{max-height:118px}}
@media(prefers-reduced-motion:reduce){.waterbus-wave-back,.waterbus-wave-front,.waterbus-scan-line{animation-duration:20s}.waterbus-boat{animation-duration:3.4s,1.3s}.waterbus-complete-title{animation-duration:.01ms}}
`;
