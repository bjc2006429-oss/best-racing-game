// render.js — drawing the sheet.
// Owns: the baked paper background (cream, grid, margin doodles), the track
// ribbon with graphite edges and kerb ticks, boost pads, grid boxes, the
// checkered finish, and the world draw order (paper -> ribbon -> marks ->
// pads -> grid -> finish -> cars -> particles, under a shake translate).
// The HUD lives in hud.js and is drawn last, unshaken, in the margins.

import { WORLD_W, WORLD_H, ROAD_HALF } from './track.js';
import { drawCar } from './cars.js';
import { drawEffects } from './effects.js';

export const VIEW_W = 960;
export const VIEW_H = 710;
export const MARGIN_TOP = 64;    // world sits between the two margin bands
export const MARGIN_BOTTOM = 46;

const PAPER = '#f4efdd';
const PAPER_DARK = '#ece5c9';
const GRAPHITE = '#3a3a3a';
const GRID_LINE = 'rgba(120, 140, 170, 0.20)';

/** Bake the static paper once: cream, grid, margin rule, doodles. */
export function bakePaper() {
  const c = document.createElement('canvas');
  c.width = VIEW_W; c.height = VIEW_H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Graph-paper grid across the world band, faint blue-grey.
  ctx.strokeStyle = GRID_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= WORLD_W; x += 24) { ctx.moveTo(x, MARGIN_TOP); ctx.lineTo(x, MARGIN_TOP + WORLD_H); }
  for (let y = MARGIN_TOP; y <= MARGIN_TOP + WORLD_H; y += 24) { ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); }
  ctx.stroke();

  // Margin rule: a red line under the header, like a worksheet.
  ctx.strokeStyle = 'rgba(210, 90, 80, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, MARGIN_TOP - 6); ctx.lineTo(VIEW_W, MARGIN_TOP - 6); ctx.stroke();

  // Trackside doodles: coffee ring by the bottom sweeper, a star, arrows.
  ctx.strokeStyle = 'rgba(120, 85, 40, 0.35)';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(150, MARGIN_TOP + 520, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(150, MARGIN_TOP + 520, 20, 0.4, Math.PI * 1.4); ctx.stroke();

  ctx.strokeStyle = 'rgba(58, 58, 58, 0.45)';
  ctx.lineWidth = 2;
  star(ctx, 905, MARGIN_TOP + 90, 14);
  star(ctx, 60, MARGIN_TOP + 150, 10);
  // Margin arrows pointing at the action.
  arrow(ctx, 30, MARGIN_TOP + 300, 52, MARGIN_TOP + 300);
  ctx.font = 'italic 20px "Segoe Print", "Comic Sans MS", cursive';
  ctx.fillStyle = 'rgba(58, 58, 58, 0.5)';
  ctx.fillText('vroom!', 36, MARGIN_TOP + 96);
  ctx.fillText('no brakes??', 700, MARGIN_TOP + 560);
  ctx.fillText('homework due Fri', 760, MARGIN_TOP + 60);
  return c;
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}

function arrow(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 10 * Math.cos(a - 0.4), y2 - 10 * Math.sin(a - 0.4));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 10 * Math.cos(a + 0.4), y2 - 10 * Math.sin(a + 0.4));
  ctx.stroke();
}

/** The centreline as a Path2D, reused for ribbon, edges and fold line. */
function centrePath(track) {
  const p = new Path2D();
  const pts = track.pts;
  p.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) p.lineTo(pts[i].x, pts[i].y);
  p.closePath();
  return p;
}

