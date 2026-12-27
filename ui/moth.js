// Deskling: a rosy maple moth, drawn to the glow of your screen.
// A procedural rig: mood gives a target pose, springs move towards it, short actions play on top.
// Units: 240 wide, feet at y = 0, up is negative.
'use strict';

const INK = '#2b1230';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const bell = u => Math.sin(Math.PI * clamp(u));
/** Rises quickly, holds, then lets go. */
const hold = (u, a = 0.25, b = 0.75) => smooth(0, a, u) * (1 - smooth(b, 1, u));
const rand = (a, b) => a + Math.random() * (b - a);
/** Piecewise linear curve through [x, y] points. */
const curve = (x, pts) => {
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return mix(y0, y1, clamp((x - x0) / (x1 - x0)));
    }
  }
  return pts[pts.length - 1][1];
};

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function rgb(hex) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}
function blend(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return `rgb(${x.map((v, i) => Math.round(mix(v, y[i], clamp(t)))).join()})`;
}

function tuft(c, x, y, angle, len, width, color) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const px = -dy * width / 2, py = dx * width / 2;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x - px, y - py);
  c.quadraticCurveTo(x + dx * len * 0.6 - px, y + dy * len * 0.6 - py, x + dx * len, y + dy * len);
  c.quadraticCurveTo(x + dx * len * 0.6 + px, y + dy * len * 0.6 + py, x + px, y + py);
  c.fill();
}

/** A soft ball of fur, lit from the upper left. Tufts are laid from the rim inwards. */
function fluff(c, rx, ry, { light, base, shade, len = 9, seed = 1, sag = 0.5 }) {
  const r = seeded(seed);
  const g = c.createRadialGradient(-rx * 0.3, -ry * 0.4, 2, 0, 0, Math.max(rx, ry));
  g.addColorStop(0, light); g.addColorStop(0.6, base); g.addColorStop(1, shade);
  c.fillStyle = g;
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 7); c.fill();
  for (let ring = 1; ring > 0.12; ring -= 0.085) {
    const n = Math.round((rx + ry) * ring * 0.95);
    for (let i = 0; i < n; i++) {
      const a = (i + r()) / n * Math.PI * 2;
      const x = Math.cos(a) * rx * ring * 0.95, y = Math.sin(a) * ry * ring * 0.95;
      const dir = Math.atan2(Math.sin(a) * ring + sag * (1.15 - ring * 0.6), Math.cos(a) * ring) + (r() - 0.5) * 0.5;
      const lit = 0.52 - (x / rx * 0.3 + y / ry * 0.62) * 0.75 + (r() - 0.5) * 0.3;
      const color = lit > 0.5 ? blend(base, light, (lit - 0.5) * 2) : blend(shade, base, lit * 2);
      tuft(c, x, y, dir, len * (0.7 + r() * 0.6), len * 0.42, color);
    }
  }
}

function wingShape(c) {
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(18, -26, 52, -44, 82, -40);
  c.bezierCurveTo(92, -36, 88, -18, 82, -4);
  c.bezierCurveTo(76, 16, 64, 34, 46, 44);
  c.bezierCurveTo(28, 48, 8, 34, 0, 14);
  c.closePath();
}

