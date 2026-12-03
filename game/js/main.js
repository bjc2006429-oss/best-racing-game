// main.js — boot and the state machine of Graph Paper GP.
// Owns: canvas setup and resize, the fixed-timestep loop (120 Hz physics,
// render per frame), menu -> countdown -> race -> results, the perfect
// start, banner timing, and the staging hook window.__gp that the
// screenshot scenes drive. Everything else lives in its own module.

import { buildTrack, WORLD_W, WORLD_H } from './track.js';
import { makeCars } from './cars.js';
import { stepCar, collideCars } from './physics.js';
import { aiInput } from './ai.js';
import { createRace, resetRace, updateRace, TOTAL_LAPS } from './race.js';
import { createEffects, paintSkid, paintScribble, spawnPuff, spawnCrumbs, spawnBurst, spawnConfetti, updateEffects } from './effects.js';
import { bakePaper, drawWorld, VIEW_W, VIEW_H, MARGIN_TOP } from './render.js';
import { drawHUD } from './hud.js';
import { createInput, playerCommand, wasPressed, consumeClicks } from './input.js';
import { createAudio, unlockAudio, setMuted, setEngine, setSkid, beep, jingle } from './audio.js';
import { stageShot, soakRace, stepSim } from './shots.js';

const STEP = 1 / 120; // fixed physics timestep
const COUNTDOWN_LEN = 3.9; // three 1 s dots, then a short hold on red, then GO

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const paper = bakePaper();
const track = buildTrack();
const cars = makeCars(track);

const G = {
  track, cars, effects: createEffects(), input: createInput(canvas), audio: createAudio(),
  race: createRace(),
  state: 'menu',           // menu | countdown | race | results
  time: 0,                 // wall-clock-ish game time (drives pad crawl, banners)
  countdownT: 0,
  countdownBeep: 0,
  goAt: 0,                 // race.time when GO happened (0: not yet)
  bannerT: 0, bannerText: '',
  resultsT: 0,
  finishFlash: 0,
  menuButton: null,
  status: document.getElementById('status'),
};

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

/** Start the countdown from the menu or from a restart. */
function startCountdown() {
  resetRace(G);
  G.state = 'countdown';
  G.countdownT = 0;
  G.countdownBeep = 0;
  G.bannerT = 0;
  G.bannerText = '';
  G.resultsT = 0;
  G.finishFlash = 0;
  G.forceYouLabel = false;
  G.race.time = 0;
  G.race.lapStart = 0;
  unlockAudio(G.audio);
  setStatus('Race starting. Three dots, then go.');
}

function setStatus(text) {
  if (G.status) G.status.textContent = text;
}

