'use strict';
/* ============================================================
   SKATE OR DIE — a Hades-style skate roguelike
   You are a skeleton. Skate to build trick meters.
   Get off the board to use it as a weapon.
     FLIP tricks  -> BULLET attacks (Flip Shot)
     GRINDS       -> SLASH attacks  (Rail Slash)
     GRAB tricks  -> HEAVY attacks  (Grave Slam)
   ============================================================ */

// ------------------------------------------------------------
// Canvas
// ------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;
const ARENA = { x: 50, y: 60, w: W - 100, h: H - 130 }; // playable floor

// ------------------------------------------------------------
// Small helpers
// ------------------------------------------------------------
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

// ------------------------------------------------------------
// Input
// ------------------------------------------------------------
const keys = {};
let prevKeys = {};
const mouse = { x: W / 2, y: H / 2, down: false, rdown: false, pdown: false, prdown: false };

window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  initAudio();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
});
canvas.addEventListener('mousedown', e => {
  initAudio();
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) mouse.rdown = true;
});
window.addEventListener('mouseup', e => {
  if (e.button === 0) mouse.down = false;
  if (e.button === 2) mouse.rdown = false;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());

const jp = code => keys[code] && !prevKeys[code];            // just pressed
const mjp  = () => mouse.down && !mouse.pdown;               // mouse just pressed
const mrjp = () => mouse.rdown && !mouse.prdown;             // right mouse just pressed

// ------------------------------------------------------------
// Tiny synth audio
// ------------------------------------------------------------
let actx = null;
function initAudio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ }
  }
}
function tone(freq, dur, type, vol, slide) {
  if (!actx) return;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), actx.currentTime + dur);
  g.gain.setValueAtTime(vol, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(); o.stop(actx.currentTime + dur);
}
const sfx = {
  trick:   () => { tone(660, 0.12, 'square', 0.08, 300); },
  land:    () => { tone(180, 0.08, 'triangle', 0.1, -60); },
  grind:   () => { tone(240, 0.05, 'sawtooth', 0.03, 20); },
  jump:    () => { tone(300, 0.1, 'triangle', 0.08, 200); },
  swing:   () => { tone(200, 0.07, 'square', 0.06, -80); },
  hit:     () => { tone(160, 0.09, 'square', 0.09, -60); },
  hurt:    () => { tone(110, 0.25, 'sawtooth', 0.12, -50); },
  shoot:   () => { tone(520, 0.09, 'square', 0.07, -200); },
  slash:   () => { tone(400, 0.14, 'sawtooth', 0.09, -250); },
  slam:    () => { tone(90, 0.3, 'sawtooth', 0.15, -40); },
  boon:    () => { tone(523, 0.1, 'sine', 0.1, 0); setTimeout(() => tone(659, 0.1, 'sine', 0.1, 0), 90); setTimeout(() => tone(784, 0.18, 'sine', 0.1, 0), 180); },
  die:     () => { tone(200, 0.6, 'sawtooth', 0.14, -160); },
  mount:   () => { tone(340, 0.06, 'triangle', 0.07, 60); },
};

// ------------------------------------------------------------
// Palette
// ------------------------------------------------------------
const COL = {
  bg: '#12081f', floor: '#180b29', floorLine: '#221238', wall: '#2a1140', wallTop: '#3c1a5c',
  bone: '#ece7d8', boneShade: '#b9b2a0', deck: '#8a4b2d', grip: '#3a2a20',
  flip: '#ffd23f', grind: '#4ef0ff', grab: '#ff5cf0',
  hp: '#ff4757', hpDark: '#5c1620', enemy: '#241b38',
  eye: '#7dffb0', text: '#efe9ff',
};

// ------------------------------------------------------------
// Game state
// ------------------------------------------------------------
const FLIP_NAMES  = ['KICKFLIP', 'HEELFLIP', '360 FLIP', 'HARDFLIP', 'VARIAL FLIP'];
const GRAB_NAMES  = ['MELON', 'INDY', 'STALEFISH', 'BONELESS', 'JUDO'];
const GRIND_NAMES = ['50-50', 'BONESLIDE', 'CROOKED', 'NOSEGRIND', '5-0'];

const TOTAL_ROOMS = 6;
const SPECIAL_COST = 40;

let state = 'title';       // title | play | dead | victory
let player, enemies, pbullets, ebullets, particles, floaters, rails, doors;
let room, wave, wavesInRoom, roomCleared, transition;
let shake, gtime, deathTimer;
let stats;
let mods;

function baseMods() {
  return {
    dmg: 1,          // damage multiplier
    spd: 1,          // move speed multiplier
    meter: 1,        // trick meter gain multiplier
    projN: 5,        // flip shot projectile count
    cost: SPECIAL_COST,
    lifesteal: 0,    // hp per enemy hit by a special
    revives: 0,      // death defiance
    maxhp: 100,
  };
}

const BOONS = [
  { name: 'BONE DENSITY',     desc: '+30 Max HP, heal to full',        icon: '♥', apply: () => { mods.maxhp += 30; player.maxhp = mods.maxhp; player.hp = player.maxhp; } },
  { name: "REAPER'S EDGE",    desc: '+25% attack damage',              icon: '†', apply: () => { mods.dmg += 0.25; } },
  { name: 'GHOST WHEELS',     desc: '+15% move speed',                 icon: '➤', apply: () => { mods.spd += 0.15; } },
  { name: 'CROWD PLEASER',    desc: '+35% trick meter gain',           icon: '★', apply: () => { mods.meter += 0.35; } },
  { name: 'SPLIT THE DECK',   desc: '+2 Flip Shot projectiles',        icon: '▸', apply: () => { mods.projN += 2; } },
  { name: 'CHEAP TRICKS',     desc: 'Specials cost 30 meter (was 40)', icon: '¢', apply: () => { mods.cost = 30; } },
  { name: 'VAMPIRIC VARNISH', desc: 'Specials heal 4 HP per hit',      icon: '❤', apply: () => { mods.lifesteal += 4; } },
  { name: 'SECOND WIND',      desc: 'Cheat death once (revive 50% HP)',icon: '♻', apply: () => { mods.revives += 1; } },
];

function newPlayer() {
  return {
    x: W / 2, y: H - 160, vx: 0, vy: 0,
    z: 0, vz: 0,
    facing: -Math.PI / 2,
    riding: true,
    hp: mods.maxhp, maxhp: mods.maxhp,
    iframes: 0, hitFlash: 0,
    meters: { flip: 0, grind: 0, grab: 0 },
    // riding / tricks
    grinding: null,        // {rail, t, dir, name}
    flipAnim: 0, flipName: '',
    grabTime: 0, grabbing: false,
    trickPending: null,    // 'flip' queued to score on landing
    combo: 0, comboTimer: 0,
    bashCd: 0,
    // on foot
    swing: 0, swingNum: 0, swingAngle: 0, swingCd: 0,
    dash: 0, dashCd: 0, dashAng: 0,
    slam: 0, slamX: 0, slamY: 0,
    mountCd: 0,
    dead: false,
  };
}

function resetRun() {
  mods = baseMods();
  player = newPlayer();
  stats = { tricks: 0, kills: 0, damage: 0, bestCombo: 0 };
  room = 0;
  startRoom(1);
  state = 'play';
}

