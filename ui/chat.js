'use strict';
// The chat with Claude. This page can approve commands, so text only ever goes in as text, never as HTML.
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const $ = id => document.getElementById(id);
const log = $('log'), folder = $('folder'), text = $('text'), go = $('go');
const WHAT = {
  Read: 'read a file', Glob: 'look for files', Grep: 'search inside files', Edit: 'change a file', Write: 'write a file',
  Bash: 'run a command', PowerShell: 'run a command', WebSearch: 'search the web', WebFetch: 'open a web page', Agent: 'start a helper',
};

const el = (tag, cls, content) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: content ?? '' });
function add(node) {
  // A waiting question stays in view until it is answered.
  const atEnd = !waiting() && log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  log.append(node);
  if (atEnd) log.scrollTop = log.scrollHeight;
  return node;
}

let last = '', busy = false, thinking = null;
function setBusy(on, why = 'Thinking…') {
  busy = on;
  go.textContent = on ? 'Stop' : 'Send';
  folder.disabled = on;
  thinking?.remove();
  thinking = on ? add(el('p', 'note', why)) : null;
}

/** Characters that could make a command look like something else are spelled out. */
const plain = s => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
  c => `⟨U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`);

const cards = new Map();
const waiting = () => cards.values().next().value;
function ask({ id, tool, input, helper }) {
  const card = el('section', 'ask'), list = el('dl'), row = el('div', 'row');
  card.append(el('h2', '', `${helper ? 'My helper wants' : 'I want'} to ${WHAT[tool] ?? `use ${tool}`}`), list, row);
  // Everything that was asked, not a summary: the summary is written by the model.
  for (const [k, v] of Object.entries(input ?? {})) {
    const dd = el('dd');
    dd.append(el('pre', '', plain(typeof v === 'string' ? v : JSON.stringify(v, null, 2))));
    list.append(el('dt', '', k.replaceAll('_', ' ')), dd);
  }
  const no = el('button', '', 'No'), yes = el('button', 'main', 'Allow once');
  row.append(no, yes);
  for (const [b, allow] of [[no, false], [yes, true]]) {
    b.type = 'button';
    b.onclick = () => { close(id, allow ? 'Allowed' : 'Not allowed'); invoke('chat_answer', { id, allow }).catch(fail); };
  }
  // A click meant for something else must not land on a card that just appeared.
  yes.disabled = true;
  setTimeout(() => { yes.disabled = false; }, 700);
  thinking?.remove(); thinking = null;
  add(card);
  cards.set(id, card);
}
function close(id, result) {
  const card = cards.get(id);
  if (!card) return;
  cards.delete(id);
  card.classList.add('over');
  card.querySelector('.row').replaceWith(el('p', 'note', result));
  if (busy && !cards.size) setBusy(true);
  waiting()?.scrollIntoView({ block: 'nearest' });
}
const closeAll = why => [...cards.keys()].forEach(id => close(id, why));
const fail = e => { closeAll('Stopped'); setBusy(false); add(el('p', 'note', String(e))); };

// ---- signing in: always in Claude Code's own window, never here ----
const PLANS = { pro: 'Pro', max: 'Max', ultra: 'Ultra', team: 'Team', enterprise: 'Enterprise' };
/** Set outside Claude Code's sign-in, so signing in there would not replace it. */
const outside = s => ['oauth_token', 'third_party'].includes(s.method) || ['ANTHROPIC_API_KEY', 'apiKeyHelper'].includes(s.key);
function pays(s) {
  if (s.state !== 'in') return '';
  if (s.method === 'claude.ai') return ` and counts towards your Claude ${PLANS[s.plan] ?? ''} plan`.replace('  ', ' ');
  if (s.method === 'oauth_token') return ' and counts towards your Claude plan';
  if (s.method === 'third_party') return ' and is billed by your cloud provider';
  return ' and is billed to your Anthropic API account by use';
}

