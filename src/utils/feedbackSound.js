let audioContext = null;
let unlockListenersInstalled = false;

const getAudioContext = () => {
  if (audioContext) return audioContext;
  try {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (typeof AudioContextConstructor !== 'function') return null;
    audioContext = new AudioContextConstructor();
    return audioContext;
  } catch {
    return null;
  }
};

const unlockAudio = () => {
  const context = getAudioContext();
  if (!context || context.state !== 'suspended') return;
  try {
    const resumeResult = context.resume();
    if (resumeResult?.catch) resumeResult.catch(() => {});
  } catch {
    // Audio is optional; unsupported or locked audio must not interrupt the app.
  }
};

const installUnlockListeners = () => {
  if (unlockListenersInstalled || typeof window === 'undefined') return;
  unlockListenersInstalled = true;
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });
};

export function playSpotArrivalFeedback() {
  try {
    installUnlockListeners();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([100, 50, 120]);
    }
  } catch {
    // Haptics can be unavailable or denied by the browser.
  }

  if (typeof window === 'undefined') return;
  const context = getAudioContext();
  if (!context) return;

  const playChime = () => {
    try {
      const startAt = context.currentTime + 0.015;
      [
        { frequency: 1046.5, start: startAt },
        { frequency: 1318.5, start: startAt + 0.08 }
      ].forEach(({ frequency, start }) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.34);
      });
    } catch {
      // Audio playback is best-effort and never blocks mission display.
    }
  };

  try {
    if (context.state === 'running') {
      playChime();
    } else {
      const resumeResult = context.resume();
      if (resumeResult?.then) resumeResult.then(playChime).catch(() => {});
    }
  } catch {
    // Ignore browser audio restrictions.
  }
}
