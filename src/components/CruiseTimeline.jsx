import React from 'react';
import { useTranslation } from '../contexts/LanguageContext.jsx';

export default function CruiseTimeline({ checkpoints, visitedIds = [], currentCheckpointId }) {
  const { t } = useTranslation();
  return (
    <section className="cruise-timeline-card" aria-label={t('クルーズ航行進捗')}>
      <div className="cruise-timeline-track" aria-hidden="true">
        <span className="cruise-timeline-track-progress" style={{ width: `${Math.min(100, (visitedIds.length / Math.max(1, checkpoints.length - 1)) * 100)}%` }} />
      </div>
      <ol className="cruise-timeline-list">
        {checkpoints.map((point, index) => {
          const passed = visitedIds.includes(point.id);
          const current = !passed && point.id === currentCheckpointId;
          return (
            <li key={point.id} className={`cruise-timeline-point${passed ? ' is-passed' : ''}${current ? ' is-current' : ''}`}>
              <div className="cruise-timeline-icon" aria-label={passed ? t('通過済み') : current ? t('現在接近中') : t('未到達')}>
                {passed ? <span className="cruise-timeline-star">★</span> : current ? <span className="cruise-mini-boat"><img src="/images/aqualiner.png" alt="" onError={event => { event.currentTarget.hidden = true; event.currentTarget.nextElementSibling.hidden = false; }} /><span hidden>🛥️</span></span> : <span className="cruise-timeline-dot" />}
              </div>
              <span className="cruise-timeline-name">{t(point.name)}</span>
              <span className="cruise-timeline-index">{String(index + 1).padStart(2, '0')}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
