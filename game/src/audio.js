// audio.js — every sound is a tiny WebAudio synth: no audio files, no
// network, nothing to download. The context is created on the first user
// gesture so browsers never autoplay-block it.

export function makeAudio() {
  return {
    ctx: null,
    enabled: true,
    master: null,
  };
}

export function ensureAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
    return true;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.22;
    audio.master.connect(audio.ctx.destination);
    return true;
  } catch {
    return false;
  }
}

function tone(audio, freq, dur, type, vol, slideTo) {
  if (!audio.ctx || !audio.enabled) return;
  try {
    const now = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  } catch {
    // Sound is garnish; a failed beep must never break the game.
  }
}

// One soft footstep tick per cell moved.
export function playStep(audio) {
  tone(audio, 190, 0.06, 'triangle', 0.25, 120);
}

// Dull thud for walking into a wall.
export function playBump(audio) {
  tone(audio, 90, 0.09, 'sine', 0.35, 60);
}

// Two-note chime when the brass key is picked up.
export function playKey(audio) {
  tone(audio, 660, 0.12, 'sine', 0.3);
  setTimeout(() => tone(audio, 990, 0.18, 'sine', 0.3), 90);
}

// Low wooden clunk as the locked door swings open.
export function playDoor(audio) {
  tone(audio, 140, 0.25, 'square', 0.18, 70);
  setTimeout(() => tone(audio, 320, 0.15, 'triangle', 0.2), 120);
}

// Harsh buzz + time penalty when a spike trap snaps shut.
export function playTrap(audio) {
  tone(audio, 220, 0.3, 'sawtooth', 0.3, 55);
  setTimeout(() => tone(audio, 110, 0.3, 'sawtooth', 0.25, 45), 60);
}

// Rising shimmer for the portal jump.
export function playPortal(audio) {
  tone(audio, 300, 0.35, 'sine', 0.28, 1200);
}

// Warm refill blip for a torch pickup.
export function playTorch(audio) {
  tone(audio, 520, 0.1, 'triangle', 0.25, 780);
}

// Quiet warning warble when the explorer steps into a dead end.
export function playDeadEnd(audio) {
  tone(audio, 440, 0.22, 'sine', 0.12, 330);
}

// Little fanfare when a level is cleared.
export function playWin(audio) {
  const notes = [523, 659, 784, 1047];
  notes.forEach((n, i) => setTimeout(() => tone(audio, n, 0.22, 'triangle', 0.3), i * 110));
}
