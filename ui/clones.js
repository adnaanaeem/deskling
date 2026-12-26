'use strict';
// One small working copy of Muse for each working Claude Code session or helper agent. The nearest to him is the first.
const { listen } = window.__TAURI__.event;
const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
const WIDE = 504, HIGH = 145, FEET = 126; // the window in rig units; mirrors place_clones in main.rs
const SIZE = 0.5, SLOT = 112, MOST = 4, BYE = 1.7;
const WORK = ['{ }', '</>', '✓', '01', '…', 'fn()'];

let crew = [], extra = 0, left = true;
listen('clones', ({ payload: { names, character, outfit, left: side } }) => {
  left = side;
  const todo = [...names];
  for (const c of crew.filter(c => c.bye === null)) {
    const at = todo.indexOf(c.name);
    if (at >= 0) todo.splice(at, 1);
    else { c.bye = 0; c.muse.play('wave'); }
  }
  const free = MOST - crew.filter(c => c.bye === null).length;
  extra = Math.max(0, todo.length - free);
  todo.slice(0, free).forEach((name, i) => {
    const slot = [0, 1, 2, 3].find(s => !crew.some(c => c.slot === s))
      ?? [0, 1, 2, 3].find(s => !crew.some(c => c.slot === s && c.bye === null));
    const muse = castMuse(character, outfit);
    muse.mood = { level: 0, mode: 'work', focus: 1 };
    muse.nextIdle = rand(20, 50); // work first, stretch later
    muse.time = slot * 45; // each starts with a different working picture
    crew.push({ muse, name, slot, age: -0.25 * i, bye: null, notes: [], next: 1 });
  });
  for (const c of crew) castMuse(character, outfit, c.muse);
});

const pop = u => u >= 1 ? 1 : u <= 0 ? 0 : 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
let last = performance.now();
function frame(now) {
  // 15 pictures a second are plenty for this size.
  setTimeout(() => requestAnimationFrame(frame), 60);
  const dt = clamp((now - last) / 1000, 0, 0.2);
  last = now;
  const w = Math.round(innerWidth * devicePixelRatio), h = Math.round(innerHeight * devicePixelRatio), k = w / WIDE;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const at = slot => left ? WIDE - SLOT * (slot + 0.5) : SLOT * (slot + 0.5);
  for (const c of crew) {
    c.age += dt;
    if (c.bye !== null) c.bye += dt;
    if (c.age <= 0) continue;
    c.muse.update(dt);
    // They step out of Muse, and shrink away when the work is done.
    const come = pop(c.age / 0.6), go = c.bye === null ? 1 : 1 - smooth(BYE - 0.35, BYE, c.bye);
    const x = mix(left ? WIDE : 0, at(c.slot), Math.min(1, come)), s = SIZE * come * go;
    if (s <= 0.01) continue;
    const typing = c.bye === null && !c.muse.action ? Math.sin(c.age * 17 + c.slot) * 0.5 : 0;
    ctx.setTransform(k * s, 0, 0, k * s, x * k, (FEET + typing) * k);
    c.muse.draw(ctx, k * SIZE);
    notes(c, x, k, dt);
    // Readable at every size, and never wider than its place.
    label(c.name, x, HIGH - 5, Math.max(10.5, 11 * WIDE / innerWidth), Math.min(1, come) * go, SLOT - 6);
  }
  crew = crew.filter(c => c.bye === null || c.bye < BYE);
  if (extra) {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    label(`+${extra}`, left ? 26 : WIDE - 26, FEET - 30, 17, 1);
  }
}
requestAnimationFrame(frame);

/** Little bits of work floating up from the laptop. */
function notes(c, x, k, dt) {
  if (c.bye === null && (c.next -= dt) <= 0) {
    c.next = rand(1.1, 2.2);
    c.notes.push({ text: WORK[Math.floor(Math.random() * WORK.length)], u: 0, dx: rand(-24, 24) });
  }
  ctx.setTransform(k, 0, 0, k, 0, 0);
  for (const n of c.notes) { n.u += dt / 1.8; label(n.text, x + n.dx, FEET - 72 - n.u * 48, 12, bell(n.u)); }
  c.notes = c.notes.filter(n => n.u < 1);
}

function label(text, x, y, size, alpha, most = Infinity) {
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.font = `700 ${size}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  if (ctx.measureText(text).width > most) {
    while (ctx.measureText(text + '…').width > most) text = text.slice(0, -1);
    text += '…';
  }
  ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2b1230'; ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffdf7e'; ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}
