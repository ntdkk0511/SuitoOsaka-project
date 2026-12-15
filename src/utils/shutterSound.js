let audioContext;

export function playShutterSound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioContext ||= new AudioContextClass();
    const context = audioContext;
    if (context.state === 'suspended') context.resume().catch(() => {});
    const now = context.currentTime;
    const makeNoise = (start, duration, frequency) => {
      const length = Math.max(1, Math.floor(context.sampleRate * duration));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = context.createBufferSource(); source.buffer = buffer;
      const filter = context.createBiquadFilter(); filter.type = 'highpass'; filter.frequency.value = frequency;
      const gain = context.createGain(); gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(0.24, start + 0.003); gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter); filter.connect(gain); gain.connect(context.destination); source.start(start); source.stop(start + duration);
    };
    makeNoise(now, 0.045, 1100);
    makeNoise(now + 0.055, 0.065, 1700);
    const oscillator = context.createOscillator(); const gain = context.createGain();
    oscillator.type = 'triangle'; oscillator.frequency.setValueAtTime(2600, now); oscillator.frequency.exponentialRampToValueAtTime(900, now + 0.025);
    gain.gain.setValueAtTime(0.0001, now); gain.gain.exponentialRampToValueAtTime(0.14, now + 0.002); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    oscillator.connect(gain); gain.connect(context.destination); oscillator.start(now); oscillator.stop(now + 0.04);
  } catch { /* Audio is an optional enhancement; never interrupt capture. */ }
}
