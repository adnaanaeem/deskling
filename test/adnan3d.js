// node test/adnan3d.js: puts the 3D Adnan through every mood, action and switch between them, without a screen.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ui = path.join(__dirname, '../ui'), code = f => fs.readFileSync(path.join(ui, f), 'utf8');
const ctx2d = new Proxy({}, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => (t[k] = v, true) });
const box = {
  console, assert, performance, ctx2d,
  Image: class { get complete() { return true; } get naturalWidth() { return 100; } get naturalHeight() { return 100; } },
  document: { createElement: () => ({ getContext: () => ctx2d }) }, window: {},
};
vm.createContext(box);
vm.runInContext(['moth.js', 'adnan/pics.js', 'adnan.js', 'adnan/3d/parts.js', 'adnan3d.js'].map(code).join('\n') + `
const seen = new Set(), files = new Set();
function run(m, secs, each) {
  let last = null;
  for (let i = 0; i < secs * 30; i++) {
    m.update(1 / 30); if (i % 4 === 0) m.draw(ctx2d, 1.4); const b = m.body(), at = m.act + ' ' + m.up.toFixed(2) + ': ' + b;
    assert(PARTS[b], 'no picture for ' + at); assert(NECKS[b], 'no neck for ' + at); assert(m.tall > 50 && m.wide > 50);
    seen.add(m.act); files.add(b); each?.(m, b, last); last = b;
  }
}
const fresh = mood => { const m = castMuse('adnan3d', 'hoodie'); Object.assign(m.mood, mood); return m; };
for (const act in ACTS) for (const n of fresh({}).names(act)) assert(PARTS[n], act + ' needs ' + n);

// Every mood by itself, long enough for all its habits.
const MOODS = [0, 0.3, 0.6, 0.85, 1].flatMap(level => [{ level, mode: 'work', focus: 0 }, { level, mode: 'work', focus: 1 }, { level, mode: 'idle' }, { level, mode: 'break' }]).concat({ level: 0.2, mode: 'sleep' }, { level: 0, mode: 'paused' });
for (const mood of MOODS) run(fresh(mood), 150);

// From every mood into every other, into every action, dragged, talking.
for (const a of MOODS) { const m = fresh(a); run(m, 2); for (const b of MOODS) { Object.assign(m.mood, b); run(m, 2.5); } }
for (const mood of MOODS) for (const p in PLAYS) { const m = fresh(mood); run(m, 1.5); m.play(p); run(m, 1); m.drag(40); m.drag(40); run(m, 0.4); assert.equal(m.act, 'hang', 'dragged while ' + p); m.talking = true; m.voice = 0.6; run(m, 4); m.talking = false; run(m, 1); }

// Each action really shows, also when he sat before.
for (const p in PLAYS) for (const focus of [0, 1]) {
  const m = fresh({ level: 0.1, mode: 'work', focus }); m.idle = () => {}; run(m, 3); m.play(p); let shown = false; const want = typeof PLAYS[p].act === 'string' ? PLAYS[p].act : 'cheer';
  run(m, PLAYS[p].secs, m => { if (m.act === want && m.up > 0.5) shown = true; }); assert(shown, p + ' never shows' + (focus ? ' from the laptop' : ''));
}
// What starts from another movement gets there without waiting.
for (const act in ACTS) if (ACTS[act].from) { const m = fresh({}); m.wish = () => act; run(m, 3); assert.equal(m.act, act); }
// Settled in a mood he does what fits it.
for (const [mood, act] of [[{ mode: 'work', focus: 1, level: 0.1 }, 'type'], [{ mode: 'sleep' }, 'nap'], [{ level: 1, mode: 'work' }, 'doze'], [{ mode: 'paused' }, 'pockets']]) { const m = fresh(mood); m.idle = () => {}; run(m, 4); assert.equal(m.act, act); }
{ const m = fresh({ level: 0.1, mode: 'work', focus: 1 }); m.boss = true; m.idle = () => {}; run(m, 4); assert.equal(m.act, 'crossed'); }

// Standing with nothing to do he is never still for long.
{ const m = fresh({ level: 0, mode: 'work', focus: 0 }); let same = 0, worst = 0; run(m, 120, (m, b, last) => { same = b === last && !m.talking ? same + 1 : 0; worst = Math.max(worst, same); }); assert(worst / 30 < 12, 'still for ' + worst / 30 + ' s'); console.log('longest without a new picture:', (worst / 30).toFixed(1), 's'); }
// Headphones: on in every mood while there is music, also when he looks down, but not in bed; off afterwards.
for (const n of PHONES) assert(PARTS[n], 'no ' + n);
for (const mood of MOODS) { const m = fresh(mood); m.phones = m.grooving = true; run(m, 4); assert.equal(m.on, m.act === 'nap' ? 0 : 1, 'headphones while ' + m.act); if (m.on) { const h = m.shown.head, k = +h.slice(4); assert.equal(m.shown.phones, 'phones' + (h.startsWith('look') ? 7 + k : k), 'headphones turned another way than ' + h); } m.phones = m.grooving = false; m.idle = () => {}; run(m, 3); for (let i = 0; i < 60 && m.on > 0; i++) run(m, 1); assert.equal(m.on, 0, 'still on while ' + m.act); }
// Not the same habit twice in a row.
{ const m = fresh({}); let last; for (let i = 0; i < 200; i++) { const h = m.habit('calm'); assert.notEqual(h, last); last = h; } }
for (const a in ACTS) assert(seen.has(a), a + ' was never used');
const spare = Object.keys(NECKS).filter(n => !files.has(n)); assert(spare.length === 0, 'pictures never shown: ' + spare);
console.log('ok:', seen.size, 'movements,', files.size, 'bodies');
`, box);
