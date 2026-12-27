'use strict';
// One small working copy of Deskling for each working Claude Code session or helper agent. The nearest to him is the first.
const { listen } = window.__TAURI__.event;
const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
const WIDE = 504, HIGH = 168, FEET = 149; // the window in rig units; mirrors place_clones in main.rs
const SIZE = 0.5, SLOT = 112, MOST = 4, BYE = 1.7;
const WORK = ['{ }', '</>', '✓', '01', '…', 'fn()'];

let crew = [], extra = 0, left = true, chat = null; // chat: the part of this window it covers, from 0 to 1
listen('clones', ({ payload: { crew: now, character, outfit, left: side, chat: over } }) => {
  left = side; chat = over;
  const todo = [...now];
  for (const c of crew.filter(c => c.bye === null)) {
    const at = todo.findIndex(w => w.id === c.who.id);
    if (at >= 0) [c.who] = todo.splice(at, 1);
    else { c.bye = 0; c.muse.play('wave'); }
  }
  const free = MOST - crew.filter(c => c.bye === null).length;
  extra = Math.max(0, todo.length - free);
  todo.slice(0, free).forEach((who, i) => {
    const slot = [0, 1, 2, 3].find(s => !crew.some(c => c.slot === s))
      ?? [0, 1, 2, 3].find(s => !crew.some(c => c.slot === s && c.bye === null));
    const muse = castMuse(character, outfit);
    muse.mood = { level: 0, mode: 'work', focus: 1 };
    muse.nextIdle = rand(20, 50); // work first, stretch later
    muse.time = slot * 45; // each starts with a different working picture
    crew.push({ muse, who, slot, age: -0.25 * i, bye: null, seen: 0, notes: [], next: 1, thought: 0, fright: 99 });
  });
  for (const c of crew) castMuse(character, outfit, c.muse);
});