function drawTrack(ctx, track) {
  const path = centrePath(track);
  // Graphite under-stroke, then a cream ribbon on top: 3 px drawn edges.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = GRAPHITE; ctx.lineWidth = ROAD_HALF * 2 + 6;
  ctx.stroke(path);
  ctx.strokeStyle = '#fbf7e6'; ctx.lineWidth = ROAD_HALF * 2;
  ctx.stroke(path);
  // Faint dashed centre "fold line".
  ctx.strokeStyle = 'rgba(58, 58, 58, 0.30)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 18]);
  ctx.stroke(path);
  ctx.setLineDash([]);

  // Kerb hatching: pencil ticks on the outer edge where the road bends hard.
  ctx.strokeStyle = GRAPHITE;
  ctx.lineWidth = 2.5;
  for (const i of track.kerbs) {
    const p = track.pts[i];
    // Inside of the turn is toward the centre of curvature: the side the
    // heading is turning toward. Ticks go on the opposite (outer) side.
    const side = p.curv > 0 ? -1 : 1;
    const ox = p.nx * side, oy = p.ny * side;
    const x1 = p.x + ox * (ROAD_HALF - 2), y1 = p.y + oy * (ROAD_HALF - 2);
    const x2 = p.x + ox * (ROAD_HALF + 9), y2 = p.y + oy * (ROAD_HALF + 9);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  // Braking dots before the hairpin, then a tiny handwritten "brake!".
  ctx.fillStyle = GRAPHITE;
  for (const d of track.brakeDots) {
    ctx.beginPath(); ctx.arc(d.x, d.y, 5, 0, Math.PI * 2); ctx.fill();
  }
  const first = track.brakeDots[0];
  ctx.save();
  ctx.translate(first.x - 8, first.y - 26);
  ctx.rotate(-0.12);
  ctx.font = 'italic 19px "Segoe Print", "Comic Sans MS", cursive';
  ctx.fillStyle = GRAPHITE;
  ctx.fillText('brake!', 0, 0);
  ctx.restore();
}

function drawPads(ctx, track, time) {
  for (const pad of track.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.ang);
    // Green dashed chevron strip across the road.
    ctx.strokeStyle = '#2e9e4f';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 30; // chevrons crawl forward — it reads as speed
    ctx.strokeRect(-pad.halfLen, -pad.halfW + 4, pad.halfLen * 2, (pad.halfW - 4) * 2);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(46, 158, 79, 0.16)';
    ctx.fillRect(-pad.halfLen, -pad.halfW + 4, pad.halfLen * 2, (pad.halfW - 4) * 2);
    ctx.fillStyle = '#2e9e4f';
    for (const cx of [-18, 0, 18]) {
      ctx.beginPath();
      ctx.moveTo(cx - 7, -14); ctx.lineTo(cx + 5, 0); ctx.lineTo(cx - 7, 14);
      ctx.lineTo(cx - 1, 14); ctx.lineTo(cx + 11, 0); ctx.lineTo(cx - 1, -14);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawGridBoxes(ctx, track, state, time) {
  for (const slot of track.grid) {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(slot.ang);
    ctx.strokeStyle = 'rgba(58, 58, 58, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(-17, -14, 34, 28);
    ctx.setLineDash([]);
    ctx.restore();
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(-0.06);
    ctx.font = 'bold 15px "Segoe Print", "Comic Sans MS", cursive';
    ctx.fillStyle = GRAPHITE;
    ctx.textAlign = 'center';
    ctx.fillText(slot.label, 0, -20);
    ctx.restore();
  }
}

function drawFinish(ctx, track, flash) {
  const p = track.at(track.finishIdx);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);
  // 2 x 8 checkered strip straddling the road.
  const cell = ROAD_HALF / 2; // 14 px: 4 rows across the road, 8 along it
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#1c1c1c' : '#ffffff';
      ctx.fillRect(-16 + c * 4, -ROAD_HALF + r * cell, 4, cell);
    }
  }
  if (flash > 0) {
    ctx.fillStyle = `rgba(210, 59, 46, ${flash * 0.5})`;
    ctx.fillRect(-16, -ROAD_HALF, 32, ROAD_HALF * 2);
  }
  ctx.restore();
  // Flag-on-a-stick doodle at the roadside.
  ctx.save();
  ctx.translate(p.x + p.nx * (ROAD_HALF + 14), p.y + p.ny * (ROAD_HALF + 14));
  ctx.strokeStyle = GRAPHITE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -26); ctx.stroke();
  ctx.fillStyle = '#d23b2e';
  ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(16, -21); ctx.lineTo(0, -16); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** Speed streaks behind fast cars; converging streaks while slipstreaming. */
function drawStreaks(ctx, cars) {
  for (const car of cars) {
    const speed = Math.abs(car.fwd);
    if (speed < 190) continue;
    const a = 0.28 * Math.min(1, (speed - 190) / 100);
    const hx = Math.cos(car.heading), hy = Math.sin(car.heading);
    const px = -hy, py = hx;
    ctx.strokeStyle = `rgba(58, 58, 58, ${a})`;
    ctx.lineWidth = 2;
    const len = 14 + (speed - 190) * 0.16;
    for (const off of [-8, 0, 8]) {
      const x1 = car.x - hx * 14 + px * off, y1 = car.y - hy * 14 + py * off;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - hx * len, y1 - hy * len);
      ctx.stroke();
    }
  }
}

/** The whole world, in world coords (translate by MARGIN_TOP first). */
export function drawWorld(ctx, G, paper) {
  const { track, cars, effects, state } = G;
  ctx.save();
  if (effects.shake > 0.2) {
    const m = effects.shake;
    ctx.translate((Math.random() - 0.5) * m * 2, (Math.random() - 0.5) * m * 2);
  }
  ctx.drawImage(paper, 0, -MARGIN_TOP);
  drawTrack(ctx, track);
  // Persistent marks sit on the road, under the cars.
  ctx.drawImage(effects.marks, 0, 0);
  drawPads(ctx, track, G.time);
  if (state === 'menu' || state === 'countdown' || (state === 'race' && G.race.time < 0.5)) drawGridBoxes(ctx, track, state, G.time);
  drawFinish(ctx, track, G.finishFlash || 0);
  drawStreaks(ctx, cars);
  // Cars, slowest first so the leader draws on top in a pile-up.
  const order = [...cars].sort((a, b) => a.total - b.total);
  for (const car of order) drawCar(ctx, car);
  drawEffects(ctx, effects);
  ctx.restore();
}
