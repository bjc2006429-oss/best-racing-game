// audio.js — WebAudio synth voices for Graph Paper GP.
// Owns: engine hum (a triangle oscillator tracking speed), countdown
// beeps, skid noise (filtered white noise while drifting), and the
// three-note finish jingle. No audio assets: everything is synthesized.
// The AudioContext is created on the first user gesture; M mutes.

export function createAudio() {
  return {
    ctx: null, master: null,
    engineOsc: null, engineGain: null,
    skidSrc: null, skidGain: null, skidOn: false,
    muted: false, unlocked: false,
  };
}

/** Create the context and voices. Call from a user gesture. */
export function unlockAudio(audio) {
  if (audio.unlocked) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    audio.ctx = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(ctx.destination);

    audio.engineOsc = ctx.createOscillator();
    audio.engineOsc.type = 'triangle';
    audio.engineOsc.frequency.value = 60;
    audio.engineGain = ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();

    // Looping white-noise buffer for skids, through a bandpass.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 0.8;
    audio.skidGain = ctx.createGain();
    audio.skidGain.gain.value = 0;
    src.connect(filter); filter.connect(audio.skidGain); audio.skidGain.connect(audio.master);
    src.start();
    audio.skidSrc = src;
    audio.unlocked = true;
  } catch (e) {
    // Sound is garnish: a missing AudioContext never breaks the race.
    audio.unlocked = false;
  }
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.ctx) {
    audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.05);
  }
}

/** Engine hum follows speed; it doubles as a braking cue (pitch falls). */
export function setEngine(audio, speed01, racing) {
  if (!audio.unlocked || !audio.engineOsc) return;
  const t = audio.ctx.currentTime;
  audio.engineOsc.frequency.setTargetAtTime(60 + speed01 * 130, t, 0.08);
  audio.engineGain.gain.setTargetAtTime(racing ? 0.05 + speed01 * 0.06 : 0, t, 0.1);
}

export function setSkid(audio, on) {
  if (!audio.unlocked || !audio.skidGain) return;
  if (on === audio.skidOn) return;
  audio.skidOn = on;
  audio.skidGain.gain.setTargetAtTime(on ? 0.09 : 0, audio.ctx.currentTime, 0.06);
}

export function beep(audio, freq, dur = 0.12, type = 'sine', vol = 0.25) {
  if (!audio.unlocked || !audio.ctx) return;
  try {
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain); gain.connect(audio.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch (e) { /* garnish */ }
}

/** Three-note finish jingle: C5, E5, G5, each a short triangle blip. */
export function jingle(audio) {
  if (!audio.unlocked) return;
  [523.25, 659.25, 783.99].forEach((f, i) => {
    window.setTimeout(() => beep(audio, f, 0.22, 'triangle', 0.3), i * 140);
  });
}
