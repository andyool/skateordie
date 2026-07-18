'use strict';
/* ============================================================
   SKATE OR DIE — game logic
   (rendering primitives + art live in art.js)

   Run structure, Hades-style:
     chambers 1..9: combat, combat, combat, SHOP, combat,
                    combat, combat, SHOP, BOSS
   Clear a chamber -> collect its reward (boons are picked by
   clicking a card) -> exit doors open in the top wall showing
   what the next chamber holds -> skate through, fade, next room.
   Enemies drop BONES, the currency Charon accepts.
   ============================================================ */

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

const jp = code => keys[code] && !prevKeys[code];
const mjp = () => mouse.down && !mouse.pdown;
const mrjp = () => mouse.rdown && !mouse.prdown;

// ------------------------------------------------------------
// Tiny synth audio
// ------------------------------------------------------------
let actx = null;
function initAudio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* silent */ }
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
  trick:  () => tone(660, 0.12, 'square', 0.08, 300),
  land:   () => tone(180, 0.08, 'triangle', 0.1, -60),
  grind:  () => tone(240, 0.05, 'sawtooth', 0.03, 20),
  jump:   () => tone(300, 0.1, 'triangle', 0.08, 200),
  swing:  () => tone(200, 0.07, 'square', 0.06, -80),
  hit:    () => tone(160, 0.09, 'square', 0.09, -60),
  hurt:   () => tone(110, 0.25, 'sawtooth', 0.12, -50),
  shoot:  () => tone(520, 0.09, 'square', 0.07, -200),
  slash:  () => tone(400, 0.14, 'sawtooth', 0.09, -250),
  slam:   () => tone(90, 0.3, 'sawtooth', 0.15, -40),
  boom:   () => tone(70, 0.4, 'sawtooth', 0.16, -30),
  bone:   () => tone(880, 0.06, 'sine', 0.05, 200),
  heal:   () => tone(440, 0.2, 'sine', 0.09, 180),
  buy:    () => { tone(700, 0.08, 'square', 0.08, 0); setTimeout(() => tone(1050, 0.12, 'square', 0.08, 0), 80); },
  talk:   () => tone(330, 0.08, 'triangle', 0.06, 60),
  portal: () => tone(220, 0.5, 'sine', 0.09, 240),
  tp:     () => tone(500, 0.15, 'sine', 0.07, -300),
  boon:   () => { tone(523, 0.1, 'sine', 0.1, 0); setTimeout(() => tone(659, 0.1, 'sine', 0.1, 0), 90); setTimeout(() => tone(784, 0.18, 'sine', 0.1, 0), 180); },
  die:    () => tone(200, 0.6, 'sawtooth', 0.14, -160),
  mount:  () => tone(340, 0.06, 'triangle', 0.07, 60),
};

// ------------------------------------------------------------
// Run structure & content tables
// ------------------------------------------------------------
const ROOMS = ['combat', 'combat', 'combat', 'shop', 'combat', 'combat', 'combat', 'shop', 'boss'];
const SPECIAL_COST = 40;

const FLIP_NAMES  = ['KICKFLIP', 'HEELFLIP', '360 FLIP', 'HARDFLIP', 'VARIAL FLIP'];
const GRAB_NAMES  = ['MELON', 'INDY', 'STALEFISH', 'BONELESS', 'JUDO'];
const GRIND_NAMES = ['50-50', 'BONESLIDE', 'CROOKED', 'NOSEGRIND', '5-0'];

const BOONS = [
  { name: 'BONE DENSITY',     desc: '+30 max HP, heal to full',        apply: () => { mods.maxhp += 30; player.maxhp = mods.maxhp; player.hp = player.maxhp; } },
  { name: "REAPER'S EDGE",    desc: '+25% attack damage',              apply: () => { mods.dmg += 0.25; } },
  { name: 'GHOST WHEELS',     desc: '+15% move speed',                 apply: () => { mods.spd += 0.15; } },
  { name: 'CROWD PLEASER',    desc: '+35% trick meter gain',           apply: () => { mods.meter += 0.35; } },
  { name: 'SPLIT THE DECK',   desc: '+2 Flip Shot projectiles',        apply: () => { mods.projN += 2; } },
  { name: 'CHEAP TRICKS',     desc: 'specials cost 30 meter (was 40)', apply: () => { mods.cost = 30; } },
  { name: 'VAMPIRIC VARNISH', desc: 'specials heal 4 HP per hit',      apply: () => { mods.lifesteal += 4; } },
  { name: 'SECOND WIND',      desc: 'cheat death once (revive 50%)',   apply: () => { mods.revives += 1; } },
];

const SHOP_ITEMS = [
  { name: 'MARROW MEAL',      desc: 'heal 40 HP',                icon: 'heal', price: 50,  apply: () => heal(40) },
  { name: 'STYX WAX',         desc: '+20% attack damage',        icon: 'boon', price: 90,  apply: () => { mods.dmg += 0.2; } },
  { name: 'EXTRA VERTEBRA',   desc: '+25 max HP',                icon: 'boon', price: 80,  apply: () => { mods.maxhp += 25; player.maxhp = mods.maxhp; player.hp += 25; } },
  { name: 'LUCKY TOOTH',      desc: '+25% trick meter gain',     icon: 'boon', price: 70,  apply: () => { mods.meter += 0.25; } },
  { name: 'SPARE DECK',       desc: '+2 Flip Shot projectiles',  icon: 'boon', price: 85,  apply: () => { mods.projN += 2; } },
  { name: 'BOTTLED APPLAUSE', desc: 'specials cost 10 less',     icon: 'boon', price: 110, apply: () => { mods.cost = Math.max(20, mods.cost - 10); } },
  { name: 'SECOND WIND',      desc: 'cheat death once',          icon: 'skull', price: 130, apply: () => { mods.revives += 1; } },
];

const GHOST_LINES = [
  ['I ollied the River Styx once.', "Charon's still mad about it."],
  ['The Ripper? Total poser.', "Can't even kickflip."],
  ['Grind the rails, little bone.', 'The dead love a show.'],
  ['I died doing what I loved.', 'Then I just... kept doing it.'],
  ['Bones for boards.', "That's the underworld economy."],
  ['Flips for bullets, grinds for slashes,', 'grabs for the big slam. Write it down.'],
];
const CHARON_LINES = [['Hrrmmm.'], ['(He gestures at his wares.)'], ['(He rattles his coin purse.)']];

// ------------------------------------------------------------
// Game state
// ------------------------------------------------------------
let state = 'title';   // title | play | dead | victory
let mods, player, stats;
let seqIdx = 1, pendingReward = 'boon', wave = 0, wavesInRoom = 0, rewardGiven = false;
let enemies = [], pbullets = [], ebullets = [], particles = [], floaters = [], pickups = [];
let rails = [], npcs = [], wares = [], trail = [];
let env = null, exitDoors = null, overlay = null;
let trans = { mode: null, t: 0, door: null };
let bones = 0, shake = 0, gtime = 0, deathTimer = 0;

function baseMods() {
  return { dmg: 1, spd: 1, meter: 1, projN: 5, cost: SPECIAL_COST, lifesteal: 0, revives: 0, maxhp: 100 };
}

function newPlayer() {
  return {
    x: W / 2, y: ARENA.y + ARENA.h - 60, vx: 0, vy: 0, z: 0, vz: 0,
    facing: -Math.PI / 2, lean: 0, riding: true,
    hp: mods.maxhp, maxhp: mods.maxhp, iframes: 0, hitFlash: 0,
    meters: { flip: 0, grind: 0, grab: 0 },
    grinding: null, flipAnim: 0, flipName: '', grabTime: 0, grabbing: false, trickPending: null,
    combo: 0, comboTimer: 0, bashCd: 0,
    swing: 0, swingNum: 0, swingAngle: 0, swingCd: 0,
    dash: 0, dashCd: 0, dashAng: 0,
    slam: 0, slamX: 0, slamY: 0, slamFromX: 0, slamFromY: 0,
    mountCd: 0, dead: false,
  };
}