const YES = ['Yes, boss!', 'Eep!', 'On it!', 'Typing! Typing!', 'Almost done!'];
listen('crack', () => {
  crew.filter(c => c.bye === null).forEach((c, i) => {
    c.fright = -0.12 * i; // the nearest one jumps first
    c.reply = i ? null : YES[Math.floor(Math.random() * YES.length)];
    c.muse.play('poke');
  });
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
  const free = (x, half) => !chat || x + half <= chat[0] * WIDE || x - half >= chat[1] * WIDE;
  for (const c of crew) {
    c.age += dt;
    if (c.bye !== null) c.bye += dt;
    if (c.age <= 0) continue;
    c.muse.update(dt);
    c.seen = clamp(c.seen + (free(at(c.slot), SLOT / 2) ? dt : -dt) * 4, 0, 1);
    // They step out of Deskling, and shrink away when the work is done or the chat needs the place.
    const come = pop(c.age / 0.6), go = c.seen * (c.bye === null ? 1 : 1 - smooth(BYE - 0.35, BYE, c.bye));
    const x = mix(left ? WIDE : 0, at(c.slot), Math.min(1, come)), s = SIZE * come * go;
    if (s <= 0.01) continue;
    c.fright += dt; // seconds since the whip cracked: a jump, then five seconds of very fast typing
    const scared = c.fright < 6.5, jump = -26 * bell(c.fright / 0.45);
    const typing = c.bye !== null ? 0 : c.muse.action ? jump : Math.sin(c.age * (scared ? 40 : 17) + c.slot) * (scared ? 1.6 : 0.5);
    ctx.setTransform(k * s, 0, 0, k * s, x * k, (FEET + typing) * k);
    c.muse.draw(ctx, k * SIZE);
    notes(c, x, k, dt);
    c.thought = clamp(c.thought + (c.who.doing && c.bye === null ? dt : -dt) * 4, 0, 1);
    const over = FEET - Math.max(72, c.muse.tall * SIZE) - 10 + Math.min(0, typing);
    if (c.fright < 1.7) { if (c.reply) thought({ doing: c.reply }, x, over, 1); }
    else if (c.who.doing) thought(c.who, x, over, c.thought * Math.min(1, come) * go);
    // Readable at every size, and never wider than its place.
    label(c.who.name, x, HIGH - 5, small(), Math.min(1, come) * go, SLOT - 6);
  }
  crew = crew.filter(c => c.bye === null || c.bye < BYE);
  if (extra && free(left ? 26 : WIDE - 26, 26)) {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    label(`+${extra}`, left ? 26 : WIDE - 26, FEET - 30, 17, 1);
  }
}
requestAnimationFrame(frame);

/** Little bits of work floating up from the laptop. */
function notes(c, x, k, dt) {
  const sweat = c.fright > 1 && c.fright < 6.5;
  if (c.bye === null && (sweat || !c.who.doing) && (c.next -= dt) <= 0) {
    c.next = sweat ? 0.4 : rand(1.1, 2.2);
    c.notes.push({ text: sweat ? '💧' : WORK[Math.floor(Math.random() * WORK.length)], u: 0, dx: rand(-24, 24) });
  }
  ctx.setTransform(k, 0, 0, k, 0, 0);
  for (const n of c.notes) { n.u += dt / 1.8; label(n.text, x + n.dx, FEET - 72 - n.u * 48, 12, bell(n.u)); }
  c.notes = c.notes.filter(n => n.u < 1);
}

/** Text size that stays readable when Deskling is small. */
const small = () => Math.max(10.5, 11 * WIDE / innerWidth);

/** What a clone is doing, in up to two lines, with a bar when there is a real number for how far it is. */
function thought({ doing, steps, percent }, x, over, alpha) {
  if (alpha <= 0) return;
  const size = small(), line = size * 1.2, room = SLOT - 14;
  const part = percent != null ? percent / 100 : steps ? steps[0] / steps[1] : null;
  const far = percent != null ? `${percent}%` : steps ? `${steps[0]}/${steps[1]}` : '';
  ctx.globalAlpha = alpha;
  ctx.font = `600 ${size}px "Segoe UI", sans-serif`;
  const fits = t => ctx.measureText(t).width <= room;
  const cut = t => { if (fits(t)) return t; while (!fits(`${t}…`)) t = t.slice(0, -1); return `${t.trimEnd()}…`; };
  const words = doing.split(' ');
  let first = words.shift();
  while (words.length && fits(`${first} ${words[0]}`)) first += ` ${words.shift()}`;
  const lines = [cut(first)];
  if (words.length) lines.push(cut(words.join(' ')));
  const w = Math.max(part === null ? 0 : room, ...lines.map(t => ctx.measureText(t).width)) + 10;
  const h = (lines.length + (part !== null)) * line + 6, bottom = Math.max(h + 1, over), y = bottom - h;
  ctx.fillStyle = '#fffdf8'; ctx.strokeStyle = '#2b1230'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, h, 7); ctx.fill(); ctx.stroke();
  for (const [dy, r] of [[4, 2.4], [9, 1.5]]) { ctx.beginPath(); ctx.arc(x, bottom + dy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = '#2b1230'; ctx.textAlign = 'center';
  lines.forEach((t, i) => ctx.fillText(t, x, y + 1 + line * (i + 0.9)));
  if (part !== null) {
    const tw = ctx.measureText(far).width, bw = w - tw - 16, by = y + 1 + line * (lines.length + 0.45);
    ctx.textAlign = 'right'; ctx.fillText(far, x + w / 2 - 5, y + 1 + line * (lines.length + 0.9));
    ctx.fillStyle = '#eadfe2'; ctx.beginPath(); ctx.roundRect(x - w / 2 + 6, by, bw, 4, 2); ctx.fill();
    ctx.fillStyle = '#d63a74'; ctx.beginPath(); ctx.roundRect(x - w / 2 + 6, by, Math.max(4, bw * part), 4, 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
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
