// shots.js — screenshot scenes for Graph Paper GP.
// Each scene plays the real rules forward from a fresh world for a fixed
// number of steps, steered by the same AI that drives the opponents
// (the player car gets the AI too while staging), so every frame is what
// a short real game looks like. Same staging every run: the teleport
// targets are fixed track samples, so the scenes are reproducible.
// ?shot=start|cover|drift|finish in the URL picks a scene on load.

import { stepCar, collideCars } from './physics.js';
import { aiInput } from './ai.js';
import { resetRace, updateRace } from './race.js';
import { paintSkid, spawnConfetti, updateEffects } from './effects.js';

const STEP = 1 / 120;

/** Put a car on the centreline at sample `sIdx`, mid-lap `lap`, at speed. */
function placeCar(G, car, sIdx, lateral, speed, lap) {
  const p = G.track.at(sIdx);
  car.x = p.x + p.nx * lateral;
  car.y = p.y + p.ny * lateral;
  car.heading = p.ang;
  car.fwd = speed;
  car.vx = Math.cos(p.ang) * speed;
  car.vy = Math.sin(p.ang) * speed;
  car.sIdx = ((sIdx % G.track.N) + G.track.N) % G.track.N;
  car.prevS = car.sIdx;
  car.lap = lap;
  car.started = true;
  car.total = (lap - 1) * G.track.N + car.sIdx;
  car.finished = false;
  car.boostT = 0; car.boostCd = 0; car.perfectT = 0;
}

/** One staging tick: AI drives every car (player included) through the
 * shared physics, with skid marks painted exactly as the live game does. */
function simTick(G) {
  const { cars, track } = G;
  for (const car of cars) {
    if (!car.finished) aiInput(car, G, STEP);
  }
  for (const car of cars) {
    if (car.finished) continue;
    const res = stepCar(car, STEP, G);
    if (res.drifted) {
      const hx = Math.cos(car.heading), hy = Math.sin(car.heading);
      const px = -hy, py = hx;
      for (const off of [-8, 8]) {
        const wx = car.x - hx * 9 + px * off, wy = car.y - hy * 9 + py * off;
        const ox = car.px - hx * 9 + px * off, oy = car.py - hy * 9 + py * off;
        paintSkid(G.effects, ox, oy, wx, wy, 0.5);
      }
    }
  }
  collideCars(cars, null, G.race.time);
  updateRace(G, STEP);
  updateEffects(G.effects, STEP);
}

function simSeconds(G, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) simTick(G);
}

/** Paint a fan of old skid arcs at an apex: three laps of braking history. */
function oldSkids(G, centreIdx, count) {
  for (let k = 0; k < count; k += 1) {
    const idx = centreIdx - 30 - k * 9;
    const p = G.track.at(idx);
    const lat = (k % 3 - 1) * 9;
    const x1 = p.x + p.nx * lat, y1 = p.y + p.ny * lat;
    const q = G.track.at(idx + 6);
    const x2 = q.x + q.nx * lat, y2 = q.y + q.ny * lat;
    paintSkid(G.effects, x1, y1, x2, y2, 0.55);
  }
}

/**
 * Set the game to the named scene and return. States are left exactly
 * where the live loop would leave them, so the render is a real frame.
 */