function paintWing(c) {
  const r = seeded(9);
  // Fringe first, so the wing covers the roots.
  const rim = [[82, -40], [87, -28], [86, -14], [82, -2], [77, 10], [70, 21], [61, 32], [51, 41], [40, 45], [28, 43], [17, 36]];
  for (let i = 0; i < rim.length - 1; i++) {
    for (let k = 0; k < 5; k++) {
      const t = (k + r()) / 5, x = mix(rim[i][0], rim[i + 1][0], t), y = mix(rim[i][1], rim[i + 1][1], t);
      tuft(c, x - 2, y - 1, Math.atan2(y + 6, x - 30) + (r() - 0.5) * 0.3, 7 + r() * 3, 4, r() > 0.5 ? '#ff9db8' : '#f47aa0');
    }
  }
  c.save();
  wingShape(c); c.clip();
  const g = c.createLinearGradient(0, -20, 84, 20);
  g.addColorStop(0, '#f2668f'); g.addColorStop(0.5, '#ee4f83'); g.addColorStop(1, '#d63a74');
  c.fillStyle = g; c.fillRect(-5, -60, 110, 120);
  // The yellow band that makes the species recognisable.
  c.fillStyle = '#ffdf7e';
  c.beginPath();
  c.moveTo(34, -44); c.bezierCurveTo(48, -26, 40, 8, 20, 50); c.lineTo(48, 50);
  c.bezierCurveTo(64, 22, 72, -14, 60, -50); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,246,205,.6)';
  c.beginPath(); c.ellipse(50, -14, 6, 24, 0.25, 0, 7); c.fill();
  // Powdery scales.
  for (let i = 0; i < 420; i++) {
    const x = r() * 92, y = -46 + r() * 94;
    c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(150,20,80,.09)';
    c.beginPath(); c.ellipse(x, y, 1.6, 0.8, Math.atan2(y, x), 0, 7); c.fill();
  }
  c.strokeStyle = 'rgba(150,25,80,.22)'; c.lineWidth = 1;
  for (const [x, y] of [[84, -30], [84, -8], [70, 20], [48, 40]]) {
    c.beginPath(); c.moveTo(2, 2); c.quadraticCurveTo(x * 0.5, y * 0.5 - 8, x, y); c.stroke();
  }
  const sh = c.createLinearGradient(0, 0, 34, 0);
  sh.addColorStop(0, 'rgba(110,15,65,.4)'); sh.addColorStop(1, 'rgba(110,15,65,0)');
  c.fillStyle = sh; c.fillRect(-5, -60, 45, 120);
  c.restore();
}

// Everything the rig can move. `slow` parts belong to mood, the rest is quick.
const REST = {
  lid: 0, smile: 0, slant: 0, pupil: 1, mouth: 0.5, open: 0, blush: 0.5, ant: 0.7, antL: 0, antR: 0,
  wing: 0.55, headX: 0, headY: 0, tilt: 0, squash: 0, lie: 0, armL: 0, armR: 0, cover: 0, hush: 0, y: 0, lean: 0,
};

/** Actions add to the pose. u runs 0..1 over `secs`. */
const ACTIONS = {
  yawn: { secs: 3.2, pose: u => { const h = hold(u, 0.35, 0.7); return { open: h, lid: h * 0.9, headY: -5 * h, tilt: 0.07 * h, ant: -0.4 * h, hush: smooth(0.12, 0.35, u) * (1 - smooth(0.72, 0.95, u)), squash: -0.05 * h }; } },
  stretch: { secs: 3, pose: u => { const h = hold(u, 0.3, 0.72), q = Math.sin(u * 60) * 0.012 * h; return { wing: 0.7 * h, armL: 1.15 * h, armR: 1.15 * h, squash: -0.16 * h + q, lid: 0.95 * h, smile: 0.3 * h, headY: -6 * h, ant: 0.5 * h, mouth: 0.4 * h, lie: -h }; } },
  giggle: { secs: 1.3, pose: u => { const h = hold(u, 0.12, 0.7); return { smile: h, open: 0.32 * h, blush: 0.5 * h, tilt: Math.sin(u * 34) * 0.06 * h, y: -Math.abs(Math.sin(u * 17)) * 4 * h, ant: Math.sin(u * 34) * 0.2 * h, mouth: 0.6 * h }; } },
  hop: { secs: 1, pose: u => { const j = u < 0.18 ? 0 : bell((u - 0.18) / 0.6); return { y: -30 * j, squash: 0.18 * bell(u / 0.2) - 0.1 * j + 0.14 * bell((u - 0.76) / 0.24), wing: Math.sin(u * 40) * 0.35 * j + 0.3 * j, ant: 0.3 * j, smile: 0.7 * hold(u), armL: 0.7 * j, armR: 0.7 * j, mouth: 0.6, open: 0.25 * j, lie: -hold(u, 0.1, 0.8) }; } },
  flutter: { secs: 2.2, pose: u => { const h = hold(u, 0.2, 0.75); return { y: -24 * h + Math.sin(u * 22) * 3 * h, wing: Math.sin(u * 95) * 0.45 * h + 0.2 * h, smile: 0.8 * h, armL: 0.8 * h, armR: 0.8 * h, mouth: 0.6 * h, open: 0.3 * h, ant: 0.4 * h, blush: 0.4 * h, lie: -h }; } },
  poke: { secs: 1.5, pose: u => { const h = hold(u, 0.06, 0.35), after = hold((u - 0.35) / 0.65, 0.2, 0.7); return { lid: h, headY: 5 * h, squash: 0.08 * h, ant: -0.9 * h, slant: 0.8 * after, mouth: -0.7 * (h + after), blush: 0.4 * after, tilt: -0.06 * after }; } },
  pat: { secs: 2, pose: u => { const h = hold(u, 0.15, 0.75); return { smile: h, headY: 4 * h, tilt: Math.sin(u * 13) * 0.07 * h, blush: 0.6 * h, ant: -0.5 * h, mouth: 0.6 * h, wing: 0.15 * h }; } },
  wave: { secs: 2, pose: u => { const h = hold(u, 0.18, 0.8); return { armR: (0.95 + Math.sin(u * 30) * 0.16) * h, tilt: 0.07 * h, smile: 0.35 * h, mouth: 0.5 * h, ant: 0.3 * h, lid: -0.2 * h }; } },
  /** The boss shouts and cracks the whip; whip.js draws the whip. */
  whip: { secs: 2.4, pose: u => { const h = hold(u, 0.12, 0.85); return { armL: 0.9 * h, armR: 0.9 * h, open: 0.4 * h, slant: 0.7 * h, mouth: 0.5 * h, wing: 0.4 * h, y: -7 * bell((u - 0.5) / 0.16) }; } },
  /** Head sinks as if falling asleep, then jerks back up. */
  nod: { secs: 3.6, pose: u => { const d = u < 0.7 ? smooth(0, 0.7, u) : 1 - smooth(0.7, 0.76, u), up = bell((u - 0.72) / 0.28); return { headY: 13 * d - 3 * up, lid: 0.5 * d - 0.5 * up, ant: -0.3 * d + 0.7 * up, tilt: 0.09 * d }; } },
  /** Pulls an antenna down and cleans it. */
  preen: { secs: 2.8, pose: u => { const h = hold(u, 0.25, 0.75), w = Math.sin(u * 26) * 0.1 * h; return { armL: (0.95 + w) * h, antL: -0.9 * h + w, tilt: -0.08 * h, lid: 0.35 * h, headX: -2 * h }; } },
  shake: { secs: 0.9, pose: u => { const h = hold(u, 0.15, 0.6); return { headX: Math.sin(u * 44) * 4 * h, tilt: Math.sin(u * 44) * 0.09 * h, ant: Math.sin(u * 44 + 1) * 0.35 * h, wing: Math.sin(u * 50) * 0.12 * h, lid: 0.8 * h }; } },
};