function resetRun() {
  mods = baseMods();
  player = newPlayer();
  stats = { tricks: 0, kills: 0, damage: 0, bestCombo: 0, bones: 0 };
  bones = 0;
  startRoom(1, 'boon');
  state = 'play';
}

// ------------------------------------------------------------
// Rooms
// ------------------------------------------------------------
function makeRails() {
  const layouts = [
    [{ x1: 280, y1: 280, x2: 620, y2: 280 }, { x1: 680, y1: 470, x2: 1020, y2: 470 }],
    [{ x1: 240, y1: 250, x2: 560, y2: 400 }, { x1: 1060, y1: 250, x2: 740, y2: 400 }, { x1: 480, y1: 540, x2: 820, y2: 540 }],
    [{ x1: 350, y1: 370, x2: 940, y2: 370 }, { x1: 220, y1: 520, x2: 470, y2: 520 }],
    [{ x1: 280, y1: 250, x2: 640, y2: 440 }, { x1: 1010, y1: 250, x2: 640, y2: 440 }],
  ];
  return pick(layouts).map(seg => ({ ...seg, h: 26 }));
}

function startRoom(idx, reward) {
  seqIdx = idx;
  pendingReward = reward || 'boon';
  const type = ROOMS[idx - 1];
  wave = 0; rewardGiven = false;
  enemies = []; pbullets = []; ebullets = []; particles = []; floaters = []; pickups = [];
  npcs = []; wares = []; trail = [];
  exitDoors = null; overlay = null;
  shake = 0;

  rails = type === 'shop'
    ? [{ x1: ARENA.x + 70, y1: ARENA.y + ARENA.h - 90, x2: ARENA.x + 330, y2: ARENA.y + ARENA.h - 90, h: 26 }]
    : makeRails();
  env = buildRoom(type, rails);

  player.x = W / 2; player.y = ARENA.y + ARENA.h + 4;
  player.vx = 0; player.vy = -60; player.z = 0; player.vz = 0;
  player.grinding = null; player.trickPending = null; player.slam = 0; player.dash = 0;
  trans = { mode: 'in', t: 1, door: null };

  if (type === 'combat') {
    wavesInRoom = idx <= 2 ? 2 : 3;
    spawnWave();
  } else if (type === 'shop') {
    wavesInRoom = 0;
    setupShop();
    openExitDoors();
  } else if (type === 'boss') {
    wavesInRoom = 1;
    spawnBoss();
  }
}

function spawnPoint() {
  for (let i = 0; i < 40; i++) {
    const x = rand(ARENA.x + 70, ARENA.x + ARENA.w - 70);
    const y = rand(ARENA.y + 70, ARENA.y + ARENA.h - 70);
    if (dist(x, y, player.x, player.y) > 300) return { x, y };
  }
  return { x: ARENA.x + 90, y: ARENA.y + 90 };
}

const ENEMY_COST = { shade: 1.5, imp: 2, archer: 2.5, shrieker: 2.5, brute: 4, wraith: 4 };

function unlockedTypes() {
  const t = ['shade'];
  if (seqIdx >= 2) t.push('imp', 'archer');
  if (seqIdx >= 3) t.push('shrieker');
  if (seqIdx >= 4) t.push('brute');
  if (seqIdx >= 5) t.push('wraith');
  return t;
}

function spawnWave() {
  wave++;
  let budget = 4 + seqIdx * 2 + wave * 2;
  const types = unlockedTypes();
  let guard = 0;
  while (budget > 0 && enemies.length < 14 && guard++ < 60) {
    const type = pick(types);
    if (ENEMY_COST[type] > budget + 1) continue;
    const p = spawnPoint();
    enemies.push(makeEnemy(type, p.x, p.y));
    budget -= ENEMY_COST[type];
  }
  for (const e of enemies) if (e.spawnT === 0) e.spawnT = 0.6;
}

function makeEnemy(type, x, y) {
  const s = 1 + 0.15 * (seqIdx - 1);
  const base = { type, x, y, vx: 0, vy: 0, hitFlash: 0, touchCd: 0, spawnT: 0, stun: 0, dead: false, seed: rand(0, 100), aim: 0 };
  if (type === 'shade')    return { ...base, hp: 40 * s, maxhp: 40 * s, r: 16, spd: 120 + seqIdx * 8, dmg: 10, wob: rand(0, TAU) };
  if (type === 'imp')      return { ...base, hp: 26 * s, maxhp: 26 * s, r: 12, spd: 200, dmg: 8, orbitDir: pick([-1, 1]), diveT: rand(1.5, 3), lunge: 0 };
  if (type === 'archer')   return { ...base, hp: 34 * s, maxhp: 34 * s, r: 15, spd: 95, dmg: 8, shootT: rand(1.2, 2.2), strafe: pick([-1, 1]) };
  if (type === 'shrieker') return { ...base, hp: 30 * s, maxhp: 30 * s, r: 15, spd: 95, dmg: 24, arm: 0 };
  if (type === 'brute')    return { ...base, hp: 150 * s, maxhp: 150 * s, r: 26, spd: 62, dmg: 18, windup: 0, lunge: 0 };
  if (type === 'wraith')   return { ...base, hp: 55 * s, maxhp: 55 * s, r: 18, spd: 55, dmg: 9, phase: 'drift', phT: rand(1.5, 2.5), fade: 1, volley: 0, volT: 0 };
  return base;
}

function spawnBoss() {
  enemies.push({
    type: 'boss', name: 'THE GRIM RIPPER',
    x: W / 2, y: ARENA.y + 140, vx: 0, vy: 0,
    hp: 1150, maxhp: 1150, r: 42, spd: 88, dmg: 16,
    hitFlash: 0, touchCd: 0, spawnT: 1.2, stun: 0, dead: false, seed: 50, aim: 0,
    pattern: 0, patT: 2.2, dashT: 0, dashAng: 0, summoned: false,
  });
  floatText(W / 2, ARENA.y + 70, 'THE GRIM RIPPER', COL.grab, 2.5, 30);
}

function setupShop() {
  const items = [];
  const pool = SHOP_ITEMS.filter(i => !(i.name === 'SECOND WIND' && mods.revives > 0));
  let guard = 0;
  while (items.length < 3 && guard++ < 40) {
    const it = pick(pool);
    if (!items.includes(it)) items.push(it);
  }
  wares = items.map((def, i) => ({
    def, price: def.price, sold: false,
    x: W / 2 + (i - 1) * 190, y: ARENA.y + 200,
  }));
  npcs = [
    { kind: 'charon', x: W / 2, y: ARENA.y + 118, bubble: null, bubbleT: 0 },
    { kind: 'ghost', x: ARENA.x + 150, y: ARENA.y + ARENA.h - 140, bubble: null, bubbleT: 0, lineIdx: randi(0, GHOST_LINES.length - 1) },
  ];
}

// ------------------------------------------------------------
// Rewards, boon picking, exit doors
// ------------------------------------------------------------
function grantReward() {
  rewardGiven = true;
  if (pendingReward === 'bones') {
    dropBones(W / 2, ARENA.y + ARENA.h / 2, 22);
    floatText(W / 2, H / 2 - 40, 'BONE HOARD!', COL.gold, 1.6, 24);
    openExitDoors();
  } else if (pendingReward === 'heal') {
    pickups.push({ type: 'heart', x: W / 2, y: ARENA.y + ARENA.h / 2, vx: 0, vy: 0, phase: rand(0, TAU) });
    openExitDoors();
  } else {
    openBoonOverlay();
  }
}

