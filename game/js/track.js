// track.js — track data and geometry for Graph Paper GP.
// A layout is just waypoints; everything else (dense centreline, curvature,
// safe speeds, normals, grid slots, boost pads, braking dots) derives here.
// The Paper Plane: nose hairpin at the right tip, long top straight, two
// wingtip sweepers and a two-apex tail notch on the left.

export const WORLD_W = 960;
export const WORLD_H = 600;
export const ROAD_HALF = 28;      // road half-width in px
export const RESCUE_DIST = 98;    // road + 70: soft spring pulls cars back

// Waypoints of "The Paper Plane", clockwise, y down. The nose points right.
const WAYPOINTS = [
  [430, 470], [640, 455], [790, 400], [870, 340], [900, 300], // bottom edge -> nose
  [870, 262], [760, 215], [560, 165], [330, 115],             // top leading edge
  [210, 120], [165, 180], [185, 255], [300, 300],             // top wingtip + notch in
  [185, 345], [165, 420], [210, 480], [300, 500],             // notch out + bottom wingtip
];

const SPACING = 8;          // dense sample spacing, px
export { SPACING };
const LAT_ACC = 330;        // lateral accel the safe-speed curve assumes
const SAFE_MIN = 95;
const SAFE_MAX = 290;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function densify(waypoints, spacing) {
  const n = waypoints.length;
  // Fine Catmull-Rom samples (~2 px apart) around the closed loop.
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = waypoints[(i - 1 + n) % n];
    const p1 = waypoints[i];
    const p2 = waypoints[(i + 1) % n];
    const p3 = waypoints[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / 2));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Walk the closed polyline, emitting one point every `spacing` px.
  const pts = [{ x: raw[0][0], y: raw[0][1] }];
  let prev = raw[0];
  let acc = 0;
  for (let i = 1; i <= raw.length; i += 1) {
    const cur = raw[i % raw.length];
    let dx = cur[0] - prev[0], dy = cur[1] - prev[1];
    let d = Math.hypot(dx, dy);
    while (acc + d >= spacing && d > 0.0001) {
      const t = (spacing - acc) / d;
      const nx = prev[0] + dx * t, ny = prev[1] + dy * t;
      pts.push({ x: nx, y: ny });
      dx = cur[0] - nx; dy = cur[1] - ny; d = Math.hypot(dx, dy);
      prev = [nx, ny];
      acc = 0;
    }
    acc += d;
    prev = cur;
  }
  return pts;
}

function wrap(i, n) { return ((i % n) + n) % n; }

export function buildTrack() {
  const pts = densify(WAYPOINTS, SPACING);
  const N = pts.length;

  // Heading, curvature (smoothed over +-3 samples) and safe speed per point.
  for (let i = 0; i < N; i += 1) {
    const a = pts[wrap(i - 1, N)], b = pts[wrap(i + 1, N)];
    pts[i].ang = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < N; i += 1) {
    let dAng = 0;
    for (let k = -3; k < 3; k += 1) {
      let d = pts[wrap(i + k + 1, N)].ang - pts[wrap(i + k, N)].ang;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      dAng += d;
    }
    const ds = 6 * SPACING;
    pts[i].curv = dAng / ds; // 1/px, signed
    const v = Math.sqrt(LAT_ACC / Math.max(Math.abs(pts[i].curv), 0.0004));
    pts[i].safe = Math.max(SAFE_MIN, Math.min(SAFE_MAX, v));
    pts[i].nx = -Math.sin(pts[i].ang); // left normal
    pts[i].ny = Math.cos(pts[i].ang);
  }

  // Finish line: the waypoint closest to the start/finish marker (430, 470).
  let finishIdx = 0, best = Infinity;
  for (let i = 0; i < N; i += 1) {
    const d = Math.hypot(pts[i].x - 430, pts[i].y - 470);
    if (d < best) { best = d; finishIdx = i; }
  }
  // Hairpin: sharpest curvature in the right-hand third of the sheet.
  let hairpinIdx = finishIdx, hair = 0;
  for (let i = 0; i < N; i += 1) {
    if (pts[i].x > 700 && Math.abs(pts[i].curv) > hair) { hair = Math.abs(pts[i].curv); hairpinIdx = i; }
  }
  // Tail notch apexes: the two local curvature peaks on the left side.
  const notchIdx = [];
  for (let i = 0; i < N; i += 1) {
    if (pts[i].x < 340 && Math.abs(pts[i].curv) > 0.008) notchIdx.push(i);
  }

  const at = (i) => pts[wrap(i, N)];
  const nearPoint = (x, y) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < N; i += 1) {
      const d = Math.hypot(pts[i].x - x, pts[i].y - y);
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };

  // Grid slots: six boxes just behind the line, two abreast (three rows,
  // 12 samples / 96 px apart) so the whole field fits on the bottom
  // straight and is ~1 s nose-to-tail at the start.
  const grid = [];
  for (let k = 0; k < 6; k += 1) {
    const row = Math.floor(k / 2);
    const side = k % 2 === 0 ? 1 : -1;
    const p = at(finishIdx - 10 - row * 12);
    grid.push({ x: p.x + p.nx * side * 15, y: p.y + p.ny * side * 15, ang: p.ang, label: `P${k + 1}` });
  }

  // Boost pads: one on the top straight, one on the bottom straight.
  const pads = [
    { idx: nearPoint(560, 165), halfLen: 38 },
    { idx: nearPoint(640, 455), halfLen: 38 },
  ].map((p) => {
    const c = at(p.idx);
    return { x: c.x, y: c.y, ang: c.ang, halfLen: p.halfLen, halfW: ROAD_HALF, idx: p.idx };
  });

  // Braking dots before the hairpin, on the approach straight.
  const brakeDots = [-28, -48, -68].map((off) => {
    const p = at(hairpinIdx + off);
    return { x: p.x, y: p.y };
  });

  // Kerb zones: samples where the road bends hard enough for pencil ticks.
  const kerbs = [];
  for (let i = 0; i < N; i += 1) {
    if (Math.abs(pts[i].curv) > 0.0075) kerbs.push(i);
  }

  const track = {
    pts, N, finishIdx, hairpinIdx, notchIdx, grid, pads, brakeDots, kerbs,
    length: N * SPACING,
    at, nearPoint,
    /**
     * Nearest centreline sample to (x, y). Searches a window around
     * lastIdx (cars move a few px per step); full scan when lastIdx < 0.
     * Returns { idx, dist, side } where side is signed lateral offset.
     */
    nearest(x, y, lastIdx) {
      if (lastIdx === undefined || lastIdx < 0) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < N; i += 1) {
          const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
          if (d < bd) { bd = d; bi = i; }
        }
        const p = pts[bi];
        return { idx: bi, dist: Math.sqrt(bd), side: (x - p.x) * p.nx + (y - p.y) * p.ny };
      }
      let bi = lastIdx, bd = Infinity;
      for (let k = -90; k <= 90; k += 1) {
        const i = wrap(lastIdx + k, N);
        const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
      const p = pts[bi];
      return { idx: bi, dist: Math.sqrt(bd), side: (x - p.x) * p.nx + (y - p.y) * p.ny };
    },
  };
  return track;
}