class Moth {
  constructor() {
    this.mood = { level: 0, mode: 'work', focus: 0 };
    this.p = { ...REST };       // where the slow mood is
    this.out = { ...REST };     // what is drawn: mood + action, lightly smoothed
    this.time = rand(0, 10);
    this.breath = 0;
    this.gaze = { x: 0, y: 0, tx: 0, ty: 0, until: 0 };
    this.cursor = null;         // -1..1 around the head
    this.hover = 0; this.over = false;
    this.blink = { at: 2, u: 1, secs: 0.16, twice: false };
    this.action = null; this.nextIdle = 6;
    this.sway = 0; this.swayV = 0; this.held = 0;
    this.bits = [];             // hearts, sparks, z's
    this.nextZ = 0;
    this.layers = null; this.scale = 0;
  }

  play(name) { this.action = { ...ACTIONS[name], name, u: 0 }; }
  /** Size on screen: for clicks, and to place the speech bubble above. */
  get tall() { return 172; }
  get wide() { return 150; }
  /** The hand that holds the whip. */
  fist(side) { return [side * 60, -97]; }
  /** Height of the middle of the face. */
  get headAt() { return mix(-99, -47, this.out.lie) + this.out.headY; }
  get busy() { return !!this.action || this.held > 0.02 || this.bits.some(b => b.kind !== 'z') || this.hover > 0.05; }

