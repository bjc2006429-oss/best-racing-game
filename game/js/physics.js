// physics.js — the arcade slip model shared by player and AI alike.
// Owns: throttle/brake/steer/slip integration, drift + off-line penalties,
// boost pads, slipstream, and car-to-car circle collisions.
// The AI only ever outputs { throttle, brake, steer, handbrake } — it
// drives through exactly this code, so it can never cheat the handling.

import { CAR_RADIUS } from './cars.js';
import { WORLD_W, WORLD_H, ROAD_HALF, RESCUE_DIST } from './track.js';

const TOP_SPEED = 290;      // px/s
const ACCEL = 175;          // px/s^2 at full throttle
const BRAKE = 520;          // px/s^2
const REVERSE_TOP = 80;
const TURN_RATE = 2.6;      // rad/s
const GRIP_BASE = 7.0;      // 1/s lateral velocity decay, hooked up
const GRIP_DRIFT = 2.0;
const GRIP_HANDBRAKE = 1.1;
const SLIP_ANGLE = 0.35;    // rad: past this the car is drifting
const DRAG = ACCEL / (TOP_SPEED * TOP_SPEED); // quadratic drag -> top speed

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/** Is the car on a boost pad? Pads are oriented rectangles on the straights. */
function onPad(car, track) {
  for (const pad of track.pads) {
    const dx = car.x - pad.x, dy = car.y - pad.y;
    const along = dx * Math.cos(pad.ang) + dy * Math.sin(pad.ang);
    const across = -dx * Math.sin(pad.ang) + dy * Math.cos(pad.ang);
    if (Math.abs(along) < pad.halfLen && Math.abs(across) < pad.halfW) return true;
  }
  return false;
}

/** Slipstream: is another car within 90 px ahead of this one, in a +-12 deg cone? */
function slipstreaming(car, cars) {
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x, dy = other.y - car.y;
    const d = Math.hypot(dx, dy);
    if (d < 8 || d > 90) continue;
    const ang = Math.atan2(dy, dx);
    let diff = ang - car.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < 0.21) return true; // ~12 degrees
  }
  return false;
}

/**
 * Step one car one physics tick. Returns flags the effects layer reads:
 * { drifted, offroad, hitPad, boosting }.
 */
export function stepCar(car, dt, G) {
  const { track, cars } = G;
  const input = car.input;
  const def = car.def;

  car.px = car.x; car.py = car.y;
  car.boostCd = Math.max(0, car.boostCd - dt);
  car.boostT = Math.max(0, car.boostT - dt);
  car.perfectT = Math.max(0, car.perfectT - dt);

  // --- slipstream (affects drag and top speed this tick) ---
  car.slipstream = slipstreaming(car, cars);
  const top = TOP_SPEED * def.top * (car.slipstream ? 1.08 : 1.0);
  const dragK = DRAG * (car.slipstream ? 0.75 : 1.0);

  // --- forward speed ---
  let f = car.fwd;
  const boosting = car.boostT > 0 || car.perfectT > 0;
  if (input.throttle > 0) {
    f += ACCEL * def.accel * input.throttle * dt * (boosting ? 1.35 : 1.0);
  }
  if (input.brake > 0) {
    if (f > 5) f -= BRAKE * input.brake * dt;
    else f -= ACCEL * 0.55 * input.brake * dt; // slow reverse once stopped
  }
  f -= dragK * f * Math.abs(f) * dt; // quadratic drag
  if (input.throttle <= 0 && input.brake <= 0) f -= 22 * Math.sign(f) * dt; // rolling drag
  if (!boosting && f > top) f = Math.max(top, f - 260 * dt); // ease back to top speed
  if (boosting && f > top + 165) f = top + 165;
  f = clamp(f, -REVERSE_TOP, top + 170);

  // --- steering: turns at ~2.6 rad/s, steadier near top speed ---
  const speed01 = clamp(Math.abs(f) / TOP_SPEED, 0, 1);
  const moving = clamp(Math.abs(f) / 30, 0, 1);
  let turn = TURN_RATE * (1 - 0.45 * speed01) * input.steer;
  if (input.handbrake) turn *= 1.55;
  car.heading += turn * moving * (f >= 0 ? 1 : -1) * dt;

  // --- lateral grip: velocity lags the heading; the lag IS the drift ---
  const hx = Math.cos(car.heading), hy = Math.sin(car.heading);
  const fwdX = hx * f, fwdY = hy * f;
  let latX = car.vx - fwdX, latY = car.vy - fwdY;
  const latMag = Math.hypot(latX, latY);
  car.slip = Math.atan2(latMag, Math.abs(f) + 0.01);
  const wasDrifting = car.slip > SLIP_ANGLE && Math.abs(f) > 60;
  let grip = GRIP_BASE * def.grip;
  if (input.handbrake) grip = GRIP_HANDBRAKE;
  else if (wasDrifting) grip = GRIP_DRIFT;

  // --- off the road: grip halves, heavy drag, scribble marks ---
  const near = track.nearest(car.x, car.y, car.sIdx);
  car.sIdx = near.idx;
  car.offroad = near.dist > ROAD_HALF;
  if (car.offroad) {
    grip *= 0.55;
    f *= Math.exp(-0.8 * dt);
    // Soft spring beyond road + 70 px nudges stray cars back in.
    if (near.dist > RESCUE_DIST) {
      const p = track.pts[near.idx];
      const d = Math.hypot(p.x - car.x, p.y - car.y) || 1;
      car.vx += ((p.x - car.x) / d) * 300 * dt;
      car.vy += ((p.y - car.y) / d) * 300 * dt;
    }
  }
  if (wasDrifting) f *= Math.exp(-0.28 * dt); // drift scrubs speed

  // Recompose velocity: forward along heading + decaying lateral.
  const decay = Math.exp(-grip * dt);
  latX *= decay; latY *= decay;
  car.vx = fwdX + latX;
  car.vy = fwdY + latY;
  car.fwd = f;
  car.lat = latMag * decay;
  car.drifting = wasDrifting;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  // Keep cars on the sheet.
  car.x = clamp(car.x, 10, WORLD_W - 10);
  car.y = clamp(car.y, 10, WORLD_H - 10);

  // --- boost pad ---
  let hitPad = false;
  if (car.boostCd <= 0 && onPad(car, track)) {
    car.boostT = 0.8;
    car.boostCd = 5;
    hitPad = true;
  }

  return { drifted: wasDrifting, offroad: car.offroad, hitPad, boosting };
}

/** Pairwise circle collisions: push apart, trailing car loses 6% speed.
 * The speed cut is rate-limited per car (0.5 s): without it two cars
 * sharing a line grind each other to a crawl, one 6% cut per tick. */
export function collideCars(cars, onBump, now) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = CAR_RADIUS * 2;
      if (d >= min || d < 0.001) continue;
      const nx = dx / d, ny = dy / d;
      const push = (min - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Who is trailing? The one whose heading points less at the other.
      const aToward = (b.x - a.x) * Math.cos(a.heading) + (b.y - a.y) * Math.sin(a.heading);
      const bToward = (a.x - b.x) * Math.cos(b.heading) + (a.y - b.y) * Math.sin(b.heading);
      const trailing = aToward > bToward ? b : a;
      if (now === undefined || (trailing.bumpUntil ?? -1) <= now) {
        trailing.fwd *= 0.94;
        trailing.vx *= 0.94; trailing.vy *= 0.94;
        trailing.bumpUntil = (now ?? 0) + 0.5;
      }
      if (onBump) onBump((a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  }
}
