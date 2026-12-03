// ai.js — the five AI drivers of Graph Paper GP.
// Owns: racing-line targets with lookahead, braking from the track's own
// safe speeds, per-driver line offsets, and time-gap rubber-banding.
// The AI only writes { throttle, brake, steer, handbrake } — the shared
// physics in physics.js does the rest, so AI and player handle identically.

import { SPACING } from './track.js';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * One AI tick: fill car.input. `race` carries live positions so the
 * rubber-band can read time gaps to the leader and to the player.
 */
export function aiInput(car, G, dt) {
  const { track, race, cars } = G;
  const N = track.N;
  const ai = car.ai;

  // Line-offset noise wanders slowly so the AI cars never stack on one line.
  ai.noise += (Math.random() - 0.5) * dt * 2.4;
  ai.noise = clamp(ai.noise, -7, 7);

  // Lookahead grows with speed: ~30 samples near the hairpin, ~70 on straights.
  const look = Math.round(26 + Math.abs(car.fwd) * 0.22);
  const target = track.at(car.sIdx + look);
  // Overtake side-choice: if a car is close ahead near our line, aim for
  // its far side instead of grinding along its bumper.
  let avoid = 0;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x, dy = other.y - car.y;
    const d = Math.hypot(dx, dy);
    if (d > 55 || d < 1) continue;
    const ahead = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
    if (ahead < 5) continue; // only cars in front of us
    const side = -dx * Math.sin(car.heading) + dy * Math.cos(car.heading);
    if (Math.abs(side) < 24) avoid = side >= 0 ? -24 : 24;
  }
  const lateral = ai.offset + ai.noise + avoid;
  const tx = target.x + target.nx * lateral;
  const ty = target.y + target.ny * lateral;

  const want = Math.atan2(ty - car.y, tx - car.x);
  const diff = angDiff(want, car.heading);
  const steer = clamp(diff * 2.4, -1, 1);

  // Braking: the track's safe speed at the lookahead point, times this
  // driver's skill multiplier. Brake when well over it, coast when near.
  const desired = target.safe * ai.mult * rubberBand(car, race, cars);
  const speed = Math.abs(car.fwd);
  let throttle = 0, brake = 0, handbrake = false;
  if (speed < desired * 0.96) throttle = 1;
  else if (speed > desired * 1.12) brake = 1;

  // Hairpin flick: a big heading error at speed gets the handbrake, which
  // is how the AI rotates into the nose instead of sailing onto the paper.
  if (Math.abs(diff) > 1.0 && speed > 150) {
    handbrake = true;
    brake = 0;
    throttle = speed < 120 ? 0.5 : 0;
  }
  // If we are pointing the wrong way (spun out), crawl back onto the line.
  if (Math.abs(diff) > 2.2) { throttle = 0.4; brake = 0; handbrake = false; }

  car.input = { throttle, brake, steer, handbrake };
}

/**
 * Rubber-band, time-gap based, never touching the player's car:
 * an AI more than 1.5 s behind the leader gains up to +7% power (fading
 * to zero at a 4 s gap); an AI more than 4 s ahead of the player loses 6%.
 * It tapers to zero within 1 s of the leader, so it never wins a drag race.
 */
function rubberBand(car, race, cars) {
  if (!race || !race.positions || race.positions.length === 0) return 1;
  const player = cars[0];
  const leader = race.positions[0];
  let mult = 1;
  const gapToLeader = car === leader ? 0 : ((leader.total - car.total) * SPACING) / 200; // seconds
  if (gapToLeader > 1.5) mult *= 1 + Math.min(0.10, (gapToLeader - 1.5) * 0.025);
  if (car !== player) {
    const gapAheadOfPlayer = ((car.total - player.total) * SPACING) / 200;
    if (gapAheadOfPlayer > 4) mult *= 0.92;
  }
  return mult;
}
