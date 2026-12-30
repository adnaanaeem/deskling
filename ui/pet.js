'use strict';
// Connects the rig to the desktop: tracker state in, clicks and speech out.
const { invoke } = window.__TAURI__.core;
const { listen, emitTo } = window.__TAURI__.event;
const win = window.__TAURI__.window.getCurrentWindow();

const canvas = document.getElementById('c'), ctx = canvas.getContext('2d'), bubble = document.getElementById('say');
let muse = castMuse('adnan', 'hoodie');
invoke('get_config').then(({ cfg }) => { muse = castMuse(cfg.character, cfg.outfit, muse); });
const GROUND = 280 / 290; // feet, as a fraction of the window height
let state = null, visible = true;
let rise = 0.69; // the bubble's bottom edge, as a fraction of the window's height
let crew = { n: 0, left: true }, cracked = false;

// ---- render loop: fast while something happens, slow while Deskling only breathes ----
let last = performance.now(), wait = 0, raf = 0, shape = '';
function next() { raf = requestAnimationFrame(frame); }
function frame(now) {
  if (!visible) return;
  // Sleep on a timer between slow frames: an idle requestAnimationFrame loop still wakes the GPU 60 times a second.
  if (muse.busy) next();
  else wait = setTimeout(next, muse.mood.mode === 'sleep' || muse.mood.mode === 'paused' ? 90 : 42);
  const dt = Math.min(0.1, (now - last) / 1000);
  listenToVoice(dt);
  last = now;
  muse.update(dt);

  const dpr = devicePixelRatio, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
    document.documentElement.style.setProperty('--k', innerWidth / 240);
  }
  const k = w / 240;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(k, 0, 0, k, w / 2, h * GROUND);
  muse.draw(ctx, k);
  if (muse.action?.name === 'whip') {
    const { u } = muse.action, side = crew.left ? -1 : 1, [x, y] = muse.fist(side);
    whip(ctx, u, [x, y + muse.out.y], side);
    if (u >= CRACK && !cracked) emitTo('clones', 'crack');
    cracked = u >= CRACK;
  }

  const size = `${Math.round(muse.wide)} ${Math.round(muse.tall)}`;
  if (size !== shape) {
    shape = size;
    invoke('set_body', { w: muse.wide / 240, h: muse.tall / 290 });
    rise = 1 - GROUND + (muse.tall + 6) / 290;
    bubble.style.bottom = `${rise * 100}%`;
    if (bubble.classList.contains('on')) fit(false); // he stretched: the bubble must not leave the window
  }
}
next();

listen('visible', e => {
  if (e.payload && !visible) { visible = true; last = performance.now(); clearTimeout(wait); cancelAnimationFrame(raf); next(); muse.play('hop'); }
  visible = e.payload;
  if (!visible) { endDaily('later'); voice?.pause(); audio?.suspend(); }
});

listen('cursor', e => {
  const { x, y, over } = e.payload;
  // Relative to the eyes; far away saturates.
  muse.cursor = { x: clamp((x - 0.5) / 2.2, -1, 1), y: clamp((y - 0.62) / 1.6, -1, 1) };
  muse.over = over;
});