// ------------------------------------------------------------
// Rooms, rails, waves
// ------------------------------------------------------------
function makeRails() {
  const r = [];
  const layouts = [
    [ // two horizontal rails
      { x1: 260, y1: 250, x2: 620, y2: 250 },
      { x1: 680, y1: 480, x2: 1040, y2: 480 },
    ],
    [ // diagonal cross-ish
      { x1: 220, y1: 200, x2: 560, y2: 380 },
      { x1: 1080, y1: 220, x2: 740, y2: 400 },
      { x1: 460, y1: 560, x2: 840, y2: 560 },
    ],
    [ // long center rail + side
      { x1: 340, y1: 360, x2: 950, y2: 360 },
      { x1: 200, y1: 550, x2: 460, y2: 550 },
    ],
    [ // V shape
      { x1: 260, y1: 220, x2: 640, y2: 430 },
      { x1: 1030, y1: 220, x2: 640, y2: 430 },
    ],
  ];
  for (const seg of pick(layouts)) r.push({ ...seg, h: 26 });
  return r;
}

function startRoom(n) {
  room = n;
  wave = 0;
  roomCleared = false;
  doors = null;
  enemies = [];
  pbullets = [];
  ebullets = [];
  particles = [];
  floaters = [];
  rails = makeRails();
  shake = 0;
  transition = 1.0;
  wavesInRoom = (n >= TOTAL_ROOMS) ? 1 : Math.min(3, 1 + Math.floor(n / 2));
  player.x = W / 2; player.y = H - 160;
  player.vx = 0; player.vy = 0; player.z = 0; player.grinding = null;
  spawnWave();
}

function spawnPoint() {
  // spawn near arena edges, away from player
  for (let i = 0; i < 40; i++) {
    const x = rand(ARENA.x + 60, ARENA.x + ARENA.w - 60);
    const y = rand(ARENA.y + 60, ARENA.y + ARENA.h - 60);
    if (dist(x, y, player.x, player.y) > 300) return { x, y };
  }
  return { x: ARENA.x + 80, y: ARENA.y + 80 };
}

function spawnWave() {
  wave++;
  if (room >= TOTAL_ROOMS) { spawnBoss(); return; }
  const budget = 2 + room + wave;
  let b = budget;
  while (b > 0) {
    const roll = Math.random();
    const p = spawnPoint();
    if (roll < 0.5 || room < 2) { enemies.push(makeEnemy('shade', p.x, p.y)); b -= 1; }
    else if (roll < 0.8)        { enemies.push(makeEnemy('archer', p.x, p.y)); b -= 2; }
    else                        { enemies.push(makeEnemy('brute', p.x, p.y)); b -= 3; }
  }
  for (const e of enemies) e.spawnT = 0.6; // spawn-in grace
}

function makeEnemy(type, x, y) {
  const base = { type, x, y, vx: 0, vy: 0, hitFlash: 0, touchCd: 0, spawnT: 0, stun: 0, dead: false };
  if (type === 'shade')  return { ...base, hp: 40 + room * 8,  maxhp: 40 + room * 8,  r: 16, spd: 120 + room * 10, dmg: 10, wob: rand(0, 6.28) };
  if (type === 'archer') return { ...base, hp: 32 + room * 6,  maxhp: 32 + room * 6,  r: 15, spd: 95,  dmg: 8,  shootT: rand(1, 2), strafe: pick([-1, 1]) };
  if (type === 'brute')  return { ...base, hp: 130 + room * 20, maxhp: 130 + room * 20, r: 26, spd: 62,  dmg: 18, windup: 0, lunge: 0 };
  return base;
}

function spawnBoss() {
  enemies.push({
    type: 'boss', name: 'THE GRIM RIPPER',
    x: W / 2, y: 220, vx: 0, vy: 0,
    hp: 950, maxhp: 950, r: 40, spd: 85, dmg: 16,
    hitFlash: 0, touchCd: 0, spawnT: 1.2, stun: 0, dead: false,
    pattern: 0, patT: 2.0, burst: 0, dashT: 0, dashAng: 0,
  });
  floatText(W / 2, 140, 'THE GRIM RIPPER', COL.grab, 2.5, 26);
}

function openDoors() {
  roomCleared = true;
  const pool = BOONS.filter(b => !(b.name === 'CHEAP TRICKS' && mods.cost < SPECIAL_COST));
  const a = pick(pool);
  let bb = pick(pool);
  let guard = 0;
  while (bb === a && guard++ < 20) bb = pick(pool);
  doors = [
    { x: W / 2 - 260, y: ARENA.y + 10, boon: a },
    { x: W / 2 + 260, y: ARENA.y + 10, boon: bb },
  ];
  floatText(W / 2, H / 2 - 40, 'CHAMBER CLEARED', COL.flip, 2, 24);
  floatText(W / 2, H / 2 - 8, 'choose a door', COL.text, 2, 14);
}

// ------------------------------------------------------------
// FX
// ------------------------------------------------------------
function floatText(x, y, txt, color, life = 0.9, size = 14) {
  floaters.push({ x, y, txt, color, t: life, maxT: life, size });
}
function burst(x, y, color, n = 10, spd = 160) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(0.25, 0.6), color, r: rand(1.5, 3.5) });
  }
}
function sparks(x, y, color) {
  for (let i = 0; i < 2; i++) {
    particles.push({ x: x + rand(-4, 4), y: y + rand(-2, 2), vx: rand(-60, 60), vy: rand(-140, -40), t: rand(0.2, 0.45), color, r: rand(1, 2.5) });
  }
}

// ------------------------------------------------------------
// Meters & tricks
// ------------------------------------------------------------
function comboMult() { return 1 + 0.25 * Math.min(player.combo, 8); }

function addMeter(kind, amt) {
  const gained = amt * mods.meter * comboMult();
  player.meters[kind] = clamp(player.meters[kind] + gained, 0, 100);
  return gained;
}

function landTrick(kind, name, amt, x, y) {
  const gained = addMeter(kind, amt);
  player.combo++;
  player.comboTimer = 5;
  stats.tricks++;
  stats.bestCombo = Math.max(stats.bestCombo, player.combo);
  const col = kind === 'flip' ? COL.flip : kind === 'grind' ? COL.grind : COL.grab;
  floatText(x, y - 40, name + '  +' + Math.round(gained), col, 1.0, 15);
  sfx.trick();
  burst(x, y, col, 8, 120);
}

// ------------------------------------------------------------
// Player update
// ------------------------------------------------------------
function updatePlayer(dt) {
  const p = player;
  p.iframes = Math.max(0, p.iframes - dt);
  p.hitFlash = Math.max(0, p.hitFlash - dt);
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.bashCd = Math.max(0, p.bashCd - dt);
  p.mountCd = Math.max(0, p.mountCd - dt);
  p.comboTimer -= dt;
  if (p.comboTimer <= 0) p.combo = 0;

  let ix = 0, iy = 0;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (keys.KeyW || keys.ArrowUp) iy -= 1;
  if (keys.KeyS || keys.ArrowDown) iy += 1;
  const il = Math.hypot(ix, iy);
  if (il > 0) { ix /= il; iy /= il; }

  // mount / dismount
  if ((jp('KeyE') || jp('ShiftLeft') || jp('ShiftRight')) && p.mountCd <= 0 && p.z === 0 && !p.grinding && p.slam <= 0 && p.dash <= 0) {
    p.riding = !p.riding;
    p.mountCd = 0.25;
    sfx.mount();
    burst(p.x, p.y, COL.bone, 5, 80);
    if (!p.riding) { p.vx *= 0.4; p.vy *= 0.4; }
  }

  if (p.riding) updateRiding(dt, ix, iy);
  else updateOnFoot(dt, ix, iy);

  // stay in arena
  if (!p.grinding) {
    const m = 18;
    if (p.x < ARENA.x + m) { p.x = ARENA.x + m; p.vx = Math.abs(p.vx) * 0.4; }
    if (p.x > ARENA.x + ARENA.w - m) { p.x = ARENA.x + ARENA.w - m; p.vx = -Math.abs(p.vx) * 0.4; }
    if (p.y < ARENA.y + m) { p.y = ARENA.y + m; p.vy = Math.abs(p.vy) * 0.4; }
    if (p.y > ARENA.y + ARENA.h - m) { p.y = ARENA.y + ARENA.h - m; p.vy = -Math.abs(p.vy) * 0.4; }
  }

  // door entry
  if (doors && p.z === 0) {
    for (const d of doors) {
      if (dist(p.x, p.y, d.x, d.y + 34) < 46) {
        d.boon.apply();
        sfx.boon();
        floatText(p.x, p.y - 50, d.boon.name, COL.flip, 1.6, 18);
        if (room >= TOTAL_ROOMS) { state = 'victory'; }
        else startRoom(room + 1);
        return;
      }
    }
  }
}

