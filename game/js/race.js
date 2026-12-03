// race.js — the rules of Graph Paper GP, nothing else.
// Owns: lap counting (with a monotonic-progress guard so a spin near the
// line can never fake a lap), live positions and gaps, timing, best lap,
// finishing order, and the P1..P6 grade stamp.

export const TOTAL_LAPS = 3;

export const GRADES = {
  1: 'A+', 2: 'A', 3: 'B+', 4: 'B', 5: 'C — shows effort', 6: 'C — see me after class',
};

export function createRace() {
  return {
    time: 0,            // race clock, starts at GO
    lapStart: 0,        // clock when the player started the current lap
    positions: [],      // cars sorted by progress, leader first
    finishedOrder: [],  // cars in the order they finished
    playerFinished: false,
    over: false,
  };
}

import { resetCarsToGrid } from './cars.js';
import { clearMarks, clearParticles } from './effects.js';
import { SPACING } from './track.js';

/** Reset cars and race state for a fresh race. */
export function resetRace(G) {
  resetCarsToGrid(G.cars, G.track);
  clearMarks(G.effects);
  clearParticles(G.effects);
  G.race = createRace();
}

/**
 * Advance the rules one tick. Cars report progress through car.sIdx
 * (maintained by physics); total progress is lap * N + sIdx, and a lap
 * only counts when the car was in the last 12% of the lap just before
 * the wrap — so cutting across the infield never steals a lap.
 */
export function updateRace(G, dt) {
  const { cars, track, race } = G;
  const N = track.N;
  race.time += dt;

  for (const car of cars) {
    if (car.finished) continue;
    const prevS = car.prevS ?? car.sIdx;
    const crossed = prevS > N * 0.88 && car.sIdx < N * 0.12;
    if (crossed) {
      if (!car.started) {
        // First crossing is the START line, not a completed lap: the grid
        // sits behind the line, so this just starts lap 1 (and its timing).
        car.started = true;
        car.lap = 1;
        if (car.isPlayer) race.lapStart = race.time;
      } else {
        car.lap += 1;
        if (car.isPlayer) {
          const lapTime = race.time - race.lapStart;
          if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
          race.lapStart = race.time;
        }
        if (car.lap > TOTAL_LAPS) {
          car.finished = true;
          car.finishTime = race.time;
          race.finishedOrder.push(car);
          if (car.isPlayer) race.playerFinished = true;
        }
      }
    }
    car.prevS = car.sIdx;
    car.total = (Math.min(car.lap, TOTAL_LAPS + 1) - 1) * N + car.sIdx;
  }

  // Live positions: finished cars by finish time, then by progress.
  const sorted = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
  race.positions = sorted;
  const leader = sorted[0];
  sorted.forEach((car, i) => {
    car.pos = i + 1;
    // Gap in seconds: progress is in samples, SPACING px each, ~200 px/s.
    car.gap = car === leader ? 0 : ((leader.total - car.total) * SPACING) / 200;
  });

  // The race ends when the player finishes; the rest keep their order
  // by progress at that moment.
  if (race.playerFinished && !race.over) {
    race.over = true;
    for (const car of sorted) {
      if (!car.finished) race.finishedOrder.push(car);
    }
  }
}

export function formatTime(t) {
  if (!t || t <= 0) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export function gradeFor(pos) { return GRADES[pos] || 'C'; }
