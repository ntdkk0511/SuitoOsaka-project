import React from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

export default function Splash({ exiting = false }) {
  const { t } = useTranslation();
  return (
    <div className={`splash-screen${exiting ? ' splash-exit' : ''}`} aria-hidden={exiting ? 'true' : 'false'}>
      <div className="ripple-container">
        <div className="water-drop"></div>
        <div className="wave-ripple" style={{ animationDelay: '0s' }}></div>
        <div className="wave-ripple" style={{ animationDelay: '0.6s' }}></div>
      </div>
      <div className="splash-logo-zone">
        <p className="splash-eyebrow">てくてく水都</p>
        <h1 className="splash-title">{t('水都の地図を描いています…')}</h1>
      </div>
    </div>
  );
}