function updateRiding(dt, ix, iy) {
  const p = player;

  if (p.grinding) {
    updateGrind(dt);
    return;
  }

  // physics: momentum skating
  const accel = 900 * mods.spd;
  const maxSpd = 430 * mods.spd;
  p.vx += ix * accel * dt;
  p.vy += iy * accel * dt;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > maxSpd) { p.vx *= maxSpd / sp; p.vy *= maxSpd / sp; }
  // low friction rolling
  const fr = (ix === 0 && iy === 0) ? 0.985 : 0.998;
  p.vx *= Math.pow(fr, dt * 60);
  p.vy *= Math.pow(fr, dt * 60);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (sp > 20) p.facing = Math.atan2(p.vy, p.vx);

  // dust trail at speed
  if (sp > 250 && p.z === 0 && Math.random() < 0.3) sparks(p.x, p.y + 10, '#5a4470');

  // airborne physics
  if (p.z > 0 || p.vz !== 0) {
    p.vz -= 1500 * dt;
    p.z += p.vz * dt;
    if (p.z <= 0) landFromAir();
  }

  // ollie
  if ((jp('Space')) && p.z === 0) {
    p.vz = 520;
    p.z = 0.01;
    sfx.jump();
  }

  // flip trick (J or left click) while airborne
  if ((jp('KeyJ') || mjp()) && p.z > 0 && p.flipAnim <= 0) {
    p.flipAnim = 0.38;
    p.flipName = pick(FLIP_NAMES);
    p.trickPending = 'flip';
  }
  if (p.flipAnim > 0) p.flipAnim -= dt;

  // grab trick (K or right click held) while airborne
  p.grabbing = (keys.KeyK || mouse.rdown) && p.z > 0;
  if (p.grabbing) p.grabTime += dt;

  // try to catch a grind: airborne, falling, near a rail
  if (p.z > 0 && p.vz < 0 && p.z < 40) {
    for (const r of rails) {
      const { d, t } = ptSegDist(p.x, p.y, r.x1, r.y1, r.x2, r.y2);
      if (d < 16 && t > 0.02 && t < 0.98) {
        startGrind(r, t);
        break;
      }
    }
  }
}

function landFromAir() {
  const p = player;
  p.z = 0; p.vz = 0;
  sfx.land();
  // score pending tricks
  if (p.trickPending === 'flip' && p.flipAnim <= 0) {
    landTrick('flip', p.flipName, 16, p.x, p.y);
  } else if (p.trickPending === 'flip') {
    // landed mid-flip: bail, no meter
    floatText(p.x, p.y - 30, 'SKETCHY!', '#888', 0.8, 12);
  }
  p.trickPending = null;
  if (p.grabTime > 0.15) {
    const amt = clamp(p.grabTime * 30, 6, 30);
    landTrick('grab', pick(GRAB_NAMES), amt, p.x, p.y);
  }
  p.grabTime = 0;
  p.grabbing = false;
  burst(p.x, p.y + 8, '#5a4470', 6, 90);
}

function startGrind(rail, t) {
  const p = player;
  // direction: whichever way the player is moving along the rail
  const rx = rail.x2 - rail.x1, ry = rail.y2 - rail.y1;
  const rl = Math.hypot(rx, ry);
  const dir = (p.vx * rx + p.vy * ry) >= 0 ? 1 : -1;
  p.grinding = { rail, t, dir, name: pick(GRIND_NAMES), time: 0, len: rl };
  p.z = rail.h; p.vz = 0;
  p.trickPending = null; p.flipAnim = 0;
  if (p.grabTime > 0.15) {
    const amt = clamp(p.grabTime * 30, 6, 30);
    landTrick('grab', pick(GRAB_NAMES), amt, p.x, p.y);
  }
  p.grabTime = 0;
  floatText(p.x, p.y - 44, p.grinding.name + '!', COL.grind, 0.8, 14);
  sfx.trick();
}

function updateGrind(dt) {
  const p = player;
  const g = p.grinding;
  const r = g.rail;
  const rx = r.x2 - r.x1, ry = r.y2 - r.y1;
  const spd = Math.max(280, Math.hypot(p.vx, p.vy)) * mods.spd;
  g.t += (g.dir * spd * dt) / g.len;
  g.time += dt;
  p.x = r.x1 + rx * g.t;
  p.y = r.y1 + ry * g.t;
  p.z = r.h;
  p.facing = Math.atan2(ry * g.dir, rx * g.dir);
  p.vx = Math.cos(p.facing) * spd;
  p.vy = Math.sin(p.facing) * spd;

  // meter ticks while grinding
  if (Math.floor(g.time * 5) !== Math.floor((g.time - dt) * 5)) {
    addMeter('grind', 4.5);
    sfx.grind();
  }
  sparks(p.x, p.y + 6, COL.grind);

  const endTrick = () => {
    const amt = clamp(g.time * 12, 5, 30);
    landTrick('grind', g.name, amt, p.x, p.y);
  };

  // hop off
  if (jp('Space')) {
    endTrick();
    p.grinding = null;
    p.vz = 480;
    sfx.jump();
    return;
  }
  // ran off the end
  if (g.t <= 0 || g.t >= 1) {
    g.t = clamp(g.t, 0, 1);
    p.x = r.x1 + rx * g.t;
    p.y = r.y1 + ry * g.t;
    endTrick();
    p.grinding = null;
    p.vz = 220;
  }
}

