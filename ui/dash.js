'use strict';
let stats = null;

// ---- a live Deskling in the header, in the same mood as the one on the desktop ----
let muse = castMuse('adnan', 'hoodie');
const cv = $('muse'), cx = cv.getContext('2d');
let last = 0;
function draw(now) {
  requestAnimationFrame(draw);
  if (now - last < 32) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  muse.update(dt);
  const w = Math.round(cv.clientWidth * devicePixelRatio), h = Math.round(cv.clientHeight * devicePixelRatio);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const k = w / 240;
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, w, h);
  cx.setTransform(k, 0, 0, k, w / 2, h - 10 * k);
  muse.draw(cx, k);
}
requestAnimationFrame(draw);
addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect();
  muse.cursor = { x: clamp((e.clientX - r.left - r.width / 2) / 400, -1, 1), y: clamp((e.clientY - r.top - r.height / 2) / 300, -1, 1) };
});
cv.onclick = () => { muse.play('pat'); muse.emit('heart', 3); };

// ---- overview ----
$('legend').append(...PARTS.map(([n, c]) => {
  const s = el('span'), i = el('i');
  i.style.background = c; s.append(i, n);
  return s;
}));

async function refresh() {
  const [s, { cfg }] = await Promise.all([invoke('get_stats'), invoke('get_config')]);
  stats = s;
  muse = castMuse(cfg.character, cfg.outfit, muse);
  muse.mood.level = s.level;
  muse.mood.mode = !s.tracking ? 'paused' : s.session.secs == null ? 'break' : 'work';
  [$('head').textContent, $('sub').textContent] = headline(s);
  meter($('meter'), s, cfg.stages);
  rows($('today'), [
    ['Laptop on', dur(s.on)], ['Active', dur(s.active)], ['Keyboard and mouse moving', dur(s.hands)], ['Idle', dur(s.idle)],
    ['Times you came back', s.returns], ['Last activity', clock(s.last_input)],
  ]);
  rows($('sessions'), [
    ['Current session', dur(s.session.secs)], ['Started', clock(s.session.start)], ['Sessions today', s.session.count],
    ['Average', dur(s.session.avg)], ['Longest', dur(s.session.longest)],
  ]);
  rows($('breaks'), [
    ['Since last break', s.breaks.since == null ? 'No break yet' : dur(s.breaks.since)], ['Breaks today', s.breaks.count],
    ['Average break', s.breaks.count ? dur(s.breaks.avg) : '–'], ['Total break time', dur(s.breaks.total)],
    ['One break per', s.breaks.count ? `${dur(s.active / s.breaks.count)} of work` : '–'],
    ['Suggested', s.next_break < 60 ? `Now, ${s.break_len} min` : `In ${dur(s.next_break)}`],
    ['Working too long', s.too_long ? 'Yes' : 'No'],
  ]);
  rows($('claude'), [
    ['Today', dur(s.claude.total)], ['Current session', s.claude.current == null ? 'Not active' : dur(s.claude.current)],
    ['Sessions', s.claude.sessions], ['Average session', dur(s.claude.avg)], ['Longest session', dur(s.claude.longest)],
    ['Opened or returned to', `${s.claude.opens}×`], ['With Claude Code (estimate)', dur(s.claude.code)], ['Other coding apps', dur(s.coding_other)],
  ]);

  const max = Math.max(1, ...s.apps.map(a => a.secs));
  $('apps').replaceChildren(...(s.apps.length ? s.apps.slice(0, 9).flatMap(a => {
    const track = el('div', 'track'), bar = el('i', a.name.startsWith('Claude') ? 'claude' : a.coding ? 'coding' : '');
    bar.style.width = `${a.secs / max * 100}%`;
    track.append(bar);
    return [el('span', '', a.name), track, el('b', '', dur(a.secs)), el('span', 'soft', `${a.visits}×`)];
  }) : [el('p', 'soft', 'No apps recorded yet today.')]));

  weekChart($('week'), s.week, 150);
  const line = (cells, tag) => { const r = el('tr'); r.append(...cells.map((c, i) => el(i ? tag : 'th', '', c))); return r; };
  const head = el('thead'), body = el('tbody');
  head.append(line(['Day', 'Active', ...PARTS.map(p => p[0])], 'th'));
  body.append(...s.week.map(d => line([weekday(d.day, 'long'), dur(d.active), ...PARTS.map(p => dur(Math.max(0, p[2](d))))], 'td')));
  $('table').replaceChildren(head, body);

  const total = s.week.reduce((a, d) => a + d.active, 0);
  $('busiest').textContent = total ? `Your busiest hour this week is ${topHour(s.week)}. ${dur(total)} active in seven days.` : 'Deskling needs a little time to learn your rhythm.';
  const cells = [el('span')];
  for (let h = 0; h < 24; h++) cells.push(el('span', '', h % 6 ? '' : String(h)));
  for (const [i, d] of s.week.entries()) {
    cells.push(el('span', '', i === 6 ? 'Today' : weekday(d.day)));
    d.hours.forEach((v, h) => {
      const c = el('i');
      if (v) c.style.background = `color-mix(in srgb, var(--rose) ${Math.round(18 + 82 * Math.min(1, v / 3600))}%, var(--bg))`;
      tip(c, `${weekday(d.day, 'long')}, ${hour(h)}\n${dur(v)} active`);
      cells.push(c);
    });
  }
  $('heat').replaceChildren(...cells);
}