  /** The pose this mood wants. Tiredness is continuous, so faces melt into each other. */
  target() {
    const { level: L, mode, focus } = this.mood;
    const t = { ...REST };
    t.lid = curve(L, [[0, -0.06], [0.25, 0.14], [0.6, 0.4], [0.9, 0.6], [1, 0.68]]);
    t.slant = -0.55 * smooth(0.2, 0.9, L);
    t.ant = curve(L, [[0, 0.9], [0.25, 0.55], [0.6, -0.05], [1, -0.8]]);
    t.wing = curve(L, [[0, 0.62], [0.6, 0.35], [1, 0.05]]);
    t.mouth = curve(L, [[0, 0.75], [0.5, 0.35], [1, -0.15]]);
    t.headY = 7 * smooth(0.3, 0.8, L);
    t.squash = 0.06 * smooth(0.3, 0.8, L);
    t.lie = smooth(0.82, 0.98, L);
    t.blush = mix(0.6, 0.3, L);
    t.pupil = mix(1.06, 0.9, L);
    const f = focus * (1 - smooth(0.4, 0.75, L));
    t.lid += 0.3 * f; t.slant += 0.65 * f; t.mouth -= 0.4 * f; t.pupil -= 0.1 * f; t.headY += 2 * f;
    if (mode === 'idle') { t.lid += 0.04; t.mouth += 0.15; t.ant += 0.1; }
    if (mode === 'break') { t.smile = 0.42; t.mouth = 0.9; t.ant = 0.9; t.wing = 0.75; t.blush = 0.9; t.lie = 0; t.lid = Math.min(t.lid, 0.12); }
    if (mode === 'sleep') { t.lid = 1; t.lie = 1; t.ant = -0.75; t.wing = 0; t.mouth = 0.3; t.slant = 0; }
    if (mode === 'paused') { t.cover = 1; t.lid = 1; t.mouth = 0.6; t.ant = 0.2; t.lie = 0; }
    return t;
  }

  /** Things Deskling does on its own, chosen by how tired it is. */
  idle(dt) {
    this.nextIdle -= dt;
    const { level: L, mode } = this.mood;
    if (this.nextIdle > 0 || this.action || this.held > 0.1) return;
    const pick = list => list[Math.floor(Math.random() * list.length)];
    if (mode === 'sleep' || mode === 'paused') { this.nextIdle = 20; return; }
    if (mode === 'break') { this.play(pick(['stretch', 'stretch', 'flutter', 'giggle'])); this.nextIdle = rand(7, 14); return; }
    if (mode === 'idle') { this.play(pick(['preen', 'preen', 'hop', 'shake', 'giggle'])); this.nextIdle = rand(6, 13); return; }
    if (L < 0.2) { this.play(pick(['preen', 'shake', 'hop', 'stretch'])); this.nextIdle = rand(28, 60); }
    else if (L < 0.55) { this.play(pick(['preen', 'stretch', 'yawn', 'shake'])); this.nextIdle = rand(28, 55); }
    else if (L < 0.85) { this.play(pick(['yawn', 'yawn', 'stretch', 'nod'])); this.nextIdle = rand(18, 40); }
    else { this.play(pick(['yawn', 'nod', 'yawn'])); this.nextIdle = rand(14, 30); }
  }

  update(dt) {
    this.time += dt;
    const { level: L, mode } = this.mood;
    const asleep = mode === 'sleep';
    this.idle(dt);

    // Mood drifts over seconds.
    const want = this.target(), slow = 1 - Math.exp(-dt / 0.9);
    for (const k in this.p) this.p[k] += (want[k] - this.p[k]) * slow;
    this.hover += ((this.over ? 1 : 0) - this.hover) * (1 - Math.exp(-dt / 0.12));

    const add = { ...this.p };
    if (this.action) {
      this.action.u += dt / this.action.secs;
      const a = this.action.pose(Math.min(1, this.action.u));
      for (const k in a) add[k] += a[k];
      if (this.action.u >= 1) this.action = null;
    }
    const h = this.hover * (asleep || mode === 'paused' ? 0.3 : 1);
    add.ant += 0.3 * h; add.wing += 0.16 * h; add.lid -= 0.12 * h; add.mouth += 0.25 * h; add.pupil += 0.08 * h;
    add.lie = clamp(add.lie); add.squash += 0.02 * h;

    // Being carried: dangle like a pendulum.
    this.swayV += (-this.sway * 90 - this.swayV * 7) * dt;
    this.sway = clamp(this.sway + this.swayV * dt, -0.6, 0.6);
    this.held = Math.max(0, this.held - dt * 3);
    const held = clamp(this.held);
    add.lean += this.sway; add.wing += held * Math.sin(this.time * 42) * 0.25 + held * 0.15;
    add.lid -= held * 0.3; add.armL += held * 0.5; add.armR += held * 0.5; add.lie *= 1 - held;

    const quick = 1 - Math.exp(-dt / 0.045);
    for (const k in this.out) this.out[k] += (add[k] - this.out[k]) * quick;

    this.breath += dt * (asleep ? 1.5 : mix(2.5, 1.5, L));
    this.updateBlink(dt, L, asleep);
    this.updateGaze(dt, L, mode);

    if (asleep && this.time > this.nextZ) { this.emit('z'); this.nextZ = this.time + 2.6; }
    for (const b of this.bits) { b.age += dt; }
    this.bits = this.bits.filter(b => b.age < b.life);
  }