function updateOnFoot(dt, ix, iy) {
  const p = player;

  // dash (dodge)
  if (p.dash > 0) {
    p.dash -= dt;
    p.x += Math.cos(p.dashAng) * 760 * dt;
    p.y += Math.sin(p.dashAng) * 760 * dt;
    if (Math.random() < 0.5) sparks(p.x, p.y + 8, COL.bone);
    return;
  }
  if (jp('Space') && p.dashCd <= 0 && p.slam <= 0) {
    p.dash = 0.16;
    p.dashCd = 0.55;
    p.dashAng = (ix || iy) ? Math.atan2(iy, ix) : p.facing;
    p.iframes = Math.max(p.iframes, 0.3);
    sfx.jump();
    return;
  }

  // grave slam in progress (leap)
  if (p.slam > 0) {
    p.slam -= dt;
    const t = 1 - p.slam / 0.32;
    p.x = lerp(p.slamFromX, p.slamX, t);
    p.y = lerp(p.slamFromY, p.slamY, t);
    p.z = Math.sin(t * Math.PI) * 70;
    if (p.slam <= 0) doSlamImpact();
    return;
  }

  const spd = 250 * mods.spd;
  p.vx = ix * spd;
  p.vy = iy * spd;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.facing = angTo(p.x, p.y, mouse.x, mouse.y);

  // light attack: board swing combo
  if (p.swing > 0) p.swing -= dt;
  if ((jp('KeyJ') || mjp()) && p.swingCd <= 0) {
    p.swingNum = (p.swing > -0.18 && p.swingNum < 3) ? p.swingNum + 1 : 1;
    p.swing = 0.16;
    p.swingCd = 0.22;
    p.swingAngle = p.facing;
    sfx.swing();
    const heavy = p.swingNum === 3;
    const dmg = (heavy ? 17 : 10) * mods.dmg;
    const range = heavy ? 86 : 72;
    let any = false;
    for (const e of enemies) {
      if (e.dead || e.spawnT > 0) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d < range + e.r) {
        const a = angTo(p.x, p.y, e.x, e.y);
        let da = Math.abs(((a - p.facing) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        if (da < 1.15) {
          hurtEnemy(e, dmg, a, heavy ? 260 : 140);
          any = true;
        }
      }
    }
    if (any) { sfx.hit(); shake = Math.max(shake, heavy ? 5 : 2.5); }
    // small lunge
    p.x += Math.cos(p.facing) * (heavy ? 26 : 14);
    p.y += Math.sin(p.facing) * (heavy ? 26 : 14);
  }

  // ---- specials (consume trick meters) ----
  if ((jp('Digit1') || jp('KeyU')) ) tryFlipShot();
  if ((jp('Digit2') || jp('KeyI')) ) tryRailSlash();
  if ((jp('Digit3') || jp('KeyO')) ) tryGraveSlam();
}

function noMeter(kind) {
  floatText(player.x, player.y - 44, 'NEED ' + kind.toUpperCase() + ' METER — do tricks!', '#999', 1.0, 12);
}

// FLIP -> bullets
function tryFlipShot() {
  const p = player;
  if (p.meters.flip < mods.cost) { noMeter('flip'); return; }
  p.meters.flip -= mods.cost;
  const n = mods.projN;
  const aim = angTo(p.x, p.y, mouse.x, mouse.y);
  const spread = 0.5;
  for (let i = 0; i < n; i++) {
    const a = aim + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
    pbullets.push({
      x: p.x + Math.cos(a) * 20, y: p.y + Math.sin(a) * 20,
      vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
      dmg: 16 * mods.dmg, r: 9, spin: rand(0, 6), life: 1.1, hitSet: new Set(),
    });
  }
  sfx.shoot();
  shake = Math.max(shake, 3);
  floatText(p.x, p.y - 44, 'FLIP SHOT!', COL.flip, 0.8, 15);
  burst(p.x, p.y, COL.flip, 10, 150);
}

// GRIND -> slash dash
function tryRailSlash() {
  const p = player;
  if (p.meters.grind < mods.cost) { noMeter('grind'); return; }
  p.meters.grind -= mods.cost;
  const aim = angTo(p.x, p.y, mouse.x, mouse.y);
  const len = 270;
  const x2 = clamp(p.x + Math.cos(aim) * len, ARENA.x + 20, ARENA.x + ARENA.w - 20);
  const y2 = clamp(p.y + Math.sin(aim) * len, ARENA.y + 20, ARENA.y + ARENA.h - 20);
  // damage everything along the path
  let hits = 0;
  for (const e of enemies) {
    if (e.dead || e.spawnT > 0) continue;
    const { d } = ptSegDist(e.x, e.y, p.x, p.y, x2, y2);
    if (d < 46 + e.r) {
      hurtEnemy(e, 34 * mods.dmg, aim, 200);
      hits++;
      if (mods.lifesteal) heal(mods.lifesteal);
    }
  }
  // slash visual
  particles.push({ slash: true, x1: p.x, y1: p.y, x2, y2, t: 0.22, color: COL.grind });
  p.x = x2; p.y = y2;
  p.iframes = Math.max(p.iframes, 0.35);
  sfx.slash();
  shake = Math.max(shake, hits ? 6 : 3);
  floatText(p.x, p.y - 44, 'RAIL SLASH!', COL.grind, 0.8, 15);
}

// GRAB -> heavy slam
function tryGraveSlam() {
  const p = player;
  if (p.meters.grab < mods.cost) { noMeter('grab'); return; }
  p.meters.grab -= mods.cost;
  const aim = angTo(p.x, p.y, mouse.x, mouse.y);
  const d = Math.min(dist(p.x, p.y, mouse.x, mouse.y), 230);
  p.slamFromX = p.x; p.slamFromY = p.y;
  p.slamX = clamp(p.x + Math.cos(aim) * d, ARENA.x + 30, ARENA.x + ARENA.w - 30);
  p.slamY = clamp(p.y + Math.sin(aim) * d, ARENA.y + 30, ARENA.y + ARENA.h - 30);
  p.slam = 0.32;
  p.iframes = Math.max(p.iframes, 0.45);
  floatText(p.x, p.y - 44, 'GRAVE SLAM!', COL.grab, 0.8, 15);
}

function doSlamImpact() {
  const p = player;
  p.z = 0;
  const R = 135;
  let hits = 0;
  for (const e of enemies) {
    if (e.dead || e.spawnT > 0) continue;
    const d = dist(p.x, p.y, e.x, e.y);
    if (d < R + e.r) {
      hurtEnemy(e, 48 * mods.dmg, angTo(p.x, p.y, e.x, e.y), 340);
      e.stun = Math.max(e.stun, 0.8);
      hits++;
      if (mods.lifesteal) heal(mods.lifesteal);
    }
  }
  particles.push({ ring: true, x: p.x, y: p.y, t: 0.35, maxR: R, color: COL.grab });
  sfx.slam();
  shake = Math.max(shake, 10);
  burst(p.x, p.y, COL.grab, 22, 260);
}

function heal(amt) {
  player.hp = clamp(player.hp + amt, 0, player.maxhp);
}

// ------------------------------------------------------------
// Damage
// ------------------------------------------------------------
function hurtEnemy(e, dmg, ang, kb) {
  e.hp -= dmg;
  e.hitFlash = 0.12;
  e.vx += Math.cos(ang) * kb;
  e.vy += Math.sin(ang) * kb;
  stats.damage += dmg;
  floatText(e.x + rand(-8, 8), e.y - e.r - 8, String(Math.round(dmg)), '#fff', 0.6, 13);
  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    stats.kills++;
    burst(e.x, e.y, e.type === 'boss' ? COL.grab : '#9b7fd4', e.type === 'boss' ? 60 : 14, e.type === 'boss' ? 380 : 180);
    sfx.die();
  }
}

function hurtPlayer(dmg, ang) {
  const p = player;
  if (p.iframes > 0 || p.dead) return;
  // getting hit mid-trick = bail
  if (p.riding && (p.trickPending || p.grabbing || p.grinding)) {
    floatText(p.x, p.y - 40, 'BAILED!', '#f66', 0.9, 14);
    p.trickPending = null; p.grabTime = 0; p.grabbing = false;
    if (p.grinding) { p.grinding = null; p.vz = 200; }
  }
  p.combo = 0;
  p.hp -= dmg;
  p.iframes = 0.8;
  p.hitFlash = 0.25;
  p.vx += Math.cos(ang) * 220;
  p.vy += Math.sin(ang) * 220;
  shake = Math.max(shake, 7);
  sfx.hurt();
  burst(p.x, p.y, COL.hp, 12, 200);
  if (p.hp <= 0) {
    if (mods.revives > 0) {
      mods.revives--;
      p.hp = Math.floor(p.maxhp * 0.5);
      p.iframes = 2;
      floatText(p.x, p.y - 50, 'SECOND WIND!', COL.flip, 1.8, 20);
      sfx.boon();
    } else {
      p.dead = true;
      deathTimer = 1.2;
      sfx.die();
    }
  }
}

