// cars.js — the six cars of Graph Paper GP.
// Owns: car definitions (silhouette, colour, stat spread), shared car state,
// grid placement, and drawing one car. Each silhouette is a distinct filled
// path so the cars stay legible even at 26 px.

// Stat spreads: top/accel/grip multipliers, roughly +/-7%.
export const CAR_DEFS = [
  { name: 'Dart',    color: '#d23b2e', dark: '#8f2318', shape: 'dart',    top: 1.04, accel: 1.00, grip: 0.99, note: 'top speed' },
  { name: 'Brick',   color: '#2e6fd2', dark: '#1c4485', shape: 'brick',   top: 0.98, accel: 1.05, grip: 1.02, note: 'launch' },
  { name: 'Pod',     color: '#2e9e4f', dark: '#1c6332', shape: 'pod',     top: 1.00, accel: 0.99, grip: 1.06, note: 'grip' },
  { name: 'Chevron', color: '#e07b1f', dark: '#96500f', shape: 'chevron', top: 1.02, accel: 1.03, grip: 0.97, note: 'balanced' },
  { name: 'Wedge',   color: '#7a4fc0', dark: '#4d2f7d', shape: 'wedge',   top: 0.97, accel: 1.00, grip: 1.04, note: 'steady' },
  { name: 'Stump',   color: '#4a4a48', dark: '#262625', shape: 'stump',   top: 1.00, accel: 0.96, grip: 1.00, note: 'heavy' },
];

export const CAR_RADIUS = 13;

/** Fresh car state for every car on the grid. `ai` drivers get a skill spread. */
export function makeCars(track) {
  return CAR_DEFS.map((def, i) => {
    const slot = track.grid[i];
    return {
      def, index: i, isPlayer: i === 0,
      x: slot.x, y: slot.y, heading: slot.ang,
      vx: 0, vy: 0, fwd: 0, lat: 0,
      sIdx: track.nearest(slot.x, slot.y, -1).idx,
      lap: 0, started: false, total: 0, finished: false, finishTime: 0,
      boostT: 0, boostCd: 0, perfectT: 0,
      drifting: false, offroad: false, slipstream: false, slip: 0,
      px: slot.x, py: slot.y,           // previous pos (for skid segments)
      ai: {
        mult: [1.02, 0.99, 0.96, 0.94, 0.91][i - 1] ?? 1.0, // P2 fastest AI
        offset: (i % 2 === 0 ? 1 : -1) * (4 + i * 2.5),     // line offset, px
        noise: 0,
      },
      input: { throttle: 0, brake: 0, steer: 0, handbrake: false },
      gap: 0, pos: i + 1, bestLap: 0,
    };
  });
}

/** Put all cars back on the grid boxes for a fresh race. */
export function resetCarsToGrid(cars, track) {
  cars.forEach((car, i) => {
    const slot = track.grid[i];
    car.x = slot.x; car.y = slot.y; car.heading = slot.ang;
    car.vx = 0; car.vy = 0; car.fwd = 0; car.lat = 0;
    car.px = slot.x; car.py = slot.y;
    car.sIdx = track.nearest(slot.x, slot.y, -1).idx;
    car.prevS = car.sIdx;
    car.lap = 0; car.started = false; car.total = 0; car.finished = false; car.finishTime = 0;
    car.boostT = 0; car.boostCd = 0; car.perfectT = 0;
    car.drifting = false; car.offroad = false; car.slipstream = false;
    car.gap = 0; car.pos = i + 1; car.bestLap = 0;
    car.input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  });
}

/** Body path for one silhouette, centred on the car, nose pointing +x. */
function bodyPath(ctx, shape) {
  ctx.beginPath();
  switch (shape) {
    case 'dart': // sharp triangle
      ctx.moveTo(15, 0); ctx.lineTo(-11, -9); ctx.lineTo(-7, 0); ctx.lineTo(-11, 9);
      break;
    case 'brick': // rounded rectangle
      ctx.moveTo(12, -8); ctx.lineTo(12, 8); ctx.lineTo(-12, 8); ctx.lineTo(-12, -8);
      break;
    case 'pod': // capsule
      ctx.moveTo(8, -9); ctx.quadraticCurveTo(15, 0, 8, 9);
      ctx.lineTo(-8, 9); ctx.quadraticCurveTo(-15, 0, -8, -9);
      break;
    case 'chevron': // notched arrow
      ctx.moveTo(15, 0); ctx.lineTo(2, -10); ctx.lineTo(-4, -10); ctx.lineTo(-12, 0);
      ctx.lineTo(-4, 10); ctx.lineTo(2, 10);
      break;
    case 'wedge': // trapezoid, wide at the back
      ctx.moveTo(13, -6); ctx.lineTo(-12, -11); ctx.lineTo(-12, 11); ctx.lineTo(13, 6);
      break;
    case 'stump': // fat oval
    default:
      ctx.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2);
      break;
  }
  ctx.closePath();
}

/** Draw one car: offset shadow, four wheel nubs, body, outline, nose stripe. */
export function drawCar(ctx, car) {
  const { def } = car;
  ctx.save();
  ctx.translate(car.x, car.y);
  // 3 px offset shadow grounds the car on the paper.
  ctx.fillStyle = 'rgba(58, 58, 58, 0.25)';
  ctx.beginPath(); ctx.ellipse(3, 4, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(car.heading);
  // Wheel nubs.
  ctx.fillStyle = '#222';
  for (const [wx, wy] of [[8, -10], [8, 10], [-9, -10], [-9, 10]]) {
    ctx.fillRect(wx - 3, wy - 2.5, 6, 5);
  }
  // Body + 2 px darker outline.
  bodyPath(ctx, def.shape);
  ctx.fillStyle = def.color; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = def.dark; ctx.stroke();
  // White nose stripe so orientation reads at a glance.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(8, -2, 5, 4);
  ctx.restore();
}