function openBoonOverlay() {
  const cards = [];
  const pool = BOONS.filter(b => !(b.name === 'CHEAP TRICKS' && mods.cost < SPECIAL_COST) && !(b.name === 'SECOND WIND' && mods.revives > 0));
  let guard = 0;
  while (cards.length < 3 && guard++ < 60) {
    const b = pick(pool);
    if (!cards.find(c => c.boon === b)) cards.push({ boon: b });
  }
  const cw = 250, chh = 190, gap = 34;
  const total = cw * cards.length + gap * (cards.length - 1);
  cards.forEach((c, i) => {
    c.x = W / 2 - total / 2 + i * (cw + gap);
    c.y = H / 2 - chh / 2;
    c.w = cw; c.h = chh;
  });
  overlay = { type: 'boon', cards };
  sfx.boon();
}

function pickBoonCard(c) {
  c.boon.apply();
  overlay = null;
  floatText(player.x, player.y - 50, c.boon.name, COL.flip, 1.6, 18);
  sfx.buy();
  openExitDoors();
}

function rollDoorReward() {
  const r = Math.random();
  return r < 0.5 ? 'boon' : r < 0.8 ? 'bones' : 'heal';
}

function openExitDoors() {
  const nextType = ROOMS[seqIdx]; // 0-based lookup of the NEXT room
  if (!nextType) {
    exitDoors = [{ x: DOOR_SLOTS[1], kind: 'escape' }];
  } else if (nextType === 'combat') {
    const r1 = rollDoorReward();
    let r2 = rollDoorReward();
    if (r2 === r1) r2 = r1 === 'boon' ? 'bones' : 'boon';
    exitDoors = [
      { x: DOOR_SLOTS[0], kind: 'combat', reward: r1 },
      { x: DOOR_SLOTS[2], kind: 'combat', reward: r2 },
    ];
  } else {
    exitDoors = [{ x: DOOR_SLOTS[1], kind: nextType }];
  }
  sfx.portal();
}

function dropBones(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(60, 220);
    pickups.push({ type: 'bone', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, phase: rand(0, TAU) });
  }
}

// ------------------------------------------------------------
// FX
// ------------------------------------------------------------
function floatText(x, y, txt, color, life = 0.9, size = 15) {
  floaters.push({ x, y, txt, color, t: life, maxT: life, size });
}
function burst(x, y, color, n = 10, spd = 160) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(spd * 0.3, spd);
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
  floatText(x, y - 44, name + '  +' + Math.round(gained), col, 1.0, 16);
  sfx.trick();
  burst(x, y, col, 8, 120);
}

// ------------------------------------------------------------
// Player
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

  // interactions (shops / NPCs)
  updateInteract();

  // stay in arena
  if (!p.grinding) {
    const m = 18;
    if (p.x < ARENA.x + m) { p.x = ARENA.x + m; p.vx = Math.abs(p.vx) * 0.4; }
    if (p.x > ARENA.x + ARENA.w - m) { p.x = ARENA.x + ARENA.w - m; p.vx = -Math.abs(p.vx) * 0.4; }
    if (p.y < ARENA.y + m) { p.y = ARENA.y + m; p.vy = Math.abs(p.vy) * 0.4; }
    if (p.y > ARENA.y + ARENA.h - m) { p.y = ARENA.y + ARENA.h - m; p.vy = -Math.abs(p.vy) * 0.4; }
  }

  // walk into an open exit door
  if (exitDoors && p.y < ARENA.y + 42 && p.z < 30) {
    for (const d of exitDoors) {
      if (Math.abs(p.x - d.x) < 42) {
        trans = { mode: 'out', t: 0, door: d };
        p.grinding = null; p.trickPending = null; p.grabbing = false; p.grabTime = 0;
        sfx.portal();
        return;
      }
    }
  }
}

function updateRiding(dt, ix, iy) {
  const p = player;

  if (p.grinding) { updateGrind(dt); return; }

  const accel = 900 * mods.spd;
  const maxSpd = 430 * mods.spd;
  p.vx += ix * accel * dt;
  p.vy += iy * accel * dt;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > maxSpd) { p.vx *= maxSpd / sp; p.vy *= maxSpd / sp; }
  const fr = (ix === 0 && iy === 0) ? 0.985 : 0.998;
  p.vx *= Math.pow(fr, dt * 60);
  p.vy *= Math.pow(fr, dt * 60);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (sp > 20) p.facing = Math.atan2(p.vy, p.vx);

  // carve lean for the art
  const cross = Math.cos(p.facing) * iy - Math.sin(p.facing) * ix;
  p.lean = lerp(p.lean, cross * 0.28, dt * 6);

  if (sp > 240 && p.z === 0) {
    trail.push({ x: p.x, y: p.y, life: 0.35 });
    if (Math.random() < 0.25) sparks(p.x, p.y + 10, '#5a4470');
  }

  if (p.z > 0 || p.vz !== 0) {
    p.vz -= 1500 * dt;
    p.z += p.vz * dt;
    if (p.z <= 0) landFromAir();
  }

  if (jp('Space') && p.z === 0) {
    p.vz = 520; p.z = 0.01;
    sfx.jump();
  }

  if ((jp('KeyJ') || mjp()) && p.z > 0 && p.flipAnim <= 0) {
    p.flipAnim = 0.38;
    p.flipName = pick(FLIP_NAMES);
    p.trickPending = 'flip';
  }
  if (p.flipAnim > 0) p.flipAnim -= dt;

  p.grabbing = (keys.KeyK || mouse.rdown) && p.z > 0;
  if (p.grabbing) p.grabTime += dt;

  // catch a grind
  if (p.z > 0 && p.vz < 0 && p.z < 40) {
    for (const r of rails) {
      const { d, t } = ptSegDist(p.x, p.y, r.x1, r.y1, r.x2, r.y2);
      if (d < 16 && t > 0.02 && t < 0.98) { startGrind(r, t); break; }
    }
  }
}

function landFromAir() {
  const p = player;
  p.z = 0; p.vz = 0;
  sfx.land();
  if (p.trickPending === 'flip' && p.flipAnim <= 0) {
    landTrick('flip', p.flipName, 16, p.x, p.y);
  } else if (p.trickPending === 'flip') {
    floatText(p.x, p.y - 30, 'SKETCHY!', '#8f8676', 0.8, 13);
  }
  p.trickPending = null;
  if (p.grabTime > 0.15) {
    landTrick('grab', pick(GRAB_NAMES), clamp(p.grabTime * 30, 6, 30), p.x, p.y);
  }
  p.grabTime = 0;
  p.grabbing = false;
  burst(p.x, p.y + 8, '#5a4470', 6, 90);
}

function startGrind(rail, t) {
  const p = player;
  const rx = rail.x2 - rail.x1, ry = rail.y2 - rail.y1;
  const dir = (p.vx * rx + p.vy * ry) >= 0 ? 1 : -1;
  p.grinding = { rail, t, dir, name: pick(GRIND_NAMES), time: 0, len: Math.hypot(rx, ry) };
  p.z = rail.h; p.vz = 0;
  p.trickPending = null; p.flipAnim = 0;
  if (p.grabTime > 0.15) landTrick('grab', pick(GRAB_NAMES), clamp(p.grabTime * 30, 6, 30), p.x, p.y);
  p.grabTime = 0;
  floatText(p.x, p.y - 46, p.grinding.name + '!', COL.grind, 0.8, 15);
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

  if (Math.floor(g.time * 5) !== Math.floor((g.time - dt) * 5)) {
    addMeter('grind', 4.5);
    sfx.grind();
  }
  sparks(p.x, p.y + 6, COL.grind);

  const endTrick = () => landTrick('grind', g.name, clamp(g.time * 12, 5, 30), p.x, p.y);

  if (jp('Space')) {
    endTrick();
    p.grinding = null;
    p.vz = 480;
    sfx.jump();
    return;
  }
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
  p.lean = lerp(p.lean, 0, dt * 8);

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
      if (dist(p.x, p.y, e.x, e.y) < range + e.r) {
        const a = angTo(p.x, p.y, e.x, e.y);
        const da = Math.abs(((a - p.facing) + Math.PI * 3) % TAU - Math.PI);
        if (da < 1.15) { hurtEnemy(e, dmg, a, heavy ? 260 : 140); any = true; }
      }
    }
    if (any) { sfx.hit(); shake = Math.max(shake, heavy ? 5 : 2.5); }
    p.x += Math.cos(p.facing) * (heavy ? 26 : 14);
    p.y += Math.sin(p.facing) * (heavy ? 26 : 14);
  }

  if (jp('Digit1') || jp('KeyU')) tryFlipShot();
  if (jp('Digit2') || jp('KeyI')) tryRailSlash();
  if (jp('Digit3') || jp('KeyO')) tryGraveSlam();
}

