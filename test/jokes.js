// node test/jokes.js: a joke is a setup, a silence, the punchline and then his reaction. Anything else he says ends it.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ui = path.join(__dirname, '../ui'), code = f => fs.readFileSync(path.join(ui, f), 'utf8');
const pet = code('pet.js'), start = pet.indexOf('/** Tells a joke'), src = pet.slice(start, pet.indexOf("listen('joke'", start));
const box = { console, assert };
vm.createContext(box);
vm.runInContext(code('lines.js') + `
let clock = 0, timers = [], log = [], telling = null, spoken = true;
const setTimeout = (f, ms) => timers.push({ at: clock + ms, f });
const jokes = deck(JOKES), muse = { action: null, play: a => log.push([clock, 'act', a]) };
const say = (text, { show = text, after }) => { telling = null; log.push([clock, 'say', text, show]); if (after && spoken) setTimeout(after, 2000); return true; };
function until(end) { for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end) { clock = end; return; } const t = timers.shift(); clock = t.at; t.f(); } }
${src}
for (const [setup, punch, act] of JOKES) {
  assert(setup && punch && ['giggle', 'shake', 'yawn'].includes(act), setup);
  assert((setup + punch).length < 130, 'too long for the bubble: ' + setup);
}
joke(true); until(20e3);
assert.deepEqual(log.map(l => l[1]).join(), 'say,say,act'); assert.equal(log[1][0], 2000 + SILENCE); assert(log[2][0] > log[1][0] + 2000, 'laughs before the end');
assert(log[1][3].includes(log[0][2]), 'the bubble forgets the setup');
log = []; joke(true); until(clock + 1000); say('Welcome back!', {}); until(clock + 30e3); assert.equal(log.length, 2, 'the punchline came after something else');
log = []; spoken = false; joke(true); until(clock + 30e3); assert.equal(log.map(l => l[1]).join(), 'say,say,act', 'hangs when the voice is stopped');
console.log('ok:', JOKES.length, 'jokes');
`, box);
