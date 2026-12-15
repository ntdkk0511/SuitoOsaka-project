import React from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

export default function ARViewport({
  currentSpot,
  isFlash,
  showARSuccess,
  onShutter,
  onClose,
  onCloseSuccess
}) {
  const { t } = useTranslation();
  return (
    <div className="ar-viewport-fullscreen">
      <div className={`ar-flash-overlay ${isFlash ? 'active' : ''}`}></div>
      <div className="ar-scan-line"></div>
      <div className="ar-frame-corners"></div>

      <div className="ar-top-overlay">
        <div className="ar-spot-title">{t('【時空同期中】')} {t(currentSpot.name)}</div>
        <div className="ar-status-pill">● VPS ONLINE</div>
      </div>

      <div className="ar-hologram-center">
        <div className="hologram-ring"></div>
        <div className="hologram-monument">
          <span className="hologram-icon">🏙️</span>
          <p className="hologram-text">HISTORICAL WATER FRONT</p>
          <span className="hologram-year">{t('ー 大正・昭和初期の風景 ー')}</span>
        </div>
      </div>

      <div className="ar-bottom-controls">
        <button className="ar-btn-close" onClick={onClose}>✕ {t('閉じる')}</button>
        <div className="ar-shutter-outer">
          <button className="ar-shutter-inner" onClick={onShutter}></button>
        </div>
        <div style={{ width: '80px' }}></div>
      </div>

      {showARSuccess && (
        <div className="ar-success-overlay">
          <div className="ar-success-modal">
            <span className="holo-badge">SYNC COMPLETE</span>
            <h2>{t('時空データの回収成功！')}</h2>
            <p className="holo-reward-desc">
              {t(currentSpot.name)} {t('の歴史的風景キャプチャを完了し、タイムウォーターサーバーへの同期が承認されました。')}
            </p>
            <div className="holo-score-up">+100 pt</div>
            <button className="holo-close-btn" onClick={onCloseSuccess}>
              {t('タイムラインを戻す')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