function noMeter(kind) {
  floatText(player.x, player.y - 46, 'NEED ' + kind.toUpperCase() + ' METER — do tricks!', '#8f8676', 1.0, 13);
}

function tryFlipShot() {
  const p = player;
  if (p.meters.flip < mods.cost) { noMeter('flip'); return; }
  p.meters.flip -= mods.cost;
  const n = mods.projN;
  const aim = angTo(p.x, p.y, mouse.x, mouse.y);
  for (let i = 0; i < n; i++) {
    const a = aim + (n > 1 ? (i / (n - 1) - 0.5) * 0.5 : 0);
    pbullets.push({
      x: p.x + Math.cos(a) * 20, y: p.y + Math.sin(a) * 20,
      vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
      dmg: 16 * mods.dmg, r: 9, spin: rand(0, 6), life: 1.1, hitSet: new Set(),
    });
  }
  sfx.shoot();
  shake = Math.max(shake, 3);
  floatText(p.x, p.y - 46, 'FLIP SHOT!', COL.flip, 0.8, 16);
  burst(p.x, p.y, COL.flip, 10, 150);
}

function tryRailSlash() {
  const p = player;
  if (p.meters.grind < mods.cost) { noMeter('grind'); return; }
  p.meters.grind -= mods.cost;
  const aim = angTo(p.x, p.y, mouse.x, mouse.y);
  const x2 = clamp(p.x + Math.cos(aim) * 270, ARENA.x + 20, ARENA.x + ARENA.w - 20);
  const y2 = clamp(p.y + Math.sin(aim) * 270, ARENA.y + 20, ARENA.y + ARENA.h - 20);
  let hits = 0;
  for (const e of enemies) {
    if (e.dead || e.spawnT > 0) continue;
    if (ptSegDist(e.x, e.y, p.x, p.y, x2, y2).d < 46 + e.r) {
      hurtEnemy(e, 34 * mods.dmg, aim, 200);
      hits++;
      if (mods.lifesteal) heal(mods.lifesteal);
    }
  }
  particles.push({ slash: true, x1: p.x, y1: p.y, x2, y2, t: 0.22, color: COL.grind });
  p.x = x2; p.y = y2;
  p.iframes = Math.max(p.iframes, 0.35);
  sfx.slash();
  shake = Math.max(shake, hits ? 6 : 3);
  floatText(p.x, p.y - 46, 'RAIL SLASH!', COL.grind, 0.8, 16);
}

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
  floatText(p.x, p.y - 46, 'GRAVE SLAM!', COL.grab, 0.8, 16);
}