// ---- speech ----
const pick = list => list[Math.floor(Math.random() * list.length)];
let hush = 0, quietUntil = 0, telling = null;
let voice = null, audio = null, ear = null, wave = null;
/** Opens his mouth as far as the voice is loud right now. */
function listenToVoice(dt) {
  muse.talking = !!voice && !voice.paused && !voice.ended;
  let loud = 0;
  if (muse.talking && ear) {
    ear.getFloatTimeDomainData(wave);
    loud = clamp((Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) - 0.015) * 6);
  }
  muse.voice = mix(muse.voice ?? 0, loud, Math.min(1, dt * (loud > muse.voice ? 30 : 16)));
  if (!muse.talking && muse.voice < 0.02) muse.voice = 0;
}
/** Plays the recording of a line, made by art/voice.py. A line without one stays silent. */
function speak(text, after) { sound(`voice/${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}.ogg`, after); }
function sound(src, after = () => {}) {
  if (!visible) return after();
  voice?.pause();
  voice = new Audio(src);
  if (!audio) {
    audio = new AudioContext();
    ear = audio.createAnalyser(); ear.fftSize = 1024; ear.connect(audio.destination);
    wave = new Float32Array(ear.fftSize);
  }
  audio.createMediaElementSource(voice).connect(ear);
  const mine = voice;
  voice.onended = () => { if (voice === mine) audio.suspend(); after(); };
  audio.resume().then(() => mine.play()).then(() => { clearTimeout(wait); cancelAnimationFrame(raf); next(); }).catch(after);
}
/** Muted, he goes on in bubbles only. */
function mute(on) {
  if (state) state.voice = !on;
  if (!on) return;
  voice?.pause(); audio?.suspend();
  daily?.muted?.();
}
listen('voice', ({ payload: on }) => mute(!on));
/** Keeps the whole bubble on the screen and in the window: slides it sideways, then shrinks long text a little, then lowers it over his hair. */
async function fit(fresh = true) {
  const [at, screen] = await Promise.all([win.outerPosition(), window.__TAURI__.window.currentMonitor()]);
  if (!screen) return;
  const left = Math.max(0, (screen.position.x - at.x) / devicePixelRatio);
  const right = Math.min(innerWidth, (screen.position.x + screen.size.width - at.x) / devicePixelRatio);
  bubble.style.maxWidth = `${(right - left) * 0.92}px`;
  const half = bubble.offsetWidth / 2 + 4, mid = innerWidth / 2;
  bubble.style.setProperty('--x', `${clamp(mid, left + half, right - half) - mid}px`);
  if (fresh) bubble.style.fontSize = '';
  const top = Math.max(0, (screen.position.y - at.y) / devicePixelRatio) + (daily ? 12 : 4); // its buttons stick out
  const over = () => top + bubble.offsetHeight - innerHeight * (1 - rise);
  if (fresh || over() > 0) for (const f of [1, 0.95, 0.9]) { bubble.style.fontSize = `calc(11px * var(--k, 1) * ${f})`; if (over() <= 0) break; }
  bubble.style.marginBottom = `${-Math.max(0, over())}px`;
  if (daily) { clearTimeout(touch); touch = setTimeout(clickable, 350); } // after it has moved
}
/** `after` runs when he has said it, or when there was time to read it. */
function say(text, { force = false, act, aloud = text, show = text, after } = {}) {
  const now = Date.now();
  if (daily) return false;
  if (!force && (!state?.bubbles || now < quietUntil)) return false;
  telling = null; // anything else he says ends the joke
  quietUntil = now + 8 * 60e3; // at most one remark every 8 minutes
  bubble.textContent = show;
  fit();
  bubble.classList.add('on');
  clearTimeout(hush);
  hush = setTimeout(() => bubble.classList.remove('on'), 3200 + show.length * 65);
  if (act) muse.play(act);
  if (state?.voice) speak(aloud, after); else if (after) setTimeout(after, 900 + text.length * 50);
  return true;
}

