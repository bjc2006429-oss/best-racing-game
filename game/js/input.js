// input.js — keyboard + mouse state for Graph Paper GP.
// Owns: key bindings, held-key set, mouse position/buttons, click queue,
// and turning raw input into one driving command per car (keyboard wins
// over mouse; mouse is hold-to-throttle, steer toward the cursor).

export const KEY_UP = ['ArrowUp', 'KeyW'];
export const KEY_DOWN = ['ArrowDown', 'KeyS'];
export const KEY_LEFT = ['ArrowLeft', 'KeyA'];
export const KEY_RIGHT = ['ArrowRight', 'KeyD'];

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    mouse: { x: 0, y: 0, down: false, inside: false },
    clicks: [],          // {x, y, t} in logical canvas coords, consumed by main
    pressed: new Set(),  // keys pressed since last consume (edge-triggered)
    canvas,
  };

  const toLogical = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (clientX - r.left) * (960 / r.width),
      y: (clientY - r.top) * (710 / r.height),
    };
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!input.keys.has(e.code)) input.pressed.add(e.code);
    input.keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const p = toLogical(e.clientX, e.clientY);
    input.mouse.x = p.x; input.mouse.y = p.y; input.mouse.inside = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toLogical(e.clientX, e.clientY);
    input.mouse.x = p.x; input.mouse.y = p.y; input.mouse.down = true;
    input.clicks.push({ x: p.x, y: p.y, t: performance.now() });
  });
  window.addEventListener('mouseup', () => { input.mouse.down = false; });
  canvas.addEventListener('mouseleave', () => { input.mouse.inside = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return input;
}

/** True once for a key pressed since the last call; edge-triggered. */
export function wasPressed(input, code) {
  if (input.pressed.has(code)) { input.pressed.delete(code); return true; }
  return false;
}

export function consumeClicks(input) {
  const out = input.clicks;
  input.clicks = [];
  input.pressed.clear();
  return out;
}

const held = (input, codes) => codes.some((c) => input.keys.has(c));

/**
 * Driving command for the player car: { throttle 0..1, brake 0..1,
 * steer -1..1, handbrake bool }. Keyboard always wins; if no steering
 * key is held and the mouse button is down, the car steers at the cursor
 * and throttles — one-handed play.
 */
export function playerCommand(input, car, worldMouse) {
  const cmd = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const kbSteer = (held(input, KEY_RIGHT) ? 1 : 0) - (held(input, KEY_LEFT) ? 1 : 0);
  if (held(input, KEY_UP)) cmd.throttle = 1;
  if (held(input, KEY_DOWN)) cmd.brake = 1;
  if (input.keys.has('Space')) cmd.handbrake = true;
  cmd.steer = kbSteer;

  if (kbSteer === 0 && !held(input, KEY_UP) && !held(input, KEY_DOWN) && input.mouse.down && input.mouse.inside) {
    // Mouse-steer: point the car at the cursor (world coords), throttle on.
    const dx = worldMouse.x - car.x;
    const dy = worldMouse.y - car.y;
    const want = Math.atan2(dy, dx);
    let diff = want - car.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    cmd.steer = Math.max(-1, Math.min(1, diff * 2.2));
    cmd.throttle = 1;
  }
  return cmd;
}