function doSlamImpact() {
  const p = player;
  p.z = 0;
  const R = 135;
  for (const e of enemies) {
    if (e.dead || e.spawnT > 0) continue;
    if (dist(p.x, p.y, e.x, e.y) < R + e.r) {
      hurtEnemy(e, 48 * mods.dmg, angTo(p.x, p.y, e.x, e.y), 340);
      e.stun = Math.max(e.stun, 0.8);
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
// Interaction: shops & NPCs
// ------------------------------------------------------------
function interactTarget() {
  const p = player;
  let best = null, bd = 80;
  for (const w of wares) {
    if (w.sold) continue;
    const d = dist(p.x, p.y, w.x, w.y);
    if (d < bd) { bd = d; best = { ware: w }; }
  }
  for (const n of npcs) {
    const d = dist(p.x, p.y, n.x, n.y);
    if (d < bd) { bd = d; best = { npc: n }; }
  }
  return best;
}

function updateInteract() {
  const t = interactTarget();
  if (!t) return;
  const clicked = mjp() && (t.ware ? dist(mouse.x, mouse.y, t.ware.x, t.ware.y - 30) < 55
                                   : dist(mouse.x, mouse.y, t.npc.x, t.npc.y - 20) < 55);
  if (!jp('KeyF') && !clicked) return;
  if (clicked) mouse.pdown = true; // consume the click
  if (t.ware) {
    const w = t.ware;
    if (bones >= w.price) {
      bones -= w.price;
      w.sold = true;
      w.def.apply();
      sfx.buy();
      floatText(w.x, w.y - 60, w.def.name + '!', COL.gold, 1.4, 16);
      burst(w.x, w.y - 30, COL.gold, 12, 160);
      const charon = npcs.find(n => n.kind === 'charon');
      if (charon) { charon.bubble = pick(CHARON_LINES); charon.bubbleT = 2.5; }
    } else {
      floatText(w.x, w.y - 60, 'need ' + w.price + ' bones', '#8f8676', 1.1, 13);
      sfx.talk();
    }
  } else if (t.npc) {
    const n = t.npc;
    if (n.kind === 'ghost') {
      n.bubble = GHOST_LINES[n.lineIdx % GHOST_LINES.length];
      n.lineIdx++;
    } else {
      n.bubble = pick(CHARON_LINES);
    }
    n.bubbleT = 3.5;
    sfx.talk();
  }
}

// ------------------------------------------------------------
// Damage
// ------------------------------------------------------------
function hurtEnemy(e, dmg, ang, kb) {
  if (e.dead) return;
  e.hp -= dmg;
  e.hitFlash = 0.12;
  e.vx += Math.cos(ang) * kb;
  e.vy += Math.sin(ang) * kb;
  stats.damage += dmg;
  floatText(e.x + rand(-8, 8), e.y - e.r - 10, String(Math.round(dmg)), '#fff', 0.6, 14);
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  stats.kills++;
  burst(e.x, e.y, e.type === 'boss' ? COL.grab : '#9b7fd4', e.type === 'boss' ? 60 : 14, e.type === 'boss' ? 380 : 180);
  sfx.die();
  dropBones(e.x, e.y, e.type === 'boss' ? 40 : randi(2, 4 + Math.floor(seqIdx / 3)));
}

function hurtPlayer(dmg, ang) {
  const p = player;
  if (p.iframes > 0 || p.dead || trans.mode) return;
  if (p.riding && (p.trickPending || p.grabbing || p.grinding)) {
    floatText(p.x, p.y - 42, 'BAILED!', '#ff6a6a', 0.9, 15);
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
      floatText(p.x, p.y - 52, 'SECOND WIND!', COL.flip, 1.8, 22);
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
    e.aim = aToP;

    if (e.type === 'shade') {
      e.wob += dt * 4;
      const a = aToP + Math.sin(e.wob) * 0.4;
      e.vx = lerp(e.vx, Math.cos(a) * e.spd, dt * 5);
      e.vy = lerp(e.vy, Math.sin(a) * e.spd, dt * 5);
    } else if (e.type === 'imp') {
      if (e.lunge > 0) {
        e.lunge -= dt;
      } else {
        e.diveT -= dt;
        if (e.diveT <= 0 && dToP < 320) {
          e.diveT = rand(2, 3.2);
          e.lunge = 0.35;
          e.vx = Math.cos(aToP) * 430;
          e.vy = Math.sin(aToP) * 430;
        } else {
          const oa = aToP + Math.PI / 2 * e.orbitDir;
          const want = dToP > 160 ? aToP : oa;
          e.vx = lerp(e.vx, Math.cos(want) * e.spd, dt * 4);
          e.vy = lerp(e.vy, Math.sin(want) * e.spd, dt * 4);
        }
      }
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
        e.shootT = rand(1.7, 2.5);
        ebullets.push({ x: e.x, y: e.y, vx: Math.cos(aToP) * 330, vy: Math.sin(aToP) * 330, dmg: e.dmg, r: 6, kind: 'arrow', ang: aToP });
        sfx.shoot();
      }
    } else if (e.type === 'shrieker') {
      if (e.arm > 0) {
        e.arm -= dt;
        e.vx *= 0.85; e.vy *= 0.85;
        if (e.arm <= 0) {
          // detonate
          particles.push({ ring: true, x: e.x, y: e.y, t: 0.4, maxR: 120, color: '#ff7847' });
          burst(e.x, e.y, '#ff7847', 26, 300);
          shake = Math.max(shake, 8);
          sfx.boom();
          if (dist(e.x, e.y, p.x, p.y) < 120 + 14) hurtPlayer(e.dmg, angTo(e.x, e.y, p.x, p.y));
          killEnemy(e);
          continue;
        }
      } else {
        e.vx = lerp(e.vx, Math.cos(aToP) * e.spd, dt * 4);
        e.vy = lerp(e.vy, Math.sin(aToP) * e.spd, dt * 4);
        if (dToP < 95) { e.arm = 0.9; sfx.tp(); }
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
    } else if (e.type === 'wraith') {
      e.phT -= dt;
      if (e.phase === 'drift') {
        e.vx = lerp(e.vx, Math.cos(aToP) * e.spd, dt * 2);
        e.vy = lerp(e.vy, Math.sin(aToP) * e.spd, dt * 2);
        if (e.phT <= 0) { e.phase = 'fadeout'; e.phT = 0.35; sfx.tp(); }
      } else if (e.phase === 'fadeout') {
        e.fade = clamp(e.phT / 0.35, 0, 1);
        if (e.phT <= 0) {
          const a = rand(0, TAU);
          e.x = clamp(p.x + Math.cos(a) * 280, ARENA.x + 40, ARENA.x + ARENA.w - 40);
          e.y = clamp(p.y + Math.sin(a) * 280, ARENA.y + 40, ARENA.y + ARENA.h - 40);
          e.phase = 'fadein'; e.phT = 0.3;
        }
      } else if (e.phase === 'fadein') {
        e.fade = clamp(1 - e.phT / 0.3, 0, 1);
        e.vx = e.vy = 0;
        if (e.phT <= 0) { e.phase = 'volley'; e.volley = 3; e.volT = 0.3; }
      } else if (e.phase === 'volley') {
        e.fade = 1;
        e.volT -= dt;
        if (e.volT <= 0 && e.volley > 0) {
          e.volley--;
          e.volT = 0.22;
          ebullets.push({ x: e.x + Math.cos(aToP) * 20, y: e.y - 20, vx: Math.cos(aToP) * 360, vy: Math.sin(aToP) * 360, dmg: e.dmg, r: 6, kind: 'orb' });
          sfx.shoot();
        }
        if (e.volley <= 0) { e.phase = 'drift'; e.phT = rand(2, 3); }
      }
    } else if (e.type === 'boss') {
      updateBoss(e, dt, dToP, aToP);
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.vx *= Math.pow(0.9, dt * 60);
    e.vy *= Math.pow(0.9, dt * 60);
    e.x = clamp(e.x, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
    e.y = clamp(e.y, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);

    // contact
    if (e.touchCd <= 0 && dist(e.x, e.y, p.x, p.y) < e.r + 15 && p.z < 24 && !p.dead) {
      const spd = Math.hypot(p.vx, p.vy);
      if (p.riding && spd > 330 && p.bashCd <= 0 && e.type !== 'boss') {
        hurtEnemy(e, 8 * mods.dmg, angTo(p.x, p.y, e.x, e.y), 320);
        p.vx *= 0.55; p.vy *= 0.55;
        p.bashCd = 0.3;
        sfx.hit();
        shake = Math.max(shake, 3);
      } else if (e.type !== 'shrieker' || e.arm <= 0) {
        hurtPlayer(e.type === 'shrieker' ? 8 : e.dmg, angTo(e.x, e.y, p.x, p.y));
        e.touchCd = 0.7;
      }
    }
  }
  enemies = enemies.filter(e => !e.dead);

  // progression
  const type = ROOMS[seqIdx - 1];
  if ((type === 'combat' || type === 'boss') && !rewardGiven && enemies.length === 0 && !player.dead && !trans.mode) {
    if (type === 'combat' && wave < wavesInRoom) {
      spawnWave();
      floatText(W / 2, H / 2 - 70, 'WAVE ' + wave, COL.text, 1.2, 22);
    } else if (type === 'combat') {
      floatText(W / 2, H / 2 - 70, 'CHAMBER CLEARED', COL.flip, 1.8, 26);
      grantReward();
    } else {
      // boss down
      rewardGiven = true;
      floatText(W / 2, H / 2 - 70, 'THE RIPPER IS RIPPED', COL.grab, 2.4, 28);
      dropBones(W / 2, ARENA.y + 200, 30);
      openExitDoors();
    }
  }
}

function updateBoss(e, dt, dToP, aToP) {
  if (!e.summoned && e.hp < e.maxhp * 0.55) {
    e.summoned = true;
    for (let i = 0; i < 3; i++) {
      const p = spawnPoint();
      const s = makeEnemy('shade', p.x, p.y);
      s.spawnT = 0.7;
      enemies.push(s);
    }
    floatText(e.x, e.y - e.r - 30, 'ARISE!', COL.grab, 1.2, 20);
  }
  e.patT -= dt;
  if (e.dashT > 0) {
    e.dashT -= dt;
    e.vx = Math.cos(e.dashAng) * 520;
    e.vy = Math.sin(e.dashAng) * 520;
    return;
  }
  e.vx = lerp(e.vx, Math.cos(aToP) * e.spd, dt * 2);
  e.vy = lerp(e.vy, Math.sin(aToP) * e.spd, dt * 2);

  if (e.patT <= 0) {
    e.pattern = (e.pattern + 1) % 3;
    if (e.pattern === 0) {
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rand(0, 0.3);
        ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, dmg: 12, r: 7, kind: 'orb' });
      }
      sfx.shoot();
      e.patT = 2.2;
    } else if (e.pattern === 1) {
      for (let v = 0; v < 3; v++) {
        setTimeout(() => {
          if (e.dead || state !== 'play') return;
          const a = angTo(e.x, e.y, player.x, player.y);
          for (const off of [-0.18, 0, 0.18]) {
            ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a + off) * 380, vy: Math.sin(a + off) * 380, dmg: 10, r: 6, kind: 'orb' });
          }
          sfx.shoot();
        }, v * 260);
      }
      e.patT = 2.4;
    } else {
      e.dashAng = aToP;
      e.dashT = 0.45;
      e.patT = 2.0;
      floatText(e.x, e.y - e.r - 24, '!', COL.hp, 0.5, 24);
    }
  }
}