// ------------------------------------------------------------
// Enemies
// ------------------------------------------------------------
function updateEnemies(dt) {
  const p = player;
  for (const e of enemies) {
    if (e.dead) continue;
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.touchCd = Math.max(0, e.touchCd - dt);
    if (e.spawnT > 0) { e.spawnT -= dt; continue; }
    if (e.stun > 0) { e.stun -= dt; e.vx *= 0.9; e.vy *= 0.9; e.x += e.vx * dt; e.y += e.vy * dt; continue; }

    const dToP = dist(e.x, e.y, p.x, p.y);
    const aToP = angTo(e.x, e.y, p.x, p.y);

    if (e.type === 'shade') {
      e.wob += dt * 4;
      const a = aToP + Math.sin(e.wob) * 0.4;
      e.vx = lerp(e.vx, Math.cos(a) * e.spd, dt * 5);
      e.vy = lerp(e.vy, Math.sin(a) * e.spd, dt * 5);
    } else if (e.type === 'archer') {
      const want = 270;
      let mx = 0, my = 0;
      if (dToP > want + 40) { mx = Math.cos(aToP); my = Math.sin(aToP); }
      else if (dToP < want - 40) { mx = -Math.cos(aToP); my = -Math.sin(aToP); }
      else { mx = Math.cos(aToP + Math.PI / 2) * e.strafe; my = Math.sin(aToP + Math.PI / 2) * e.strafe; }
      e.vx = lerp(e.vx, mx * e.spd, dt * 4);
      e.vy = lerp(e.vy, my * e.spd, dt * 4);
      e.shootT -= dt;
      if (e.shootT <= 0) {
        e.shootT = rand(1.6, 2.4);
        ebullets.push({ x: e.x, y: e.y, vx: Math.cos(aToP) * 330, vy: Math.sin(aToP) * 330, dmg: e.dmg, r: 6 });
        sfx.shoot();
      }
    } else if (e.type === 'brute') {
      if (e.lunge > 0) {
        e.lunge -= dt;
      } else if (e.windup > 0) {
        e.windup -= dt;
        e.vx *= 0.8; e.vy *= 0.8;
        if (e.windup <= 0) {
          e.lunge = 0.3;
          e.vx = Math.cos(aToP) * 430;
          e.vy = Math.sin(aToP) * 430;
        }
      } else if (dToP < 150) {
        e.windup = 0.55;
      } else {
        e.vx = lerp(e.vx, Math.cos(aToP) * e.spd, dt * 3);
        e.vy = lerp(e.vy, Math.sin(aToP) * e.spd, dt * 3);
      }
    } else if (e.type === 'boss') {
      updateBoss(e, dt, dToP, aToP);
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;
    // friction on knockback
    e.vx *= Math.pow(0.9, dt * 60);
    e.vy *= Math.pow(0.9, dt * 60);
    e.x = clamp(e.x, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
    e.y = clamp(e.y, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);

    // touch damage
    if (e.touchCd <= 0 && dist(e.x, e.y, p.x, p.y) < e.r + 15 && p.z < 24 && !p.dead) {
      const spd = Math.hypot(p.vx, p.vy);
      if (p.riding && spd > 330 && p.bashCd <= 0 && e.type !== 'boss') {
        // board check: fast riding knocks enemies aside
        hurtEnemy(e, 8 * mods.dmg, angTo(p.x, p.y, e.x, e.y), 320);
        p.vx *= 0.55; p.vy *= 0.55;
        p.bashCd = 0.3;
        sfx.hit();
        shake = Math.max(shake, 3);
      } else {
        hurtPlayer(e.dmg, angTo(e.x, e.y, p.x, p.y));
        e.touchCd = 0.7;
      }
    }
  }
  // remove the fallen
  enemies = enemies.filter(e => !e.dead);

  // wave / room progression
  if (!roomCleared && enemies.length === 0 && state === 'play' && !player.dead) {
    if (wave < wavesInRoom) {
      spawnWave();
      floatText(W / 2, H / 2 - 60, 'WAVE ' + wave, COL.text, 1.2, 20);
    } else {
      openDoors();
    }
  }
}

function updateBoss(e, dt, dToP, aToP) {
  e.patT -= dt;
  if (e.dashT > 0) {
    e.dashT -= dt;
    e.vx = Math.cos(e.dashAng) * 520;
    e.vy = Math.sin(e.dashAng) * 520;
    return;
  }
  // drift toward player
  e.vx = lerp(e.vx, Math.cos(aToP) * e.spd, dt * 2);
  e.vy = lerp(e.vy, Math.sin(aToP) * e.spd, dt * 2);

  if (e.patT <= 0) {
    e.pattern = (e.pattern + 1) % 3;
    if (e.pattern === 0) {
      // radial burst
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(0, 0.3);
        ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, dmg: 12, r: 7 });
      }
      sfx.shoot();
      e.patT = 2.2;
    } else if (e.pattern === 1) {
      // aimed triple volley
      for (let v = 0; v < 3; v++) {
        setTimeout(() => {
          if (e.dead || state !== 'play') return;
          const a = angTo(e.x, e.y, player.x, player.y);
          for (const off of [-0.18, 0, 0.18]) {
            ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a + off) * 380, vy: Math.sin(a + off) * 380, dmg: 10, r: 6 });
          }
          sfx.shoot();
        }, v * 260);
      }
      e.patT = 2.4;
    } else {
      // scythe dash
      e.dashAng = aToP;
      e.dashT = 0.45;
      e.patT = 2.0;
      floatText(e.x, e.y - e.r - 20, '!', COL.hp, 0.5, 22);
    }
  }
}

// ------------------------------------------------------------
// Projectiles & particles
// ------------------------------------------------------------
function updateProjectiles(dt) {
  for (const b of pbullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += dt * 20;
    b.life -= dt;
    for (const e of enemies) {
      if (e.dead || e.spawnT > 0 || b.hitSet.has(e)) continue;
      if (dist(b.x, b.y, e.x, e.y) < b.r + e.r) {
        hurtEnemy(e, b.dmg, Math.atan2(b.vy, b.vx), 120);
        b.hitSet.add(e);
        b.life -= 0.4; // pierce a little, then die
        sfx.hit();
      }
    }
  }
  pbullets = pbullets.filter(b => b.life > 0 && b.x > 0 && b.x < W && b.y > 0 && b.y < H);

  for (const b of ebullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (!player.dead && player.iframes <= 0 && player.z < 26 && dist(b.x, b.y, player.x, player.y) < b.r + 13) {
      hurtPlayer(b.dmg, Math.atan2(b.vy, b.vx));
      b.dead = true;
    }
  }
  ebullets = ebullets.filter(b => !b.dead && b.x > ARENA.x - 40 && b.x < ARENA.x + ARENA.w + 40 && b.y > ARENA.y - 40 && b.y < ARENA.y + ARENA.h + 40);

  for (const pa of particles) {
    pa.t -= dt;
    if (!pa.slash && !pa.ring) {
      pa.x += pa.vx * dt;
      pa.y += pa.vy * dt;
      pa.vy += 300 * dt;
    }
  }
  particles = particles.filter(pa => pa.t > 0);

  for (const f of floaters) {
    f.t -= dt;
    f.y -= 26 * dt;
  }
  floaters = floaters.filter(f => f.t > 0);
}

// ------------------------------------------------------------
// Drawing
// ------------------------------------------------------------
function drawFloor() {
  ctx.fillStyle = COL.bg;
  ctx.fillRect(0, 0, W, H);
  // floor
  ctx.fillStyle = COL.floor;
  ctx.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  // grid lines
  ctx.strokeStyle = COL.floorLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ARENA.x; x <= ARENA.x + ARENA.w; x += 64) { ctx.moveTo(x, ARENA.y); ctx.lineTo(x, ARENA.y + ARENA.h); }
  for (let y = ARENA.y; y <= ARENA.y + ARENA.h; y += 64) { ctx.moveTo(ARENA.x, y); ctx.lineTo(ARENA.x + ARENA.w, y); }
  ctx.stroke();
  // walls
  ctx.strokeStyle = COL.wallTop;
  ctx.lineWidth = 8;
  ctx.strokeRect(ARENA.x - 4, ARENA.y - 4, ARENA.w + 8, ARENA.h + 8);
  ctx.strokeStyle = COL.wall;
  ctx.lineWidth = 3;
  ctx.strokeRect(ARENA.x - 10, ARENA.y - 10, ARENA.w + 20, ARENA.h + 20);
}