  updateBlink(dt, L, asleep) {
    const b = this.blink;
    if (b.u < 1) {
      b.u += dt / b.secs;
      if (b.u >= 1 && b.twice) { b.twice = false; b.u = 0; }
    } else if ((b.at -= dt) <= 0 && !asleep) {
      b.u = 0;
      b.secs = mix(0.17, 0.75, L * L);         // tired blinks are slow
      b.twice = L < 0.5 && Math.random() < 0.2;
      b.at = rand(2.2, 5.5) * mix(1, 0.7, L);
    }
  }

  updateGaze(dt, L, mode) {
    const g = this.gaze;
    const mote = this.mote();
    if (mote) {
      g.tx = clamp(mote.x / 70, -1, 1); g.ty = clamp((mote.y + 100) / 60, -1, 1);
    } else if (this.time > g.until) {
      // Mostly watches the cursor, sometimes looks around.
      const wander = !this.cursor || mode !== 'work' || Math.random() < 0.25;
      g.free = wander;
      if (wander) { g.tx = rand(-1, 1); g.ty = rand(-0.6, 0.5); }
      g.until = this.time + (wander ? rand(0.8, 2.4) : rand(3, 8)) * mix(1, 1.8, L);
    }
    if (!mote && this.cursor && (!g.free || this.hover > 0.3)) { g.tx = this.cursor.x; g.ty = this.cursor.y; }
    const k = 1 - Math.exp(-dt / mix(0.07, 0.28, L));
    g.x += (g.tx - g.x) * k; g.y += (g.ty - g.y) * k;
  }

  /** A speck of light Deskling plays with while you are idle. */
  mote() {
    if (this.mood.mode !== 'idle') return null;
    const t = this.time;
    return { x: Math.sin(t * 0.9) * 66 + Math.sin(t * 2.3) * 12, y: -128 + Math.sin(t * 1.7) * 30 };
  }

  /** Window moved by dx units while being dragged. */
  drag(dx) { this.held = 1.4; this.swayV -= clamp(dx, -40, 40) * 0.09; }

  emit(kind, n = 1) {
    for (let i = 0; i < n; i++) {
      this.bits.push({ kind, age: -i * 0.12, life: kind === 'z' ? 3.4 : 1.5, x: kind === 'z' ? 34 : rand(-34, 34), s: rand(0.8, 1.25), p: rand(0, 6) });
    }
  }

  // ---- drawing ----

  layer(w, h, ox, oy, paint) {
    const k = this.scale, cv = document.createElement('canvas');
    cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
    const c = cv.getContext('2d');
    c.scale(k, k); c.translate(ox, oy); paint(c);
    return { cv, w, h, ox, oy };
  }
  stamp(c, l) { c.drawImage(l.cv, -l.ox, -l.oy, l.w, l.h); }

  /** Fur is expensive, so it is painted once per size and then only moved around. */
  build(scale) {
    this.scale = scale;
    const fur = { light: '#fff3bd', base: '#fbdc7c', shade: '#e2a544' };
    this.layers = {
      head: this.layer(136, 124, 68, 62, c => fluff(c, 51, 43, { ...fur, len: 11, seed: 3 })),
      body: this.layer(112, 124, 56, 62, c => {
        fluff(c, 37, 42, { ...fur, len: 10, seed: 5 });
        c.globalAlpha = 0.75; c.translate(0, 8);
        fluff(c, 21, 26, { light: '#fffbe8', base: '#fff2c4', shade: '#f8dc93', len: 7, seed: 8 });
      }),
      ruff: this.layer(124, 72, 62, 30, c => fluff(c, 43, 15, { light: '#ffffff', base: '#fff8e2', shade: '#f3d9a0', len: 15, seed: 11, sag: 1.2 })),
      wing: this.layer(116, 124, 10, 62, paintWing),
    };
  }

