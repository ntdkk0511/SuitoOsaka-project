import React from 'react';
import { getLocalizedSpot, useTranslation } from '../contexts/LanguageContext.jsx';

export default function BottomDock({ currentSpot, isCurrentCleared, isSpecialPier = false, isNearSpot, distanceLimitEnabled = true, remainingDistance, onRecenter, onOpenQuiz, onOpenAR, onClose }) {
  const { t } = useTranslation();
  currentSpot = getLocalizedSpot(currentSpot, t);
  return (
    <footer className="integrated-bottom-dock" style={{ bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))', position: 'fixed', left: 0, right: 0, zIndex: 30 }}>
      <div className="embedded-story-card">
        <button type="button" className="story-close-button" onClick={onClose} aria-label={t('スポット情報を閉じる')}>×</button>
        <div className="card-meta">
          <span className="badge-purple">{isCurrentCleared ? t(currentSpot.category || '観光スポット') : t('観光スポット')}</span>
          <span className={`badge-status ${isCurrentCleared ? 'cleared-text' : 'locked-text'}`}>
            {isCurrentCleared ? t('発見済み') : t('未発見のスポット')}
          </span>
          {isNearSpot && !isCurrentCleared && <span className="badge-purple badge-arrival">{t('チェックポイント到着')}</span>}
          {!isCurrentCleared && !isNearSpot && distanceLimitEnabled && remainingDistance !== null && <span className="badge-purple badge-distance">{t('あと')} {remainingDistance} {t('m')}{t('で挑戦できます')}</span>}
          {!isCurrentCleared && !distanceLimitEnabled && <span className="badge-purple badge-test">{t('テスト許可中')}</span>}
        </div>
        <h2 className="card-title">{t(currentSpot.name)}</h2>
        {isSpecialPier && <p className="special-pier-preview"><strong>✨ {t('特別スポット（水上バス乗り場）')}</strong><br />{t('ここから水上バスに乗船すると、特別ルートの記念カードを受け取れます！')}</p>}
        <p className="card-desc">
          {isCurrentCleared
            ? t('このスポットの記録をコレクションに登録しました。水辺を歩いて、次の景色を探しましょう。')
            : isNearSpot
              ? t('チェックポイントに到着しました。ミッションに挑戦して、街の記憶が描かれたカードパックを受け取りましょう。')
              : distanceLimitEnabled
                ? t('水辺を歩いて街の記憶を探しましょう。チェックポイントに近づくとミッションに挑戦できます。')
                : t('距離制限をオフにしています。どこからでもミッションに挑戦できます（テスト用）。')}
        </p>
      </div>
      <div className="compass-navigation-zone">
        <div className="main-action-core">
          {isCurrentCleared ? null : <>
            <button className="core-trigger ready-unlock" onClick={onOpenQuiz} disabled={!isNearSpot} style={{ opacity: isNearSpot ? 1 : 0.45, filter: isNearSpot ? 'none' : 'grayscale(1)', cursor: isNearSpot ? 'pointer' : 'not-allowed' }} aria-label={t('ミッションに挑戦')}><span className="core-icon">◇</span></button>
            <span className="core-label">{!distanceLimitEnabled && isNearSpot ? t('ミッションに挑戦！（テスト許可中）') : isNearSpot ? t('ミッションに挑戦する！') : t('距離を近づけて挑戦')}</span>
          </>}
        </div>
        <div style={{ width: '75px' }} />
      </div>
    </footer>
  );
}