export function stageShot(name, G, step) {
  G.playerAuto = true;
  if (name === 'start') {
    resetRace(G);
    G.state = 'countdown';
    G.countdownT = 3.2; // all three dots filled red, holding before GO
    G.countdownBeep = 3;
    G.race.time = 0;
    return;
  }

  if (name === 'cover') {
    resetRace(G);
    G.state = 'race';
    G.race.time = 31.5;
    G.race.lapStart = 15.8;
    const hair = G.track.hairpinIdx;
    // The six-car pack braking into the nose hairpin, lap 2, sub-second gaps.
    // The approach straight is short (~70 samples from the line), so the
    // pack is tight: 8-sample stagger, 0.6 s of braking after the teleport.
    // Staged 12 samples back from the apex: the live loop keeps stepping
    // after staging, and at hair-8 the leader (Pod) rounded the nose far
    // enough to touch the right canvas edge in the shot.
    const order = [2, 0, 4, 1, 5, 3]; // shuffled grid order, player mid-pack
    order.forEach((carIdx, pos) => {
      const car = G.cars[carIdx];
      placeCar(G, car, hair - 20 - pos * 8, (pos % 2 === 0 ? 1 : -1) * 12, 195 - pos * 6, 2);
    });
    oldSkids(G, hair, 10);
    simSeconds(G, 0.6); // they brake, drift and lay fresh marks
    G.race.time = 32.8;
    G.forceYouLabel = true; // keep "YOU ▲" over the red Dart for the cover
    return;
  }

  if (name === 'drift') {
    resetRace(G);
    G.state = 'race';
    G.race.time = 47.2;
    G.race.lapStart = 31.6;
    // The tail notch: the two-apex pinch on the left, around (300, 300).
    const notch = G.track.nearPoint(300, 300);
    // Three laps of blackened apexes, then the player mid-drift at the notch.
    oldSkids(G, G.track.hairpinIdx, 12);
    oldSkids(G, notch, 10);
    const player = G.cars[0];
    placeCar(G, player, notch + 2, 6, 145, 3);
    player.heading += 0.2; // already rotated into the slide
    for (let k = 1; k < 6; k += 1) {
      placeCar(G, G.cars[k], notch - 18 - k * 8, (k % 2 ? 1 : -1) * 14, 155 - k * 4, 3);
    }
    simSeconds(G, 0.5);
    G.bannerText = 'FINAL LAP!';
    G.bannerT = 99; // hold the banner for the shot
    G.race.time = 48.4;
    return;
  }

  // 'finish' (default): the player crosses the line on lap 3.
  resetRace(G);
  G.state = 'race';
  G.race.time = 49.8;
  G.race.lapStart = 33.1;
  const fin = G.track.finishIdx;
  oldSkids(G, G.track.hairpinIdx, 12);
  placeCar(G, G.cars[0], fin - 26, 4, 235, 3);
  for (let k = 1; k < 6; k += 1) {
    placeCar(G, G.cars[k], fin - 40 - k * 22, (k % 2 ? 1 : -1) * 13, 225 - k * 6, 3);
  }
  // Drive forward until the player actually finishes (real lap logic).
  let guard = 0;
  while (!G.race.playerFinished && guard < 60 * 120) {
    simTick(G);
    guard += 1;
  }
  if (G.race.playerFinished) {
    G.state = 'results';
    G.resultsT = 0.3; // stamp mid-slam
    spawnConfetti(G.effects);
    simSeconds(G, 0); // keep state, just leave confetti where it spawned
    updateEffects(G.effects, 0.45); // let the confetti fall into frame
  }
}

/**
 * Soak test helper (not used by the game itself): a full race with the AI
 * driving every car, up to `seconds` of simulated time. Returns a summary
 * so a headless run can prove laps count, cars finish and the pack stays
 * close without a human at the keys.
 */
export function soakRace(G, seconds) {
  resetRace(G);
  G.state = 'race';
  G.playerAuto = true;
  const max = Math.round(seconds * 120);
  let steps = 0;
  while (!G.race.playerFinished && steps < max) {
    simTick(G);
    steps += 1;
  }
  return {
    time: +G.race.time.toFixed(2),
    playerLap: G.cars[0].lap,
    playerPos: G.cars[0].pos,
    playerFinished: G.race.playerFinished,
    order: G.race.positions.map((c) => `${c.def.name}:${c.lap}:${(+c.gap.toFixed(1))}`),
    laps: G.cars.map((c) => c.lap),
  };
}

/** Probe helper: run `seconds` of AI-driven sim and report every car. */
export function stepSim(G, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) simTick(G);
  return G.cars.map((c) => ({
    name: c.def.name, lap: c.lap, s: c.sIdx, fwd: +c.fwd.toFixed(0),
    x: +c.x.toFixed(0), y: +c.y.toFixed(0), off: c.offroad,
  }));
}