/** One fixed physics step, whatever the state. */
function step(dt) {
  G.time += dt;

  if (G.state === 'countdown') {
    const prev = G.countdownT;
    G.countdownT += dt;
    // A beep as each red dot fills.
    const dot = Math.floor(G.countdownT);
    if (dot > G.countdownBeep && dot <= COUNTDOWN_LEN) {
      G.countdownBeep = dot;
      beep(G.audio, 440, 0.12);
    }
    // Cars jitter +-1 px with grey exhaust puffs while they wait.
    for (const car of cars) {
      car.x += (Math.random() - 0.5) * 0.6;
      car.y += (Math.random() - 0.5) * 0.6;
      if (Math.random() < 0.02) {
        const bx = car.x - Math.cos(car.heading) * 14;
        const by = car.y - Math.sin(car.heading) * 14;
        spawnPuff(G.effects, bx, by);
      }
    }
    if (G.countdownT >= COUNTDOWN_LEN) {
      G.state = 'race';
      G.goAt = 0;
      beep(G.audio, 880, 0.3, 'sine', 0.3);
      setStatus('Go! Lap 1 of 3.');
    }
  }

  if (G.state === 'race' || G.state === 'results') {
    // Player input (keyboard wins over mouse) or AI autopilot in staging.
    const player = cars[0];
    if (G.state === 'race') {
      player.input = G.playerAuto
        ? autopilotInput(player)
        : playerCommand(G.input, player, { x: G.input.mouse.x, y: G.input.mouse.y - MARGIN_TOP });
      // Perfect start: throttle within 0.25 s of green earns +150 px/s for 1 s.
      if (G.race.time < 0.25 && player.input.throttle > 0 && player.perfectT <= 0 && G.race.time > 0) {
        player.perfectT = 1;
        beep(G.audio, 1320, 0.1, 'triangle', 0.2);
      }
    } else {
      player.input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }
    for (let i = 1; i < cars.length; i += 1) {
      if (G.state === 'race' && !cars[i].finished) aiInput(cars[i], G, dt);
      else cars[i].input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }

    if (G.state === 'race') {
      for (const car of cars) {
        if (car.finished) continue;
        const res = stepCar(car, dt, G);
        if (res.drifted) {
          // Skid marks from both rear wheels, onto the persistent layer.
          const hx = Math.cos(car.heading), hy = Math.sin(car.heading);
          const px = -hy, py = hx;
          for (const off of [-8, 8]) {
            const wx = car.x - hx * 9 + px * off, wy = car.y - hy * 9 + py * off;
            const ox = car.px - hx * 9 + px * off, oy = car.py - hy * 9 + py * off;
            paintSkid(G.effects, ox, oy, wx, wy, 0.5);
          }
          if (car.isPlayer) setSkid(G.audio, true);
        } else if (car.isPlayer) setSkid(G.audio, false);
        if (res.offroad && Math.random() < 0.25) {
          paintScribble(G.effects, car.x, car.y);
          if (Math.random() < 0.3) spawnCrumbs(G.effects, car.x, car.y);
        }
        if (res.hitPad) {
          G.effects.shake = Math.max(G.effects.shake, 2);
          if (car.isPlayer) beep(G.audio, 660, 0.08, 'square', 0.12);
        }
      }
      collideCars(cars, (x, y) => spawnBurst(G.effects, x, y), G.race.time);

      const prevLap = player.lap;
      updateRace(G, dt);
      // Lap-line flash + FINAL LAP banner.
      if (player.lap !== prevLap) {
        if (player.lap <= TOTAL_LAPS) {
          G.finishFlash = 1;
          beep(G.audio, 990, 0.15, 'triangle', 0.2);
          if (player.lap === TOTAL_LAPS) {
            G.bannerText = 'FINAL LAP!';
            G.bannerT = 2.5;
          }
        }
      }
      if (G.race.playerFinished) {
        G.state = 'results';
        G.resultsT = 0;
        spawnConfetti(G.effects);
        jingle(G.audio);
        setSkid(G.audio, false);
        setStatus(`Finished ${player.pos} of 6. Press R to race again.`);
      }
    }
  }

  if (G.state === 'results') {
    G.resultsT += dt;
    updateEffects(G.effects, dt);
  } else {
    updateEffects(G.effects, dt);
  }

  G.finishFlash = Math.max(0, G.finishFlash - dt * 2);
  G.bannerT = Math.max(0, G.bannerT - dt);

  // Engine hum tracks the player's speed while racing.
  const racing = G.state === 'race';
  setEngine(G.audio, Math.min(1, Math.abs(cars[0].fwd) / 290), racing);
}

/** AI drives the player car too (screenshot staging only). */
function autopilotInput(car) {
  const save = car.input;
  aiInput(car, G, STEP);
  const out = car.input;
  car.input = save;
  return out;
}

/** Menu / restart keys and clicks, checked once per rendered frame. */
function handleMeta() {
  const input = G.input;
  if (wasPressed(input, 'KeyM')) {
    setMuted(G.audio, !G.audio.muted);
  }
  if (wasPressed(input, 'KeyR') && G.state !== 'menu') {
    startCountdown();
    return;
  }
  if (G.state === 'menu') {
    const start = wasPressed(input, 'Enter') || wasPressed(input, 'Space');
    const clicks = consumeClicks(input);
    const hitButton = G.menuButton && clicks.some((c) =>
      c.x >= G.menuButton.x && c.x <= G.menuButton.x + G.menuButton.w &&
      c.y >= G.menuButton.y && c.y <= G.menuButton.y + G.menuButton.h);
    if (start || hitButton || clicks.length > 0) {
      startCountdown();
      return;
    }
  } else if (G.state === 'results') {
    const clicks = consumeClicks(input);
    if (wasPressed(input, 'Enter') || clicks.length > 0) startCountdown();
  } else {
    consumeClicks(input);
    unlockAudio(G.audio);
  }
  // Any first gesture unlocks audio.
  if (input.keys.size > 0) unlockAudio(G.audio);
}

function render() {
  // Logical 960x710 over a 2x backing store; CSS scales it to the window.
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(0, MARGIN_TOP);
  drawWorld(ctx, G, paper);
  ctx.restore();
  drawHUD(ctx, G);
}

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  handleMeta();
  acc += dt;
  let guard = 0;
  while (acc >= STEP && guard < 24) {
    try {
      step(STEP);
    } catch (e) {
      // One bad tick must never freeze the race; report it and carry on.
      console.error('step failed:', e);
    }
    acc -= STEP;
    guard += 1;
  }
  render();
  requestAnimationFrame(frame);
}

// Staging hook for the screenshot scenes (see shots.js): drives the real
// game forward from a fresh world, so every screenshot is a real render.
window.__gp = {
  G,
  stage: (name) => stageShot(name, G, STEP),
  soak: (seconds) => soakRace(G, seconds),
  sim: (seconds) => stepSim(G, seconds),
  state: () => ({ state: G.state, lap: G.cars[0].lap, pos: G.cars[0].pos, time: G.race.time }),
};

requestAnimationFrame(frame);
