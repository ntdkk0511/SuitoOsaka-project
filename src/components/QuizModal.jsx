import React, { useMemo } from 'react';
import { getLocalizedQuiz, useTranslation } from '../contexts/LanguageContext.jsx';

export default function QuizModal({ currentSpot, isCurrentCleared = false, quizSelected, setQuizSelected, quizFeedback, feedbackCorrect, isSubmitting, onClose, onSubmit }) {
  const { t, language } = useTranslation();
  const localizedQuiz = getLocalizedQuiz(currentSpot.quiz, t, language, currentSpot.id);
  const shuffledChoices = useMemo(() => {
    const choices = localizedQuiz.choices.map((text, index) => ({ text, correct: index === localizedQuiz.ans }));
    for (let index = choices.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [choices[index], choices[swapIndex]] = [choices[swapIndex], choices[index]];
    }
    return choices;
  }, [currentSpot.id, localizedQuiz.q, language]);
  const quizText = value => {
    const visibleText = isCurrentCleared ? value : [currentSpot.name, currentSpot.englishName].filter(Boolean).reduce((text, name) => text.replaceAll(name, '???'), value);
    return t(visibleText);
  };

  return (
    <div className="aquatic-modal-overlay">
      <div className="aquatic-modal-content mission-modal">
        <span className="modal-badge">{t('CHECKPOINT MISSION')}</span>
        <p className="mission-step">{t('街を歩いて')} <span>・</span> {t('ミッション')} <span>・</span> {t('カードを集めよう')}</p>
        <h3>{t('街の記憶クイズ')}</h3>
        <p className="quiz-q">{quizText(localizedQuiz.q)}</p>
        <div className="quiz-choices-vertical">
          {shuffledChoices.map((choice, idx) => (
            <button key={idx} disabled={!!quizFeedback || isSubmitting} className={`quiz-choice-btn ${quizSelected === idx ? 'selected' : ''}`} onClick={() => { setQuizSelected(idx); onSubmit(choice.correct ? localizedQuiz.ans : (localizedQuiz.ans + 1) % shuffledChoices.length); }}>
              <span className="mission-choice-index">{String(idx + 1).padStart(2, '0')}</span>{quizText(choice.text)}
            </button>
          ))}
        </div>
        {quizFeedback && <p className={`feedback-message ${feedbackCorrect ? 'feedback-correct' : 'feedback-wrong'}`}>{t(quizFeedback)}</p>}
        <p className="mission-reward-note">{t('正解すると、この場所のカードパックを獲得できます。')}</p>
        <div className="modal-footer-btns"><button className="cancel-btn" onClick={onClose}>{t('閉じる')}</button></div>
      </div>
      <style>{`
        .mission-modal{position:relative;isolation:isolate;border-radius:24px;border:1px solid rgba(255,255,255,.9);background:#FCFAF5!important;box-shadow:0 22px 60px rgba(11,56,67,.2)}
        .aquatic-modal-content.mission-modal{height:auto;max-height:calc(100% - 140px);overflow-y:auto;box-sizing:border-box}
        .mission-modal .quiz-q,.mission-modal .quiz-choice-btn{overflow-wrap:anywhere;word-break:break-word}
        .mission-modal .quiz-choice-btn{height:auto;min-height:48px;max-height:calc(100% - 140px);overflow-y:auto}
        .mission-modal::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;border-radius:inherit;background:radial-gradient(ellipse at 100% 0%,rgba(168,222,252,.24),transparent 42%),radial-gradient(ellipse at 0% 100%,rgba(168,240,226,.20),transparent 44%),url('/images/paper-texture.jpg');background-size:auto,auto,420px auto;background-repeat:no-repeat,no-repeat,repeat;opacity:.42;mix-blend-mode:multiply}
        .mission-modal>:not(style){position:relative;z-index:1}
        .mission-modal .modal-badge,.mission-modal .quiz-choice-btn,.mission-modal .cancel-btn{background:linear-gradient(135deg,rgba(255,255,255,.42) 0%,rgba(255,255,255,.14) 55%,rgba(218,244,255,.28) 100%);backdrop-filter:blur(6px) saturate(1.15);-webkit-backdrop-filter:blur(6px) saturate(1.15);box-shadow:inset 0 1.5px 2px rgba(255,255,255,.95),inset 2px 3px 9px rgba(156,222,255,.42),inset -2px -3px 9px rgba(178,242,228,.34),inset 0 -1.5px 3px rgba(255,222,194,.36),0 0 0 1px rgba(255,255,255,.78),0 6px 14px -4px rgba(85,105,120,.14)}
        .mission-modal .modal-badge{display:inline-flex;padding:6px 10px;border:1px solid rgba(255,255,255,.7);border-radius:99px;color:#287f9b!important;letter-spacing:.1em}
        .mission-step{margin:12px 0 0;color:#66848a!important;font-size:11px;letter-spacing:.03em}.mission-step span{padding:0 5px;color:#80cfe3!important}.mission-modal h3{color:#174b5a!important}.mission-choice-index{flex:none;color:#287f9b!important;font-size:11px;letter-spacing:.1em}
        .mission-modal .quiz-choice-btn{display:flex;align-items:center;gap:12px;min-height:48px;border:1px solid rgba(255,255,255,.78);border-radius:13px;color:#315a62!important;transition:transform .42s cubic-bezier(.2,.9,.25,1.25),background .25s,border-color .25s,box-shadow .25s;transform-origin:50% 55%}
        @keyframes quiz-liquid-wobble{0%,100%{transform:scale(1,1)}30%{transform:scale(1.025,.985)}58%{transform:scale(.99,1.018)}80%{transform:scale(1.008,.996)}}
        .mission-modal .quiz-choice-btn:hover,.mission-modal .quiz-choice-btn:active,.mission-modal .modal-badge:hover,.mission-modal .cancel-btn:hover{animation:quiz-liquid-wobble .58s cubic-bezier(.2,.8,.25,1) both}
        .mission-modal .quiz-choice-btn.selected{background:linear-gradient(135deg,rgba(255,255,255,.72),rgba(156,222,252,.36) 48%,rgba(191,243,245,.32));border-color:rgba(91,190,221,.82);color:#1B4D60!important;text-shadow:0 1px 6px rgba(255,255,255,.95);box-shadow:inset 0 1.5px 3px rgba(255,255,255,.98),inset 2px 3px 10px rgba(111,211,244,.48),inset -2px -3px 10px rgba(178,242,228,.42),0 0 0 1px rgba(125,215,240,.48),0 5px 14px rgba(85,160,180,.16)}
        .mission-reward-note{margin:12px 0 0;color:#66848a!important;font-size:12px;line-height:1.5;text-align:center}.mission-modal .cancel-btn{border:1px solid rgba(255,255,255,.72);border-radius:999px;color:#52727a!important}.feedback-correct{color:#059669!important;font-weight:800}.feedback-wrong{color:#dc2626!important;font-weight:800}
      `}</style>
    </div>
  );
}