  draw(c, scale) {
    if (!this.layers || Math.abs(scale - this.scale) > 0.01) this.build(scale);
    const o = this.out, br = Math.sin(this.breath), lie = o.lie;
    const breathe = br * mix(0.014, 0.03, this.mood.level);
    const float = Math.sin(this.time * 1.3) * 1.2 * (1 - lie);

    // Shadow stays on the ground.
    const up = clamp(-o.y / 60);
    c.fillStyle = `rgba(43,18,48,${0.2 * (1 - up)})`;
    c.beginPath(); c.ellipse(0, 1, mix(46, 62, lie) * (1 - up * 0.4), 5.5, 0, 0, 7); c.fill();

    c.save();
    c.translate(0, o.y);
    if (o.lean) { c.translate(0, -150); c.rotate(o.lean); c.translate(0, 150); }
    const sq = clamp(o.squash - breathe, -0.3, 0.4);
    c.scale(1 + sq * 0.55, 1 - sq);

    this.wings(c, o, br);
    // Feet
    for (const s of [-1, 1]) {
      c.fillStyle = '#d63a74';
      c.beginPath(); c.ellipse(s * mix(15, 24, lie), -3.5, 9.5, 5.5, s * 0.12, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,190,210,.55)';
      c.beginPath(); c.ellipse(s * mix(15, 24, lie) - 2, -5.5, 4, 1.8, 0, 0, 7); c.fill();
    }
    c.save();
    c.translate(0, mix(-44, -31, lie)); c.scale(mix(1, 1.18, lie), mix(1, 0.72, lie));
    this.stamp(c, this.layers.body);
    c.restore();

    const hx = o.headX + this.gaze.x * 2.2, hy = mix(-99, -47, lie) + o.headY * (1 - lie * 0.7) + float - br * 0.8;
    c.save();
    c.translate(hx * 0.4, mix(-64, -30, lie) + float * 0.5); c.scale(1, mix(1, 0.7, lie));
    this.stamp(c, this.layers.ruff);
    c.restore();
    const front = o.cover >= 0.5 || o.hush > 0.3;
    if (!front) this.arms(c, o, lie, hx, hy);

    c.save();
    c.translate(hx, hy); c.rotate(o.tilt + this.gaze.x * 0.02 + lie * 0.05);
    this.antennae(c, o);
    this.stamp(c, this.layers.head);
    this.face(c, o);
    c.restore();
    if (front) this.arms(c, o, lie, hx, hy);
    c.restore();
    this.sparks(c);
  }

