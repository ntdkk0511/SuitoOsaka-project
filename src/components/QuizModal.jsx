import React, { useEffect, useState } from 'react';
import { getLocalizedQuiz, useTranslation } from '../contexts/LanguageContext.jsx';

const Icon = ({ kind, size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
    {kind === 'check' ? <><circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2"/><path d="m7.5 12.2 3 3 6-6.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></> : kind === 'cross' ? <><circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2"/><path d="m8.5 8.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></> : <><path d="M7 7h10v10M17 7l-3 3M17 7l-3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M5 12a7 7 0 1 0 2-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></>}
  </svg>
);

function shuffleIndices(length) {
  const indices = Array.from({ length }, (_, index) => index);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function playQuizSound(correct) {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const notes = correct ? [660, 880] : [220, 165];
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + index * 0.19;
      oscillator.type = correct ? 'sine' : 'triangle';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(correct ? 0.16 : 0.11, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.3);
    });
    window.setTimeout(() => context.close().catch(() => {}), 900);
  } catch { /* Audio may be unavailable or blocked by browser settings. */ }
}

export default function QuizModal({ currentSpot, isCurrentCleared = false, quizSelected, setQuizSelected, quizFeedback, feedbackCorrect, isSubmitting, onClose, onSubmit, buddyActive = false }) {
  const { t } = useTranslation();
  const localizedQuiz = getLocalizedQuiz(currentSpot.quiz, t);
  const [order, setOrder] = useState(() => shuffleIndices(localizedQuiz.choices.length));
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    setOrder(shuffleIndices(localizedQuiz.choices.length));
    setCelebrate(false);
  }, [currentSpot.id]);
  useEffect(() => {
    if (!quizFeedback) return undefined;
    playQuizSound(feedbackCorrect);
    if (feedbackCorrect) {
      setCelebrate(true);
      const timer = window.setTimeout(() => setCelebrate(false), 1500);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [quizFeedback]);

  const quizText = value => {
    const visibleText = isCurrentCleared ? value : [currentSpot.name, currentSpot.englishName].filter(Boolean).reduce((text, name) => text.replaceAll(name, '???'), value);
    return t(visibleText);
  };
  const answered = Boolean(quizFeedback);
  const correctIndex = currentSpot.quiz.ans;
  const resultHeading = feedbackCorrect ? '正解！エリアの霧が晴れました' : '惜しい！もう一度挑戦しよう';

  return (
    <div className="aquatic-modal-overlay">
      <div className="aquatic-modal-content mission-modal">
        <span className="modal-badge">{t('CHECKPOINT MISSION')}</span>
        <p className="mission-step">{t('陦励ｒ豁ｩ縺・※')} <span>・</span> {t('繝溘ャ繧ｷ繝ｧ繝ｳ')} <span>・</span> {t('繧ｫ繝ｼ繝峨ｒ髮・ａ繧医≧')}</p>
        <h3>{t('陦励・險俶・繧ｯ繧､繧ｺ')}</h3>
        <p className="quiz-q">{quizText(localizedQuiz.q)}</p>
        <div className="quiz-choices-vertical">
          {order.map((originalIndex, displayIndex) => {
            const isSelected = quizSelected === originalIndex;
            const isCorrectChoice = originalIndex === correctIndex;
            const stateClass = answered ? (feedbackCorrect ? (isCorrectChoice ? 'answer-correct' : 'answer-muted') : (isSelected ? 'answer-wrong' : isCorrectChoice ? 'answer-reveal' : 'answer-muted')) : '';
            return <button key={`${currentSpot.id}-${originalIndex}`} disabled={answered || isSubmitting} className={`quiz-choice-btn ${isSelected ? 'selected' : ''} ${stateClass}`} onClick={() => { setQuizSelected(originalIndex); onSubmit(originalIndex); }}>
              <span className="mission-choice-index">{String(displayIndex + 1).padStart(2, '0')}</span><span className="choice-copy">{quizText(localizedQuiz.choices[originalIndex])}</span>
              {answered && (feedbackCorrect ? isCorrectChoice : isSelected || isCorrectChoice) && <span className="choice-state-icon"><Icon kind={isCorrectChoice ? 'check' : 'cross'} size={23}/></span>}
            </button>;
          })}
        </div>
        {answered && <section className={`quiz-result-card ${feedbackCorrect ? 'result-correct' : 'result-wrong'}`} aria-live="polite">
          <div className="result-badge"><Icon kind={feedbackCorrect ? 'check' : 'retry'} size={36}/></div>
          <div className="result-content"><h4>{t(resultHeading)}</h4>
            {feedbackCorrect && <span className="result-points">+{buddyActive ? 150 : 100} pt</span>}
            {localizedQuiz.explanation && <p>{quizText(localizedQuiz.explanation)}</p>}
            {!feedbackCorrect && !localizedQuiz.explanation && <p>{quizText(localizedQuiz.choices[correctIndex])}</p>}
          </div>
        </section>}
        {celebrate && <div className="quiz-bubbles" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <span key={index} style={{ '--i': index }}/>)}</div>}
        <p className="mission-reward-note">{t('豁｣隗｣縺吶ｋ縺ｨ縲√％縺ｮ蝣ｴ謇縺ｮ繧ｫ繝ｼ繝峨ヱ繝・け繧堤佐蠕励〒縺阪∪縺吶・')}</p>
        <div className="modal-footer-btns"><button className="cancel-btn" onClick={onClose}>{t('髢峨§繧・')}</button></div>
      </div>
      <style>{`
        .mission-modal{position:relative;isolation:isolate;border-radius:24px;border:1px solid rgba(255,255,255,.9);background:#FCFAF5!important;box-shadow:0 22px 60px rgba(11,56,67,.2)}
        .aquatic-modal-content.mission-modal{height:auto;max-height:calc(100% - 140px);overflow-y:auto;box-sizing:border-box}
        .mission-modal .quiz-q,.mission-modal .quiz-choice-btn{overflow-wrap:anywhere;word-break:break-word}
        .mission-modal .quiz-choice-btn{height:auto;min-height:48px;max-height:calc(100% - 140px);overflow-y:auto}
        .mission-modal::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;border-radius:inherit;background:radial-gradient(ellipse at 100% 0%,rgba(168,222,252,.24),transparent 42%),radial-gradient(ellipse at 0% 100%,rgba(168,240,226,.20),transparent 44%),url('/images/paper-texture.jpg');background-size:auto,auto,420px auto;background-repeat:no-repeat,no-repeat,repeat;opacity:.42;mix-blend-mode:multiply}
        .mission-modal>:not(style){position:relative;z-index:1}
        .mission-modal .modal-badge,.mission-modal .quiz-choice-btn,.mission-modal .cancel-btn{background:linear-gradient(135deg,rgba(255,255,255,.42),rgba(255,255,255,.14) 55%,rgba(218,244,255,.28));backdrop-filter:blur(6px) saturate(1.15);-webkit-backdrop-filter:blur(6px) saturate(1.15);box-shadow:inset 0 1.5px 2px rgba(255,255,255,.95),inset 2px 3px 9px rgba(156,222,255,.42),inset -2px -3px 9px rgba(178,242,228,.34),inset 0 -1.5px 3px rgba(255,222,194,.36),0 0 0 1px rgba(255,255,255,.78),0 6px 14px -4px rgba(85,105,120,.14)}
        .mission-modal .modal-badge{display:inline-flex;padding:6px 10px;border:1px solid rgba(255,255,255,.7);border-radius:99px;color:#287f9b!important;letter-spacing:.1em}
        .mission-step{margin:12px 0 0;color:#66848a!important;font-size:11px;letter-spacing:.03em}.mission-step span{padding:0 5px;color:#80cfe3!important}.mission-modal h3{color:#174b5a!important}.mission-choice-index{flex:none;color:#287f9b!important;font-size:11px;letter-spacing:.1em}
        .mission-modal .quiz-choice-btn{display:flex;align-items:center;gap:12px;min-height:48px;border:1px solid rgba(255,255,255,.78);border-radius:13px;color:#315a62!important;transition:transform .25s,background .25s,border-color .25s,box-shadow .25s,opacity .25s;transform-origin:50% 55%}.choice-copy{flex:1;text-align:left}.choice-state-icon{display:grid;place-items:center;flex:none;color:#148d83;animation:quiz-pop .32s cubic-bezier(.2,.9,.25,1.35) both}
        .mission-modal .quiz-choice-btn:hover:not(:disabled),.mission-modal .quiz-choice-btn:active:not(:disabled),.mission-modal .modal-badge:hover,.mission-modal .cancel-btn:hover{animation:quiz-liquid-wobble .58s cubic-bezier(.2,.8,.25,1) both}
        @keyframes quiz-liquid-wobble{0%,100%{transform:scale(1)}30%{transform:scale(1.025,.985)}58%{transform:scale(.99,1.018)}80%{transform:scale(1.008,.996)}}
        @keyframes quiz-pop{from{transform:scale(.35);opacity:0}to{transform:scale(1);opacity:1}}@keyframes quiz-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}45%{transform:translateX(5px)}70%{transform:translateX(-3px)}90%{transform:translateX(2px)}}
        .mission-modal .quiz-choice-btn.selected{background:linear-gradient(135deg,rgba(255,255,255,.72),rgba(156,222,252,.36) 48%,rgba(191,243,245,.32));border-color:rgba(91,190,221,.82);color:#1B4D60!important;box-shadow:inset 0 1.5px 3px rgba(255,255,255,.98),inset 2px 3px 10px rgba(111,211,244,.48),inset -2px -3px 10px rgba(178,242,228,.42),0 0 0 1px rgba(125,215,240,.48),0 5px 14px rgba(85,160,180,.16)}
        .mission-modal .quiz-choice-btn.answer-correct{background:linear-gradient(125deg,rgba(163,244,215,.84),rgba(105,225,216,.72),rgba(199,249,239,.82));border:1px solid rgba(255,255,255,.98);color:#12675f!important;box-shadow:inset 0 2px 4px white,inset 0 0 18px rgba(255,255,255,.8),0 0 0 1px rgba(89,204,179,.55),0 8px 22px rgba(66,183,163,.22)}.mission-modal .quiz-choice-btn.answer-reveal{background:linear-gradient(120deg,rgba(180,245,211,.65),rgba(165,235,220,.55));border-color:rgba(83,178,143,.65);color:#286c5b!important}.mission-modal .quiz-choice-btn.answer-wrong{background:rgba(244,143,155,.28);border-color:#D96B78;color:#a43e4a!important;animation:quiz-shake .35s ease-out both}.mission-modal .quiz-choice-btn.answer-muted{opacity:.55}.mission-modal .quiz-choice-btn.answer-wrong .choice-state-icon{color:#c34f60}
        .quiz-result-card{display:flex;align-items:center;gap:14px;margin:14px 0 0;padding:16px;border:1px solid rgba(255,255,255,.92);border-radius:18px;backdrop-filter:blur(12px) saturate(1.2);box-shadow:inset 0 2px 4px rgba(255,255,255,.95),0 8px 24px rgba(75,105,100,.12);animation:result-enter .42s cubic-bezier(.2,.8,.25,1) both}.result-correct{background:radial-gradient(ellipse at 15% 10%,rgba(146,239,207,.42),transparent 60%),radial-gradient(ellipse at 90% 90%,rgba(245,205,117,.28),transparent 55%),rgba(250,255,249,.82)}.result-wrong{background:radial-gradient(ellipse at 10% 0%,rgba(244,143,155,.25),transparent 60%),rgba(255,251,243,.88)}.result-badge{display:grid;place-items:center;flex:none;width:54px;height:54px;border-radius:50%;color:#118679;background:rgba(255,255,255,.8);box-shadow:inset 0 2px 5px white,0 4px 12px rgba(72,147,133,.15)}.result-wrong .result-badge{color:#c45b68}.result-content{min-width:0}.result-content h4{margin:0;color:#19584f;font-size:16px;font-weight:850;line-height:1.4}.result-wrong .result-content h4{color:#8f4c50}.result-content p{margin:7px 0 0;color:#526b66;font-size:13px;line-height:1.55}.result-points{display:inline-flex;margin-top:7px;padding:4px 10px;border-radius:99px;background:linear-gradient(135deg,#fff4c7,#f2d27e);color:#80601a;font-size:12px;font-weight:850;box-shadow:inset 0 1px 2px white,0 2px 5px rgba(150,112,34,.16)}@keyframes result-enter{from{transform:scale(.95);opacity:0}to{transform:scale(1);opacity:1}}
        .quiz-bubbles{position:absolute;inset:0;z-index:5;overflow:hidden;pointer-events:none}.quiz-bubbles span{position:absolute;left:calc(7% + (var(--i) * 6.3%));bottom:16%;width:calc(6px + (var(--i) % 3) * 3px);height:calc(6px + (var(--i) % 3) * 3px);border-radius:50%;background:radial-gradient(circle at 30% 25%,white,rgba(112,220,216,.55) 42%,rgba(246,204,117,.42));box-shadow:0 0 12px rgba(255,255,255,.9);animation:bubble-rise 1.35s ease-out calc(var(--i) * .035s) both}@keyframes bubble-rise{0%{transform:translate3d(0,0,0) scale(.4);opacity:0}20%{opacity:.9}100%{transform:translate3d(calc((var(--i) - 7) * 4px),-220px,0) scale(1.2);opacity:0}}
        .mission-reward-note{margin:12px 0 0;color:#66848a!important;font-size:12px;line-height:1.5;text-align:center}.mission-modal .cancel-btn{border:1px solid rgba(255,255,255,.72);border-radius:999px;color:#52727a!important}
      `}</style>
    </div>
  );
}