// ------------------------------------------------------------
// Projectiles, pickups, particles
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
        b.life -= 0.4;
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
      b.gone = true;
    }
  }
  ebullets = ebullets.filter(b => !b.gone && b.x > ARENA.x - 40 && b.x < ARENA.x + ARENA.w + 40 && b.y > ARENA.y - 40 && b.y < ARENA.y + ARENA.h + 40);

  // pickups drift, then vacuum to the player
  for (const pu of pickups) {
    const d = dist(pu.x, pu.y, player.x, player.y);
    if (pu.type === 'bone' && d < 110) {
      const a = angTo(pu.x, pu.y, player.x, player.y);
      pu.vx += Math.cos(a) * 1400 * dt;
      pu.vy += Math.sin(a) * 1400 * dt;
    }
    pu.x += pu.vx * dt;
    pu.y += pu.vy * dt;
    pu.vx *= Math.pow(0.86, dt * 60);
    pu.vy *= Math.pow(0.86, dt * 60);
    pu.x = clamp(pu.x, ARENA.x + 10, ARENA.x + ARENA.w - 10);
    pu.y = clamp(pu.y, ARENA.y + 10, ARENA.y + ARENA.h - 10);
    if (d < 24 && !player.dead) {
      pu.got = true;
      if (pu.type === 'bone') {
        bones++;
        stats.bones++;
        sfx.bone();
      } else if (pu.type === 'heart') {
        heal(35);
        floatText(player.x, player.y - 46, '+35 HP', COL.hp, 1.2, 17);
        sfx.heal();
      }
    }
  }
  pickups = pickups.filter(pu => !pu.got);

  for (const pa of particles) {
    pa.t -= dt;
    if (!pa.slash && !pa.ring) {
      pa.x += pa.vx * dt;
      pa.y += pa.vy * dt;
      pa.vy += 300 * dt;
    }
  }
  particles = particles.filter(pa => pa.t > 0);

  for (const f of floaters) { f.t -= dt; f.y -= 26 * dt; }
  floaters = floaters.filter(f => f.t > 0);

  for (const t of trail) t.life -= dt;
  trail = trail.filter(t => t.life > 0);
  if (trail.length > 30) trail.splice(0, trail.length - 30);

  for (const n of npcs) {
    if (n.bubbleT > 0) { n.bubbleT -= dt; if (n.bubbleT <= 0) n.bubble = null; }
  }
}

// ------------------------------------------------------------
// Drawing: scene composition
// ------------------------------------------------------------
function drawExitDoorsArt(gt) {
  if (!exitDoors) return;
  for (const d of exitDoors) {
    const y0 = ARENA.y - 26;
    const pulse = Math.sin(gt * 3) * 0.15;
    glow(d.x, y0, 52, RGB.portal, 0.35 + pulse);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = 'rgba(190,140,255,' + (0.6 - i * 0.15) + ')';
      ctx.lineWidth = 2.5;
      const a0 = gt * (1.2 + i * 0.5) * (i % 2 ? -1 : 1);
      ctx.beginPath();
      ctx.arc(d.x, y0, 10 + i * 9, a0, a0 + 4);
      ctx.stroke();
    }
    // floating reward icon above the arch, label tucked below it
    const bob = Math.sin(gt * 2.5 + d.x) * 3;
    const iy = ARENA.y - WALL_H - 12 + bob;
    const iconKind = d.kind === 'combat' ? d.reward : d.kind;
    drawIcon(iconKind, d.x, iy, 12, d.x);
    ctx.font = FONT(13);
    ctx.textAlign = 'center';
    ctx.fillStyle = d.kind === 'escape' ? COL.gold : COL.text;
    const label = d.kind === 'combat' ? ({ boon: 'BOON', bones: 'BONES', heal: 'LIFE' })[d.reward]
                : d.kind === 'shop' ? 'SHOP' : d.kind === 'boss' ? 'BOSS' : 'ESCAPE';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6,3,12,0.8)';
    ctx.strokeText(label, d.x, iy + 30);
    ctx.fillText(label, d.x, iy + 30);
  }
}

function drawWareArt(w, gt) {
  // pedestal
  shadowBlob(w.x, w.y + 6, 22, 6);
  skRect(w.x - 20, w.y - 14, 40, 20, { fill: '#2c1e46', color: COL.ink, w: 2, seed: w.x });
  skLine(w.x - 24, w.y + 6, w.x + 24, w.y + 6, 2.5, COL.ink, w.x + 1);
  if (w.sold) {
    ctx.font = FONT(12);
    ctx.textAlign = 'center';
    ctx.fillStyle = COL.inkDim;
    ctx.fillText('SOLD', w.x, w.y - 22);
    return;
  }
  const bob = Math.sin(gt * 3 + w.x) * 3;
  glow(w.x, w.y - 34 + bob, 24, RGB.gold, 0.2);
  drawIcon(w.def.icon, w.x, w.y - 34 + bob, 12, w.x + 2);
  // name & price tag
  ctx.font = FONT(12);
  ctx.textAlign = 'center';
  ctx.fillStyle = COL.text;
  ctx.fillText(w.def.name, w.x, w.y - 58 + bob);
  ctx.fillStyle = 'rgba(10,5,18,0.7)';
  ctx.beginPath(); ctx.roundRect(w.x - 32, w.y + 10, 64, 18, 5); ctx.fill();
  drawIcon('bones', w.x - 18, w.y + 19, 5, w.x + 3);
  ctx.font = FONT(12);
  ctx.fillStyle = bones >= w.price ? COL.gold : '#8f6a6a';
  ctx.fillText(String(w.price), w.x + 8, w.y + 24);
}

function drawProjectilesAndFx(gt) {
  for (const b of pbullets) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.spin);
    glow(0, 0, 14, RGB.flip, 0.3);
    skEllipse(0, 0, 10, 3.5, { fill: COL.flip, color: COL.ink, w: 1.5, seed: b.spin * 3 });
    ctx.restore();
  }
  for (const b of ebullets) {
    if (b.kind === 'arrow') {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.ang);
      skLine(-8, 0, 8, 0, 2.2, COL.gold, b.x);
      skPath([[8, 0], [3, -3], [3, 3]], { close: true, fill: COL.gold, color: null });
      ctx.restore();
    } else {
      glow(b.x, b.y, b.r + 8, '196,107,255', 0.4);
      skCircle(b.x, b.y, b.r, { fill: '#c46bff', color: 'rgba(240,220,255,0.9)', w: 1.5, seed: b.x + b.y });
    }
  }
  for (const pa of particles) {
    if (pa.slash) {
      const a = pa.t / 0.22;
      ctx.strokeStyle = 'rgba(82,232,255,' + a + ')';
      ctx.lineWidth = 14 * a + 2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pa.x1, pa.y1); ctx.lineTo(pa.x2, pa.y2); ctx.stroke();
      ctx.lineCap = 'butt';
    } else if (pa.ring) {
      const a = pa.t / 0.35;
      ctx.strokeStyle = pa.color === '#ff7847' ? 'rgba(255,120,71,' + a + ')' : 'rgba(255,92,225,' + a + ')';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.maxR * (1 - Math.max(0, a)), 0, TAU); ctx.stroke();
    } else {
      ctx.globalAlpha = clamp(pa.t * 2.5, 0, 1);
      ctx.fillStyle = pa.color;
      ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.t / (f.maxT * 0.5), 0, 1);
    ctx.font = FONT(f.size);
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6,3,12,0.8)';
    ctx.strokeText(f.txt, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.txt, f.x, f.y);
    ctx.globalAlpha = 1;
  }
}

function drawScene(dt) {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));

  drawEnvBase(env, gtime);
  drawExitDoorsArt(gtime);

  for (const pu of pickups) drawPickupArt(pu, gtime);

  // y-sorted entities
  const ents = [];
  for (const e of enemies) ents.push({ y: e.y, f: () => drawEnemyArt(e, gtime) });
  for (const n of npcs) ents.push({ y: n.y, f: () => drawNpcArt(n, gtime) });
  for (const w of wares) ents.push({ y: w.y, f: () => drawWareArt(w, gtime) });
  if (!player.dead) ents.push({ y: player.y, f: () => drawPlayerArt(player, gtime, trail) });
  ents.sort((a, b) => a.y - b.y);
  for (const en of ents) en.f();

  drawProjectilesAndFx(gtime);

  // speech bubbles + interact prompt on top
  for (const n of npcs) if (n.bubble) drawSpeechBubble(n.x, n.y - 40, n.bubble);
  const t = !trans.mode && !overlay ? interactTarget() : null;
  if (t) {
    const tx = t.ware ? t.ware.x : t.npc.x;
    const ty = t.ware ? t.ware.y - 78 : t.npc.y - 62;
    const label = t.ware ? '[F] buy' : '[F] talk';
    ctx.font = FONT(13);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,5,18,0.8)';
    ctx.beginPath(); ctx.roundRect(tx - 32, ty - 14, 64, 20, 6); ctx.fill();
    ctx.fillStyle = COL.grind;
    ctx.fillText(label, tx, ty + 1);
  }

  drawEnvOverlay(env, gtime, dt);
  ctx.restore();
  drawVignette();
}

