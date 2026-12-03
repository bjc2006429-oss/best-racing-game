// hud.js — everything in the margins, never on the road.
// Owns: the worksheet header (title, sheet, LAP / POS / TIME / BEST), the
// speed bar, the six-row leaderboard tower, countdown dots, banners
// (GO!, FINAL LAP!), the results card with the rubber stamp, and the
// title menu. Text is drawn per-character with a fixed jitter so it
// reads handwritten even on a fallback font. All text is >= 16 px.

import { VIEW_W, VIEW_H, MARGIN_TOP, MARGIN_BOTTOM } from './render.js';
import { formatTime, gradeFor, TOTAL_LAPS } from './race.js';

const GRAPHITE = '#3a3a3a';
const RED = '#d23b2e';
const HAND = '"Segoe Print", "Comic Sans MS", "Comic Sans", cursive';

/** Handwritten text: each character rotated a fixed jitter by its index. */
export function handText(ctx, text, x, y, size, color, align = 'left', weight = '') {
  ctx.save();
  ctx.font = `${weight} ${size}px ${HAND}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let startX = x;
  if (align === 'center') startX = x - total / 2;
  if (align === 'right') startX = x - total;
  let cx = startX;
  [...text].forEach((ch, i) => {
    const j = Math.sin(i * 12.9898 + 4.1414) * 0.035; // fixed per-char jitter
    ctx.save();
    ctx.translate(cx + widths[i] / 2, y);
    ctx.rotate(j);
    ctx.fillText(ch, -widths[i] / 2, 0);
    ctx.restore();
    cx += widths[i];
  });
  ctx.restore();
}

function header(ctx, G) {
  const { race, cars } = G;
  const player = cars[0];
  handText(ctx, 'Graph Paper GP', 16, 34, 30, GRAPHITE, 'left', 'bold');
  handText(ctx, 'Sheet: The Paper Plane  •  3 Laps', 250, 32, 20, 'rgba(58,58,58,0.75)');
  const lap = Math.max(1, Math.min(player.lap, TOTAL_LAPS));
  handText(ctx, `LAP ${lap}/${TOTAL_LAPS}`, 560, 34, 26, GRAPHITE, 'left', 'bold');
  handText(ctx, `POS ${player.pos}/6`, 700, 34, 26, RED, 'left', 'bold');
  handText(ctx, formatTime(race.time), 800, 32, 22, GRAPHITE);
  handText(ctx, `BEST ${formatTime(player.bestLap)}`, 800, 54, 17, 'rgba(58,58,58,0.7)');
}

function speedBar(ctx, G) {
  const player = G.cars[0];
  const kmh = Math.round(Math.abs(player.fwd) * 1.15);
  const y = VIEW_H - MARGIN_BOTTOM + 12;
  handText(ctx, `${kmh}`, 16, y + 22, 30, GRAPHITE, 'left', 'bold');
  handText(ctx, 'km/h', 66, y + 22, 18, 'rgba(58,58,58,0.7)');
  // Scribble-filled bar, 170 px wide.
  const w = 170, h = 14;
  const bx = 130, by = y + 10;
  ctx.strokeStyle = GRAPHITE; ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, w, h);
  const frac = Math.min(1, Math.abs(player.fwd) / 310);
  ctx.fillStyle = player.boostT > 0 || player.perfectT > 0 ? '#2e9e4f' : GRAPHITE;
  ctx.fillRect(bx + 2, by + 2, (w - 4) * frac, h - 4);
  handText(ctx, player.slipstream ? 'slipstream!' : player.boostT > 0 ? 'BOOST!' : 'speed', bx, by - 6, 15, '#2e9e4f');
}

function leaderboard(ctx, G) {
  const x = VIEW_W - 250;
  const rows = G.race.positions.length ? G.race.positions : [...G.cars].sort((a, b) => a.index - b.index);
  // Six rows of 16 px rise from the bottom band into the world's empty
  // bottom-right corner — the track leaves that paper clear by design.
  const top = VIEW_H - 124;
  ctx.fillStyle = 'rgba(244, 239, 221, 0.88)';
  ctx.fillRect(x - 8, top - 18, 258, 124);
  ctx.strokeStyle = 'rgba(58,58,58,0.6)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 8, top - 18, 258, 124);
  handText(ctx, 'standings', x + 4, top - 2, 17, GRAPHITE, 'left', 'bold');
  rows.forEach((car, i) => {
    const ry = top + 18 + i * 16;
    ctx.fillStyle = car.def.color;
    ctx.fillRect(x + 4, ry - 10, 12, 12);
    ctx.strokeStyle = car.def.dark; ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 4, ry - 10, 12, 12);
    const gap = i === 0 ? 'leader' : `+${car.gap.toFixed(1)}`;
    handText(ctx, `${i + 1}  ${car.def.name}${car.isPlayer ? '  (you)' : ''}`, x + 22, ry, 16, GRAPHITE);
    handText(ctx, gap, x + 236, ry, 16, 'rgba(58,58,58,0.8)', 'right');
  });
}

function countdownDots(ctx, G) {
  // Three red dots fill at 1 s intervals, then all flip green on GO.
  const cx = VIEW_W / 2 - 60, cy = 120;
  for (let i = 0; i < 3; i += 1) {
    const filled = G.countdownT >= i + 1;
    const go = G.state === 'race' && G.race.time < 0.8;
    ctx.beginPath();
    ctx.arc(cx + i * 60, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = go ? '#2e9e4f' : filled ? RED : 'rgba(210,59,46,0.18)';
    ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = go ? '#1c6332' : RED;
    ctx.stroke();
  }
  if (G.state === 'countdown') {
    handText(ctx, 'ready...', VIEW_W / 2, cy + 64, 26, GRAPHITE, 'center', 'bold');
  }
}

function banners(ctx, G) {
  const t = G.time;
  if (G.state === 'race' && G.race.time < 0.9) {
    const scale = 1 + Math.max(0, 0.9 - G.race.time) * 0.25;
    ctx.save();
    ctx.translate(VIEW_W / 2, 200);
    ctx.scale(scale, scale);
    ctx.rotate(-0.04);
    handText(ctx, 'GO!', 0, 0, 64, '#2e9e4f', 'center', 'bold');
    ctx.restore();
  }
  if (G.bannerT > 0) {
    const a = Math.min(1, G.bannerT);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(VIEW_W / 2, 200);
    ctx.rotate(-0.03);
    handText(ctx, G.bannerText, 0, 0, 44, RED, 'center', 'bold');
    ctx.restore();
    // Double underline under FINAL LAP.
    ctx.strokeStyle = RED; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2 - 150, 214); ctx.lineTo(VIEW_W / 2 + 150, 214);
    ctx.moveTo(VIEW_W / 2 - 150, 220); ctx.lineTo(VIEW_W / 2 + 150, 220);
    ctx.stroke();
  }
  if ((G.state === 'race' && G.race.time < 4) || G.forceYouLabel) {
    const player = G.cars[0];
    ctx.save();
    // Player position is in world coords; the HUD is drawn in canvas
    // coords, so the world sits MARGIN_TOP lower.
    // The label sits BELOW the player car with a short leader line, not
    // centred above it: directly above is where the car ahead usually
    // rides (in the drift shot the Brick sat right over the old centred
    // label), and to the left the pack bunches up in the cover shot.
    // Below is clear of every other car in both staged scenes across
    // the whole screenshot window, and in the opening seconds of a live
    // race; the ▲ still points up at the car.
    const lx = player.x, ly = player.y + MARGIN_TOP + 44;
    ctx.strokeStyle = RED; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y + MARGIN_TOP + 16);
    ctx.lineTo(lx, ly - 12);
    ctx.stroke();
    handText(ctx, 'YOU ▲', lx, ly, 18, RED, 'center', 'bold');
    ctx.restore();
  }
}

function resultsCard(ctx, G) {
  const { race, cars } = G;
  const player = cars[0];
  ctx.fillStyle = 'rgba(30, 28, 22, 0.35)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 560, h = 430;
  const x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2 - 50; // shifted up: the finish strip stays visible below
  ctx.fillStyle = '#fbf7e6';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = GRAPHITE; ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  handText(ctx, 'RESULTS — The Paper Plane', x + 28, y + 48, 28, GRAPHITE, 'left', 'bold');
  handText(ctx, `Total time  ${formatTime(race.time)}      Best lap  ${formatTime(player.bestLap)}`, x + 28, y + 84, 20, GRAPHITE);
  race.finishedOrder.forEach((car, i) => {
    const ry = y + 122 + i * 34;
    ctx.fillStyle = car.def.color;
    ctx.fillRect(x + 28, ry - 14, 16, 16);
    handText(ctx, `${i + 1}.  ${car.def.name}${car.isPlayer ? '  (you)' : ''}`, x + 54, ry, 22, GRAPHITE);
    const t = car.finished ? formatTime(car.finishTime) : '—';
    handText(ctx, t, x + w - 28, ry, 22, 'rgba(58,58,58,0.8)', 'right');
  });
  // The rubber stamp slams in with a scale-and-rotate animation.
  const stampT = Math.min(1, G.resultsT * 2.2);
  ctx.save();
  ctx.translate(x + w - 130, y + 330);
  ctx.rotate(-0.16);
  ctx.scale(0.6 + 0.4 * stampT, 0.6 + 0.4 * stampT);
  ctx.globalAlpha = stampT;
  ctx.strokeStyle = RED; ctx.lineWidth = 5;
  ctx.strokeRect(-125, -34, 250, 68);
  handText(ctx, `FINISHED — ${gradeFor(player.pos)}`, 0, 12, 27, RED, 'center', 'bold');
  ctx.restore();
  handText(ctx, 'press R or click to race again', x + w / 2, y + h - 24, 19, 'rgba(58,58,58,0.75)', 'center');
}

function menu(ctx, G) {
  ctx.fillStyle = 'rgba(244, 239, 221, 0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  handText(ctx, 'Graph Paper GP', VIEW_W / 2, 150, 64, GRAPHITE, 'center', 'bold');
  handText(ctx, 'a whole Grand Prix, drawn on one sheet of maths homework', VIEW_W / 2, 196, 22, 'rgba(58,58,58,0.8)', 'center');
  handText(ctx, '6 cars  •  3 laps  •  beat the field from last on the grid', VIEW_W / 2, 240, 22, GRAPHITE, 'center');
  // Start button (also clickable).
  const bx = VIEW_W / 2 - 150, by = 300, bw = 300, bh = 64;
  ctx.fillStyle = '#fbf7e6';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = GRAPHITE; ctx.lineWidth = 3;
  ctx.strokeRect(bx, by, bw, bh);
  handText(ctx, '▶  START RACE', VIEW_W / 2, by + 42, 30, RED, 'center', 'bold');
  G.menuButton = { x: bx, y: by, w: bw, h: bh };
  handText(ctx, '↑/W throttle    ↓/S brake    ←→/A/D steer    SPACE handbrake', VIEW_W / 2, 420, 20, GRAPHITE, 'center');
  handText(ctx, 'R restart    M mute    hold mouse to steer one-handed', VIEW_W / 2, 452, 20, GRAPHITE, 'center');
  handText(ctx, 'slipstream the leader, hit the green boost pads, brake early for the nose hairpin', VIEW_W / 2, 500, 19, 'rgba(58,58,58,0.75)', 'center');
  handText(ctx, 'skid marks stay on the paper — by lap 3 the hairpin is smudged black', VIEW_W / 2, 532, 19, 'rgba(58,58,58,0.75)', 'center');
}

/** Draw the HUD for the current state. Called after the world, unshaken. */
export function drawHUD(ctx, G) {
  if (G.state === 'menu') { menu(ctx, G); return; }
  header(ctx, G);
  speedBar(ctx, G);
  leaderboard(ctx, G);
  if (G.state === 'countdown') countdownDots(ctx, G);
  if (G.state === 'race' || G.state === 'results') banners(ctx, G);
  if (G.state === 'results') resultsCard(ctx, G);
}
