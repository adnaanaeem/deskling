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

let busy = false, thinking = null;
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

listen('agent', ({ payload: e }) => {
  if (e.k === 'text') { add(el('p', 'muse', e.text)); if (busy) setBusy(true); }
  if (e.k === 'ask') ask(e);
  if (e.k === 'gone') close(e.id, 'No longer needed');
  if (e.k === 'done' && e.more) { if (!cards.size) setBusy(true, 'My helpers are still working…'); }
  else if (e.k === 'done') { closeAll('No longer needed'); setBusy(false); if (e.error) add(el('p', 'note', e.error)); }
});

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
  text.value = '';
  setBusy(true);
  localStorage.folder = folder.value = folder.value.trim();
  invoke('chat_send', { folder: folder.value, text: message }).catch(fail);
});
text.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) $('form').requestSubmit(); }
});
$('new').addEventListener('click', () => invoke('chat_stop', { forget: true }).then(() => location.reload(), fail));

if (localStorage.folder) folder.value = localStorage.folder;
else invoke('home').then(h => { folder.value = h; });