// ------------------------------------------------------------
// HUD
// ------------------------------------------------------------
function drawMeterBar(x, y, w, label, key, val, color, ready) {
  ctx.fillStyle = 'rgba(8,4,16,0.75)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 20, 5); ctx.fill();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * (val / 100), 16, 4); ctx.fill();
  ctx.globalAlpha = 1;
  const tickX = x + 2 + (w - 4) * (mods.cost / 100);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(tickX, y + 1); ctx.lineTo(tickX, y + 19); ctx.stroke();
  skRect(x, y, w, 20, { color: ready ? color : 'rgba(239,232,213,0.5)', w: ready ? 2.5 : 1.5, seed: x });
  if (ready) {
    ctx.globalAlpha = 0.5 + Math.sin(gtime * 6) * 0.3;
    skRect(x - 3, y - 3, w + 6, 26, { color, w: 1.5, seed: x + 1 });
    ctx.globalAlpha = 1;
  }
  ctx.font = FONT(12);
  ctx.textAlign = 'left';
  ctx.fillStyle = COL.text;
  ctx.fillText('[' + key + '] ' + label, x + 8, y + 15);
}

function drawHUD() {
  const p = player;
  // HP
  ctx.fillStyle = 'rgba(8,4,16,0.75)';
  ctx.beginPath(); ctx.roundRect(20, 14, 262, 26, 6); ctx.fill();
  ctx.fillStyle = COL.hpDark;
  ctx.beginPath(); ctx.roundRect(23, 17, 256, 20, 5); ctx.fill();
  ctx.fillStyle = COL.hp;
  ctx.beginPath(); ctx.roundRect(23, 17, 256 * clamp(p.hp / p.maxhp, 0, 1), 20, 5); ctx.fill();
  skRect(20, 14, 262, 26, { color: COL.ink, w: 2, seed: 101 });
  ctx.font = FONT(13);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.fillText(Math.max(0, Math.ceil(p.hp)) + ' / ' + p.maxhp, 32, 32);
  if (mods.revives > 0) {
    ctx.fillStyle = COL.flip;
    ctx.fillText('revive x' + mods.revives, 292, 32);
  }
  // bones
  drawIcon('bones', 34, 58, 7, 103);
  ctx.font = FONT(15);
  ctx.fillStyle = COL.gold;
  ctx.fillText(String(bones), 50, 63);

  // chamber
  ctx.font = FONT(15);
  ctx.textAlign = 'right';
  ctx.fillStyle = COL.text;
  const type = ROOMS[seqIdx - 1];
  ctx.fillText(type === 'boss' ? 'FINAL CHAMBER' : 'CHAMBER ' + seqIdx + ' / ' + ROOMS.length, W - 24, 32);
  if (type === 'shop') { ctx.fillStyle = COL.gold; ctx.fillText("CHARON'S HALF-PIPE", W - 24, 54); }

  // mode line
  ctx.textAlign = 'center';
  ctx.font = FONT(12);
  ctx.fillStyle = p.riding ? COL.grind : COL.flip;
  ctx.fillText(p.riding ? 'RIDING — tricks charge meters   [E: hop off]' : 'ON FOOT — the board is a weapon   [E: hop on]', W / 2, 30);

  if (p.combo > 1) {
    ctx.font = FONT(19);
    ctx.fillStyle = COL.flip;
    ctx.fillText('STYLE x' + comboMult().toFixed(2) + '  (' + p.combo + ')', W / 2, 58);
  }

  // meters
  const mw = 244, gap = 24, totalW = mw * 3 + gap * 2;
  const mx = (W - totalW) / 2, my = H - 42;
  drawMeterBar(mx, my, mw, 'FLIP SHOT', '1', p.meters.flip, COL.flip, p.meters.flip >= mods.cost);
  drawMeterBar(mx + mw + gap, my, mw, 'RAIL SLASH', '2', p.meters.grind, COL.grind, p.meters.grind >= mods.cost);
  drawMeterBar(mx + (mw + gap) * 2, my, mw, 'GRAVE SLAM', '3', p.meters.grab, COL.grab, p.meters.grab >= mods.cost);

  // boss bar
  const boss = enemies.find(e => e.type === 'boss');
  if (boss && !boss.dead) {
    const bw = 560;
    ctx.fillStyle = 'rgba(8,4,16,0.75)';
    ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2, 66, bw, 22, 6); ctx.fill();
    ctx.fillStyle = '#3d1030';
    ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2 + 3, 69, bw - 6, 16, 5); ctx.fill();
    ctx.fillStyle = COL.grab;
    ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2 + 3, 69, (bw - 6) * clamp(boss.hp / boss.maxhp, 0, 1), 16, 5); ctx.fill();
    skRect(W / 2 - bw / 2, 66, bw, 22, { color: COL.ink, w: 2, seed: 105 });
    ctx.font = FONT(12);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText(boss.name, W / 2, 82);
  }
}

// ------------------------------------------------------------
// Boon overlay (click a card)
// ------------------------------------------------------------
function hoveredCard() {
  if (!overlay) return null;
  for (const c of overlay.cards) {
    if (mouse.x > c.x && mouse.x < c.x + c.w && mouse.y > c.y && mouse.y < c.y + c.h) return c;
  }
  return null;
}

function drawOverlay() {
  ctx.fillStyle = 'rgba(5,2,10,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.font = FONT(30);
  ctx.textAlign = 'center';
  ctx.fillStyle = COL.flip;
  ctx.fillText('CHOOSE A BOON', W / 2, H / 2 - 150);
  ctx.font = FONT(13);
  ctx.fillStyle = COL.text;
  ctx.fillText('click a card (or press 1 / 2 / 3)', W / 2, H / 2 - 122);
  const hov = hoveredCard();
  const cardCols = [COL.flip, COL.grind, COL.grab];
  overlay.cards.forEach((c, i) => {
    const lift = c === hov ? -8 : 0;
    const col = cardCols[i % 3];
    ctx.fillStyle = c === hov ? 'rgba(34,20,58,0.97)' : 'rgba(16,9,30,0.94)';
    ctx.beginPath(); ctx.roundRect(c.x, c.y + lift, c.w, c.h, 12); ctx.fill();
    skRect(c.x, c.y + lift, c.w, c.h, { color: col, w: c === hov ? 3.5 : 2.2, seed: c.x });
    drawIcon('boon', c.x + c.w / 2, c.y + lift + 52, 22, c.x + 1);
    ctx.font = FONT(16);
    ctx.textAlign = 'center';
    ctx.fillStyle = col;
    ctx.fillText(c.boon.name, c.x + c.w / 2, c.y + lift + 106);
    ctx.font = FONT(13, '');
    ctx.fillStyle = COL.text;
    ctx.fillText(c.boon.desc, c.x + c.w / 2, c.y + lift + 134);
    ctx.font = FONT(11);
    ctx.fillStyle = 'rgba(239,233,255,0.55)';
    ctx.fillText('[' + (i + 1) + ']', c.x + c.w / 2, c.y + lift + 168);
  });
}

function updateOverlay() {
  if (mjp()) {
    const c = hoveredCard();
    if (c) { mouse.pdown = true; pickBoonCard(c); return; }
  }
  const idx = jp('Digit1') ? 0 : jp('Digit2') ? 1 : jp('Digit3') ? 2 : -1;
  if (idx >= 0 && overlay.cards[idx]) pickBoonCard(overlay.cards[idx]);
}

