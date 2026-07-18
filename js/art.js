'use strict';
/* ============================================================
   SKATE OR DIE — art layer
   Hand-drawn sketchy rendering: every line is double-stroked
   with seeded jitter that re-rolls a few times a second, so the
   whole game "boils" like hand-drawn animation.
   Also: baked environments, character/enemy/NPC art, FX helpers.
   ============================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;
const ARENA = { x: 56, y: 100, w: W - 112, h: H - 176 };
const WALL_H = 54;
const DOOR_SLOTS = [W / 2 - 250, W / 2, W / 2 + 250];
const TAU = Math.PI * 2;

// ---------- math ----------
const rand  = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick  = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp  = (a, b, t) => a + (b - a) * t;
const dist  = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const angTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);

function ptSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  return { d: dist(px, py, x1 + dx * t, y1 + dy * t), t };
}

// ---------- palette ----------
const COL = {
  bg: '#0b0614', floor: '#1b1130', slab: '#241743', slabHi: '#2c1e52', crack: '#120a20',
  wall: '#241335', wallEdge: '#3c2158', ink: '#efe8d5', inkDim: '#8f8676',
  bone: '#efe8d5', boneShade: '#b9b09a',
  deck: '#7c4a2b', grip: '#31241b', deckUnder: '#ff5ce1',
  flip: '#ffcf4d', grind: '#52e8ff', grab: '#ff5ce1',
  hp: '#ff4d6a', hpDark: '#4d1220',
  gold: '#ffd98a', moss: '#3f7d5a', mush: '#7dffc8',
  text: '#efe9ff', eye: '#52e8ff',
};
const RGB = {
  flip: '255,207,77', grind: '82,232,255', grab: '255,92,225',
  flame: '255,150,60', mush: '125,255,200', portal: '170,110,255',
  gold: '255,217,138', hp: '255,77,106', bone: '239,232,213',
};
const FONT = (s, w) => (w || 'bold ') + s + "px 'Chalkboard SE','Comic Sans MS','Segoe Print',cursive";

// ---------- wobble (hand-drawn boil) ----------
let wobSeed = 0, _wobAcc = 0;
function updateWobble(dt) {
  _wobAcc += dt;
  if (_wobAcc > 0.12) { wobSeed = (wobSeed + 1) % 977; _wobAcc = 0; }
}
function srnd(seed) {
  const x = Math.sin(seed * 127.1 + wobSeed * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
const jit = (seed, amp) => (srnd(seed) - 0.5) * amp;

// ---------- sketchy primitives (draw to tctx so we can bake) ----------
let tctx = ctx;
function withCtx(g, fn) { const k = tctx; tctx = g; fn(); tctx = k; }

function skLine(x1, y1, x2, y2, w, color, seed = 0) {
  const g = tctx;
  g.strokeStyle = color; g.lineCap = 'round';
  for (let p = 0; p < 2; p++) {
    const s = seed * 7.13 + p * 3.77 + 11;
    g.lineWidth = Math.max(0.6, w * (p ? 0.55 : 1));
    g.beginPath();
    g.moveTo(x1 + jit(s, 2.2), y1 + jit(s + 1, 2.2));
    g.quadraticCurveTo((x1 + x2) / 2 + jit(s + 2, 4), (y1 + y2) / 2 + jit(s + 3, 4),
                       x2 + jit(s + 4, 2.2), y2 + jit(s + 5, 2.2));
    g.stroke();
  }
}

function skPath(pts, o = {}) {
  const g = tctx;
  const { w = 2.5, color = COL.ink, seed = 0, close = false, fill = null } = o;
  if (fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fill();
  }
  if (!color) return;
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let p = 0; p < 2; p++) {
    const s = seed * 5.7 + p * 13.3 + 3;
    g.lineWidth = Math.max(0.6, w * (p ? 0.55 : 1));
    g.beginPath();
    g.moveTo(pts[0][0] + jit(s, 2), pts[0][1] + jit(s + 1, 2));
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + jit(s + i * 2, 2.4), pts[i][1] + jit(s + i * 2 + 1, 2.4));
    if (close) g.closePath();
    g.stroke();
  }
}

function skCircle(x, y, r, o = {}) {
  const g = tctx;
  const { w = 2.5, color = COL.ink, seed = 0, fill = null } = o;
  if (fill) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  if (!color) return;
  g.strokeStyle = color; g.lineCap = 'round';
  for (let p = 0; p < 2; p++) {
    const s = seed * 9.31 + p * 4.9 + 5;
    g.lineWidth = Math.max(0.6, w * (p ? 0.55 : 1));
    const a0 = srnd(s) * TAU, rr = Math.max(1, r + jit(s + 1, Math.max(1.2, r * 0.09)));
    g.beginPath();
    g.arc(x + jit(s + 2, 1.6), y + jit(s + 3, 1.6), rr, a0, a0 + TAU * 1.06);
    g.stroke();
  }
}

function skEllipse(x, y, rx, ry, o = {}) {
  const g = tctx;
  const { w = 2.5, color = COL.ink, seed = 0, fill = null, rot = 0 } = o;
  if (fill) { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); }
  if (!color) return;
  g.strokeStyle = color; g.lineCap = 'round';
  for (let p = 0; p < 2; p++) {
    const s = seed * 6.77 + p * 8.1 + 2;
    g.lineWidth = Math.max(0.6, w * (p ? 0.55 : 1));
    const a0 = srnd(s) * TAU;
    g.beginPath();
    g.ellipse(x + jit(s, 1.6), y + jit(s + 1, 1.6), Math.max(1, rx + jit(s + 2, rx * 0.08)),
              Math.max(1, ry + jit(s + 3, ry * 0.08)), rot, a0, a0 + TAU * 1.06);
    g.stroke();
  }
}

function skRect(x, y, w, h, o = {}) {
  skPath([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { close: true, ...o });
}

function glow(x, y, r, rgb, a) {
  const g = tctx;
  if (r <= 0 || a <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
  gr.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

function shadowBlob(x, y, rx, ry) {
  const g = tctx;
  g.fillStyle = 'rgba(4,2,10,0.5)';
  g.beginPath(); g.ellipse(x, y, Math.max(2, rx), Math.max(1.5, ry), 0, 0, TAU); g.fill();
}

// ============================================================
// The skateboard
// spin = kickflip rotation around the long axis
// ============================================================
function drawBoardArt(x, y, ang, spin, seed = 1) {
  const g = tctx;
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  const c = Math.cos(spin || 0);
  const under = c < 0;
  g.scale(1, Math.max(0.28, Math.abs(c)));
  // wheels
  g.fillStyle = '#e8d264';
  for (const wx of [-13, 13]) for (const wy of [-7, 7]) {
    g.beginPath(); g.arc(wx, wy * (under ? -1 : 1), 3.4, 0, TAU); g.fill();
  }
  // deck
  if (under) {
    skEllipse(0, 0, 23, 7.5, { fill: COL.deckUnder, color: COL.ink, w: 2.2, seed });
    // underside skull scribble
    skCircle(-2, 0, 3.4, { fill: '#1c0d18', color: null });
    skLine(4, -2.5, 9, -2.5, 1.4, '#1c0d18', seed + 3);
    skLine(4, 2.5, 9, 2.5, 1.4, '#1c0d18', seed + 4);
  } else {
    skEllipse(0, 0, 23, 7.5, { fill: COL.deck, color: COL.ink, w: 2.2, seed });
    skEllipse(0, 0, 18.5, 4.6, { fill: COL.grip, color: null });
    // nose/tail kicks
    skLine(20, -4, 24.5, 0, 2, COL.ink, seed + 1);
    skLine(-20, -4, -24.5, 0, 2, COL.ink, seed + 2);
  }
  g.restore();
}

// ============================================================
// Reward / UI icons (hand-drawn glyphs)
// ============================================================
function drawIcon(kind, x, y, s, seed = 0) {
  const g = tctx;
  if (kind === 'boon') {
    // star
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * TAU;
      const r = i % 2 === 0 ? s : s * 0.45;
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    skPath(pts, { close: true, fill: 'rgba(255,207,77,0.25)', color: COL.flip, w: 2.4, seed });
  } else if (kind === 'bones') {
    // crossed bone
    g.save(); g.translate(x, y); g.rotate(-0.5);
    skLine(-s * 0.7, 0, s * 0.7, 0, s * 0.32, COL.gold, seed);
    for (const e of [-1, 1]) {
      skCircle(e * s * 0.75, -s * 0.18, s * 0.2, { fill: COL.gold, color: null });
      skCircle(e * s * 0.75, s * 0.18, s * 0.2, { fill: COL.gold, color: null });
    }
    g.restore();
  } else if (kind === 'heal') {
    skPath([[x, y + s * 0.85], [x - s, y - s * 0.15], [x - s * 0.5, y - s * 0.8], [x, y - s * 0.3],
            [x + s * 0.5, y - s * 0.8], [x + s, y - s * 0.15]],
           { close: true, fill: 'rgba(255,77,106,0.4)', color: COL.hp, w: 2.2, seed });
  } else if (kind === 'shop') {
    // lantern
    skRect(x - s * 0.55, y - s * 0.7, s * 1.1, s * 1.3, { fill: 'rgba(20,10,30,0.8)', color: COL.gold, w: 2, seed });
    glow(x, y, s * 1.3, RGB.flame, 0.35);
    skCircle(x, y, s * 0.28, { fill: '#ffd98a', color: null });
    skLine(x - s * 0.4, y - s * 0.95, x + s * 0.4, y - s * 0.95, 2, COL.gold, seed + 1);
  } else if (kind === 'boss' || kind === 'skull') {
    skCircle(x, y - s * 0.15, s * 0.75, { fill: COL.bone, color: COL.ink, w: 2, seed });
    g.fillStyle = '#1a0d24';
    g.beginPath(); g.arc(x - s * 0.28, y - s * 0.25, s * 0.19, 0, TAU); g.arc(x + s * 0.28, y - s * 0.25, s * 0.19, 0, TAU); g.fill();
    skRect(x - s * 0.3, y + s * 0.35, s * 0.6, s * 0.3, { fill: COL.bone, color: null });
    skLine(x - s * 0.1, y + s * 0.35, x - s * 0.1, y + s * 0.6, 1.2, COL.ink, seed);
    skLine(x + s * 0.1, y + s * 0.35, x + s * 0.1, y + s * 0.6, 1.2, COL.ink, seed + 1);
  } else if (kind === 'escape') {
    // rising sun
    glow(x, y, s * 1.6, RGB.gold, 0.4);
    skCircle(x, y, s * 0.6, { fill: COL.gold, color: COL.ink, w: 2, seed });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      skLine(x + Math.cos(a) * s * 0.85, y + Math.sin(a) * s * 0.85,
             x + Math.cos(a) * s * 1.25, y + Math.sin(a) * s * 1.25, 2, COL.gold, seed + i);
    }
  }
}

// ============================================================
// Pickups
// ============================================================
function drawPickupArt(pu, gt) {
  const bob = Math.sin(gt * 5 + pu.phase) * 3;
  if (pu.type === 'bone') {
    shadowBlob(pu.x, pu.y + 6, 7, 2.5);
    tctx.save();
    tctx.translate(pu.x, pu.y - 4 + bob);
    tctx.rotate(pu.phase);
    glow(0, 0, 14, RGB.gold, 0.18);
    skLine(-5, 0, 5, 0, 3, COL.gold, pu.phase * 10);
    skCircle(-6, -2, 2.2, { fill: COL.gold, color: null });
    skCircle(-6, 2, 2.2, { fill: COL.gold, color: null });
    skCircle(6, -2, 2.2, { fill: COL.gold, color: null });
    skCircle(6, 2, 2.2, { fill: COL.gold, color: null });
    tctx.restore();
  } else if (pu.type === 'heart') {
    shadowBlob(pu.x, pu.y + 8, 10, 3.5);
    glow(pu.x, pu.y - 6 + bob, 26, RGB.hp, 0.3);
    drawIcon('heal', pu.x, pu.y - 6 + bob, 11, 7);
  }
}

// ============================================================
// The player — a very stylised skater skeleton
// ============================================================
function limbArt(ax, ay, mx, my, bx, by, w, color, seed) {
  skLine(ax, ay, mx, my, w, color, seed);
  skLine(mx, my, bx, by, w, color, seed + 1);
}

function drawSkullArt(x, y, r, dir, o = {}) {
  const { eye = COL.eye, capCol = COL.grab, cap = true, seed = 40, jaw = true } = o;
  const g = tctx;
  skCircle(x, y, r, { fill: COL.bone, color: COL.ink, w: 2.4, seed });
  // eye sockets + glow pupils
  g.fillStyle = '#141021';
  g.beginPath();
  g.arc(x + dir * 2.6, y - 1.5, r * 0.30, 0, TAU);
  g.arc(x + dir * 7.0 * (r / 9), y - 1.5, r * 0.26, 0, TAU);
  g.fill();
  glow(x + dir * 3, y - 1.5, r * 0.55, RGB.grind, 0.5);
  g.fillStyle = eye;
  g.beginPath();
  g.arc(x + dir * 2.6, y - 1.5, 1.6, 0, TAU);
  g.arc(x + dir * 7.0 * (r / 9), y - 1.5, 1.4, 0, TAU);
  g.fill();
  // jaw + teeth
  if (jaw) {
    skRect(x - r * 0.45 + dir * 1.5, y + r * 0.55, r * 0.95, r * 0.42, { fill: COL.bone, color: COL.ink, w: 1.6, seed: seed + 2 });
    skLine(x + dir * 1.5, y + r * 0.58, x + dir * 1.5, y + r * 0.9, 1, COL.ink, seed + 3);
  }
  // backwards cap
  if (cap) {
    skPath([[x - r * 1.05, y - r * 0.35], [x - r * 0.9, y - r * 1.05], [x + r * 0.6, y - r * 1.15], [x + r * 1.0, y - r * 0.45]],
           { close: true, fill: capCol, color: COL.ink, w: 2, seed: seed + 4 });
    // brim pointing backwards
    skPath([[x - dir * r * 0.9, y - r * 0.5], [x - dir * r * 1.7, y - r * 0.65], [x - dir * r * 1.65, y - r * 0.3], [x - dir * r * 0.85, y - r * 0.25]],
           { close: true, fill: capCol, color: COL.ink, w: 1.8, seed: seed + 5 });
    skCircle(x + dir * r * 0.1, y - r * 0.7, 1.8, { fill: COL.ink, color: null });
  }
}

function drawTrailArt(trail) {
  const g = tctx;
  g.lineCap = 'round';
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i];
    const t = a.life / 0.35;
    if (t <= 0) continue;
    g.strokeStyle = 'rgba(' + (i % 2 ? RGB.grind : RGB.grab) + ',' + (0.28 * t) + ')';
    g.lineWidth = 9 * t + 1;
    g.beginPath();
    g.moveTo(trail[i - 1].x, trail[i - 1].y + 8);
    g.lineTo(a.x, a.y + 8);
    g.stroke();
  }
}

function drawPlayerArt(p, gt, trail) {
  const g = tctx;
  if (p.riding && trail && trail.length > 1) drawTrailArt(trail);

  const gy = p.y;                 // ground position
  const z = p.z;
  const sc = clamp(1 - z / 260, 0.55, 1);
  shadowBlob(p.x, gy + 12, 16 * sc, 5.5 * sc);

  const dir = Math.cos(p.facing) >= 0 ? 1 : -1;
  const flash = p.hitFlash > 0 && Math.floor(p.hitFlash * 20) % 2 === 0;
  const blink = p.iframes > 0 && Math.floor(p.iframes * 14) % 2 === 0;
  g.save();
  if (blink) g.globalAlpha = 0.45;
  const boneCol = flash ? '#ff9d9d' : COL.bone;

  if (p.riding) {
    const spd = Math.hypot(p.vx, p.vy);
    const air = z > 0;
    const grab = p.grabbing && air;
    const spin = (p.trickPending === 'flip' && air) ? (0.38 - Math.max(0, p.flipAnim)) / 0.38 * TAU : 0;
    const boardY = gy - z + 10 + (grab ? -4 : 0);
    drawBoardArt(p.x, boardY, p.facing + (grab ? 0.18 * dir : 0), spin, 3);
    if (spd > 300) glow(p.x, boardY, 26, RGB.grind, 0.12);

    // body root
    g.translate(p.x, gy - z - 2);
    g.rotate((p.lean || 0));
    const crouch = air ? 7 : 4 + Math.sin(gt * 2.6) * 0.8;
    const hipY = 2 + crouch * 0.4;
    // legs to the board
    const footY = 10 + (grab ? -3 : 0);
    limbArt(-3, hipY, -9, hipY + 4, -10, footY, 3, boneCol, 21);
    limbArt(3, hipY, 9, hipY + 4, 10, footY, 3, boneCol, 23);
    // pushing kick at low speed on ground
    if (!air && spd > 30 && spd < 190) {
      const k = Math.sin(gt * 9);
      limbArt(-3, hipY, -8 - k * 4, hipY + 5, -12 - k * 8, footY + 3, 3, boneCol, 25);
    }
    // pelvis + spine + ribs
    skLine(-4, hipY, 4, hipY, 3.4, boneCol, 27);
    skLine(0, hipY, 0, hipY - 12, 3.2, boneCol, 28);
    for (let i = 0; i < 3; i++) {
      skLine(-5 + i * 0.6, hipY - 10 + i * 3, 5 - i * 0.6, hipY - 10 + i * 3, 1.8, boneCol, 29 + i);
    }
    // arms
    const shY = hipY - 10;
    if (grab) {
      limbArt(0, shY, dir * 6, shY + 8, dir * 9, footY + 2, 2.8, boneCol, 33);   // grabbing the deck
      limbArt(0, shY, -dir * 8, shY - 6, -dir * 13, shY - 10, 2.8, boneCol, 35); // style arm up
    } else if (air) {
      limbArt(0, shY, -10, shY - 4, -15, shY - 8, 2.8, boneCol, 33);
      limbArt(0, shY, 10, shY - 4, 15, shY - 8, 2.8, boneCol, 35);
    } else {
      const sway = Math.sin(gt * 3) * 2;
      limbArt(0, shY, -10, shY + 2 + sway, -14, shY + 6, 2.8, boneCol, 33);
      limbArt(0, shY, 10, shY + 2 - sway, 14, shY + 6, 2.8, boneCol, 35);
    }
    drawSkullArt(0, shY - 9, 8, dir, { seed: 44 });
  } else {
    // ------- on foot: the board is a weapon -------
    g.translate(p.x, gy - z - 2);
    const moving = Math.hypot(p.vx, p.vy) > 20;
    const run = moving ? Math.sin(gt * 12) : 0;
    const hipY = 3;
    // legs
    limbArt(-2, hipY, -4 + run * 4, hipY + 6, -5 + run * 6, 14, 3, boneCol, 51);
    limbArt(2, hipY, 4 - run * 4, hipY + 6, 5 - run * 6, 14, 3, boneCol, 53);
    // pelvis/spine/ribs
    skLine(-4, hipY, 4, hipY, 3.4, boneCol, 55);
    skLine(0, hipY, 0, hipY - 12, 3.2, boneCol, 56);
    for (let i = 0; i < 3; i++) skLine(-5 + i * 0.6, hipY - 10 + i * 3, 5 - i * 0.6, hipY - 10 + i * 3, 1.8, boneCol, 57 + i);
    const shY = hipY - 10;

    const swingT = p.swing > 0 ? (0.16 - p.swing) / 0.16 : -1;
    if (p.slam > 0) {
      // board raised overhead mid-leap
      limbArt(0, shY, -6, shY - 10, -4, shY - 18, 2.8, boneCol, 61);
      limbArt(0, shY, 6, shY - 10, 4, shY - 18, 2.8, boneCol, 63);
      drawSkullArt(0, shY - 9, 8, dir, { seed: 64 });
      drawBoardArt(0, shY - 24, 0.1, 0, 5);
      glow(0, shY - 24, 30, RGB.grab, 0.35);
    } else if (swingT >= 0 && swingT < 1) {
      // two-hand swing along an arc
      const arcDir = p.swingNum % 2 === 0 ? -1 : 1;
      const ha = p.swingAngle + lerp(-1.35, 1.35, swingT) * arcDir;
      const hx = Math.cos(ha) * 26, hy = Math.sin(ha) * 18 - 6;
      limbArt(0, shY, hx * 0.5, shY + hy * 0.4, hx, shY + hy, 2.8, boneCol, 61);
      limbArt(0, shY, hx * 0.4 - 2, shY + hy * 0.4 + 2, hx, shY + hy, 2.8, boneCol, 63);
      drawSkullArt(0, shY - 9, 8, dir, { seed: 64 });
      drawBoardArt(hx, shY + hy, ha + Math.PI / 2, 0, 5);
      // motion smear
      g.strokeStyle = 'rgba(' + RGB.bone + ',' + (0.5 * (1 - swingT)) + ')';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(0, shY + 2, 30, ha - 0.9 * arcDir, ha, arcDir < 0);
      g.stroke();
    } else {
      // idle/run: board carried in near hand
      const armSw = moving ? run * 3 : Math.sin(gt * 2.5) * 1.5;
      limbArt(0, shY, -dir * 8, shY + 3 + armSw, -dir * 11, shY + 8, 2.8, boneCol, 61);
      limbArt(0, shY, dir * 8, shY + 4, dir * 11, shY + 9, 2.8, boneCol, 63);
      drawSkullArt(0, shY - 9, 8, dir, { seed: 64 });
      drawBoardArt(dir * 13, shY + 12, Math.PI / 2 + dir * 0.15, 0, 5);
    }
  }
  g.restore();
}

// ============================================================
// Enemies
// ============================================================
function drawEnemyArt(e, gt) {
  const g = tctx;
  const alpha = e.spawnT > 0 ? clamp(1 - e.spawnT / 0.6, 0.05, 1) : (e.fade != null ? e.fade : 1);
  const flash = e.hitFlash > 0;
  g.save();
  g.globalAlpha = alpha;
  shadowBlob(e.x, e.y + e.r * 0.75, e.r * 0.85, e.r * 0.3);
  const sq = 1 + (flash ? 0.12 : 0) + Math.sin(gt * 3 + e.x * 0.01) * 0.02;
  g.translate(e.x, e.y);
  g.scale(sq, 2 - sq);
  const ink = flash ? '#ffffff' : COL.ink;

  if (e.type === 'shade') {
    const wob = Math.sin(e.wob * 2);
    // wispy layered body
    skPath([[0, -e.r - 4], [e.r * 0.95, -e.r * 0.2], [e.r * 0.8, e.r * 0.5], [e.r * 0.45, e.r * 0.1 + wob * 3],
            [0, e.r * 0.75], [-e.r * 0.45, e.r * 0.1 - wob * 3], [-e.r * 0.8, e.r * 0.5], [-e.r * 0.95, -e.r * 0.2]],
           { close: true, fill: flash ? '#e8e8ff' : '#2a2150', color: ink, w: 2.4, seed: e.seed });
    skPath([[0, -e.r * 0.5], [e.r * 0.4, 0], [0, e.r * 0.3], [-e.r * 0.4, 0]],
           { close: true, fill: 'rgba(90,70,150,0.5)', color: null });
    glow(0, -e.r * 0.25, e.r * 0.8, '141,255,180', 0.25);
    g.fillStyle = '#8dffb4';
    g.beginPath(); g.arc(-5, -e.r * 0.35, 2.6, 0, TAU); g.arc(5, -e.r * 0.35, 2.6, 0, TAU); g.fill();
    // little moaning mouth
    skEllipse(0, -e.r * 0.05, 2.5, 3.5 + wob, { fill: '#141021', color: null });
  } else if (e.type === 'imp') {
    const flap = Math.sin(gt * 16 + e.seed) * 0.7;
    // wings
    for (const s of [-1, 1]) {
      skPath([[s * 4, -4], [s * (e.r + 8), -10 - flap * 6], [s * (e.r + 4), 2 - flap * 3], [s * 5, 3]],
             { close: true, fill: flash ? '#fff' : '#331526', color: ink, w: 2, seed: e.seed + s });
    }
    skCircle(0, 0, e.r * 0.8, { fill: flash ? '#fff' : '#4a1f33', color: ink, w: 2.2, seed: e.seed });
    // horns + tail
    skLine(-4, -e.r * 0.7, -7, -e.r * 1.2, 2, ink, e.seed + 3);
    skLine(4, -e.r * 0.7, 7, -e.r * 1.2, 2, ink, e.seed + 4);
    skLine(0, e.r * 0.7, 6, e.r * 1.4, 1.8, ink, e.seed + 5);
    g.fillStyle = '#ffb84e';
    g.beginPath(); g.arc(-3.5, -2, 2, 0, TAU); g.arc(3.5, -2, 2, 0, TAU); g.fill();
    // grin
    skLine(-4, 4, 4, 4, 1.4, ink, e.seed + 6);
  } else if (e.type === 'archer') {
    // hooded skeleton archer
    skPath([[0, -e.r - 6], [e.r * 0.9, -e.r * 0.1], [e.r * 0.7, e.r * 0.8], [-e.r * 0.7, e.r * 0.8], [-e.r * 0.9, -e.r * 0.1]],
           { close: true, fill: flash ? '#fff' : '#2c3a5e', color: ink, w: 2.4, seed: e.seed });
    // skull peeking out
    skCircle(0, -e.r * 0.25, e.r * 0.42, { fill: COL.bone, color: ink, w: 1.6, seed: e.seed + 1 });
    g.fillStyle = '#141021';
    g.beginPath(); g.arc(-2.5, -e.r * 0.3, 1.8, 0, TAU); g.arc(2.5, -e.r * 0.3, 1.8, 0, TAU); g.fill();
    g.fillStyle = '#ffd98a';
    g.beginPath(); g.arc(-2.5, -e.r * 0.3, 0.9, 0, TAU); g.arc(2.5, -e.r * 0.3, 0.9, 0, TAU); g.fill();
    // bow aimed at player (e.aim set by AI), draws back when about to fire
    const aim = e.aim || 0;
    const drawn = e.shootT < 0.45;
    g.save();
    g.rotate(aim);
    skLine(10, -12, 10, 12, 2.2, '#8a6a3d', e.seed + 2);
    g.strokeStyle = ink; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(10, -12); g.lineTo(drawn ? 2 : 8, 0); g.lineTo(10, 12); g.stroke();
    if (drawn) { skLine(2, 0, 16, 0, 1.8, COL.gold, e.seed + 3); glow(16, 0, 8, RGB.gold, 0.5); }
    g.restore();
  } else if (e.type === 'shrieker') {
    const arm = e.arm > 0;
    const swell = arm ? 1 + (1 - e.arm / 0.9) * 0.35 : 1;
    const bodyCol = flash ? '#fff' : (arm && Math.floor(gt * 12) % 2 === 0 ? '#a33d2c' : '#59641f');
    skCircle(0, 0, e.r * swell, { fill: bodyCol, color: ink, w: 2.4, seed: e.seed });
    // spore bumps
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + e.seed;
      skCircle(Math.cos(a) * e.r * 0.75 * swell, Math.sin(a) * e.r * 0.75 * swell, 2.4, { fill: '#8a9440', color: null });
    }
    // big screaming mouth
    skEllipse(0, e.r * 0.15, e.r * 0.4 * swell, e.r * (arm ? 0.5 : 0.28), { fill: '#141021', color: ink, w: 1.6, seed: e.seed + 1 });
    g.fillStyle = arm ? '#ff5c5c' : '#d8e86a';
    g.beginPath(); g.arc(-e.r * 0.35, -e.r * 0.3, 2.4, 0, TAU); g.arc(e.r * 0.35, -e.r * 0.3, 2.4, 0, TAU); g.fill();
    if (arm) glow(0, 0, e.r * 2.2, '255,90,60', 0.25);
  } else if (e.type === 'brute') {
    const wind = e.windup > 0;
    const bodyCol = flash ? '#fff' : (wind ? '#5c3844' : '#3a4a3a');
    // hulking torso
    skPath([[0, -e.r], [e.r, -e.r * 0.5], [e.r * 0.95, e.r * 0.6], [0, e.r * 0.85], [-e.r * 0.95, e.r * 0.6], [-e.r, -e.r * 0.5]],
           { close: true, fill: bodyCol, color: ink, w: 2.8, seed: e.seed });
    // stitches
    skLine(-e.r * 0.4, -e.r * 0.3, e.r * 0.1, -e.r * 0.1, 1.4, '#1c2a1c', e.seed + 1);
    for (let i = 0; i < 3; i++) skLine(-e.r * 0.35 + i * e.r * 0.16, -e.r * 0.35 + i * e.r * 0.06, -e.r * 0.25 + i * e.r * 0.16, -e.r * 0.12 + i * e.r * 0.06, 1.2, '#1c2a1c', e.seed + 2 + i);
    // knuckle-dragging arms
    const raise = wind ? -e.r * 0.5 : 0;
    limbArt(-e.r * 0.8, -e.r * 0.3, -e.r * 1.3, e.r * 0.2 + raise, -e.r * 1.35, e.r * 0.7 + raise, 4.5, bodyCol === '#fff' ? '#fff' : '#4a5c4a', e.seed + 6);
    limbArt(e.r * 0.8, -e.r * 0.3, e.r * 1.3, e.r * 0.2 + raise, e.r * 1.35, e.r * 0.7 + raise, 4.5, bodyCol === '#fff' ? '#fff' : '#4a5c4a', e.seed + 8);
    skCircle(-e.r * 1.35, e.r * 0.7 + raise, 5, { fill: bodyCol, color: ink, w: 1.6, seed: e.seed + 10 });
    skCircle(e.r * 1.35, e.r * 0.7 + raise, 5, { fill: bodyCol, color: ink, w: 1.6, seed: e.seed + 11 });
    // tiny skull head
    skCircle(0, -e.r * 0.85, e.r * 0.3, { fill: COL.bone, color: ink, w: 1.6, seed: e.seed + 4 });
    g.fillStyle = wind ? '#ff5c5c' : '#ffb84e';
    g.beginPath(); g.arc(-3, -e.r * 0.88, 1.8, 0, TAU); g.arc(3, -e.r * 0.88, 1.8, 0, TAU); g.fill();
  } else if (e.type === 'wraith') {
    const hover = Math.sin(gt * 3 + e.seed) * 3;
    g.translate(0, hover);
    // tall tapering robe
    skPath([[0, -e.r * 1.5], [e.r * 0.8, -e.r * 0.5], [e.r * 0.55, e.r * 0.4], [e.r * 0.75, e.r * 0.9],
            [e.r * 0.25, e.r * 0.55], [0, e.r], [-e.r * 0.25, e.r * 0.55], [-e.r * 0.75, e.r * 0.9],
            [-e.r * 0.55, e.r * 0.4], [-e.r * 0.8, -e.r * 0.5]],
           { close: true, fill: flash ? '#fff' : '#1c1440', color: ink, w: 2.4, seed: e.seed });
    // hood void + eyes
    skEllipse(0, -e.r * 0.75, e.r * 0.4, e.r * 0.45, { fill: '#0c0820', color: null });
    glow(0, -e.r * 0.75, e.r * 0.7, '180,141,255', 0.4);
    g.fillStyle = '#b48dff';
    g.beginPath(); g.arc(-4, -e.r * 0.75, 2.2, 0, TAU); g.arc(4, -e.r * 0.75, 2.2, 0, TAU); g.fill();
    // staff with orb (glows when casting)
    const cast = e.volley > 0;
    skLine(e.r * 0.7, e.r * 0.6, e.r * 1.05, -e.r * 1.2, 2.6, '#4a3a68', e.seed + 2);
    glow(e.r * 1.05, -e.r * 1.3, cast ? 22 : 12, RGB.grab, cast ? 0.7 : 0.35);
    skCircle(e.r * 1.05, -e.r * 1.3, 4.5, { fill: COL.grab, color: ink, w: 1.4, seed: e.seed + 3 });
  } else if (e.type === 'boss') {
    drawBossArt(e, gt, ink, flash);
  }
  g.restore();

  // hp pip
  if (e.hp < e.maxhp && e.type !== 'boss' && !e.dead) {
    const w = e.r * 2;
    tctx.fillStyle = 'rgba(20,8,20,0.8)';
    tctx.fillRect(e.x - w / 2, e.y - e.r - 14, w, 5);
    tctx.fillStyle = COL.hp;
    tctx.fillRect(e.x - w / 2 + 1, e.y - e.r - 13, (w - 2) * clamp(e.hp / e.maxhp, 0, 1), 3);
  }
}

function drawBossArt(e, gt, ink, flash) {
  const g = tctx;
  const r = e.r;
  const enraged = e.hp < e.maxhp * 0.55;
  const eyeCol = enraged ? '#ff4d4d' : COL.grab;
  const hover = Math.sin(gt * 2.5) * 4;
  g.translate(0, hover);
  // hoverboard with flame jets
  glow(0, r * 0.85, 40, RGB.grab, 0.3);
  skEllipse(0, r * 0.8, r * 1.1, 8, { fill: '#241335', color: ink, w: 2.4, seed: 71 });
  skEllipse(0, r * 0.78, r * 0.8, 4, { fill: COL.grab, color: null });
  for (const s of [-1, 1]) {
    const f = 6 + Math.sin(gt * 20 + s) * 3;
    skPath([[s * r * 0.9, r * 0.9], [s * r * 1.0, r * 0.9 + f], [s * r * 0.8, r * 0.9 + f * 0.6]],
           { close: true, fill: '#ff5ce1', color: null });
  }
  // layered tattered cloak: narrow hooded top, wide ragged skirt
  const hem = t => Math.sin(gt * 6 + t * 9) * 4;
  skPath([[0, -r * 1.35], [r * 0.55, -r * 0.95], [r * 0.8, -r * 0.2], [r * 1.1, r * 0.6 + hem(1)],
          [r * 0.7, r * 0.3 + hem(2)], [r * 0.35, r * 0.7 + hem(3)], [0, r * 0.35 + hem(4)],
          [-r * 0.35, r * 0.7 + hem(5)], [-r * 0.7, r * 0.3 + hem(6)], [-r * 1.1, r * 0.6 + hem(7)],
          [-r * 0.8, -r * 0.2], [-r * 0.55, -r * 0.95]],
         { close: true, fill: flash ? '#fff' : '#150c26', color: ink, w: 3, seed: 73 });
  skPath([[0, -r * 1.05], [r * 0.5, -r * 0.35], [r * 0.3, r * 0.2], [0, r * 0.0], [-r * 0.3, r * 0.2], [-r * 0.5, -r * 0.35]],
         { close: true, fill: 'rgba(60,33,88,0.6)', color: null });
  // hood void with a skull face peering out
  skEllipse(0, -r * 0.85, r * 0.42, r * 0.48, { fill: '#0c0618', color: null });
  skCircle(0, -r * 0.82, r * 0.26, { fill: COL.bone, color: ink, w: 1.8, seed: 75 });
  g.fillStyle = '#141021';
  g.beginPath(); g.arc(-4.5, -r * 0.86, 3.4, 0, TAU); g.arc(4.5, -r * 0.86, 3.4, 0, TAU); g.fill();
  glow(0, -r * 0.85, r * 0.34, enraged ? '255,77,77' : RGB.grab, 0.22);
  g.fillStyle = eyeCol;
  g.beginPath(); g.arc(-4.5, -r * 0.86, 1.9, 0, TAU); g.arc(4.5, -r * 0.86, 1.9, 0, TAU); g.fill();
  // toothy jaw
  skRect(-r * 0.14, -r * 0.66, r * 0.28, r * 0.12, { fill: COL.bone, color: null });
  // great scythe
  g.save();
  g.rotate(Math.sin(gt * 2) * 0.08);
  skLine(r * 0.75, r * 0.5, r * 1.15, -r * 1.5, 4, '#4a3a68', 77);
  skPath([[r * 1.15, -r * 1.5], [r * 0.15, -r * 1.85], [r * 0.5, -r * 1.55], [r * 1.05, -r * 1.35]],
         { close: true, fill: '#cfd6e8', color: ink, w: 2.2, seed: 78 });
  glow(r * 0.6, -r * 1.65, 26, RGB.grab, 0.3);
  g.restore();
}

// ============================================================
// NPCs
// ============================================================
function drawNpcArt(n, gt) {
  const g = tctx;
  g.save();
  if (n.kind === 'charon') {
    shadowBlob(n.x, n.y + 26, 24, 7);
    g.translate(n.x, n.y + Math.sin(gt * 1.6) * 2);
    // long dark robe
    skPath([[0, -46], [20, -30], [16, 22], [24, 26], [-24, 26], [-16, 22], [-20, -30]],
           { close: true, fill: '#141022', color: COL.ink, w: 2.8, seed: 81 });
    skPath([[0, -40], [12, -26], [8, 10], [-8, 10], [-12, -26]], { close: true, fill: 'rgba(50,30,70,0.5)', color: null });
    // deep hood, gold eyes
    skEllipse(0, -32, 10, 11, { fill: '#060410', color: null });
    glow(0, -32, 16, RGB.gold, 0.5);
    g.fillStyle = COL.gold;
    g.beginPath(); g.arc(-3.5, -32, 2, 0, TAU); g.arc(3.5, -32, 2, 0, TAU); g.fill();
    // ferry pole... with a skateboard nailed to the top
    skLine(20, 24, 30, -52, 3, '#5a4430', 83);
    drawBoardArt(31, -54, -0.35, 0, 7);
    // coin purse
    skCircle(-16, 8, 6, { fill: '#3a2a18', color: COL.ink, w: 1.6, seed: 84 });
    drawIcon('bones', -16, 7, 4, 85);
  } else if (n.kind === 'ghost') {
    const bob = Math.sin(gt * 2.2 + 1) * 4;
    g.translate(n.x, n.y + bob);
    g.globalAlpha = 0.8;
    // floating board he sits on
    drawBoardArt(0, 16, 0.05, 0, 9);
    glow(0, 18, 26, RGB.grind, 0.25);
    // translucent ghost skater, tail instead of legs
    skPath([[0, -34], [11, -22], [9, 2], [14, 12], [4, 8], [0, 14], [-4, 8], [-14, 12], [-9, 2], [-11, -22]],
           { close: true, fill: 'rgba(120,200,220,0.30)', color: 'rgba(200,240,255,0.8)', w: 2.2, seed: 87 });
    // arms chilling behind head
    skLine(6, -22, 14, -30, 2.2, 'rgba(200,240,255,0.8)', 88);
    skLine(-6, -22, -14, -30, 2.2, 'rgba(200,240,255,0.8)', 89);
    drawSkullArt(0, -28, 7, 1, { capCol: COL.grind, seed: 90 });
  }
  g.restore();
}

function drawSpeechBubble(x, y, lines) {
  const g = tctx;
  g.font = FONT(13, '');
  let w = 0;
  for (const l of lines) w = Math.max(w, g.measureText(l).width);
  w = clamp(w + 26, 80, 460);
  const h = lines.length * 18 + 16;
  const bx = clamp(x - w / 2, 10, W - w - 10), by = y - h - 26;
  g.fillStyle = 'rgba(245,240,225,0.95)';
  g.beginPath(); g.roundRect(bx, by, w, h, 9); g.fill();
  skRect(bx, by, w, h, { color: '#1a1024', w: 2, seed: 91 });
  skPath([[x - 6, by + h], [x + 6, by + h], [x, by + h + 10]], { close: true, fill: 'rgba(245,240,225,0.95)', color: '#1a1024', w: 1.6, seed: 92 });
  g.fillStyle = '#1a1024';
  g.textAlign = 'center';
  lines.forEach((l, i) => g.fillText(l, bx + w / 2, by + 20 + i * 18));
}

// ============================================================
// Environment: deco generation + static bake + dynamic pass
// ============================================================
function mkCanvas() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  return c;
}

function generateDeco(type, rails) {
  const torches = [];
  for (const tx of [ARENA.x + 60, W / 2 - 125, W / 2 + 125, ARENA.x + ARENA.w - 60]) {
    torches.push({ x: tx, y: ARENA.y - 24 });
  }
  torches.push({ x: ARENA.x - 18, y: ARENA.y + ARENA.h * 0.4 });
  torches.push({ x: ARENA.x + ARENA.w + 18, y: ARENA.y + ARENA.h * 0.4 });

  const candles = [], mushrooms = [], props = [];
  const clearOf = (x, y) => {
    if (Math.abs(x - W / 2) < 90 && y > ARENA.y + ARENA.h - 120) return false;   // entrance
    for (const s of DOOR_SLOTS) if (Math.abs(x - s) < 70 && y < ARENA.y + 90) return false;
    for (const r of rails) if (ptSegDist(x, y, r.x1, r.y1, r.x2, r.y2).d < 55) return false;
    for (const p of props) if (dist(x, y, p.x, p.y) < 60) return false;
    return true;
  };
  const nProps = type === 'shop' ? 8 : 13;
  const kinds = type === 'shop'
    ? ['candle', 'skulls', 'mush', 'bonepile', 'crate']
    : ['grave', 'grave', 'skulls', 'candle', 'mush', 'bonepile', 'plank', 'crate'];
  for (let i = 0; i < nProps; i++) {
    // hug the edges so the skating lines stay open
    const edge = randi(0, 3);
    let x, y;
    if (edge === 0) { x = rand(ARENA.x + 30, ARENA.x + 150); y = rand(ARENA.y + 60, ARENA.y + ARENA.h - 40); }
    else if (edge === 1) { x = rand(ARENA.x + ARENA.w - 150, ARENA.x + ARENA.w - 30); y = rand(ARENA.y + 60, ARENA.y + ARENA.h - 40); }
    else if (edge === 2) { x = rand(ARENA.x + 40, ARENA.x + ARENA.w - 40); y = rand(ARENA.y + ARENA.h - 90, ARENA.y + ARENA.h - 30); }
    else { x = rand(ARENA.x + 40, ARENA.x + ARENA.w - 40); y = rand(ARENA.y + 50, ARENA.y + 110); }
    if (!clearOf(x, y)) continue;
    const kind = pick(kinds);
    const p = { kind, x, y, seed: rand(0, 100), s: rand(0.85, 1.2) };
    props.push(p);
    if (kind === 'candle') candles.push(p);
    if (kind === 'mush') mushrooms.push(p);
  }

  // ambient embers + fog
  const embers = [];
  for (let i = 0; i < 26; i++) {
    embers.push({ x: rand(0, W), y: rand(0, H), vy: rand(-22, -8), drift: rand(0.5, 2), phase: rand(0, TAU), cyan: Math.random() < 0.25 });
  }
  const fog = [];
  for (let i = 0; i < 3; i++) {
    fog.push({ x: rand(0, W), y: rand(ARENA.y + 80, ARENA.y + ARENA.h - 40), r: rand(180, 300), spd: rand(6, 14) * pick([-1, 1]) });
  }
  return { torches, candles, mushrooms, props, embers, fog };
}

function paintProp(g, p) {
  const { kind, x, y, seed, s } = p;
  if (kind === 'grave') {
    shadowBlob(x + 3, y + 4, 16 * s, 5);
    skPath([[x - 12 * s, y], [x - 12 * s, y - 26 * s], [x, y - 34 * s], [x + 12 * s, y - 26 * s], [x + 12 * s, y]],
           { close: true, fill: '#2e2246', color: COL.ink, w: 2.2, seed });
    skLine(x - 5 * s, y - 20 * s, x + 5 * s, y - 20 * s, 1.6, COL.inkDim, seed + 1);
    skLine(x, y - 25 * s, x, y - 14 * s, 1.6, COL.inkDim, seed + 2);
    for (let i = 0; i < 3; i++) skLine(x - 12 * s + i * 8, y + 1, x - 14 * s + i * 8, y - 5, 1.4, COL.moss, seed + 3 + i);
  } else if (kind === 'skulls') {
    shadowBlob(x, y + 3, 14 * s, 4);
    for (let i = 0; i < 3; i++) {
      const sx = x + (i - 1) * 9 * s, sy = y - (i === 1 ? 7 * s : 0);
      skCircle(sx, sy - 4, 6 * s, { fill: COL.boneShade, color: COL.ink, w: 1.6, seed: seed + i });
      g.fillStyle = '#141021';
      g.beginPath(); g.arc(sx - 2, sy - 5, 1.5, 0, TAU); g.arc(sx + 2, sy - 5, 1.5, 0, TAU); g.fill();
    }
  } else if (kind === 'candle') {
    shadowBlob(x, y + 2, 10 * s, 3);
    for (let i = 0; i < 3; i++) {
      const cx = x + (i - 1) * 7, hh = (8 + srnd(seed + i) * 8) * s;
      skRect(cx - 2.5, y - hh, 5, hh, { fill: '#d8cfae', color: COL.ink, w: 1.3, seed: seed + i });
    }
  } else if (kind === 'mush') {
    shadowBlob(x, y + 2, 11 * s, 3);
    for (let i = 0; i < 3; i++) {
      const cx = x + (i - 1) * 8, hh = (6 + srnd(seed + i) * 6) * s;
      skLine(cx, y, cx, y - hh, 2, '#b9b09a', seed + i);
      skEllipse(cx, y - hh, 5 * s, 3.5 * s, { fill: '#2f6a58', color: COL.ink, w: 1.4, seed: seed + i + 3 });
      g.fillStyle = COL.mush;
      g.beginPath(); g.arc(cx - 1, y - hh - 1, 1, 0, TAU); g.arc(cx + 2, y - hh, 0.8, 0, TAU); g.fill();
    }
  } else if (kind === 'bonepile') {
    shadowBlob(x, y + 2, 13 * s, 4);
    skLine(x - 9 * s, y - 2, x + 7 * s, y - 6 * s, 2.6, COL.boneShade, seed);
    skLine(x - 6 * s, y - 7 * s, x + 8 * s, y - 1, 2.6, COL.boneShade, seed + 1);
    skCircle(x - 10 * s, y - 3, 2.4, { fill: COL.boneShade, color: null });
    skCircle(x + 9 * s, y - 6 * s, 2.4, { fill: COL.boneShade, color: null });
    skCircle(x + 4 * s, y - 10 * s, 4 * s, { fill: COL.boneShade, color: COL.ink, w: 1.3, seed: seed + 2 });
  } else if (kind === 'plank') {
    // a fallen skater's board, stuck in the ground as a memorial
    shadowBlob(x, y + 2, 10 * s, 3.5);
    tctx.save();
    tctx.translate(x, y);
    tctx.rotate(-0.15 + srnd(seed) * 0.3);
    skPath([[-7, 0], [-6, -26 * s], [0, -30 * s], [6, -26 * s], [7, 0]],
           { close: true, fill: COL.deck, color: COL.ink, w: 2, seed });
    skCircle(0, -12 * s, 3, { fill: COL.deckUnder, color: null });
    tctx.restore();
  } else if (kind === 'crate') {
    shadowBlob(x + 2, y + 3, 14 * s, 4.5);
    skRect(x - 11 * s, y - 20 * s, 22 * s, 20 * s, { fill: '#3a2a3f', color: COL.ink, w: 2, seed });
    skLine(x - 11 * s, y - 20 * s, x + 11 * s, y, 1.4, COL.inkDim, seed + 1);
    skLine(x - 8 * s, y - 14 * s, x + 8 * s, y - 14 * s, 1.4, COL.inkDim, seed + 2);
  }
}

function paintRoomStatic(g, type, rails, deco) {
  // deep background wash
  g.fillStyle = COL.bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) {
    const x = rand(0, W), y = rand(0, H), r = rand(120, 320);
    glow(x, y, r, i % 2 ? '60,30,110' : '30,18,70', 0.10);
  }
  // faint silhouettes of a distant bone-city above the top wall
  g.fillStyle = 'rgba(30,16,52,0.8)';
  for (let x = 20; x < W; x += rand(50, 110)) {
    const hh = rand(14, 46);
    g.fillRect(x, ARENA.y - WALL_H - hh, rand(24, 60), hh);
  }

  // ---- floor ----
  g.fillStyle = COL.floor;
  g.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  // stone slabs, staggered
  let row = 0;
  for (let y = ARENA.y; y < ARENA.y + ARENA.h; y += 74, row++) {
    skLine(ARENA.x, y, ARENA.x + ARENA.w, y, 1.4, COL.slab, y);
    const off = row % 2 ? 48 : 0;
    for (let x = ARENA.x + off; x < ARENA.x + ARENA.w; x += 96) {
      skLine(x, y, x + rand(-4, 4), Math.min(y + 74, ARENA.y + ARENA.h), 1.3, COL.slab, x * 0.7 + y);
    }
  }
  // random slab tints
  for (let i = 0; i < 26; i++) {
    const x = ARENA.x + randi(0, Math.floor(ARENA.w / 96)) * 96, y = ARENA.y + randi(0, Math.floor(ARENA.h / 74)) * 74;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(44,30,82,0.35)' : 'rgba(10,6,20,0.35)';
    g.fillRect(x + 2, y + 2, 92, 70);
  }
  // cracks
  for (let i = 0; i < 9; i++) {
    let cx = rand(ARENA.x + 30, ARENA.x + ARENA.w - 30), cy = rand(ARENA.y + 30, ARENA.y + ARENA.h - 30);
    const pts = [[cx, cy]];
    for (let k = 0; k < 4; k++) { cx += rand(-34, 34); cy += rand(-24, 24); pts.push([cx, cy]); }
    skPath(pts, { color: COL.crack, w: 2, seed: i * 13 });
  }
  // moss + scattered debris
  for (let i = 0; i < 22; i++) {
    const x = rand(ARENA.x + 16, ARENA.x + ARENA.w - 16), y = rand(ARENA.y + 16, ARENA.y + ARENA.h - 16);
    if (Math.random() < 0.5) {
      for (let k = 0; k < 3; k++) skLine(x + k * 3, y, x + k * 3 - 2, y - rand(3, 7), 1.3, 'rgba(63,125,90,0.55)', i + k);
    } else {
      g.fillStyle = 'rgba(185,176,154,0.35)';
      g.beginPath(); g.arc(x, y, rand(1, 2.4), 0, TAU); g.fill();
    }
  }
  if (type === 'shop') {
    // worn rug in the middle of the shop
    skRect(W / 2 - 190, ARENA.y + 110, 380, 240, { fill: 'rgba(90,30,60,0.35)', color: '#6a2448', w: 2.5, seed: 5 });
    skRect(W / 2 - 168, ARENA.y + 130, 336, 200, { color: 'rgba(255,217,138,0.4)', w: 1.6, seed: 6 });
  }

  // ---- walls ----
  g.fillStyle = COL.wall;
  g.fillRect(ARENA.x - 14, ARENA.y - WALL_H, ARENA.w + 28, WALL_H);          // top band
  g.fillRect(ARENA.x - 14, ARENA.y + ARENA.h, ARENA.w + 28, 26);             // bottom band
  g.fillRect(ARENA.x - 14, ARENA.y - WALL_H, 14, ARENA.h + WALL_H + 26);
  g.fillRect(ARENA.x + ARENA.w, ARENA.y - WALL_H, 14, ARENA.h + WALL_H + 26);
  // brick hint on the top band
  for (let x = ARENA.x; x < ARENA.x + ARENA.w; x += 46) {
    skLine(x, ARENA.y - WALL_H + 8, x + rand(-3, 3), ARENA.y - 6, 1.2, 'rgba(20,10,32,0.8)', x);
  }
  skLine(ARENA.x - 10, ARENA.y - WALL_H * 0.5, ARENA.x + ARENA.w + 10, ARENA.y - WALL_H * 0.5, 1.4, 'rgba(20,10,32,0.8)', 3);
  // heavy sketchy border
  skRect(ARENA.x - 3, ARENA.y - 3, ARENA.w + 6, ARENA.h + 6, { color: COL.wallEdge, w: 5, seed: 1 });
  skRect(ARENA.x - 14, ARENA.y - WALL_H, ARENA.w + 28, WALL_H + ARENA.h + 26, { color: COL.ink, w: 2.6, seed: 2 });

  // door alcoves in the top wall
  for (const sx of DOOR_SLOTS) {
    g.fillStyle = '#0a0512';
    g.beginPath();
    g.moveTo(sx - 38, ARENA.y - 2);
    g.lineTo(sx - 38, ARENA.y - WALL_H + 16);
    g.quadraticCurveTo(sx, ARENA.y - WALL_H - 12, sx + 38, ARENA.y - WALL_H + 16);
    g.lineTo(sx + 38, ARENA.y - 2);
    g.closePath();
    g.fill();
    skPath([[sx - 38, ARENA.y - 2], [sx - 38, ARENA.y - WALL_H + 16], [sx, ARENA.y - WALL_H - 10], [sx + 38, ARENA.y - WALL_H + 16], [sx + 38, ARENA.y - 2]],
           { color: COL.wallEdge, w: 3, seed: sx });
  }
  // entrance arch, bottom center
  g.fillStyle = '#0a0512';
  g.fillRect(W / 2 - 40, ARENA.y + ARENA.h, 80, 26);
  skPath([[W / 2 - 40, ARENA.y + ARENA.h + 24], [W / 2 - 40, ARENA.y + ARENA.h], [W / 2 + 40, ARENA.y + ARENA.h], [W / 2 + 40, ARENA.y + ARENA.h + 24]],
         { color: COL.wallEdge, w: 3, seed: 9 });

  // chains + banners on the top wall
  for (const cx of [ARENA.x + 170, ARENA.x + ARENA.w - 170]) {
    for (let i = 0; i < 4; i++) skCircle(cx + Math.sin(i * 1.3) * 3, ARENA.y - WALL_H + 12 + i * 8, 3, { color: '#5a4a70', w: 1.6, seed: cx + i });
  }
  for (const bx of [W / 2 - 187, W / 2 + 187]) {
    skPath([[bx - 14, ARENA.y - WALL_H + 6], [bx + 14, ARENA.y - WALL_H + 6], [bx, ARENA.y - 10]],
           { close: true, fill: '#3a1c52', color: COL.ink, w: 2, seed: bx });
    drawIcon('skull', bx, ARENA.y - WALL_H + 22, 7, bx);
  }
  // torch brackets
  for (const t of deco.torches) {
    skLine(t.x - 4, t.y + 12, t.x, t.y + 2, 3, '#4a3a28', t.x);
    skCircle(t.x, t.y + 2, 4, { fill: '#4a3a28', color: COL.ink, w: 1.4, seed: t.x + 1 });
  }

  // props
  for (const p of deco.props) paintProp(g, p);

  // ---- rails ----
  for (const r of rails) {
    skLine(r.x1 + 4, r.y1 + 9, r.x2 + 4, r.y2 + 9, 5, 'rgba(4,2,10,0.5)', 60);
    for (const t of [0.06, 0.5, 0.94]) {
      const x = lerp(r.x1, r.x2, t), y = lerp(r.y1, r.y2, t);
      skLine(x, y + 5, x, y - r.h + 8, 3.6, '#3d2f55', x);
      skEllipse(x, y + 6, 6, 2.5, { fill: '#2a1e40', color: null });
    }
    skLine(r.x1, r.y1 - r.h + 6, r.x2, r.y2 - r.h + 6, 5.5, '#8fe8f2', 61);
    skLine(r.x1, r.y1 - r.h + 4, r.x2, r.y2 - r.h + 4, 1.8, '#eafcff', 62);
    for (const t of [0.06, 0.5, 0.94]) {
      skCircle(lerp(r.x1, r.x2, t), lerp(r.y1, r.y2, t) - r.h + 6, 2, { fill: '#4a6a78', color: null });
    }
  }
}

function buildRoom(type, rails) {
  const deco = generateDeco(type, rails);
  const layers = [mkCanvas(), mkCanvas()];
  const keep = wobSeed;
  for (let v = 0; v < 2; v++) {
    wobSeed = 137 + v * 41;
    const g = layers[v].getContext('2d');
    withCtx(g, () => paintRoomStatic(g, type, rails, deco));
  }
  wobSeed = keep;
  return { type, layers, ...deco };
}

// dynamic pass: flames, glows, embers, drawn every frame over the bake
function drawEnvBase(env, gt) {
  ctx.drawImage(env.layers[Math.floor(gt * 4) % 2], 0, 0);
  // torch flames
  env.torches.forEach((t, i) => {
    const fl = Math.sin(gt * 13 + i * 2.3) * 0.5 + Math.sin(gt * 29 + i) * 0.25;
    glow(t.x, t.y, 64 + fl * 10, RGB.flame, 0.13);
    const hh = 13 + fl * 4;
    skPath([[t.x - 5, t.y], [t.x, t.y - hh], [t.x + 5, t.y]], { close: true, fill: '#ff7847', color: null });
    skPath([[t.x - 3, t.y], [t.x + fl * 2, t.y - hh * 0.65], [t.x + 3, t.y]], { close: true, fill: '#ffcf4d', color: null });
    skCircle(t.x, t.y - 3, 2, { fill: '#fff4d8', color: null });
  });
  env.candles.forEach((c, i) => {
    for (let k = 0; k < 3; k++) {
      const cx = c.x + (k - 1) * 7, hh = (8 + srnd(c.seed + k) * 8) * c.s;
      const fl = Math.sin(gt * 11 + i * 3 + k * 1.7) * 1.5;
      glow(cx, c.y - hh - 4, 20, RGB.flame, 0.12);
      skPath([[cx - 2, c.y - hh], [cx + fl * 0.5, c.y - hh - 6], [cx + 2, c.y - hh]], { close: true, fill: '#ffcf4d', color: null });
    }
  });
  env.mushrooms.forEach((m, i) => {
    glow(m.x, m.y - 8, 26 + Math.sin(gt * 2 + i) * 6, RGB.mush, 0.10);
  });
}

function drawEnvOverlay(env, gt, dt) {
  // drifting fog
  for (const f of env.fog) {
    f.x += f.spd * dt;
    if (f.x < -f.r) f.x = W + f.r;
    if (f.x > W + f.r) f.x = -f.r;
    const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
    gr.addColorStop(0, 'rgba(90,70,140,0.09)');
    gr.addColorStop(1, 'rgba(90,70,140,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, f.r * 0.45, 0, 0, TAU); ctx.fill();
  }
  // rising embers
  for (const e of env.embers) {
    e.y += e.vy * dt;
    e.x += Math.sin(gt * e.drift + e.phase) * 14 * dt;
    if (e.y < -8) { e.y = H + 8; e.x = rand(0, W); }
    const a = 0.35 + Math.sin(gt * 3 + e.phase) * 0.25;
    ctx.fillStyle = e.cyan ? 'rgba(82,232,255,' + a * 0.7 + ')' : 'rgba(255,176,102,' + a + ')';
    ctx.beginPath(); ctx.arc(e.x, e.y, e.cyan ? 1.2 : 1.6, 0, TAU); ctx.fill();
  }
}

// ---------- vignette + paper grain ----------
let _vignette = null, _grain = null;
function drawVignette() {
  if (!_vignette) {
    _vignette = mkCanvas();
    const g = _vignette.getContext('2d');
    const gr = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.85);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(3,1,8,0.55)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  if (!_grain) {
    _grain = document.createElement('canvas');
    _grain.width = 256; _grain.height = 256;
    const g = _grain.getContext('2d');
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = 'rgba(255,255,255,' + rand(0.02, 0.07) + ')';
      g.fillRect(rand(0, 256), rand(0, 256), 1, 1);
    }
  }
  ctx.drawImage(_vignette, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.5;
  const ox = randi(0, 255), oy = randi(0, 255);
  for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(_grain, x, y);
  ctx.restore();
}