let sign = null;
/** Shows what is missing, if anything. `refused` is what Claude said when it did not accept the sign-in. */
async function check(refused) {
  const s = await invoke('chat_status').catch(() => ({ state: 'unknown' }));
  $('pays').textContent = pays(s);
  sign?.remove(); sign = null;
  if (!refused && s.state !== 'out' && s.state !== 'missing') return;
  sign = el('section', 'ask sign');
  const row = el('div', 'row');
  const button = (name, act, main) => {
    const b = el('button', main ? 'main' : '', name);
    b.type = 'button';
    b.onclick = () => { row.querySelectorAll('button').forEach(x => { x.disabled = true; }); act(); };
    row.append(b);
  };
  const lines = (title, ...text) => sign.append(el('h2', '', title), ...text.map(t => el('p', '', t)));
  if (s.state === 'missing') {
    lines('I need Claude Code', 'I talk through Anthropic’s Claude Code, and it isn’t on this computer yet. Install it from this page, then come back:');
    sign.append(el('code', '', 'https://code.claude.com/docs/en/setup'));
    button('Check again', () => check(), true);
  } else if (s.state === 'in' && outside(s)) {
    lines('Claude didn’t accept your key', refused, `It is set outside Deskling${s.key ? ` (${s.key})` : ''}. Correct it there, then start Deskling again.`);
  } else {
    const go = api => invoke('chat_login', { api }).then(() => check(), e => { fail(e); check(); });
    lines(s.state === 'in' ? 'Please sign in again' : 'Sign in to Claude Code', 'This opens Claude Code’s own sign-in in a new window and your browser. I never see your password or key.');
    button('Claude plan', () => go(false), true);
    button('API account', () => go(true));
  }
  sign.append(row);
  add(sign);
  sign.scrollIntoView({ block: 'nearest' });
}

listen('agent', ({ payload: e }) => {
  if (e.k === 'text') { add(el('p', 'muse', e.text)); if (busy) setBusy(true); }
  if (e.k === 'ask') ask(e);
  if (e.k === 'auth') { closeAll('Stopped'); setBusy(false); text.value ||= last; check(e.text); }
  if (e.k === 'gone') close(e.id, 'No longer needed');
  if (e.k === 'done' && e.more) { if (!cards.size) setBusy(true, 'My helpers are still working…'); }
  else if (e.k === 'done') { closeAll('No longer needed'); setBusy(false); if (e.error) add(el('p', 'note', e.error)); }
});

/** Another account is signed in now: it only sees this conversation if the user says so. */
function switched(message) {
  setBusy(false);
  const card = el('section', 'ask'), row = el('div', 'row');
  card.append(el('h2', '', 'You switched Claude accounts'), el('p', '', 'Start a new chat, or carry on here? If you carry on, the new account sees this conversation.'), row);
  for (const [name, carry] of [['Carry on here', true], ['New chat', false]]) {
    const b = el('button', carry ? '' : 'main', name);
    b.type = 'button';
    b.onclick = () => { card.remove(); if (!carry) log.replaceChildren(el('p', 'me', message)); send(message, carry); check(); };
    row.append(b);
  }
  add(card);
  card.scrollIntoView({ block: 'nearest' });
}
function send(message, carry) {
  setBusy(true);
  invoke('chat_send', { folder: folder.value, text: message, carry }).then(sent => { if (!sent) switched(message); }, e => { fail(e); check(); });
}

$('form').addEventListener('submit', async ev => {
  ev.preventDefault();
  if (busy) {
    busy = false; // so that closing the cards does not show "Thinking" again
    closeAll('Stopped');
    setBusy(false);
    add(el('p', 'note', 'Stopped. Everything I was running has ended.'));
    return invoke('chat_stop', { forget: false }).catch(fail);
  }
  const message = text.value.trim();
  if (!message) return;
  add(el('p', 'me', message)); log.scrollTop = log.scrollHeight;
  last = message; text.value = '';
  localStorage.folder = folder.value = folder.value.trim();
  send(message);
});
text.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) $('form').requestSubmit(); }
});
$('new').addEventListener('click', () => invoke('chat_stop', { forget: true }).then(() => location.reload(), fail));

check();
if (localStorage.folder) folder.value = localStorage.folder;
else invoke('home').then(h => { folder.value = h; });