// ---- settings ----
const form = $('form'), f = form.elements;
let cfg = null;
async function loadSettings() {
  const r = await invoke('get_config');
  cfg = r.cfg;
  for (const [k, list] of [['character', r.characters], ['outfit', r.outfits]]) f[k].replaceChildren(...list.map(([id, name]) => new Option(name, id, false, id === cfg[k])));
  f.outfit.disabled = cfg.character !== 'adnan';
  cfg.stages.forEach((m, i) => { f[`s${i}`].value = m; });
  for (const k of ['rest_min', 'idle_secs', 'break_min', 'size', 'videos']) f[k].value = cfg[k];
  for (const k of ['bubbles', 'voice', 'clones', 'thoughts', 'hide_fullscreen', 'paused', 'daily', 'daily_claude']) f[k].checked = cfg[k];
  f.autostart.checked = r.autostart;
  $('chat-note').hidden = !r.chat;
  $('daily-claude').hidden = !r.chat;
  if (r.live) { $('live-get').hidden = true; $('live-note').textContent = 'Ready. Switch on Talk out loud to hear it'; }
  const seen = [...new Set([...cfg.excluded, ...(stats?.apps.map(a => a.name) ?? [])])].sort();
  $('exclude').replaceChildren(...seen.map((name, i) => {
    const l = el('label'), t = el('span', '', name), box = el('input');
    if (!i) l.style.borderTop = '1px solid var(--line)';
    t.append(el('small', '', 'Record time in this app'));
    box.type = 'checkbox'; box.name = 'app'; box.value = name; box.checked = !cfg.excluded.includes(name);
    l.append(t, box);
    return l;
  }));
}
form.onsubmit = async e => {
  e.preventDefault();
  const n = k => Math.round(Number(f[k].value));
  const next = {
    ...cfg, stages: [n('s0'), n('s1'), n('s2')], rest_min: n('rest_min'), idle_secs: n('idle_secs'), break_min: n('break_min'),
    character: f.character.value, outfit: f.outfit.value, size: Number(f.size.value), bubbles: f.bubbles.checked, voice: f.voice.checked, clones: f.clones.checked, thoughts: f.thoughts.checked, hide_fullscreen: f.hide_fullscreen.checked, paused: f.paused.checked,
    daily: f.daily.checked, daily_claude: f.daily_claude.checked, videos: f.videos.value.trim().replace(/^"|"$/g, ''),
    excluded: [...form.querySelectorAll('[name=app]')].filter(b => !b.checked).map(b => b.value),
  };
  try {
    await invoke('set_config', { cfg: next, autostart: f.autostart.checked });
    $('saved').textContent = 'Saved';
    await refresh();
  } catch (err) {
    $('saved').textContent = String(err);
  }
  await loadSettings(); // show what was really stored
};
$('live-get').onclick = async () => {
  const b = $('live-get'), note = $('live-note');
  b.disabled = true; note.textContent = 'Downloading. This takes a few minutes, and you can keep working';
  try { await invoke('voice_install'); b.hidden = true; note.textContent = 'Ready. Switch on Talk out loud to hear it'; }
  catch (err) { b.disabled = false; note.textContent = String(err); }
};
form.oninput = () => { $('saved').textContent = ''; f.outfit.disabled = f.character.value !== 'adnan'; };

function tab(hash) {
  const set = hash === '#settings';
  $('over').hidden = set; $('set').hidden = !set;
  $('t-over').setAttribute('aria-pressed', !set); $('t-set').setAttribute('aria-pressed', set);
  if (set) loadSettings();
}
$('t-over').onclick = () => tab('');
$('t-set').onclick = () => tab('#settings');
window.__TAURI__.event.listen('tab', e => tab(e.payload));

every(5000, refresh).then(() => tab(location.hash));