function drawRails() {
  for (const r of rails) {
    // shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(r.x1 + 3, r.y1 + 8); ctx.lineTo(r.x2 + 3, r.y2 + 8); ctx.stroke();
    // posts
    ctx.strokeStyle = '#3d2f55';
    ctx.lineWidth = 4;
    for (const t of [0.08, 0.5, 0.92]) {
      const x = lerp(r.x1, r.x2, t), y = lerp(r.y1, r.y2, t);
      ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x, y - r.h + 8); ctx.stroke();
    }
    // rail bar
    ctx.strokeStyle = '#7ee9f5';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(r.x1, r.y1 - r.h + 6); ctx.lineTo(r.x2, r.y2 - r.h + 6); ctx.stroke();
    ctx.strokeStyle = 'rgba(126,233,245,0.25)';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(r.x1, r.y1 - r.h + 6); ctx.lineTo(r.x2, r.y2 - r.h + 6); ctx.stroke();
    ctx.lineCap = 'butt';
  }
}

function drawBoard(x, y, ang, flip) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  if (flip) ctx.rotate(flip);
  // wheels
  ctx.fillStyle = '#d8c94f';
  ctx.beginPath();
  ctx.arc(-13, 6, 3.4, 0, 7); ctx.arc(13, 6, 3.4, 0, 7);
  ctx.arc(-13, -6, 3.4, 0, 7); ctx.arc(13, -6, 3.4, 0, 7);
  ctx.fill();
  // deck
  ctx.fillStyle = COL.deck;
  ctx.beginPath();
  ctx.roundRect(-22, -6, 44, 12, 6);
  ctx.fill();
  ctx.fillStyle = COL.grip;
  ctx.beginPath();
  ctx.roundRect(-19, -4, 38, 8, 4);
  ctx.fill();
  // skull graphic
  ctx.fillStyle = COL.grab;
  ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, 7); ctx.fill();
  ctx.restore();
}

function drawSkeleton(p) {
  const x = p.x, y = p.y - p.z;
  // shadow on ground
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 12, 16 - p.z * 0.06, 6 - p.z * 0.02, 0, 0, 7);
  ctx.fill();

  const flash = p.hitFlash > 0 && Math.floor(p.hitFlash * 20) % 2 === 0;
  const bone = flash ? '#ff8080' : (p.iframes > 0 && Math.floor(p.iframes * 14) % 2 === 0 ? 'rgba(236,231,216,0.4)' : COL.bone);

  if (p.riding) {
    const lean = clamp(p.vx / 400, -0.3, 0.3);
    const boardAng = p.facing + (p.flipAnim > 0 ? 0 : 0);
    // board under feet (or flipping under player)
    const flipRot = p.trickPending === 'flip' && p.z > 0 ? (0.38 - Math.max(0, p.flipAnim)) / 0.38 * Math.PI * 2 : 0;
    drawBoard(x, y + 10, boardAng, flipRot);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    drawBones(bone, true, p);
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(x, y);
    drawBones(bone, false, p);
    ctx.restore();
    // board held as weapon, pointing at aim
    const swingT = p.swing > 0 ? (0.16 - p.swing) / 0.16 : -1;
    let holdAng = p.facing;
    if (swingT >= 0) holdAng = p.swingAngle + lerp(-1.3, 1.3, swingT) * (p.swingNum % 2 === 0 ? -1 : 1);
    const hx = x + Math.cos(holdAng) * 26;
    const hy = y + Math.sin(holdAng) * 26;
    drawBoard(hx, hy, holdAng + Math.PI / 2, 0);
    // swing arc
    if (swingT >= 0 && swingT < 1) {
      ctx.strokeStyle = 'rgba(236,231,216,' + (0.5 * (1 - swingT)) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 58, holdAng - 0.9, holdAng + 0.9);
      ctx.stroke();
    }
  }
}

function drawBones(bone, riding, p) {
  ctx.strokeStyle = bone;
  ctx.fillStyle = bone;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const crouch = riding ? 3 : 0;
  const grabbing = p.grabbing && p.z > 0;
  // legs
  ctx.beginPath();
  if (riding) {
    ctx.moveTo(-2, 2 + crouch); ctx.lineTo(-9, 9); // back leg bent
    ctx.moveTo(2, 2 + crouch); ctx.lineTo(9, 9);
  } else {
    const step = Math.sin(gtime * 12) * (Math.hypot(p.vx, p.vy) > 20 ? 4 : 0);
    ctx.moveTo(-2, 2); ctx.lineTo(-4 + step, 12);
    ctx.moveTo(2, 2); ctx.lineTo(4 - step, 12);
  }
  ctx.stroke();
  // spine
  ctx.beginPath();
  ctx.moveTo(0, 2 + crouch); ctx.lineTo(0, -10 + crouch);
  ctx.stroke();
  // ribs
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-5, -7 + crouch); ctx.lineTo(5, -7 + crouch);
  ctx.moveTo(-4, -3 + crouch); ctx.lineTo(4, -3 + crouch);
  ctx.stroke();
  // arms
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (grabbing) {
    ctx.moveTo(0, -8 + crouch); ctx.lineTo(-10, 4); // reaching down to grab board
    ctx.moveTo(0, -8 + crouch); ctx.lineTo(11, -12);
  } else if (riding) {
    ctx.moveTo(0, -8 + crouch); ctx.lineTo(-11, -4 + crouch);
    ctx.moveTo(0, -8 + crouch); ctx.lineTo(11, -4 + crouch);
  } else {
    const a = p.facing;
    ctx.moveTo(0, -8); ctx.lineTo(Math.cos(a) * 14, -8 + Math.sin(a) * 10);
    ctx.moveTo(0, -8); ctx.lineTo(Math.cos(a) * 10 - 4, -6 + Math.sin(a) * 8);
  }
  ctx.stroke();
  // skull
  ctx.beginPath();
  ctx.arc(0, -17 + crouch, 7.5, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#12081f';
  ctx.beginPath();
  ctx.arc(-2.8, -18 + crouch, 2, 0, 7);
  ctx.arc(2.8, -18 + crouch, 2, 0, 7);
  ctx.fill();
  // jaw
  ctx.fillStyle = bone;
  ctx.fillRect(-3, -11.5 + crouch, 6, 2);
  ctx.lineCap = 'butt';
}

