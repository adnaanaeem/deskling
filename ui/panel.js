'use strict';
$('dash').onclick = () => invoke('show', { label: 'dash' });
$('settings').onclick = () => invoke('show', { label: 'settings' }).then(() => closeWindow());
$('chat').onclick = () => invoke('show', { label: 'chat' }).then(() => closeWindow());
const showMute = on => { const b = $('mute'); b.textContent = on ? '🔊' : '🔇'; b.title = b.ariaLabel = on ? 'Mute his voice' : 'Let him talk'; b.onclick = () => { invoke('set_voice', { on: !on }); showMute(!on); }; };
addEventListener('keydown', e => { if (e.key === 'Escape') closeWindow(); });

every(5000, async () => {
  const [s, { cfg, chat }] = await Promise.all([invoke('get_stats'), invoke('get_config')]);
  $('chat').hidden = !chat;
  showMute(cfg.voice);
  [$('head').textContent, $('sub').textContent] = headline(s);
  meter($('meter'), s, cfg.stages);
  const app = name => s.apps.find(a => a.name === name)?.secs ?? 0;
  rows($('today'), [
    ['Laptop on', dur(s.on)],
    ['Active', dur(s.active)],
    ['Breaks', s.breaks.count ? `${s.breaks.count}, ${dur(s.breaks.total)}` : 'None yet'],
    ['Tiredness', feeling(s.level)],
  ]);
  const other = s.apps.filter(a => !['Claude', 'Claude Code', 'Android Studio', 'VS Code'].includes(a.name)).slice(0, 2);
  rows($('code'), [
    ['Claude', s.claude.sessions ? `${dur(s.claude.total)} in ${s.claude.sessions} session${s.claude.sessions > 1 ? 's' : ''}` : 'Not today'],
    ['Android Studio', dur(app('Android Studio'))],
    ['VS Code', dur(app('VS Code'))],
    ...other.map(a => [a.name, dur(a.secs)]),
  ]);
  rows($('insight'), [
    ['Longest session', dur(s.session.longest)],
    ['Average session', dur(s.session.avg)],
    ['One break per', s.breaks.count ? `${dur(s.active / s.breaks.count)} of work` : '–'],
    ['Busiest hour this week', topHour(s.week)],
  ]);
  weekChart($('week'), s.week, 46);
});
