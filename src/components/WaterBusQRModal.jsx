import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

const scannerError = error => {
  if (!window.isSecureContext) return 'QRスキャンにはHTTPS接続が必要です（localhostを除く）。';
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'カメラへのアクセスが許可されていません。ブラウザーのサイト設定でカメラを許可してください。';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'カメラが見つかりません。カメラのある端末でお試しください。';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'カメラをほかのアプリが使用中の可能性があります。使用中のアプリを閉じて再度お試しください。';
  return 'QRカメラを起動できませんでした。カメラの許可とHTTPS接続を確認してください。';
};

export default function WaterBusQRModal({ isOpen, onClose, onStartCruise }) {
  const [active, setActive] = useState(false), [error, setError] = useState('');
  const scanner = useRef(null);
  useEffect(() => {
    if (!isOpen || !active) return undefined;
    let alive = true;
    const qr = new Html5Qrcode('qr-reader'); scanner.current = qr;
    qr.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, value => {
      if (!alive) return;
      const valid = value.includes('SUITO_CRUISE_START') || (() => { try { return new URL(value).searchParams.get('mode') === 'cruise'; } catch { return false; } })();
      if (!valid) { setError('読み取ったQRコードは水上バス乗船用ではありません。乗船券のQRコードをお使いください。'); return; }
      qr.stop().catch(() => {}).finally(() => { qr.clear(); onStartCruise(value); onClose(); });
    }, () => {}).catch(e => { if (alive) { setError(scannerError(e)); setActive(false); } });
    return () => { alive = false; if (qr.isScanning) qr.stop().catch(() => {}).finally(() => qr.clear()); };
  }, [isOpen, active, onClose, onStartCruise]);
  if (!isOpen) return null;
  const begin = () => { setError(''); setActive(true); };
  return <div role="dialog" aria-modal="true" className="aquatic-modal-overlay" style={{ zIndex: 10000, padding: 12 }}><section className="aquatic-modal-content" style={{ width: 'min(380px, 100%)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', padding: 18, background: '#fff', border: '1px solid #cbd5e1', boxShadow: '0 18px 50px #0f172a55' }}><h3>水上バスチェックイン</h3><p>乗船券のQRコードを読み取ってください。</p>{active ? <><div id="qr-reader" style={{ width: '100%', overflow: 'hidden', borderRadius: 12 }} /><button onClick={() => setActive(false)} style={buttonStyle}>カメラを閉じる</button></> : <button onClick={begin} style={buttonStyle}>カメラでQRスキャンを開始</button>}{error && <p role="alert" style={{ color: '#9f1239', background: '#fff1f2', padding: 10, borderRadius: 8 }}>{error}</p>}<div style={{ display: 'grid', gap: 10, marginTop: 12 }}><button onClick={() => { onStartCruise('TEST_TICKET_001'); onClose(); }} style={buttonStyle}>【テスト用】ワンタップで乗船</button><button onClick={onClose} style={buttonStyle}>キャンセル</button></div></section></div>;
}

const buttonStyle = { width: '100%', minHeight: 48, padding: '12px 16px', borderRadius: 12, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontWeight: 750, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' };