function drawEnemy(e) {
  const alpha = e.spawnT > 0 ? clamp(1 - e.spawnT / 0.6, 0.1, 1) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.7, e.r * 0.8, e.r * 0.3, 0, 0, 7); ctx.fill();

  const flash = e.hitFlash > 0;
  if (e.type === 'shade') {
    ctx.fillStyle = flash ? '#fff' : '#2c2145';
    ctx.beginPath();
    ctx.arc(e.x, e.y - 4, e.r, Math.PI, 0);
    const wob = Math.sin(e.wob * 2) * 3;
    ctx.lineTo(e.x + e.r, e.y + 8);
    ctx.lineTo(e.x + e.r * 0.5, e.y + 2 + wob);
    ctx.lineTo(e.x, e.y + 8);
    ctx.lineTo(e.x - e.r * 0.5, e.y + 2 - wob);
    ctx.lineTo(e.x - e.r, e.y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COL.eye;
    ctx.beginPath(); ctx.arc(e.x - 5, e.y - 6, 2.5, 0, 7); ctx.arc(e.x + 5, e.y - 6, 2.5, 0, 7); ctx.fill();
  } else if (e.type === 'archer') {
    ctx.fillStyle = flash ? '#fff' : '#1f2c45';
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fill();
    ctx.strokeStyle = flash ? '#fff' : '#6f87c9';
    ctx.lineWidth = 2.5;
    const a = angTo(e.x, e.y, player.x, player.y);
    ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * 10, e.y + Math.sin(a) * 10, 9, a - 1.2, a + 1.2); ctx.stroke();
    ctx.fillStyle = '#ffb84e';
    ctx.beginPath(); ctx.arc(e.x - 4, e.y - 3, 2.2, 0, 7); ctx.arc(e.x + 4, e.y - 3, 2.2, 0, 7); ctx.fill();
  } else if (e.type === 'brute') {
    const wind = e.windup > 0;
    ctx.fillStyle = flash ? '#fff' : (wind ? '#5c2438' : '#3a1e33');
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r * (wind ? 1.08 : 1), 0, 7); ctx.fill();
    ctx.strokeStyle = flash ? '#fff' : '#7a4460';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.9, e.y - e.r * 0.5); ctx.lineTo(e.x - e.r * 1.4, e.y + e.r * 0.4);
    ctx.moveTo(e.x + e.r * 0.9, e.y - e.r * 0.5); ctx.lineTo(e.x + e.r * 1.4, e.y + e.r * 0.4);
    ctx.stroke();
    ctx.fillStyle = wind ? '#ff5c5c' : '#ffb84e';
    ctx.beginPath(); ctx.arc(e.x - 7, e.y - 6, 3, 0, 7); ctx.arc(e.x + 7, e.y - 6, 3, 0, 7); ctx.fill();
  } else if (e.type === 'boss') {
    // hooded reaper on hoverboard
    ctx.fillStyle = flash ? '#fff' : '#1a0f2e';
    ctx.beginPath();
    ctx.moveTo(e.x, e.y - e.r - 14);
    ctx.quadraticCurveTo(e.x + e.r + 8, e.y - e.r * 0.2, e.x + e.r * 0.8, e.y + e.r * 0.6);
    ctx.lineTo(e.x - e.r * 0.8, e.y + e.r * 0.6);
    ctx.quadraticCurveTo(e.x - e.r - 8, e.y - e.r * 0.2, e.x, e.y - e.r - 14);
    ctx.fill();
    // hoverboard
    ctx.fillStyle = COL.grab;
    ctx.globalAlpha = alpha * 0.9;
    ctx.beginPath(); ctx.roundRect(e.x - e.r, e.y + e.r * 0.55, e.r * 2, 8, 4); ctx.fill();
    ctx.globalAlpha = alpha;
    // eyes
    ctx.fillStyle = COL.grab;
    ctx.beginPath(); ctx.arc(e.x - 9, e.y - e.r * 0.5, 4, 0, 7); ctx.arc(e.x + 9, e.y - e.r * 0.5, 4, 0, 7); ctx.fill();
    // scythe
    ctx.strokeStyle = flash ? '#fff' : '#8f86a8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(e.x + e.r * 0.9, e.y + e.r * 0.4);
    ctx.lineTo(e.x + e.r * 1.3, e.y - e.r - 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(e.x + e.r * 0.9, e.y - e.r - 10, 16, -0.4, 1.8);
    ctx.stroke();
  }
  // hp bar
  if (e.hp < e.maxhp && e.type !== 'boss') {
    const w = e.r * 2;
    ctx.fillStyle = COL.hpDark;
    ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w, 4);
    ctx.fillStyle = COL.hp;
    ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w * clamp(e.hp / e.maxhp, 0, 1), 4);
  }
  ctx.restore();
}

function drawDoors() {
  if (!doors) return;
  for (const d of doors) {
    const glow = 0.5 + Math.sin(gtime * 3) * 0.2;
    // portal
    ctx.save();
    ctx.fillStyle = 'rgba(120,60,200,' + (0.25 * glow) + ')';
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 34, 52, 62, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(190,140,255,' + glow + ')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 34, 44, 54, 0, 0, 7); ctx.stroke();
    // boon card
    ctx.fillStyle = 'rgba(16,8,30,0.92)';
    ctx.strokeStyle = COL.flip;
    ctx.lineWidth = 2;
    const cw = 210, chh = 74;
    ctx.beginPath(); ctx.roundRect(d.x - cw / 2, d.y + 104, cw, chh, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.flip;
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(d.boon.icon + ' ' + d.boon.name, d.x, d.y + 130);
    ctx.fillStyle = COL.text;
    ctx.font = '12px monospace';
    ctx.fillText(d.boon.desc, d.x, d.y + 152);
    ctx.restore();
  }
}

function drawProjectilesAndFx() {
  // player bullets: spinning mini-boards
  for (const b of pbullets) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.spin);
    ctx.fillStyle = COL.flip;
    ctx.beginPath(); ctx.roundRect(-10, -3.5, 20, 7, 3.5); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,63,0.35)';
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.fill();
    ctx.restore();
  }
  // enemy bullets
  for (const b of ebullets) {
    ctx.fillStyle = '#c46bff';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(196,107,255,0.3)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, 0, 7); ctx.fill();
  }
  // particles
  for (const pa of particles) {
    if (pa.slash) {
      const a = pa.t / 0.22;
      ctx.strokeStyle = 'rgba(78,240,255,' + a + ')';
      ctx.lineWidth = 14 * a + 2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pa.x1, pa.y1); ctx.lineTo(pa.x2, pa.y2); ctx.stroke();
      ctx.lineCap = 'butt';
    } else if (pa.ring) {
      const a = pa.t / 0.35;
      ctx.strokeStyle = 'rgba(255,92,240,' + a + ')';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.maxR * (1 - a), 0, 7); ctx.stroke();
    } else {
      ctx.globalAlpha = clamp(pa.t * 2.5, 0, 1);
      ctx.fillStyle = pa.color;
      ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.r, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  // floating text
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.t / (f.maxT * 0.5), 0, 1);
    ctx.fillStyle = f.color;
    ctx.font = 'bold ' + f.size + 'px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(f.txt, f.x, f.y);
    ctx.globalAlpha = 1;
  }
}

function drawMeter(x, y, w, label, key, val, color, ready) {
  ctx.fillStyle = 'rgba(10,5,18,0.8)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 18, 4); ctx.fill();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * (val / 100), 14, 3); ctx.fill();
  ctx.globalAlpha = 1;
  // cost tick
  const tickX = x + 2 + (w - 4) * (mods.cost / 100);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(tickX, y + 1); ctx.lineTo(tickX, y + 17); ctx.stroke();
  if (ready) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.6 + Math.sin(gtime * 6) * 0.4;
    ctx.beginPath(); ctx.roundRect(x - 2, y - 2, w + 4, 22, 5); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = COL.text;
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('[' + key + '] ' + label, x + 6, y + 13);
}