// ---- the daily update ----
let daily = null; // the bubble belongs to it while this is set
/** Shows a bubble with buttons, and makes it clickable: elsewhere clicks go through to the desktop. */
async function ask(text, buttons, small) {
  clearTimeout(hush);
  const row = document.createElement('div');
  row.className = small ? 'x' : 'row';
  row.append(...buttons.map(([name, act, label]) => {
    const b = document.createElement('button');
    b.textContent = name; b.onclick = act; if (label) b.ariaLabel = b.title = label;
    return b;
  }));
  bubble.replaceChildren(text, row);
  await fit();
  bubble.classList.add('on');
}
let touch = 0;
function clickable() {
  if (!daily) return;
  const r = bubble.getBoundingClientRect();
  invoke('set_buttons', { area: [(r.left - 6) / innerWidth, (r.top - 12) / innerHeight, (r.right + 6) / innerWidth, r.bottom / innerHeight] });
}
function endDaily(answer) {
  if (!daily) return;
  clearTimeout(daily.timer);
  daily = null;
  voice?.pause();
  bubble.classList.remove('on');
  invoke('set_buttons', { area: [0, 0, 0, 0] });
  if (answer) invoke('daily_answer', { answer });
}
async function tell(lines) {
  const me = daily = {}, stop = [['×', () => endDaily(), 'Stop']];
  invoke('daily_answer', { answer: 'now' });
  for (const [i, line] of lines.entries()) {
    const quiet = ['🔇', () => { mute(true); invoke('set_voice', { on: false }); ask(line, stop, true); }, 'Mute his voice'];
    await ask(line, state?.voice ? [quiet, ...stop] : stop, true);
    const bytes = state?.voice ? await invoke('daily_sound', { line: i }).catch(() => null) : null;
    if (daily !== me) return;
    const url = bytes && URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const read = new Promise(done => { me.timer = setTimeout(done, url ? 1200 : 1800 + line.length * 65); });
    if (url) await Promise.race([new Promise(done => sound(url, done)), new Promise(done => setTimeout(done, 40e3)), new Promise(done => { me.muted = done; })]);
    await read;
    // Muted in the middle: leave time to read the rest.
    if (url && !state?.voice && daily === me) await new Promise(done => { me.timer = setTimeout(done, 1800 + line.length * 65); });
    if (url) URL.revokeObjectURL(url);
    if (daily !== me) return;
  }
  endDaily();
  joke(true);
}
listen('daily', ({ payload: d }) => {
  if (d.soon) { endDaily(); say(d.voice ? 'I’m preparing your day. Give me a few minutes.' : 'One moment, I’m collecting your day.', { force: true, act: 'wave' }); return; }
  if (daily && d.ask) return;
  endDaily();
  if (!d.ask) { tell(d.lines); return; }
  // Silent until the user says yes: they may be in a meeting.
  daily = {};
  muse.play('wave');
  ask('Ready for your daily update?', [['Yes', () => { clearTimeout(daily.timer); tell(d.lines); }], ['Later', () => endDaily('later'), 'Ask again in 30 minutes'], ['Not today', () => endDaily('skip')]]);
  daily.timer = setTimeout(() => endDaily('later'), 60e3);
});
const jokes = deck(JOKES), chat = deck(CHAT), touched = deck(TOUCHED), poked = deck(POKED);
/** Tells a joke: the setup, a silence, the punchline, and only then his own reaction. */
const SILENCE = 850;
function joke(force) {
  const [setup, punch, act] = jokes(), mine = {};
  const on = then => { let done = false; const go = () => { if (!done && telling === mine) { done = true; then(); } }; setTimeout(go, 9e3); return go; }; // also if his voice was stopped
  if (!say(setup, { force, after: on(() => setTimeout(() => {
    if (telling !== mine) return;
    say(punch, { force: true, show: `${setup}\n${punch}`, after: on(() => setTimeout(() => { if (telling === mine) muse.play(act); }, 350)) });
    telling = mine;
  }, SILENCE)) })) return false;
  muse.action = null;
  telling = mine;
  return true;
}
listen('joke', () => joke(true));
let nextTeam = 0, nextWhip = Infinity;
const order = deck(BOSS);
/** Shouts at the clones, in good spirits. */
function boss() {
  nextWhip = Date.now() + rand(5, 10) * 60e3;
  if (!crew.n) return say('Where is everybody? I had a whole speech ready.', { force: true, act: 'shake' });
  const quiet = quietUntil;
  say(order(), { force: true, act: 'whip' });
  quietUntil = quiet; // shouting does not use up his turn for reminders and jokes
}
listen('boss', boss);
listen('team', ({ payload: now }) => {
  if (now.n > 1 && now.n > crew.n && Date.now() > nextTeam && say(`Team time! ${now.n} of me are on it.`, { act: 'flutter', aloud: 'Team time! All of me are on it.' })) nextTeam = Date.now() + 3600e3;
  if (!now.n) nextWhip = Infinity;
  else if (!crew.n) nextWhip = Date.now() + rand(15, 40) * 1e3;
  crew = now;
  muse.boss = now.n > 0;
  // Only while the user is there, he is awake, and nothing more important is being said.
  if (Date.now() > nextWhip && state?.active && state.bubbles && state.level < 0.45 && !muse.action && !bubble.classList.contains('on')) boss();
});
listen('agent', e => {
  if (e.payload === 'ask') say('May I? Have a look at our chat.', { force: true, act: 'wave' });
  if (e.payload === 'done') say('Done! It’s in our chat.', { force: true, act: 'hop' });
});
/** Small talk now and then while you work; reminders and greetings go first. */
let nextChat = Date.now() + rand(15, 25) * 60e3;
function chatter() {
  if (Date.now() < nextChat) return;
  const funny = Math.random() < 0.6;
  if (funny ? joke() : say(chat(), { act: 'wave' })) nextChat = Date.now() + rand(25, 45) * 60e3;
}
const span = secs => {
  const m = Math.round(secs / 60), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
};

