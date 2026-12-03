// effects.js — the sheet getting dirty, and everything that pops.
// Owns: the persistent skid-mark layer (an offscreen canvas the size of
// the world, painted once and kept — by lap three the hairpin is smudged
// black), exhaust puffs, eraser crumbs, scribble-star bumps, confetti,
// and screen shake. Skid marks live on the paper, not in the particle list.

import { WORLD_W, WORLD_H } from './track.js';

export function createEffects() {
  const marks = document.createElement('canvas');
  marks.width = WORLD_W;
  marks.height = WORLD_H;
  const fx = {
    marks, marksCtx: marks.getContext('2d'),
    particles: [],   // {x,y,vx,vy,life,maxLife,size,color,kind}
    shake: 0,
    confetti: [],    // {x,y,vx,vy,rot,vr,color,size}
  };
  return fx;
}

export function clearMarks(fx) {
  fx.marksCtx.clearRect(0, 0, WORLD_W, WORLD_H);
}

export function clearParticles(fx) {
  fx.particles.length = 0;
  fx.confetti.length = 0;
  fx.shake = 0;
}

/** One graphite skid segment between a rear wheel's last two positions. */
export function paintSkid(fx, x1, y1, x2, y2, alpha) {
  const ctx = fx.marksCtx;
  ctx.strokeStyle = `rgba(40, 40, 40, ${alpha})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Dark scribble where a car runs off the road — a messy little zigzag. */
export function paintScribble(fx, x, y) {
  const ctx = fx.marksCtx;
  ctx.strokeStyle = 'rgba(50, 45, 35, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const a = Math.random() * Math.PI * 2;
  ctx.moveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6);
  ctx.lineTo(x - Math.cos(a) * 6, y - Math.sin(a) * 6);
  ctx.moveTo(x + Math.cos(a + 1.2) * 5, y + Math.sin(a + 1.2) * 5);
  ctx.lineTo(x - Math.cos(a + 1.2) * 5, y - Math.sin(a + 1.2) * 5);
  ctx.stroke();
}

export function spawnPuff(fx, x, y) {
  if (fx.particles.length > 220) return;
  fx.particles.push({
    x, y, vx: (Math.random() - 0.5) * 14, vy: -14 - Math.random() * 10,
    life: 0, maxLife: 0.55, size: 3 + Math.random() * 3, color: '150,150,150', kind: 'puff',
  });
}

export function spawnCrumbs(fx, x, y) {
  for (let i = 0; i < 3; i += 1) {
    fx.particles.push({
      x, y, vx: (Math.random() - 0.5) * 120, vy: -30 - Math.random() * 90,
      life: 0, maxLife: 0.7, size: 2 + Math.random() * 2, color: '230,220,190', kind: 'crumb',
    });
  }
}

export function spawnBurst(fx, x, y) {
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
    fx.particles.push({
      x, y, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70,
      life: 0, maxLife: 0.35, size: 5 + Math.random() * 3, color: '58,58,58', kind: 'star',
    });
  }
  fx.shake = Math.max(fx.shake, 3);
}

export function spawnConfetti(fx) {
  const colors = ['#d23b2e', '#2e6fd2', '#2e9e4f', '#e07b1f', '#7a4fc0'];
  for (let i = 0; i < 130; i += 1) {
    fx.confetti.push({
      x: 60 + Math.random() * (WORLD_W - 120), y: -10 - Math.random() * 120,
      vx: (Math.random() - 0.5) * 30, vy: 55 + Math.random() * 70,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 6,
      color: colors[i % colors.length], size: 4 + Math.random() * 5,
    });
  }
}

export function updateEffects(fx, dt) {
  fx.shake = Math.max(0, fx.shake - dt * 14);
  for (const p of fx.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'crumb') p.vy += 260 * dt;
  }
  fx.particles = fx.particles.filter((p) => p.life < p.maxLife);
  for (const c of fx.confetti) {
    c.x += c.vx * dt + Math.sin(c.y * 0.05) * 12 * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
  }
  fx.confetti = fx.confetti.filter((c) => c.y < WORLD_H + 20);
}

/** Particles and confetti, drawn over the cars (marks are drawn by render). */
export function drawEffects(ctx, fx) {
  for (const p of fx.particles) {
    const a = 1 - p.life / p.maxLife;
    if (p.kind === 'star') {
      ctx.strokeStyle = `rgba(${p.color},${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - p.size, p.y);
      ctx.lineTo(p.x + p.size, p.y);
      ctx.moveTo(p.x, p.y - p.size);
      ctx.lineTo(p.x, p.y + p.size);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(${p.color},${a * 0.7})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.kind === 'puff' ? 1 + p.life : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const c of fx.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
}
