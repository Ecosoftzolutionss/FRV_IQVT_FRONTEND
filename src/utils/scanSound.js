
let audioContext = null;

const getAudioContext = () => {
  if (!audioContext) {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return null;

    audioContext = new AudioContextClass();
  }

  return audioContext;
};

// Initialize audio after user interaction
export const initializeScanAudio = async () => {
  try {
    const context = getAudioContext();

    if (context && context.state === 'suspended') {
      await context.resume();
    }
  } catch (error) {
    console.warn('Audio initialization failed:', error);
  }
};

// Common sound function
const playTone = (
  frequency,
  duration,
  volume = 0.15,
  type = 'sine',
  delay = 0
) => {
  try {
    const context = getAudioContext();

    if (!context || context.state !== 'running') return;

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = type;
    oscillator.frequency.value = frequency;

    const startTime = context.currentTime + delay;

    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(
      volume,
      startTime + 0.01
    );
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      startTime + duration
    );

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  } catch (error) {
    console.warn('Sound playback failed:', error);
  }
};

// Correct scan
export const playSuccessSound = () => {
  playTone(880, 0.12, 0.15, 'sine', 0);
  playTone(1175, 0.16, 0.15, 'sine', 0.14);
};

// Invalid scan
export const playErrorSound = () => {
  playTone(220, 0.25, 0.20, 'square', 0);
  playTone(165, 0.30, 0.20, 'square', 0.28);
};

// Duplicate scan
export const playWarningSound = () => {
  playTone(440, 0.12, 0.15, 'triangle', 0);
  playTone(440, 0.12, 0.15, 'triangle', 0.18);
};
