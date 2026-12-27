'use strict';
const { invoke } = window.__TAURI__.core;
const closeWindow = () => window.__TAURI__.window.getCurrentWindow().close();
const $ = id => document.getElementById(id);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // never innerHTML: app names are outside data
  return e;
}
function dur(secs) {
  if (secs == null) return '–';
  if (secs > 0 && secs < 60) return '< 1 min';
  const m = Math.round(secs / 60), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
const clock = t => t ? new Date(t * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '–';
const hour = h => new Date(2020, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });
const weekday = (t, style = 'short') => new Date(t * 1000).toLocaleDateString([], { weekday: style });

function rows(target, list) {
  target.replaceChildren(...list.map(([k, v]) => {
    const d = el('div');
    d.append(el('dt', '', k), el('dd', '', v));
    return d;
  }));
}

const feeling = level => level < 0.13 ? 'Fresh' : level < 0.45 ? 'A little tired' : level < 0.8 ? 'Sleepy' : 'Exhausted';

function headline(s) {
  if (!s.tracking) return ['Monitoring is paused', 'Deskling has its eyes covered. Nothing is being recorded.'];
  if (s.session.secs == null) return ['You’re on a break', `Deskling feels ${feeling(s.level).toLowerCase()}.`];
  const next = s.too_long ? `That’s a long stretch. Take about ${s.break_len} min off.`
    : s.next_break < 60 ? `A good moment for a ${s.break_len} min break.`
    : `Next break in about ${dur(s.next_break)}.`;
  return [`${dur(s.session.secs)} without a break`, next];
}

function meter(target, s, stages) {
  const max = stages[2] + 60;
  const fill = el('i');
  fill.style.width = `${Math.min(100, s.strain / max * 100)}%`;
  const ticks = stages.map((m, i) => {
    const t = el('span', '', ['tired', 'sleepy', 'exhausted'][i]);
    t.style.left = `${m / max * 100}%`;
    return t;
  });
  target.replaceChildren(fill, ...ticks);
  target.setAttribute('role', 'meter');
  target.setAttribute('aria-label', 'Tiredness');
  target.setAttribute('aria-valuenow', Math.round(s.level * 100));
  target.setAttribute('aria-valuetext', feeling(s.level));
}

const PARTS = [
  ['Claude', 'var(--rose)', d => d.claude],
  ['Other coding', 'var(--amber)', d => d.coding - d.claude],
  ['Everything else', 'var(--violet)', d => d.active - d.coding],
];
function weekChart(target, week, height) {
  const max = Math.max(3600, ...week.map(d => d.active));
  target.replaceChildren(...week.map((d, i) => {
    const day = el('div', i === 6 ? 'day today' : 'day'), bar = el('div', 'bar');
    bar.style.height = `${height}px`;
    for (const [, color, f] of [...PARTS].reverse()) {
      const v = Math.max(0, f(d)), px = v / max * (height - 4);
      if (px < 1) continue;
      const seg = el('i');
      seg.style.cssText = `height:${px}px;background:${color}`;
      bar.append(seg);
    }
    day.append(bar, el('span', '', i === 6 ? 'Today' : weekday(d.day)));
    tip(day, `${weekday(d.day, 'long')}: ${dur(d.active)} active\n` + PARTS.map(([n, , f]) => `${n}: ${dur(Math.max(0, f(d)))}`).join('\n'));
    return day;
  }));
}

/** Active seconds per hour of the day, over the week. */
const byHour = week => Array.from({ length: 24 }, (_, h) => week.reduce((a, d) => a + d.hours[h], 0));
function topHour(week) {
  const h = byHour(week), i = h.indexOf(Math.max(...h));
  return h[i] ? `${hour(i)} – ${hour((i + 1) % 24)}` : '–';
}

const tipBox = document.body.appendChild(el('div'));
tipBox.id = 'tip';
function tip(target, text) {
  target.onpointermove = e => {
    tipBox.textContent = text;
    tipBox.classList.add('on');
    const r = tipBox.getBoundingClientRect();
    tipBox.style.left = `${Math.min(innerWidth - r.width - 6, Math.max(6, e.clientX - r.width / 2))}px`;
    tipBox.style.top = `${e.clientY - r.height - 12 < 4 ? e.clientY + 18 : e.clientY - r.height - 12}px`;
  };
  target.onpointerleave = () => tipBox.classList.remove('on');
}

async function every(ms, fn) {
  await fn();
  setInterval(() => { if (!document.hidden) fn(); }, ms);
}