const said = { stage: 0, nextNag: 0, late: '', hours: 0, day: '' };
function react(s, prev) {
  const now = new Date(), day = now.toDateString();
  if (said.day !== day) { Object.assign(said, { day, hours: Math.floor(s.today / 3600) }); }
  if (s.paused || !s.active) return;
  const gone = prev ? s.last_input - prev.last_input : 0;

  if (!prev) {
    // Do not repeat old reminders after a restart.
    said.stage = s.stages.filter(m => s.strain >= m).length;
    const h = now.getHours();
    say(h < 5 ? 'Up late? I’ll keep you company.' : h < 12 ? 'Good morning! Ready when you are.' : h < 18 ? 'Hi! I’ll be right here.' : 'Good evening! Mind if I sit here?', { act: 'wave' });
    return;
  }
  if (gone >= s.break_secs) {
    said.stage = s.stages.filter(m => s.strain >= m).length;
    const long = prev.lastSession >= 5400, line = long
      ? `${span(prev.lastSession)} in one go! That was solid work.`
      : pick(['Welcome back! I missed you.', 'You’re back! I feel better too.', 'There you are! Nice break?']);
    quietUntil = 0;
    if (!say(line, { act: gone > 1800 ? 'flutter' : 'hop', aloud: long ? 'All that in one go! That was solid work.' : line })) muse.play('hop');
    return;
  }
  const stage = s.stages.filter(m => s.strain >= m).length;
  if (stage > said.stage) {
    said.stage = stage;
    said.nextNag = s.strain + 30;
    if (stage === 1) { muse.play('stretch'); return; }
    quietUntil = 0;
    say(stage === 2
      ? (s.coding ? 'Hey! You’ve been coding for quite a while.' : 'Still working? Let’s stretch for a minute.')
      : 'I can barely keep my eyes open… break?', { act: stage === 2 ? 'stretch' : 'yawn' });
    return;
  }
  said.stage = Math.min(said.stage, stage);
  if (stage >= 2 && s.strain >= said.nextNag) {
    if (say(pick(['Your eyes need a little break too!', 'Water? Window? Tiny walk?', 'Let’s rest for five minutes. I’ll go first.']), { act: 'yawn' })) said.nextNag = s.strain + 30;
    return;
  }
  const hours = Math.floor(s.today / 3600);
  if (hours > said.hours) {
    said.hours = hours;
    if (hours === 4 || hours === 7) { say(`You’ve been super productive today! ${hours} hours so far.`, { act: 'flutter', aloud: 'You’ve been super productive today!' }); return; }
  }
  const night = now.getHours() >= 23 || now.getHours() < 5;
  // One note per night: shift by 5 h so both sides of midnight are the same night.
  const id = new Date(now - 5 * 3600e3).toDateString();
  if (night && said.late !== id && say('It’s getting late. Don’t forget to rest.', { act: 'yawn' })) said.late = id;
  chatter();
}

let heard = 0, played = 0;
listen('state', e => {
  const s = e.payload, prev = state, now = Date.now();
  // The silence between two songs is no reason to take his headphones off.
  if (s.playing) played = now;
  if (s.playing || s.headphones) heard = now;
  const phones = now - heard < 6e3, outfit = phones && s.character === 'adnan' ? 'headphones' : s.outfit;
  s.lastSession = s.session || prev?.lastSession || 0;
  state = s;
  if (s.character !== muse.cast || outfit !== muse.outfit) { muse = castMuse(s.character, outfit, muse); muse.play('wave'); }
  muse.phones = phones; muse.grooving = now - played < 6e3;
  muse.mood.level = s.level;
  muse.mood.focus = s.active && s.coding ? smooth(300, 900, s.session) : 0;
  muse.mood.mode = s.paused ? 'paused' : s.active ? 'work'
    : muse.grooving ? 'break' // watching or listening together
    : s.away > 1200 ? 'sleep' : s.away > s.break_secs ? 'break' : 'idle';
  react(s, prev);
});

// ---- touch ----
let down = null, clicks = 0, timer = 0;
/** Where on Deskling was the click? In rig units. */
function part(e) {
  const k = innerWidth / 240, x = e.clientX / k - 120, y = e.clientY / k - GROUND * 290;
  const headY = muse.headAt;
  if (Math.hypot(Math.abs(x) - 22, y - headY - 1) < 17) return 'eye';
  if (y < headY - 22) return 'head';
  return 'body';
}
/** Talks back to a third of the touches, if speech bubbles are on. */
function answer(line) { if (state?.bubbles && Math.random() < 0.35) say(line(), { force: true }); }
addEventListener('pointerdown', e => { if (e.button === 0 && !bubble.contains(e.target)) down = { x: e.screenX, y: e.screenY, part: part(e) }; });
addEventListener('pointermove', e => {
  if (down && Math.hypot(e.screenX - down.x, e.screenY - down.y) > 5) {
    down = null;
    win.startDragging();
  }
});
addEventListener('pointerup', e => {
  if (e.button !== 0 || !down) return;
  const where = down.part;
  down = null;
  if (++clicks === 1) {
    // Touching the face answers at once; the panel waits to see if this is a double click.
    if (where === 'eye') { muse.play('poke'); answer(poked); }
    if (where === 'head') { muse.play('pat'); muse.emit('heart', 3); answer(touched); }
    timer = setTimeout(() => { clicks = 0; if (where === 'body') invoke('show', { label: 'panel' }); }, 260);
  } else {
    clearTimeout(timer); clicks = 0;
    invoke('show', { label: 'dash' });
  }
});
addEventListener('contextmenu', e => { e.preventDefault(); invoke('pet_menu'); });

let lastX = null, still = 0;
win.onMoved(({ payload }) => {
  if (lastX !== null) muse.drag((payload.x - lastX) / devicePixelRatio);
  lastX = payload.x;
  clearTimeout(still);
  still = setTimeout(() => { lastX = null; if (!muse.action) muse.play('shake'); }, 300);
});