function drawHUD() {
  const p = player;
  // HP
  ctx.fillStyle = 'rgba(10,5,18,0.8)';
  ctx.beginPath(); ctx.roundRect(20, 16, 260, 24, 5); ctx.fill();
  ctx.fillStyle = COL.hpDark;
  ctx.beginPath(); ctx.roundRect(23, 19, 254, 18, 4); ctx.fill();
  ctx.fillStyle = COL.hp;
  ctx.beginPath(); ctx.roundRect(23, 19, 254 * clamp(p.hp / p.maxhp, 0, 1), 18, 4); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(Math.max(0, Math.ceil(p.hp)) + ' / ' + p.maxhp, 30, 33);
  if (mods.revives > 0) {
    ctx.fillStyle = COL.flip;
    ctx.fillText('♻ x' + mods.revives, 290, 33);
  }

  // room counter
  ctx.fillStyle = COL.text;
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(room >= TOTAL_ROOMS ? 'FINAL CHAMBER' : 'CHAMBER ' + room + ' / ' + TOTAL_ROOMS, W - 24, 34);

  // mode hint
  ctx.textAlign = 'center';
  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = p.riding ? COL.grind : COL.flip;
  ctx.fillText(p.riding ? 'RIDING — do tricks to charge meters  [E/Shift: hop off]' : 'ON FOOT — board is your weapon  [E/Shift: hop on]', W / 2, 34);

  // combo
  if (p.combo > 1) {
    ctx.fillStyle = COL.flip;
    ctx.font = 'bold 18px monospace';
    ctx.fillText('STYLE x' + comboMult().toFixed(2) + '  (' + p.combo + ' tricks)', W / 2, 62);
  }

  // meters
  const mw = 240, gap = 22, totalW = mw * 3 + gap * 2;
  const mx = (W - totalW) / 2, my = H - 44;
  drawMeter(mx, my, mw, 'FLIP SHOT (bullets)', '1', p.meters.flip, COL.flip, p.meters.flip >= mods.cost);
  drawMeter(mx + mw + gap, my, mw, 'RAIL SLASH (slash)', '2', p.meters.grind, COL.grind, p.meters.grind >= mods.cost);
  drawMeter(mx + (mw + gap) * 2, my, mw, 'GRAVE SLAM (heavy)', '3', p.meters.grab, COL.grab, p.meters.grab >= mods.cost);

  // boss bar
  const boss = enemies.find(e => e.type === 'boss');
  if (boss) {
    const bw = 560;
    ctx.fillStyle = 'rgba(10,5,18,0.8)';
    ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2, 46, bw, 20, 5); ctx.fill();
    ctx.fillStyle = '#3d1030';
    ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2 + 3, 49, bw - 6, 14, 4); ctx.fill();
    ctx.fillStyle = COL.grab;
    ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2 + 3, 49, (bw - 6) * clamp(boss.hp / boss.maxhp, 0, 1), 14, 4); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(boss.name, W / 2, 60);
  }
}

function drawCenteredPanel(lines) {
  ctx.fillStyle = 'rgba(6,3,12,0.82)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  let y = H / 2 - lines.length * 16;
  for (const [txt, size, color] of lines) {
    ctx.fillStyle = color;
    ctx.font = 'bold ' + size + 'px monospace';
    ctx.fillText(txt, W / 2, y);
    y += size + 18;
  }
}

function drawTitle() {
  drawFloor();
  drawRailsPreview();
  ctx.textAlign = 'center';
  ctx.fillStyle = COL.grab;
  ctx.font = 'bold 72px monospace';
  ctx.fillText('SKATE OR DIE', W / 2, 170);
  ctx.fillStyle = COL.grind;
  ctx.font = 'bold 17px monospace';
  ctx.fillText('a skeleton skate roguelike', W / 2, 208);

  ctx.fillStyle = COL.text;
  ctx.font = '15px monospace';
  const lines = [
    'WASD — move        E / SHIFT — hop on/off your board',
    '',
    'ON BOARD:  SPACE ollie   J/click FLIP TRICK   K/right-click GRAB (hold)',
    '           land falling on a rail to GRIND — SPACE to hop off',
    '',
    'Tricks charge your three meters. Hop OFF the board to fight with it:',
    'J/click — swing your board (3-hit combo)     SPACE — dodge roll',
  ];
  let y = 270;
  for (const l of lines) { ctx.fillText(l, W / 2, y); y += 24; }

  // the three specials, color-coded
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = COL.flip;  ctx.fillText('[1] FLIP tricks  →  FLIP SHOT  (bullet volley)', W / 2, y + 12);
  ctx.fillStyle = COL.grind; ctx.fillText('[2] GRINDS       →  RAIL SLASH (dashing slash)', W / 2, y + 40);
  ctx.fillStyle = COL.grab;  ctx.fillText('[3] GRAB tricks  →  GRAVE SLAM (heavy smash)', W / 2, y + 68);

  ctx.fillStyle = COL.flip;
  ctx.font = 'bold 22px monospace';
  ctx.globalAlpha = 0.6 + Math.sin(gtime * 4) * 0.4;
  ctx.fillText('— press ENTER to drop in —', W / 2, y + 130);
  ctx.globalAlpha = 1;
}

let titleRails = null;
function drawRailsPreview() {
  if (!titleRails) titleRails = makeRails();
  const save = rails;
  rails = titleRails;
  drawRails();
  rails = save;
}

// ------------------------------------------------------------
// Main loop
// ------------------------------------------------------------
let lastT = 0;
gtime = 0;

function frame(t) {
  const dt = Math.min(0.033, (t - lastT) / 1000 || 0.016);
  lastT = t;
  gtime += dt;

  if (state === 'title') {
    drawTitle();
    if (jp('Enter') || jp('Space')) resetRun();
  } else if (state === 'play') {
    if (!player.dead) updatePlayer(dt);
    else {
      deathTimer -= dt;
      if (deathTimer <= 0) state = 'dead';
    }
    updateEnemies(dt);
    updateProjectiles(dt);
    shake = Math.max(0, shake - dt * 30);

    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    drawFloor();
    drawRails();
    drawDoors();
    // draw order: enemies below player when higher on screen
    const drawList = [...enemies];
    drawList.sort((a, b) => a.y - b.y);
    for (const e of drawList) if (e.y <= player.y) drawEnemy(e);
    if (!player.dead) drawSkeleton(player);
    for (const e of drawList) if (e.y > player.y) drawEnemy(e);
    drawProjectilesAndFx();
    ctx.restore();

    if (transition > 0) {
      transition -= dt;
      ctx.fillStyle = 'rgba(6,3,12,' + clamp(transition, 0, 1) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = COL.text;
      ctx.globalAlpha = clamp(transition * 2, 0, 1);
      ctx.font = 'bold 30px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(room >= TOTAL_ROOMS ? 'THE FINAL CHAMBER' : 'CHAMBER ' + room, W / 2, H / 2);
      ctx.globalAlpha = 1;
    }
    drawHUD();
  } else if (state === 'dead') {
    drawCenteredPanel([
      ['YOU DIED... AGAIN', 44, COL.hp],
      ['(you were already a skeleton)', 15, COL.text],
      ['', 6, COL.text],
      ['chambers cleared: ' + (room - 1) + '    tricks landed: ' + stats.tricks, 15, COL.text],
      ['kills: ' + stats.kills + '    best style combo: ' + stats.bestCombo, 15, COL.text],
      ['', 6, COL.text],
      ['press R to shred again', 20, COL.flip],
    ]);
    if (jp('KeyR') || jp('Enter')) resetRun();
  } else if (state === 'victory') {
    drawCenteredPanel([
      ['YOU ESCAPED THE UNDERWORLD', 40, COL.flip],
      ['...on a skateboard. respect.', 16, COL.grind],
      ['', 6, COL.text],
      ['tricks landed: ' + stats.tricks + '    kills: ' + stats.kills, 15, COL.text],
      ['best style combo: ' + stats.bestCombo, 15, COL.text],
      ['', 6, COL.text],
      ['press R to run it back', 20, COL.grab],
    ]);
    if (jp('KeyR') || jp('Enter')) resetRun();
  }

  prevKeys = { ...keys };
  mouse.pdown = mouse.down;
  mouse.prdown = mouse.rdown;
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