  wings(c, o, br) {
    const lie = o.lie, spread = clamp(o.wing + br * 0.02, -0.4, 1.5);
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 13, mix(-62, -47, lie)); c.scale(s, 1);
      // Hind wing: the same wing, smaller and lower.
      c.save();
      c.rotate(mix(1.05, 0.55, spread) - lie * 0.55); c.scale(mix(0.5, 0.72, spread), 0.66);
      this.stamp(c, this.layers.wing);
      c.restore();
      c.rotate(mix(0.72, -0.28, spread) - lie * 0.4); c.scale(mix(0.72, 1.04, spread), mix(0.94, 1, spread));
      this.stamp(c, this.layers.wing);
      c.restore();
    }
  }

  antennae(c, o) {
    for (const s of [-1, 1]) {
      const perk = clamp(o.ant + (s < 0 ? o.antL : o.antR) + Math.sin(this.time * 1.9 + s) * 0.04, -1.2, 1.5);
      const ph = clamp(perk * 0.5 + 0.5, 0, 1.3);
      const x0 = s * 17, y0 = -35;
      const x1 = s * mix(38, 25, ph), y1 = mix(-44, -66, ph);
      const x2 = s * mix(66, 47, ph), y2 = mix(-16, -76, ph);
      const at = t => { const u = 1 - t; return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]; };
      c.lineCap = 'round';
      c.strokeStyle = '#ee4f83'; c.lineWidth = 2.1;
      c.beginPath();
      for (let i = 2; i <= 15; i++) {
        const t = i / 15, [x, y] = at(t), [ax, ay] = at(t - 0.04);
        const dir = Math.atan2(y - ay, x - ax), len = 10.5 * Math.sin(Math.PI * Math.pow(t, 0.75) * 0.93) + 1.5;
        for (const side of [-1, 1]) {
          const a = dir + side * 0.95;
          c.moveTo(x, y); c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        }
      }
      c.stroke();
      c.strokeStyle = '#b92a62'; c.lineWidth = 2.8;
      c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); c.stroke();
    }
  }

  face(c, o) {
    const g = this.gaze, gx = g.x * 3.4, gy = g.y * 2.6;
    const blink = this.blink.u < 1 ? bell(this.blink.u) : 0;
    const lid = clamp(o.lid + (1 - clamp(o.lid)) * blink, -0.15, 1);
    const smile = clamp(o.smile) * (1 - smooth(0.55, 0.85, lid)); // two lids cannot both close

    for (const s of [-1, 1]) {
      const b = c.createRadialGradient(s * 37, 17, 1, s * 37, 17, 12);
      b.addColorStop(0, `rgba(255,96,130,${0.62 * clamp(o.blush, 0, 1.2)})`); b.addColorStop(1, 'rgba(255,96,130,0)');
      c.fillStyle = b; c.beginPath(); c.ellipse(s * 37, 17, 12, 8, 0, 0, 7); c.fill();
      this.eye(c, s, gx, gy, lid, smile, o);
    }
    this.mouth(c, gx * 0.4, 19 + gy * 0.3, o);
  }

  eye(c, s, gx, gy, lid, smile, o) {
    const rx = 14.5, ry = 17.5 - Math.min(0, lid) * 8;
    c.save();
    c.translate(s * 22 + gx * 0.35, 1 + gy * 0.35);
    // A soft hollow so the eye sits in the fur.
    c.fillStyle = `rgba(190,120,40,${mix(0.28, 0.1, Math.max(clamp(lid), smile))})`;
    c.beginPath(); c.ellipse(0, 0.8, rx + 2.4, ry + 2.2, 0, 0, 7); c.fill();
    c.save();
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 7); c.clip();
    c.fillStyle = INK; c.fillRect(-20, -26, 40, 52);
    const i = c.createRadialGradient(gx, gy + 9, 1, gx, gy + 3, 16 * o.pupil);
    i.addColorStop(0, '#e2568f'); i.addColorStop(0.5, '#7d2360'); i.addColorStop(1, 'rgba(43,18,48,0)');
    c.fillStyle = i; c.fillRect(-20, -26, 40, 52);
    c.fillStyle = '#1b0a20';
    c.beginPath(); c.ellipse(gx * 1.1, gy * 1.1, 7.6 * o.pupil, 9.4 * o.pupil, 0, 0, 7); c.fill();
    // Highlights: the screen's glow.
    c.fillStyle = '#fff';
    c.beginPath(); c.ellipse(gx * 0.7 - 4.6, gy * 0.7 - 6.4, 4.4, 5.2, -0.3, 0, 7); c.fill();
    c.globalAlpha = 0.8;
    c.beginPath(); c.arc(gx * 0.7 + 5, gy * 0.7 + 5.5, 2.2, 0, 7); c.fill();
    c.globalAlpha = 1;

    // Upper lid. Slant > 0 lowers the inner corner (concentrating), < 0 the outer one (sleepy).
    const close = clamp(lid), top = mix(-ry - 3, 7, close), sl = o.slant * 5 * Math.min(1, close * 3 + 0.2);
    const inner = top + sl, outer = top - sl, dip = mix(-7, 6, close);
    const L = s > 0 ? inner : outer, R = s > 0 ? outer : inner;
    const lidPath = () => { c.moveTo(-18, L); c.quadraticCurveTo(0, (L + R) / 2 + dip, 18, R); };
    if (close > 0.01 || Math.abs(sl) > 0.4) {
      c.fillStyle = '#f6cd6b';
      c.beginPath(); lidPath(); c.lineTo(18, -30); c.lineTo(-18, -30); c.closePath(); c.fill();
      if (close > 0.8) { // shut: skin below the lash line too
        c.globalAlpha = smooth(0.8, 0.97, close);
        c.beginPath(); lidPath(); c.lineTo(18, 30); c.lineTo(-18, 30); c.closePath(); c.fill();
        c.globalAlpha = 1;
      }
      c.strokeStyle = '#7a2f45'; c.lineWidth = mix(2.4, 3.2, close); c.beginPath(); lidPath(); c.stroke();
    }
    // Lower lid pushes up into a happy arc.
    if (smile > 0.02) {
      const y = mix(ry + 6, -4, smile), up = mix(0, 13, smile);
      const low = () => { c.moveTo(-18, y + 7); c.quadraticCurveTo(0, y - up, 18, y + 7); };
      c.fillStyle = '#fbdc7c';
      c.beginPath(); low(); c.lineTo(18, 30); c.lineTo(-18, 30); c.closePath(); c.fill();
      if (smile > 0.75) { // fully shut: hide what is left above the arc
        c.globalAlpha = smooth(0.75, 0.95, smile);
        c.beginPath(); low(); c.lineTo(18, -30); c.lineTo(-18, -30); c.closePath(); c.fill();
        c.globalAlpha = 1;
      }
      c.strokeStyle = '#7a2f45'; c.lineWidth = mix(1.6, 3.2, smile); c.beginPath(); low(); c.stroke();
    }
    c.restore();
    c.restore();
  }

  mouth(c, x, y, o) {
    const open = Math.max(clamp(o.open), (this.voice ?? 0) * 0.5), m = clamp(o.mouth, -1, 1.3);
    c.save();
    c.translate(x, y);
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = '#7a2f45'; c.lineWidth = 2.2;
    if (open > 0.06) {
      const w = mix(5, 8.5, open), h = mix(2, 13, open);
      c.fillStyle = '#6e1f45';
      c.beginPath(); c.moveTo(-w, 0); c.quadraticCurveTo(0, -2.5 - open * 3, w, 0);
      c.bezierCurveTo(w, h * 1.2, -w, h * 1.2, -w, 0); c.closePath(); c.fill();
      c.save(); c.clip(); c.fillStyle = '#ff7d9c';
      c.beginPath(); c.ellipse(0, h * 0.95, w * 0.72, h * 0.42, 0, 0, 7); c.fill(); c.restore();
    } else {
      // A little "w" when content, a flat wobble when worn out.
      const d = m * 4.2;
      c.beginPath(); c.moveTo(-6.5, 0); c.quadraticCurveTo(-3.2, d, 0, d * 0.1); c.quadraticCurveTo(3.2, d, 6.5, 0); c.stroke();
    }
    c.restore();
  }

  arms(c, o, lie, hx, hy) {
    for (const s of [-1, 1]) {
      const raise = clamp(s < 0 ? o.armL : o.armR, 0, 1.4);
      const sx = s * mix(27, 40, lie), sy = mix(-54, -20, lie);
      let ex = mix(s * 17, s * 69, Math.min(1, raise)), ey = mix(-37, -112, raise / 1.15);
      ex = mix(ex, s * 20, lie * (1 - raise)); ey = mix(ey, -8, lie * (1 - raise));
      ex = mix(ex, hx + s * 21, o.cover); ey = mix(ey, hy + 3, o.cover);
      if (s > 0) { ex = mix(ex, hx + 13, o.hush); ey = mix(ey, hy + 33, o.hush); }
      const mx = (sx + ex) / 2 + s * 9, my = (sy + ey) / 2 + 5;
      c.lineCap = 'round';
      c.strokeStyle = '#f0b850'; c.lineWidth = 11;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
      c.strokeStyle = '#fbdc7c'; c.lineWidth = 8;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
      const r = mix(7.5, 13, o.cover);
      c.fillStyle = '#d63a74'; c.beginPath(); c.arc(ex, ey, r, 0, 7); c.fill();
      c.fillStyle = '#ee6c98'; c.beginPath(); c.arc(ex - 1, ey - 1.4, r * 0.76, 0, 7); c.fill();
    }
  }

  sparks(c) {
    const m = this.mote();
    if (m) {
      const g = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, 11);
      g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,240,160,.95)'); g.addColorStop(1, 'rgba(255,215,90,0)');
      c.fillStyle = g; c.beginPath(); c.arc(m.x, m.y, 11, 0, 7); c.fill();
    }
    for (const b of this.bits) {
      if (b.age < 0) continue;
      const u = b.age / b.life, a = hold(u, 0.15, 0.6);
      c.save();
      c.globalAlpha = a;
      c.translate(b.x + Math.sin(b.age * 3 + b.p) * 5 + (b.kind === 'z' ? u * 22 : 0), (b.kind === 'z' ? -88 : -140) - u * 42);
      c.scale(b.s, b.s);
      if (b.kind === 'z') {
        const k = mix(4, 9, u);
        c.lineCap = c.lineJoin = 'round';
        for (const [col, w] of [['#fff', 5.5], ['#b92a62', 2.6]]) {
          c.strokeStyle = col; c.lineWidth = w;
          c.beginPath(); c.moveTo(-k, -k); c.lineTo(k, -k); c.lineTo(-k, k); c.lineTo(k, k); c.stroke();
        }
      } else {
        c.fillStyle = '#ee4f83'; c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(0, 6); c.bezierCurveTo(-13, -3, -6, -12, 0, -5); c.bezierCurveTo(6, -12, 13, -3, 0, 6);
        c.stroke(); c.fill();
      }
      c.restore();
    }
  }
}
