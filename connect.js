/* Connect your games: every account you can connect, in one place. It opens by itself on the first start, and later from the home menu,
   the Library and Settings. The forms are the ones of the Achievements tabs (PROV in index.html). */
(() => {
  const ROWS = [
    ['steam', 'All your Steam games, with playtime and achievements. Needs a free key from Steam.'],
    ['xbox', 'Your Xbox and Game Pass games and achievements. Unofficial: goes through xbl.io, which has a free plan.'],
    ['epic', 'Your Epic achievements. Unofficial: reads your public Epic profile.'],
    ['psn', 'Your PlayStation games and trophies. Unofficial, so read the note there first.'],
    ['gog', 'Your GOG games and achievements. Reads your public GOG profile.'],
    ['ra', 'Achievements in emulated games.'],
  ];
  let m = null, me = null, last = '';   // me: the Steam account on this PC
  const isOn = (id) => R[id].connected || (S.lib.connected || []).includes(id), any = () => ROWS.some(([id]) => isOn(id));
  const box = () => m && m.querySelector('.mbox');
  /** Who is signed in to Steam on this PC, so nobody has to look up a number. */
  async function steamMe() {
    if (me) return me;
    try {
      const s = await call(window.api.adder.state()), a = (s.accounts || []).find((x) => x.id === s.accountId);
      if (a && /^\d+$/.test(a.id)) me = { name: a.name, id: String(76561197960265728n + BigInt(a.id)) };
    } catch { /* then it's typed in */ }
    return me;
  }
  /** Fills in your profile on a Steam form, unless something is there already. */
  async function fill(at) {
    const who = await steamMe(), i = at.querySelector('#f_profile');
    if (!who || !i || !i.isConnected || i.value) return;
    i.value = who.id; i.parentNode.insertAdjacentHTML('afterend', `<div class="hint" data-filled>That's ${esc(who.name)}, the Steam account on this PC. Change it if you use another one.</div>`);
  }
  const row = ([id, says]) => {
    const on = isOn(id), here = id === 'steam' && !on && me ? `<em>${esc(me.name)} is signed in to Steam on this PC.</em>` : id === 'epic' && !on && (S.lib.games || []).some((g) => g.source === 'epic') ? '<em>Your Epic games are here already. This adds their achievements.</em>' : '';
    return `<li class="${on ? 'on' : ''}"><div><b>${esc(PROV[id].title)}</b><span>${says}</span>${here}</div>${on ? `<strong>${icon('check')} Connected</strong>` : `<button class="pick ${id === 'steam' ? '' : 'alt '}inline" data-to="${id}" aria-label="Connect ${esc(PROV[id].title)}">Connect</button>`}</li>`;
  };
  function list(focus) {
    const b = box(); if (!b) return;
    const n = libGames().length;
    b.innerHTML = `<h2>Connect your games</h2><p class="cnlede">Lodestar can only show the games of accounts you connect. Pick the ones you use and skip the rest. It only reads your games and achievements.</p>
      <ul class="cnlist">${ROWS.map(row).join('')}</ul>
      <div class="cnend"><p>${n ? `${plural(n, 'game')} in your library so far. ` : ''}You can come back here from the home menu.</p><button class="pick ${any() ? '' : 'alt '}inline" data-close>${any() ? 'Done' : 'Not now'}</button></div>`;
    b.scrollTop = 0; b.querySelectorAll('[data-to]').forEach((x) => x.onclick = () => form(x.dataset.to));
    const f = (focus && b.querySelector(`[data-to="${focus}"]`)) || b.querySelector('[data-to]') || b.querySelector('[data-close]'); f.focus({ preventScroll: true });
  }
  function form(id) {
    const b = box(); if (!b) return; last = id;
    b.innerHTML = `<button class="cnback">${icon('chev-left')} All accounts</button><div class="form cnform">${connectForm(id)}</div>`;
    b.scrollTop = 0; b.querySelector('.cnback').onclick = () => list(id); wireConnect(id, b);
    const i = b.querySelector('input'); if (i) i.focus({ preventScroll: true });
  }
  async function open(id) {
    if (m) return;
    m = lModal('cnbox', 'Connect your games', ''); const mine = m;
    m.onclosed = () => { m = null; if (S.prefs.firstConnect) { S.prefs.firstConnect = false; setPref({ connectSeen: true }); } if (V.cur === 'ach') renderAll(); else if (V.cur === 'lib') renderLib(); renderHubFoot(); };
    list(); await steamMe(); if (m !== mine) return;
    if (id) form(id); else if (box().querySelector('.cnlist')) list();
  }
  /** An account was just connected. In this window you go on with the next one. */
  async function done(id) { await loadLibrary(); if (m && last === id && !box().querySelector('.cnlist')) list(); else renderHubFoot(); }
  /** The first start: nothing is connected, and it was never offered. */
  const first = () => { if (S.prefs.firstConnect && !any() && !document.body.classList.contains('bigpic')) open(); };
  /** The strip on the Library page: Steam is on this PC, but its games aren't here. */
  const strip = () => (S.prefs.connectHush || isOn('steam') || !(V.sum && V.sum.steamFound) ? '' : `<div class="cnstrip"><span><b>Your Steam games aren't here yet</b><small>Connect Steam to see your whole Steam library, with playtime and achievements.</small></span><button class="pick inline" data-cn="steam">Connect Steam</button><button class="cnx" data-cn="hush" aria-label="Don't show this again" title="Don't show this again">×</button></div>`);
  const wire = (el) => el.querySelectorAll('[data-cn]').forEach((b) => b.onclick = () => { if (b.dataset.cn === 'steam') return open('steam'); setPref({ connectHush: true }); renderLib(); });
  window.Connect = { open, done, first, fill, strip, wire, any, get on() { return !!m; } };
})();