// ------------------------------------------------------------
// Transitions between chambers
// ------------------------------------------------------------
function updateTransition(dt) {
  const p = player;
  if (trans.mode === 'out') {
    trans.t += dt * 1.6;
    p.x = lerp(p.x, trans.door.x, dt * 8);
    p.y -= 150 * dt;
    p.facing = -Math.PI / 2;
    if (trans.t >= 1) {
      if (trans.door.kind === 'escape') { state = 'victory'; return; }
      startRoom(seqIdx + 1, trans.door.reward || 'boon');
    }
  } else if (trans.mode === 'in') {
    trans.t -= dt * 1.5;
    if (p.y > ARENA.y + ARENA.h - 70) p.y -= 150 * dt;
    p.facing = -Math.PI / 2;
    if (trans.t <= 0) { trans.mode = null; trans.t = 0; }
  }
}

function drawTransitionFade() {
  if (!trans.mode) return;
  const a = trans.mode === 'out' ? clamp(trans.t, 0, 1) : clamp(trans.t, 0, 1);
  ctx.fillStyle = 'rgba(4,2,9,' + a + ')';
  ctx.fillRect(0, 0, W, H);
  if (a > 0.35) {
    ctx.globalAlpha = clamp((a - 0.35) / 0.4, 0, 1);
    ctx.font = FONT(34);
    ctx.textAlign = 'center';
    ctx.fillStyle = COL.text;
    const type = ROOMS[seqIdx - 1];
    const name = type === 'boss' ? 'THE FINAL CHAMBER' : type === 'shop' ? "CHARON'S HALF-PIPE" : 'CHAMBER ' + seqIdx;
    ctx.fillText(name, W / 2, H / 2 - 8);
    ctx.font = FONT(14);
    ctx.fillStyle = COL.inkDim;
    if (type === 'combat' && trans.mode === 'in') {
      const rw = ({ boon: 'reward: a boon', bones: 'reward: bones', heal: 'reward: life' })[pendingReward];
      ctx.fillText(rw || '', W / 2, H / 2 + 26);
    }
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------
// Title / end screens
// ------------------------------------------------------------
let titleEnv = null, titleSkater = null;

function drawTitle(dt) {
  if (!titleEnv) {
    titleEnv = buildRoom('combat', [{ x1: 340, y1: 470, x2: 950, y2: 470, h: 26 }]);
    titleSkater = { ...newPlayerLike(), x: -60, y: 520 };
  }
  drawEnvBase(titleEnv, gtime);
  // demo skater cruising across
  const s = titleSkater;
  s.x += 220 * dt;
  if (s.x > W + 80) { s.x = -80; }
  s.facing = 0;
  s.vx = 220; s.vy = 0;
  trail.push({ x: s.x, y: s.y, life: 0.35 });
  for (const t of trail) t.life -= dt;
  trail = trail.filter(t => t.life > 0);
  drawPlayerArt(s, gtime, trail);
  drawEnvOverlay(titleEnv, gtime, dt);

  // big hand-drawn logo
  ctx.textAlign = 'center';
  ctx.font = FONT(84);
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(6,3,12,0.9)';
  ctx.strokeText('SKATE OR DIE', W / 2 + jit(1, 4), 158 + jit(2, 4));
  ctx.fillStyle = COL.grab;
  ctx.fillText('SKATE OR DIE', W / 2 + jit(1, 4), 158 + jit(2, 4));
  ctx.font = FONT(18);
  ctx.fillStyle = COL.grind;
  ctx.fillText('a skeleton skate roguelike', W / 2, 196);

  ctx.font = FONT(14, '');
  ctx.fillStyle = COL.text;
  const lines = [
    'WASD move   ·   E hop on/off the board   ·   F talk / buy',
    '',
    'ON BOARD:  SPACE ollie · J flip trick · K grab (hold) · land on rails to grind',
    'ON FOOT:   J swing your board · SPACE dodge roll',
  ];
  let y = 240;
  for (const l of lines) { ctx.fillText(l, W / 2, y); y += 24; }
  ctx.font = FONT(15);
  ctx.fillStyle = COL.flip;  ctx.fillText('[1] FLIP tricks   →  FLIP SHOT   (bullet volley)', W / 2, y + 10);
  ctx.fillStyle = COL.grind; ctx.fillText('[2] GRINDS        →  RAIL SLASH  (dashing slash)', W / 2, y + 38);
  ctx.fillStyle = COL.grab;  ctx.fillText('[3] GRAB tricks   →  GRAVE SLAM  (heavy smash)', W / 2, y + 66);

  ctx.font = FONT(22);
  ctx.fillStyle = COL.flip;
  ctx.globalAlpha = 0.6 + Math.sin(gtime * 4) * 0.4;
  ctx.fillText('— press ENTER to drop in —', W / 2, y + 130);
  ctx.globalAlpha = 1;
  drawVignette();
}

function newPlayerLike() {
  // a posed dummy for the title screen
  return {
    x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, facing: 0, lean: 0, riding: true,
    hitFlash: 0, iframes: 0, grabbing: false, trickPending: null, flipAnim: 0,
    swing: 0, swingNum: 0, swingAngle: 0, slam: 0, dash: 0, grinding: null,
  };
}

function drawEndScreen(lines) {
  ctx.fillStyle = 'rgba(5,2,10,0.85)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  let y = H / 2 - lines.length * 18;
  for (const [txt, size, color] of lines) {
    ctx.font = FONT(size);
    ctx.fillStyle = color;
    ctx.fillText(txt, W / 2, y);
    y += size + 20;
  }
  drawVignette();
}

// ------------------------------------------------------------
// Main loop
// ------------------------------------------------------------
let lastT = 0;

function frame(t) {
  const dt = Math.min(0.033, (t - lastT) / 1000 || 0.016);
  lastT = t;
  gtime += dt;
  updateWobble(dt);

  if (state === 'title') {
    drawTitle(dt);
    if (jp('Enter') || jp('Space')) { trail = []; resetRun(); }
  } else if (state === 'play') {
    if (overlay) {
      updateOverlay();
    } else if (trans.mode) {
      updateTransition(dt);
    } else {
      if (!player.dead) updatePlayer(dt);
      else {
        deathTimer -= dt;
        if (deathTimer <= 0) state = 'dead';
      }
      updateEnemies(dt);
    }
    if (state !== 'play') { requestAnimationFrame(frame); prevKeys = { ...keys }; mouse.pdown = mouse.down; mouse.prdown = mouse.rdown; return; }
    if (!overlay) updateProjectiles(dt);
    shake = Math.max(0, shake - dt * 30);

    drawScene(dt);
    drawHUD();
    if (overlay) drawOverlay();
    drawTransitionFade();
  } else if (state === 'dead') {
    drawEndScreen([
      ['YOU DIED... AGAIN', 46, COL.hp],
      ['(you were already a skeleton)', 15, COL.text],
      ['', 6, COL.text],
      ['chambers cleared: ' + (seqIdx - 1) + '     tricks landed: ' + stats.tricks, 15, COL.text],
      ['kills: ' + stats.kills + '     bones collected: ' + stats.bones + '     best combo: ' + stats.bestCombo, 15, COL.text],
      ['', 6, COL.text],
      ['press R to shred again', 21, COL.flip],
    ]);
    if (jp('KeyR') || jp('Enter')) resetRun();
  } else if (state === 'victory') {
    drawEndScreen([
      ['YOU ESCAPED THE UNDERWORLD', 42, COL.flip],
      ['...on a skateboard. respect.', 17, COL.grind],
      ['', 6, COL.text],
      ['tricks landed: ' + stats.tricks + '     kills: ' + stats.kills, 15, COL.text],
      ['bones collected: ' + stats.bones + '     best combo: ' + stats.bestCombo, 15, COL.text],
      ['', 6, COL.text],
      ['press R to run it back', 21, COL.grab],
    ]);
    if (jp('KeyR') || jp('Enter')) resetRun();
  }

  prevKeys = { ...keys };
  mouse.pdown = mouse.down;
  mouse.prdown = mouse.rdown;
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
