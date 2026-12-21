/* Lodestar: the "Add to Steam" screen. The Steam games adder itself runs in the main process
 * (adder/); this screen asks it for things through window.api.adder and redraws from the events it
 * sends back. It lives in its own shadow root, so its styles (adder.css) and the achievement side's
 * never mix, while the theme colors and fonts flow in through CSS variables.
 *
 *   AdderUI.mount({ host, chipSlot, api, hooks })   once, at start
 *   AdderUI.show() / AdderUI.hide()                 when the screen comes and goes
 *   AdderUI.state()                                 last state from the adder (or null)
 *   AdderUI.subscribe(fn)                           called after every change that was drawn
 *   AdderUI.drop(paths)                             same as dropping these files or folders on the screen
 *
 * hooks: still(), title(text), celebrate(), changed(state), scrolled(isScrolled)
 * Nothing runs until mount() is called. */
window.AdderUI = (() => {
  'use strict';

  const KINDS = ['cover', 'hero', 'logo', 'wide', 'icon'];
  const KIND_LABEL = { cover: 'Cover', hero: 'Background', logo: 'Logo', wide: 'Banner', icon: 'Icon' };
  const KIND_WORD = { cover: 'cover', hero: 'background', logo: 'logo', wide: 'banner', icon: 'icon' };

  let A = null;            // window.api.adder
  let hooks = {};
  let host = null, root = null, scroller = null, main = null, layer = null, toasts = null, bannersEl = null, dockSlot = null, chipSlot = null;
  let visible = false;
  let pathForFile = null;
  const listeners = new Set();
  const still = () => { try { return !!(hooks.still && hooks.still()); } catch { return false; } };

  // ------------------------------------------------------------------ DOM helpers

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    append(el, kids);
    return el;
  }

  /** Replace an element's content. Unlike replaceChildren, empty pieces are skipped, not shown as "null". */
  function put(el, ...kids) {
    el.replaceChildren();
    return append(el, kids);
  }

  function append(el, kids) {
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false || kid === '') continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  const SVGNS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    folder: 'M3.5 7.5a2 2 0 0 1 2-2h3.7l2 2.2h7.3a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
    app: 'M4.5 5h15a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3.5 9h17M6.5 7h.01M9 7h.01',
    check: 'M5 12.5l4.2 4.2L19 7',
    x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
    search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.4 15.4L20 20',
    up: 'M12 19V5M6.5 10.5L12 5l5.5 5.5',
    drive: 'M3.5 14l2.1-7.2a1.6 1.6 0 0 1 1.5-1.2h9.8a1.6 1.6 0 0 1 1.5 1.2l2.1 7.2v3.9a1.6 1.6 0 0 1-1.6 1.6H5.1a1.6 1.6 0 0 1-1.6-1.6zM3.5 14h17M16.5 16.8h.01',
    desktop: 'M3.5 5h17v11h-17zM9 20h6M12 16v4',
    downloads: 'M12 4v11M7 10.5l5 5 5-5M5 19.5h14',
    documents: 'M7 3.5h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM14 3.5v4h4M9 12.5h6M9 16h6',
    games: 'M6.5 8.5h11a3.6 3.6 0 0 1 3.5 4.4l-.8 3.4a2 2 0 0 1-3.5.8L15 15H9l-1.7 2.1a2 2 0 0 1-3.5-.8L3 12.9a3.6 3.6 0 0 1 3.5-4.4zM8 10.8v2.6M6.7 12.1h2.6M15.5 11.4h.01M17.2 13h.01',
    clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2',
    warn: 'M12 4.2L21 19.5H3zM12 10v4.2M12 16.9h.01',
    info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 11v5M12 8h.01',
    chev: 'M6.5 9.5l5.5 5.5 5.5-5.5',
    external: 'M14 4h6v6M20 4l-8.5 8.5M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13',
    undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    refresh: 'M19.5 9.5A8 8 0 0 0 5.3 7.3L4 8.6M4 4.5v4h4M4.5 14.5a8 8 0 0 0 14.2 2.2l1.3-1.3M20 19.5v-4h-4',
    plus: 'M12 5v14M5 12h14',
    key: 'M7.5 16.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11.5 12.5H21M18 12.5v3M15 12.5v2',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
    archive: 'M3.5 5h17v4h-17zM5 9v10h14V9M10 13h4',
    library: 'M4.5 4.5h3v15h-3zM10.5 4.5h3v15h-3zM16 6l2.9-.8 3 13.6-2.9.8z',
    big: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
    small: 'M4 4h3.6v3.6H4zM10.2 4h3.6v3.6h-3.6zM16.4 4H20v3.6h-3.6zM4 10.2h3.6v3.6H4zM10.2 10.2h3.6v3.6h-3.6zM16.4 10.2H20v3.6h-3.6zM4 16.4h3.6V20H4zM10.2 16.4h3.6V20h-3.6zM16.4 16.4H20V20h-3.6z',
    drop: 'M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3',
  };

  function icon(name, cls = 'i') {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', ICONS[name] || '');
    svg.append(p);
    return svg;
  }

  /** Play an element's closing animation, then remove it. */
  function leave(el) {
    if (!el || !el.isConnected || el.classList.contains('closing')) return;
    el.classList.add('closing');
    const done = () => el.remove();
    el.addEventListener('animationend', (e) => { if (e.target === el) done(); });
    setTimeout(done, 450);
  }

  function busy(button, on, label) {
    if (on) {
      if (button._orig) return;
      button._orig = [...button.childNodes];
      button.disabled = true;
      button.replaceChildren(h('span', { class: 'spinner' }), label || button.textContent);
    } else if (button._orig) {
      button.disabled = false;
      button.replaceChildren(...button._orig);
      button._orig = null;
    }
  }

  /** The element that really has focus, looking inside shadow roots. */
  function deepActive() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }
  const activeIn = () => (root ? root.activeElement : null);

  // ------------------------------------------------------------------ text helpers

  function baseName(p) {
    if (!p) return '';
    const s = String(p).replace(/[\\/]+$/, '');
    const i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/'));
    return (i >= 0 ? s.slice(i + 1) : s) || s;
  }
  function relPath(p, folder) {
    if (folder && p.toLowerCase().startsWith(folder.toLowerCase().replace(/[\\/]+$/, '') + '\\')) {
      return p.slice(folder.replace(/[\\/]+$/, '').length + 1);
    }
    return p;
  }
  function tailPath(p, parts) {
    const bits = String(p || '').split(/[\\/]+/).filter(Boolean);
    return bits.slice(-parts).join('\\');
  }
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const andList = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
  function relTime(sec) {
    if (!sec) return '';
    const diff = Date.now() / 1000 - sec;
    if (diff < 90) return 'just now';
    if (diff < 3600) return `${Math.round(diff / 60)} minutes ago`;
    if (diff < 86400) { const n = Math.round(diff / 3600); return `${n} hour${n === 1 ? '' : 's'} ago`; }
    const d = Math.round(diff / 86400);
    if (d === 1) return 'yesterday';
    if (d < 30) return `${d} days ago`;
    return 'on ' + new Date(sec * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0)} MB`;
    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  }
  function hue(name) {
    let x = 0;
    for (const ch of String(name)) x = (x * 31 + ch.codePointAt(0)) >>> 0;
    return ['gold', 'teal', 'rose', 'blue'][x % 4];
  }
  function titleCard(name) {
    return h('div', { class: 'titlecard', 'data-hue': hue(name) }, h('span', { text: name }));
  }
  function verifiedMark() {
    return h('span', { class: 'verified', title: 'Verified on SteamGridDB' }, icon('check'), 'Verified');
  }

  // ------------------------------------------------------------------ talking to the adder

  class ApiError extends Error {
    constructor(message, status) { super(message); this.status = status; }
  }
  async function call(p) {
    let r;
    try { r = await p; } catch { throw new ApiError('Lodestar stopped answering. Close it and start it again.', 0); }
    if (!r || r.ok === false) throw new ApiError((r && r.error) || 'Something went wrong.', r && r.status);
    return r.data;
  }
  function act(promise, okText) {
    return call(promise).then((r) => { if (okText) toast(okText); return r; }, (e) => { toast(e.message, 'error'); return null; });
  }

  // ------------------------------------------------------------------ state

  let S = null;                 // last full state from the adder
  const games = new Map();      // id -> game, kept current by events
  let order = [];               // ids in display order
  // watchedJob: a job this window saw running, so its finish earns the celebration (not one already done at load).
  const ui = { filter: 'all', query: '', scan: null, modal: null, popover: null, hiddenJob: null, watchedJob: null };
  // How the game list is laid out; remembered between launches.
  const view0 = (() => { try { return JSON.parse(localStorage.getItem('lodestar.view')) || {}; } catch { return {}; } })();
  ui.sort = ['group', 'az', 'za'].includes(view0.sort) ? view0.sort : 'group';
  ui.size = view0.size === 'small' ? 'small' : 'big';
  function saveView() {
    try { localStorage.setItem('lodestar.view', JSON.stringify({ sort: ui.sort, size: ui.size })); } catch { /* private mode */ }
  }

  function setGames(list) {
    const seen = new Set();
    order = [];
    for (const g of list) {
      games.set(g.id, g);
      order.push(g.id);
      seen.add(g.id);
    }
    for (const id of [...games.keys()]) if (!seen.has(id)) games.delete(id);
  }

  const needsPick = (g) => g.status === 'choose' || g.status === 'notfound' || g.status === 'error';
  // Several results named exactly like the game (Doom 1993 and Doom 2016), or only near matches?
  const simple = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const sameName = (g) => {
    const q = simple(g.query || g.name);
    return (g.candidates || []).filter((c) => simple(c.name) === q).length > 1;
  };
  const currentAccount = () => (S ? S.accounts.find((a) => a.id === S.accountId) || null : null);
  const otherSignedIn = () => {
    const acc = currentAccount();
    return S && acc ? S.accounts.find((a) => a.active && a.id !== acc.id) || null : null;
  };

  // Rendering is batched to one pass per frame.
  const dirty = new Set();
  let frame = 0;
  function schedule(...parts) {
    for (const p of parts) dirty.add(p);
    if (!frame) frame = requestAnimationFrame(flush);
  }
  function flush() {
    frame = 0;
    if (!S) return;
    const d = new Set(dirty);
    dirty.clear();
    if (d.has('top')) renderChip();
    if (d.has('main')) renderMain();
    if (d.has('banners')) renderBanners();
    if (d.has('dock')) renderDock();
    if (d.has('drawer')) renderDrawer();
    if (d.has('job')) renderJob();
    if (d.has('modal') && ui.modal && ui.modal.refresh) ui.modal.refresh();
    for (const fn of listeners) { try { fn(S); } catch { /* a listener broke; keep drawing */ } }
    if (hooks.changed) { try { hooks.changed(S); } catch { /* same */ } }
  }
  const ALL = ['top', 'main', 'banners', 'dock', 'drawer', 'job', 'modal'];

  function handle(ev) {
    switch (ev.type) {
      case 'state':
        S = ev.state;
        if (S.job && S.job.running) ui.watchedJob = S.job.id;
        setGames(S.games || []);
        if (!S.scanning && ui.scan && ui.scan.external) ui.scan = null;
        schedule(...ALL);
        break;
      case 'games':
        if (!S) return;
        S.folder = ev.folder;
        setGames(ev.games || []);
        schedule('main', 'banners', 'dock', 'drawer', 'modal');
        break;
      case 'game':
        if (!S || !games.has(ev.game.id)) return;
        games.set(ev.game.id, ev.game);
        schedule('main', 'dock', 'drawer', 'modal');
        break;
      case 'job':
        if (!S) return;
        S.job = ev.job;
        if (ev.job && ev.job.running) ui.watchedJob = ev.job.id;
        schedule('job', 'dock', 'top');
        break;
      case 'scan':
        if (!S) return;
        if (ev.state === 'start') {
          S.scanning = true;
          if (ui.scan) ui.scan.folder = ev.folder;
          else ui.scan = { folder: ev.folder, done: 0, total: 0, external: true };
        } else if (ev.state === 'progress') {
          if (ui.scan) Object.assign(ui.scan, { done: ev.done, total: ev.total });
        } else {
          S.scanning = false;
          if (ui.scan && ui.scan.external) ui.scan = null;
        }
        schedule('main', 'banners', 'dock');
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ start-up and keeping current

  let lastSeq = 0;
  let booted = false;
  const early = [];
  function onEvent(ev) {
    if (!ev || typeof ev !== 'object') return;
    if (!booted) { early.push(ev); return; }
    if (ev.seq && ev.seq <= lastSeq) return;   // already part of the state we have
    if (ev.seq) lastSeq = ev.seq;
    handle(ev);
  }

  async function boot() {
    for (let attempt = 0; ; attempt++) {
      try {
        const st = await call(A.state());
        handle({ type: 'state', state: st });
        lastSeq = st.seq || 0;
        booted = true;
        for (const ev of early.splice(0)) onEvent(ev);
        return;
      } catch (e) {
        if (attempt === 0) showBootError(e.message);
        await new Promise((r) => setTimeout(r, Math.min(8000, 1500 * (attempt + 1))));
      }
    }
  }

  function showBootError(text) {
    if (S) return;
    put(main, h('section', { class: 'empty', role: 'alert' },
      h('h2', null, "The Steam games adder didn't start"),
      h('p', null, text || 'Something went wrong while starting it.'),
      h('p', { class: 'hint' }, 'Lodestar keeps trying in the background.')));
  }

  async function refreshStatus(announce) {
    if (!S) return;
    try {
      if (announce) {
        await call(A.refresh());
        toast(S.steamAway ? `${S.steamAway} still isn't answering.` : !S.steamFound ? 'Still no Steam on this PC.' : S.accounts.length ? 'Checked Steam again.' : 'Still no Steam accounts on this PC.');
      } else {
        await call(A.poll());
      }
    } catch (e) {
      if (announce) toast(e.message, 'error');
    }
  }

  // ------------------------------------------------------------------ toasts

  function toast(text, kind = 'info') {
    if (!toasts) return;
    const el = h('div', { class: `toast${kind === 'error' ? ' error' : ''}`, role: kind === 'error' ? 'alert' : 'status' },
      icon(kind === 'error' ? 'warn' : 'check'), h('div', { text }));
    toasts.append(el);
    while (toasts.children.length > 4) toasts.firstElementChild.remove();
    setTimeout(() => leave(el), kind === 'error' ? 7500 : 4200);
  }

  // ------------------------------------------------------------------ account chip (in Lodestar's top bar)

  const avatarUrls = new Map();      // account id -> data URL (or null) once known
  const avatarWait = new Map();      // account id -> promise
  function avatar(acc, cls) {
    const initial = (acc.name || '?').trim().charAt(0).toUpperCase() || '?';
    const known = avatarUrls.get(acc.id);
    if (acc.hasAvatar && known) return h('img', { class: cls, alt: '', src: known, draggable: 'false' });
    const el = h('span', { class: cls, 'aria-hidden': 'true', text: initial });
    if (acc.hasAvatar && known === undefined) {
      let p = avatarWait.get(acc.id);
      if (!p) {
        p = call(A.avatar(acc.id)).then((url) => { avatarUrls.set(acc.id, url || null); return url; }, () => null);
        avatarWait.set(acc.id, p);
      }
      p.then((url) => { if (url && el.isConnected) el.replaceWith(h('img', { class: cls, alt: '', src: url, draggable: 'false' })); });
    }
    return el;
  }

  let chipSig = '';
  function renderChip() {
    if (!chipSlot) return;
    const acc = currentAccount();
    if (!acc) { chipSig = ''; chipSlot.replaceChildren(); return; }
    const other = otherSignedIn();
    let sub;
    if (other) sub = `Steam is signed in as ${other.name}`;
    else if (acc.active && S.steamRunning) sub = 'Signed in to Steam';
    else if (S.steamRunning) sub = 'Steam is open';
    else sub = 'Steam is closed';
    const sig = [acc.id, acc.name, acc.hasAvatar, avatarUrls.get(acc.id) || '', sub, S.accounts.length].join('|');
    if (sig === chipSig) return;
    chipSig = sig;
    chipSlot.replaceChildren(h('button', {
      class: `ab-acct${other ? ' warn' : ''}`, type: 'button', 'aria-haspopup': 'dialog',
      title: 'Choose which Steam account gets the games', onclick: (e) => openAccountMenu(e.currentTarget),
    }, avatar(acc, 'ab-av'), h('span', { class: 'ab-acct-text' }, h('span', { class: 'ab-acct-name', text: acc.name }),
      h('span', { class: 'ab-acct-sub', text: sub })), icon('chev', 'ab-chev')));
  }

  function acctRow(a, onPick) {
    const chosen = a.id === S.accountId;
    return h('button', { class: 'acct-row', type: 'button', role: 'radio', 'aria-checked': String(chosen), onclick: onPick },
      avatar(a, 'avatar lg'),
      h('span', { class: 'grow' },
        h('span', { class: 'acct-name', text: a.name }),
        h('span', { class: `tag${a.active ? ' live' : ''}`, text: a.active ? 'Signed in to Steam now' : (a.lastUsed ? `Last used ${relTime(a.lastUsed)}` : 'Not used recently') })),
      chosen ? icon('check', 'i check') : null);
  }

  async function chooseAccount(id) {
    if (!S || id === S.accountId) return;
    const a = S.accounts.find((x) => x.id === id);
    await act(A.account(id), a ? `Games will go to ${a.name}'s library.` : null);
  }

  function openAccountMenu(anchor) {
    if (ui.popover) { closePopover(); return; }
    if (!S || !S.accounts.length) return;
    const pop = h('div', { class: 'popover', role: 'dialog', 'aria-label': 'Steam account' },
      h('div', { class: 'popover-title' }, 'Add games to this Steam account'),
      h('div', { role: 'radiogroup' }, S.accounts.map((a) => acctRow(a, () => { closePopover(); chooseAccount(a.id); }))),
      h('div', { class: 'popover-foot' },
        h('button', { class: 'btn btn-text', type: 'button', onclick: () => { closePopover(); refreshStatus(true); } },
          icon('refresh'), 'Check again')));
    const r = anchor.getBoundingClientRect();
    pop.style.top = `${Math.round(r.bottom + 8)}px`;
    pop.style.right = `${Math.max(12, Math.round(innerWidth - r.right))}px`;
    layer.append(pop);
    const outside = (e) => {
      const path = e.composedPath ? e.composedPath() : [e.target];
      if (!path.includes(pop) && !path.includes(anchor)) closePopover();
    };
    ui.popover = { el: pop, anchor, outside };
    document.addEventListener('pointerdown', outside, true);
    (pop.querySelector('[aria-checked="true"]') || pop.querySelector('button')).focus();
  }

  function closePopover() {
    const p = ui.popover;
    if (!p) return;
    ui.popover = null;
    document.removeEventListener('pointerdown', p.outside, true);
    const hadFocus = p.el.contains(activeIn());
    leave(p.el);
    if (hadFocus && p.anchor.isConnected) p.anchor.focus();
  }

  // ------------------------------------------------------------------ banners

  let bannerSig = '';
  function renderBanners() {
    const list = [];
    const add = (tone, ic, text, actions = []) => list.push({ tone, ic, text, actions });
    if (S.steamAway) {
      add('rose', 'warn', `Steam is on ${S.steamAway}, and that drive isn't answering. Check its cable, or unplug it and plug it back in.`,
        [['Check again', () => refreshStatus(true)]]);
    } else if (!S.steamFound) {
      add('rose', 'warn', "I couldn't find Steam on this PC. Install Steam and sign in once.",
        [['Check again', () => refreshStatus(true)]]);
    } else if (!S.accounts.length) {
      add('rose', 'warn', 'Steam has no accounts on this PC yet. Start Steam and sign in once.',
        [['Check again', () => refreshStatus(true)]]);
    }
    if (S.libraryError) {
      add('rose', 'warn', S.libraryError, [['Open backups', () => act(A.showBackups())]]);
    }
    const acc = currentAccount();
    const other = otherSignedIn();
    if (acc && other) {
      add('gold', 'user', `Steam is signed in as ${other.name}, but games will go to ${acc.name}'s library.`,
        [[`Use ${other.name}`, () => chooseAccount(other.id)]]);
    }
    const k = S.key.status;
    if (k === 'invalid') {
      add('gold', 'key', "SteamGridDB didn't accept your API key, so I can't get artwork.", [['Fix key', openKeyModal]]);
    } else if (k === 'offline') {
      add('gold', 'warn', "Can't reach SteamGridDB right now. Check your internet connection.", [['Try again', recheckKey]]);
    } else if (k === 'missing' && view() === 'library') {
      add('gold', 'key', 'Add your free SteamGridDB API key to get artwork for these games.', [['Add key', openKeyModal]]);
    }
    const sig = list.map((b) => b.tone + b.text + b.actions.map((x) => x[0]).join()).join('|');
    if (sig === bannerSig) return;
    bannerSig = sig;
    bannersEl.replaceChildren(...list.map((b) => h('div', { class: `banner ${b.tone}`, role: b.tone === 'rose' ? 'alert' : 'status' },
      icon(b.ic), h('div', { class: 'banner-text', text: b.text }),
      b.actions.length ? h('div', { class: 'banner-actions' }, b.actions.map(([label, fn]) =>
        h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: fn }, label))) : null)));
  }

  async function recheckKey() {
    try {
      const res = await call(A.keyCheck());
      toast(res.status === 'ok' ? 'SteamGridDB is reachable again.' : "Still can't reach SteamGridDB.", res.status === 'ok' ? 'info' : 'error');
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  function openKeyPage() {
    act(A.openUrl(S.keyPage), 'Opened SteamGridDB in your browser.');
  }

  async function saveKey(input, button, err) {
    const key = input.value.trim();
    err.hidden = true;
    if (!key) {
      err.textContent = 'Paste your API key first.';
      err.hidden = false;
      input.focus();
      return false;
    }
    busy(button, true, 'Checking…');
    try {
      await call(A.key(key));
      input.value = '';
      toast(order.length ? 'SteamGridDB is connected. Looking up artwork now.' : 'SteamGridDB is connected.');
      return true;
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      return false;
    } finally {
      busy(button, false);
    }
  }

  // ------------------------------------------------------------------ main views

  function view() {
    if (!S) return 'loading';
    if (ui.scan || S.scanning) return 'scanning';
    if (order.length || S.folder) return 'library';
    return 'welcome';
  }

  let mainView = null;
  let W = null;       // welcome elements
  let scanEls = null;
  let lib = null;     // library elements
  const cardEls = new Map();

  function renderMain() {
    const v = view();
    if (v !== mainView) {
      mainView = v;
      W = scanEls = lib = null;
      cardEls.clear();
      main.replaceChildren();
      if (v === 'welcome') buildWelcome();
      else if (v === 'scanning') buildScanning();
      else if (v === 'library') buildLibrary();
      scroller.scrollTop = 0;
    }
    if (v === 'welcome') updateWelcome();
    else if (v === 'scanning') updateScanning();
    else if (v === 'library') renderLibrary();
  }

  // welcome
  function buildWelcome() {
    W = { recent: h('div'), keySlot: h('div'), keycard: null };
    main.append(h('section', { class: 'welcome' },
      h('h1', { class: 'hero-title' }, 'Put your games in Steam'),
      h('p', { class: 'hero-sub' }, "Choose a folder of PC games. I'll find each one, get its real artwork from SteamGridDB, and add it to your Steam library."),
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => openBrowser('folder') }, icon('folder'), 'Choose a folder'),
        h('button', { class: 'btn btn-ghost btn-lg', type: 'button', onclick: () => openBrowser('exe') }, icon('app'), 'Add one game')),
      h('p', { class: 'drop-hint' }, icon('drop'), 'Or drop a folder or a game’s .exe anywhere on this screen.'),
      W.recent, W.keySlot));
  }

  function updateWelcome() {
    const recent = S.recent || [];
    const sig = recent.join('\n');
    if (W.recent.dataset.sig !== sig) {
      W.recent.dataset.sig = sig;
      W.recent.className = recent.length ? 'recent' : '';
      W.recent.replaceChildren(...(recent.length ? [
        h('h2', { class: 'section-title' }, 'Recent folders'),
        h('div', { class: 'recent-list' }, recent.map((p) => h('button', { class: 'recent-item', type: 'button', title: p, onclick: () => startScan(p) },
          icon('folder'), h('span', { class: 'recent-text' }, h('span', { class: 'recent-name', text: baseName(p) }), h('span', { class: 'recent-path', text: p }))))),
      ] : []));
    }
    const needKey = S.key.status === 'missing';
    if (needKey && !W.keycard) {
      W.keycard = keyCard();
      W.keySlot.replaceChildren(W.keycard);
    } else if (!needKey && W.keycard) {
      W.keySlot.replaceChildren();
      W.keycard = null;
    }
  }

  function keyCard() {
    const input = h('input', { class: 'input', type: 'text', placeholder: 'Paste your API key', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'SteamGridDB API key' });
    const save = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save key');
    const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
    return h('div', { class: 'keycard' },
      h('h2', null, 'Get artwork from SteamGridDB'),
      h('p', null, 'Artwork needs a free SteamGridDB API key. Without one, games are still added, just without pictures. The same key gets covers for your achievements too.'),
      h('ol', { class: 'steps' },
        h('li', null, h('span', null, 'Sign in to SteamGridDB and open your API settings.'),
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: openKeyPage }, 'Open SteamGridDB', icon('external'))),
        h('li', null, 'Copy your API key and paste it here.')),
      h('form', { class: 'keyform', onsubmit: (e) => { e.preventDefault(); saveKey(input, save, err); } }, input, save),
      err);
  }

  // scanning
  function buildScanning() {
    scanEls = { title: h('h2'), detail: h('p') };
    main.append(h('section', { class: 'scanning', role: 'status' },
      h('div', { class: 'orbit', 'aria-hidden': 'true' }, h('span')), scanEls.title, scanEls.detail));
  }

  function updateScanning() {
    const sc = ui.scan || {};
    const name = baseName(sc.folder || '');
    scanEls.title.textContent = name ? `Looking for games in ${name}` : 'Looking for games';
    scanEls.detail.textContent = sc.total > 1 ? `${sc.done} of ${sc.total} folders checked` : 'This only takes a moment.';
  }

  async function startScan(folder) {
    if (ui.scan || !S) return;
    closeDrawer(true);
    if (ui.modal) ui.modal.close(true);
    ui.scan = { folder, done: 0, total: 0 };
    ui.filter = 'all';
    ui.query = '';
    schedule('main', 'banners', 'dock');
    try {
      await call(A.scan(folder));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      ui.scan = null;
      schedule('main', 'banners', 'dock');
    }
  }

  async function addExe(p) {
    try {
      const res = await call(A.addExe(p));
      ui.filter = 'all';
      ui.query = '';
      schedule('main', 'dock');
      setTimeout(() => {
        const el = cardEls.get(res && res.id);
        if (el) el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
      }, 160);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  // library
  const FILTERS = [
    { key: 'all', label: 'All', test: () => true },
    { key: 'pick', label: 'Needs a pick', test: needsPick, attn: true },
    { key: 'selected', label: 'Selected', test: (g) => g.include },
    { key: 'skipped', label: 'Not selected', test: (g) => !g.include },
    { key: 'insteam', label: 'Already in Steam', test: (g) => !!g.existing },
  ];
  // Groups follow what was found, not the checkboxes, so ticking a game never moves it.
  const GROUPS = [
    { key: 'pick', title: 'Needs a pick', hint: "I couldn't tell which game these are. Click one to choose the right match.", test: needsPick },
    { key: 'ready', title: 'Ready to add', hint: 'Selected games here are added to Steam with their artwork.', test: (g) => !g.existing },
    { key: 'insteam', title: 'Already in Steam', hint: 'These are in your Steam library already, so they start unselected.', test: () => true },
  ];
  const SORTS = [
    { key: 'group', label: 'Group by status' },
    { key: 'az', label: 'Name, A to Z' },
    { key: 'za', label: 'Name, Z to A' },
  ];
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function matchesQuery(g) {
    const q = ui.query.trim().toLowerCase();
    if (!q) return true;
    const hay = `${g.name}\n${baseName(g.exe)}\n${g.match ? g.match.name : ''}`.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  }
  /** The games the list shows right now: current filter and search applied. */
  function shownGames() {
    const test = FILTERS.find((f) => f.key === ui.filter).test;
    return order.map((id) => games.get(id)).filter((g) => test(g) && matchesQuery(g));
  }

  function buildLibrary() {
    const search = h('input', {
      class: 'input', type: 'search', placeholder: 'Search games', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search games',
      oninput: () => { ui.query = search.value; schedule('main'); },
      onkeydown: (e) => { if (e.key === 'Escape' && search.value) { e.preventDefault(); e.stopPropagation(); clearSearch(); } },
    });
    search.value = ui.query;
    const clear = h('button', { class: 'search-clear', type: 'button', 'aria-label': 'Clear search', title: 'Clear search', onclick: () => { clearSearch(); search.focus(); } }, icon('x'));
    const sort = h('select', { class: 'select select-sm', 'aria-label': 'Sort games', onchange: () => { ui.sort = sort.value; saveView(); schedule('main'); } },
      SORTS.map((s) => h('option', { value: s.key, text: s.label })));
    sort.value = ui.sort;
    const sizeBtn = (key, label) => h('button', {
      class: 'seg-btn', type: 'button', 'data-size': key, 'aria-label': label, title: label,
      onclick: () => { ui.size = key; saveView(); schedule('main'); },
    }, icon(key === 'big' ? 'big' : 'small'));
    lib = {
      title: h('h1'),
      path: h('div', { class: 'lib-path' }),
      search, clear, sort,
      sizes: h('div', { class: 'seg', role: 'group', 'aria-label': 'Poster size' }, sizeBtn('big', 'Large posters'), sizeBtn('small', 'Small posters')),
      chips: h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }),
      shown: h('span', { class: 'shown-count', 'aria-live': 'polite' }),
      selAll: h('button', { class: 'btn btn-text', type: 'button', onclick: () => setVisible(true) }),
      selNone: h('button', { class: 'btn btn-text', type: 'button', onclick: () => setVisible(false) }),
      grid: h('div', { class: 'grid', role: 'list', 'aria-label': 'Games' }),
      empty: h('div'),
      heads: new Map(),
      chipSig: '',
    };
    lib.tools = h('div', { class: 'lib-tools' },
      h('div', { class: 'tools-row' },
        h('label', { class: 'searchbox' }, icon('search'), search, clear),
        h('div', { class: 'tools-view' }, lib.sort, lib.sizes)),
      h('div', { class: 'tools-row' },
        lib.chips,
        h('div', { class: 'tools-right' }, lib.shown, lib.selAll, lib.selNone)));
    main.append(h('section', { class: 'library' },
      h('div', { class: 'lib-head' },
        h('div', { class: 'lib-title' }, lib.title, lib.path),
        h('div', { class: 'lib-actions' },
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => openBrowser('folder') }, icon('folder'), 'Change folder'),
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => openBrowser('exe') }, icon('plus'), 'Add a game'))),
      lib.tools, lib.empty, lib.grid));
  }

  function clearSearch() {
    ui.query = '';
    if (lib) lib.search.value = '';
    schedule('main');
  }

  function renderLibrary() {
    const folder = S.folder || '';
    lib.title.textContent = folder ? baseName(folder) : 'Your games';
    lib.path.textContent = folder;
    lib.path.title = folder;
    const all = order.map((id) => games.get(id));
    const counts = {};
    for (const f of FILTERS) counts[f.key] = all.filter(f.test).length;
    if (!counts[ui.filter]) ui.filter = 'all';
    lib.tools.hidden = !all.length;

    const chipSig2 = FILTERS.map((f) => `${f.key}${counts[f.key]}`).join() + ui.filter;
    if (chipSig2 !== lib.chipSig) {
      lib.chipSig = chipSig2;
      const a = activeIn();
      const focusedKey = a && a.dataset ? a.dataset.filter : null;
      lib.chips.replaceChildren(...FILTERS.filter((f) => f.key === 'all' || counts[f.key]).map((f) => h('button', {
        class: `chip${f.attn ? ' attn' : ''}`, type: 'button', 'data-filter': f.key, 'aria-pressed': String(ui.filter === f.key),
        onclick: () => { ui.filter = f.key; schedule('main'); },
      }, f.label, h('span', { class: 'num', text: String(counts[f.key]) }))));
      if (focusedKey) { const el = lib.chips.querySelector(`[data-filter="${focusedKey}"]`); if (el) el.focus(); }
    }
    lib.clear.hidden = !ui.query;
    if (lib.sort.value !== ui.sort) lib.sort.value = ui.sort;
    for (const b of lib.sizes.children) b.setAttribute('aria-pressed', String(b.dataset.size === ui.size));
    lib.grid.classList.toggle('small', ui.size === 'small');

    const list = shownGames();
    const narrowed = ui.filter !== 'all' || !!ui.query.trim();
    lib.shown.textContent = narrowed && all.length ? `${list.length} of ${all.length} shown` : '';
    lib.selAll.textContent = narrowed ? 'Select these' : 'Select all';
    lib.selNone.textContent = narrowed ? 'Unselect these' : 'Select none';
    lib.selAll.disabled = lib.selNone.disabled = !list.length;

    let empty = null;
    if (!all.length) {
      empty = ['none', () => h('div', { class: 'empty' },
        h('h2', null, 'No games in this folder'),
        h('p', null, 'I look for programs (.exe files) in the folder and in the folders inside it. Try the folder that holds your games, or add one game by picking its .exe file.'),
        h('div', { class: 'hero-actions' },
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openBrowser('folder') }, icon('folder'), 'Choose another folder'),
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => openBrowser('exe') }, icon('app'), 'Add one game')))];
    } else if (!list.length) {
      const q = ui.query.trim();
      empty = [`miss${q}${ui.filter}`, () => h('div', { class: 'empty empty-sm' },
        h('h2', null, q ? `No games match “${q}”` : 'Nothing here right now'),
        h('p', null, q && ui.filter !== 'all' ? 'Try another word, or show all games.' : q ? "Try another word, or part of the game's name." : 'Show all games to see the rest.'),
        h('div', { class: 'hero-actions' },
          q ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { clearSearch(); lib.search.focus(); } }, icon('x'), 'Clear search') : null,
          ui.filter !== 'all' ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { ui.filter = 'all'; schedule('main'); } }, 'Show all games') : null))];
    }
    if (!empty) {
      if (lib.empty.firstChild) { lib.empty.replaceChildren(); lib.empty.dataset.key = ''; }
    } else if (lib.empty.dataset.key !== empty[0]) {
      lib.empty.dataset.key = empty[0];
      lib.empty.replaceChildren(empty[1]());
    }

    let sections;
    if (ui.sort === 'group') {
      const buckets = GROUPS.map((gr) => ({ gr, games: [] }));
      for (const g of list) buckets.find((b) => b.gr.test(g)).games.push(g);
      for (const b of buckets) b.games.sort((a, c) => byName.compare(a.name, c.name));
      sections = buckets.filter((b) => b.games.length).map((b) => ({ head: groupHead(b.gr, b.games), games: b.games }));
    } else {
      const sorted = list.slice().sort((a, c) => byName.compare(a.name, c.name));
      if (ui.sort === 'za') sorted.reverse();
      sections = [{ head: null, games: sorted }];
    }
    reconcile(sections);
  }

  function groupHead(gr, list) {
    let el = lib.heads.get(gr.key);
    if (!el) {
      el = h('div', { class: `group-head${gr.key === 'pick' ? ' attn' : ''}`, role: 'presentation' },
        h('h2', null, h('span', { text: gr.title }), h('span', { class: 'num' })),
        h('p', { text: gr.hint }));
      lib.heads.set(gr.key, el);
    }
    el.querySelector('.num').textContent = String(list.length);
    return el;
  }

  function reconcile(sections) {
    const grid = lib.grid;
    const nodes = [];
    let fresh = 0;
    for (const s of sections) {
      if (s.head) nodes.push(s.head);
      for (const g of s.games) {
        let el = cardEls.get(g.id);
        if (!el) {
          el = createCard(g);
          cardEls.set(g.id, el);
          el.classList.add('enter');
          el.style.setProperty('--d', `${Math.min(fresh++, 24) * 28}ms`);
          el.addEventListener('animationend', (e) => { if (e.target === el) el.classList.remove('enter'); });
        }
        updateCard(el, g);
        nodes.push(el);
      }
    }
    const keep = new Set(nodes);
    for (const el of [...grid.children]) if (!keep.has(el)) el.remove();
    for (const id of [...cardEls.keys()]) if (!games.has(id)) cardEls.delete(id);
    let prev = null;
    for (const el of nodes) {
      const next = prev ? prev.nextSibling : grid.firstChild;
      if (next !== el) grid.insertBefore(el, next);
      prev = el;
    }
  }

  function createCard(g) {
    const id = g.id;
    const el = h('article', { class: 'card', role: 'listitem' });
    const poster = h('div', { class: 'poster' });
    const open = h('button', { class: 'open', type: 'button', onclick: () => openGame(id) });
    const pick = h('button', { class: 'pick', type: 'button', role: 'checkbox', onclick: () => toggleInclude(id, pick) }, icon('check', ''));
    const name = h('div', { class: 'name' });
    const sub = h('div', { class: 'sub' });
    el.append(poster, open, pick, h('div', { class: 'meta' }, name, sub));
    el._r = { poster, open, pick, name, sub, sig: '', cover: undefined };
    return el;
  }

  function badgeFor(g) {
    switch (g.status) {
      case 'pending':
      case 'matching': return ['Looking it up', '', true];
      case 'choose': return ['Pick the right game', 'gold'];
      case 'notfound': return ['Not on SteamGridDB', 'rose'];
      case 'error': return ['Lookup failed', 'rose'];
      case 'nokey': return ['No API key', ''];
      case 'noart': return ['No artwork', ''];
      case 'matched':
        if (g.art.cover) return null;
        return g.artState === 'loading' ? ['Getting artwork', '', true] : ['No cover art', ''];
      default: return null;
    }
  }

  function updateCard(el, g) {
    const r = el._r;
    const cover = g.art && g.art.cover ? g.art.cover.thumb : null;
    const badge = badgeFor(g);
    const sig = [g.name, g.exe, g.include, g.status, g.artState, cover, g.existing ? g.existing.name : '', badge ? badge.join() : ''].join('\u0001');
    if (sig === r.sig) return;
    r.sig = sig;

    el.classList.toggle('on', !!g.include);
    r.pick.setAttribute('aria-checked', String(!!g.include));
    r.pick.setAttribute('aria-label', `Add ${g.name} to Steam`);
    r.pick.title = g.include ? 'This game will be added. Click to skip it.' : 'Click to add this game.';
    r.open.setAttribute('aria-label', `${g.name}. ${badge ? badge[0] + '. ' : ''}Show details`);
    r.name.textContent = g.name;
    r.name.title = g.name;
    r.sub.textContent = baseName(g.exe);
    r.sub.title = g.exe;

    if (cover !== r.cover) {
      r.cover = cover;
      for (const n of r.poster.querySelectorAll(':scope > img, :scope > .titlecard')) n.remove();
      if (cover) {
        const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', src: cover, draggable: 'false' });
        img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
        img.addEventListener('error', () => img.replaceWith(titleCard(r.name.textContent)), { once: true });
        r.poster.prepend(img);
      } else {
        r.poster.prepend(titleCard(g.name));
      }
    }
    const tc = r.poster.querySelector(':scope > .titlecard span');
    if (tc && tc.textContent !== g.name) tc.textContent = g.name;

    const oldBadge = r.poster.querySelector('.badge');
    if (badge) {
      const [text, tone, spin] = badge;
      const b = h('span', { class: `badge${tone ? ' ' + tone : ''}`, title: text }, spin ? h('span', { class: 'spinner' }) : null, h('span', { class: 'bt', text }));
      if (oldBadge) oldBadge.replaceWith(b); else r.poster.append(b);
    } else if (oldBadge) {
      oldBadge.remove();
    }
    const tag = r.poster.querySelector('.instm');
    if (g.existing && !tag) r.poster.append(h('span', { class: 'instm', title: `Already in Steam as “${g.existing.name}”` }, 'In Steam'));
    else if (!g.existing && tag) tag.remove();
    r.poster.classList.toggle('loading', g.status === 'matching' || g.status === 'pending' || (g.status === 'matched' && g.artState === 'loading' && !cover));
  }

  function openGame(id) {
    const g = games.get(id);
    if (!g) return;
    if (g.status === 'nokey') openKeyModal();
    else if (needsPick(g)) openMatch(id);
    else openDrawer(id);
  }

  async function toggleInclude(id, btn) {
    const g = games.get(id);
    if (!g) return;
    const next = !g.include;
    g.include = next;
    schedule('main', 'dock', 'drawer');
    if (btn && !still()) {
      btn.classList.remove('popped');
      void btn.offsetWidth;
      btn.classList.add('popped');
    }
    try {
      await call(A.update(id, { include: next }));
    } catch (e) {
      const cur = games.get(id);
      if (cur) cur.include = !next;
      schedule('main', 'dock', 'drawer');
      toast(e.message, 'error');
    }
  }

  async function setVisible(include) {
    const ids = shownGames().filter((g) => g.include !== include).map((g) => g.id);
    if (!ids.length) return;
    for (const id of ids) games.get(id).include = include;
    schedule('main', 'dock');
    try {
      await call(A.include(ids, include));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  // ------------------------------------------------------------------ dock

  let dock = null;
  function renderDock() {
    const show = view() === 'library' && order.length > 0;
    if (!show) {
      if (dock) { dockSlot.replaceChildren(); dock = null; toasts.classList.remove('raised'); }
      return;
    }
    if (!dock) {
      dock = {
        count: h('div', { class: 'dock-count' }),
        target: h('div', { class: 'dock-target' }),
        attn: h('button', { class: 'dock-attn', type: 'button', onclick: reviewNext }),
        add: h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => startAdd(false) }),
      };
      dockSlot.replaceChildren(h('div', { class: 'dock', role: 'region', 'aria-label': 'Add to Steam' },
        h('div', { class: 'dock-info' }, dock.count, dock.target), dock.attn, dock.add));
      toasts.classList.add('raised');
    }
    const all = order.map((id) => games.get(id));
    const chosen = all.filter((g) => g.include);
    const n = chosen.length;
    dock.count.replaceChildren(h('span', { class: 'num', text: String(n) }), ` of ${all.length} selected`);
    const acc = currentAccount();
    dock.target.textContent = acc ? `Adds to ${acc.name}'s Steam library` : S.steamAway ? `${S.steamAway} isn't answering` : S.steamFound ? 'Sign in to Steam once first' : "Steam isn't installed";
    const attn = chosen.filter(needsPick).length;
    dock.attn.hidden = !attn;
    if (attn) dock.attn.replaceChildren(icon('warn'), `${attn} not matched`);
    const running = !!(S.job && S.job.running);
    dock.add.disabled = !n || !S.steamFound || !!S.steamAway || !S.accountId || running || !!S.libraryError;
    const label = n ? `Add ${plural(n, 'game')} to Steam` : 'Select games to add';
    if (dock.add.textContent !== label) dock.add.replaceChildren(label);
  }

  function reviewNext() {
    const g = order.map((id) => games.get(id)).find((x) => x.include && needsPick(x));
    if (g) openMatch(g.id);
  }

  // ------------------------------------------------------------------ layers: focus, scroll lock, Escape

  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function lockScroll() {
    scroller.classList.toggle('locked', !!(D || ui.modal || J));
  }

  function topLayer() {
    if (ui.modal) return ui.modal.panel;
    if (J) return J.panel;
    if (D) return D.e.panel;
    return null;
  }

  /** Is something of ours open on top (a dialog, the job, the drawer or a menu)? */
  function hasLayer() { return !!(ui.modal || J || D || ui.popover); }

  function onKey(e) {
    if (!visible || !S) return;
    if (e.key === 'Escape') {
      if (ui.popover) closePopover();
      else if (ui.modal) ui.modal.close();
      else if (J) { if (S.job && !S.job.running) dismissJob(); else return; }
      else if (D) closeDrawer();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f' && lib && !lib.tools.hidden && !topLayer() && !ui.popover) {
      e.preventDefault();
      lib.search.focus();
      lib.search.select();
      return;
    }
    if (e.key === 'Tab') {
      const top = topLayer();
      if (!top) return;
      const items = [...top.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = activeIn();
      if (!active || !top.contains(active)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (active === first || active === top)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    }
  }

  // ------------------------------------------------------------------ modal

  let modalSeq = 0;
  function openModal({ title, sub, body, foot, width, cls }) {
    closePopover();
    if (ui.modal) ui.modal.close(true);
    const opener = deepActive();
    const titleId = `m-title-${++modalSeq}`;
    const panel = h('div', { class: `modal${cls ? ' ' + cls : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' });
    if (width) panel.style.setProperty('--w', `${width}px`);
    const m = {
      panel, refresh: null, closed: false,
      body: h('div', { class: 'modal-body' }, body),
      close(instant) {
        if (m.closed) return;
        m.closed = true;
        if (ui.modal === m) ui.modal = null;
        if (m.onClose) m.onClose();
        if (instant) wrap.remove(); else leave(wrap);
        lockScroll();
        if (!instant && opener && opener.isConnected && !ui.modal) opener.focus({ preventScroll: true });
      },
    };
    append(panel, [
      h('div', { class: 'modal-head' },
        h('h2', { id: titleId }, title),
        sub ? h('p', null, sub) : null,
        h('button', { class: 'icon-btn plain sm', type: 'button', 'aria-label': 'Close', onclick: () => m.close() }, icon('x'))),
      m.body,
      foot ? h('div', { class: 'modal-foot' }, foot) : null,
    ]);
    const wrap = h('div', { class: 'modal-wrap' }, panel);
    let downOnBackdrop = false;
    wrap.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === wrap; });
    wrap.addEventListener('click', (e) => { if (downOnBackdrop && e.target === wrap) m.close(); });
    layer.append(wrap);
    ui.modal = m;
    lockScroll();
    requestAnimationFrame(() => (panel.querySelector('[data-autofocus]') || panel).focus());
    return m;
  }

  // Steam must be closed while its library file changes. Whatever is open in Steam can close with it, so those are named.
  function confirmRestart(kind, count, openGames, onYes) {
    const open = openGames || [], named = open.length > 0 && open.every((g) => g.name);
    const list = !named ? '' : open.length > 3 ? `${open[0].name}, ${open[1].name} and ${open.length - 2} more` : andList(open.map((g) => g.name));
    const task = kind === 'add' ? `add ${plural(count, 'game')}` : 'remove the games I added';
    const yes = h('button', { class: 'btn btn-primary', type: 'button', 'data-autofocus': open.length ? null : '' },
      kind === 'add' ? 'Restart Steam and add' : 'Restart Steam and undo');
    const m = openModal({
      title: !open.length ? 'Steam needs to restart' : `${list || 'A game'} ${named && open.length > 1 ? 'are' : 'is'} open in Steam`,
      body: open.length
        ? h('p', { class: 'modal-text' }, `I have to close Steam for a moment to ${task}, and that can close ${list || 'your game'} too. Save and quit first if you'd lose anything.`)
        : [
          h('p', { class: 'modal-text' }, `Steam only notices ${kind === 'add' ? 'new' : 'removed'} games when it starts. I'll close Steam, ${task}, then start it again.`),
          h('p', { class: 'modal-text' }, "If you're playing something, quit the game first."),
        ],
      foot: [h('button', { class: 'btn btn-ghost', type: 'button', 'data-autofocus': open.length ? '' : null, onclick: () => m.close() }, 'Cancel'), yes],
      width: 470,
    });
    yes.addEventListener('click', () => { m.close(true); onYes(open.map((g) => g.id)); });
  }

  // ------------------------------------------------------------------ SteamGridDB key

  function openKeyModal() {
    if (!S) return;
    const els = {
      status: h('div', { class: 'status-line', role: 'status' }),
      input: h('input', { class: 'input', type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'SteamGridDB API key', 'data-autofocus': '' }),
      save: h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save key'),
      err: h('p', { class: 'form-error', role: 'alert', hidden: true }),
      remove: h('button', { class: 'btn btn-text', type: 'button' }, 'Remove key'),
      sig: '',
    };
    els.remove.addEventListener('click', () => act(A.key(''), 'Removed your SteamGridDB key.'));
    const m = openModal({
      title: 'SteamGridDB API key',
      sub: 'One free key gets artwork for the games you add to Steam and covers for your achievements.',
      body: h('div', { class: 'settings' },
        h('section', null,
          els.status,
          h('form', { class: 'keyform', onsubmit: async (e) => { e.preventDefault(); if (await saveKey(els.input, els.save, els.err)) m.close(); } }, els.input, els.save),
          els.err,
          h('div', { class: 'inline-actions' },
            h('button', { class: 'btn btn-text', type: 'button', onclick: openKeyPage }, icon('external'), 'Get a free key'),
            els.remove))),
      foot: [h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => m.close() }, 'Close')],
      width: 560,
    });
    m.refresh = () => {
      const k = S.key.status;
      const sig = k + S.key.hint;
      if (els.sig === sig) return;
      els.sig = sig;
      const [cls, ic, text] = {
        ok: ['ok', 'check', 'Connected'],
        checking: ['dim', null, 'Checking your key…'],
        invalid: ['bad', 'warn', "SteamGridDB didn't accept this key. Paste it again."],
        offline: ['bad', 'warn', "Can't reach SteamGridDB right now."],
        missing: ['dim', 'info', 'No key yet. Games are added without artwork.'],
      }[k] || ['dim', 'info', String(k)];
      els.status.className = `status-line ${cls}`;
      put(els.status, ic ? icon(ic) : h('span', { class: 'spinner' }), text,
        k === 'offline' ? h('button', { class: 'btn btn-text', type: 'button', onclick: recheckKey }, 'Try again') : null);
      const last4 = (S.key.hint || '').replace(/[^A-Za-z0-9_-]/g, '').slice(-4);
      els.input.placeholder = last4 ? `Your key ends in ${last4}. Paste a new one to replace it.` : 'Paste your API key';
      els.remove.hidden = k === 'missing';
    };
    m.refresh();
  }

  // ------------------------------------------------------------------ match picker

  const coverCache = new Map();
  const coverQueue = [];
  let coverActive = 0;
  function loadCover(sgdbId) {
    if (coverCache.has(sgdbId)) return coverCache.get(sgdbId);
    const p = new Promise((resolve) => { coverQueue.push({ sgdbId, resolve }); pumpCovers(); });
    coverCache.set(sgdbId, p);
    return p;
  }
  function pumpCovers() {
    while (coverActive < 4 && coverQueue.length) {
      const { sgdbId, resolve } = coverQueue.shift();
      coverActive++;
      call(A.cover(sgdbId))
        .then((r) => resolve((r && r.thumb) || null), () => { coverCache.delete(sgdbId); resolve(null); })
        .finally(() => { coverActive--; pumpCovers(); });
    }
  }

  function openMatch(id) {
    const g = games.get(id);
    if (!g) return;
    let seq = 0;
    const input = h('input', { class: 'input', type: 'text', value: g.query || g.name, 'aria-label': 'Game name', autocomplete: 'off', spellcheck: 'false' });
    const searchBtn = h('button', { class: 'btn btn-ghost', type: 'submit' }, icon('search'), 'Search');
    const results = h('div', { 'aria-live': 'polite' });
    let note = null;
    if (g.status === 'error') {
      note = h('div', { class: 'note rose spaced' }, g.message || 'The lookup failed.', ' ',
        h('button', { class: 'btn btn-text', type: 'button', onclick: () => { m.close(); act(A.rematch(id)); } }, 'Try again'));
    } else if (g.status === 'notfound') {
      note = h('div', { class: 'note gold spaced' }, `SteamGridDB didn't find anything for “${g.query || g.name}”. Try a shorter name or a different spelling.`);
    } else if (g.status === 'choose') {
      note = h('div', { class: 'note gold spaced' }, sameName(g)
        ? 'SteamGridDB has more than one game with this name. Pick the one you have.'
        : 'SteamGridDB has no exact match for this name. Pick the right game, or search for a different name.');
    }
    const noArt = h('button', { class: 'btn btn-text', type: 'button' }, 'Add it without artwork');
    const m = openModal({
      title: 'Which game is this?',
      sub: tailPath(g.exe, 3),
      body: [note, h('form', { class: 'searchbar', onsubmit: (e) => { e.preventDefault(); search(); } }, input, searchBtn), results],
      foot: [noArt, h('span', { class: 'spacer' }), h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => m.close() }, 'Cancel')],
      width: 800,
    });
    m.refresh = () => { if (!games.has(id)) m.close(); };
    noArt.addEventListener('click', async () => {
      m.close();
      await act(A.match(id, null), `${g.name} will be added without artwork.`);
    });

    function show(list, message) {
      if (message) { results.replaceChildren(h('div', { class: 'results-msg', text: message })); return; }
      if (!list.length) { results.replaceChildren(h('div', { class: 'results-msg' }, 'No games found. Try a different name.')); return; }
      results.replaceChildren(h('div', { class: 'results' }, list.map(resultCard)));
    }

    function resultCard(r) {
      const poster = h('div', { class: 'poster' }, titleCard(r.name));
      loadCover(r.id).then((thumb) => {
        if (!thumb || !poster.isConnected) return;
        const img = h('img', { alt: '', decoding: 'async', src: thumb, draggable: 'false' });
        img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
        poster.append(img);
      });
      const current = !!(g.match && g.match.id === r.id);
      return h('button', { class: `result${current ? ' current' : ''}`, type: 'button', onclick: () => choose(r),
        'aria-label': `${r.name}${r.year ? ', ' + r.year : ''}${r.verified ? ', verified' : ''}${current ? ', current match' : ''}` },
      poster,
      h('div', { class: 'meta' }, h('div', { class: 'name', text: r.name }),
        h('div', { class: 'sub' }, r.year ? String(r.year) : '', r.verified ? verifiedMark() : null)));
    }

    async function choose(r) {
      try {
        await call(A.match(id, r.id));
        m.close();
        toast(`Matched to ${r.name}${r.year ? ` (${r.year})` : ''}.`);
      } catch (e) {
        toast(e.message, 'error');
      }
    }

    async function search() {
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      const mine = ++seq;
      busy(searchBtn, true, 'Searching…');
      try {
        const res = await call(A.search(q));
        if (mine === seq) show(res.results || []);
      } catch (e) {
        if (mine === seq) show(null, e.message);
      } finally {
        if (mine === seq) busy(searchBtn, false);
      }
    }

    if (g.status === 'nokey') show(null, 'Add your SteamGridDB API key to search.');
    else if (g.candidates && g.candidates.length) show(g.candidates);
    else if (g.status !== 'error') search();
    requestAnimationFrame(() => { input.focus(); input.select(); });
  }

  // ------------------------------------------------------------------ folder / program browser

  async function openBrowser(mode) {
    if (!S) return;
    const isExe = mode === 'exe';
    const st = { path: null, parent: null, sel: null, seq: 0, places: [] };
    const placesEl = h('nav', { class: 'places', 'aria-label': 'Places' });
    const pathInput = h('input', { class: 'input', type: 'text', 'aria-label': 'Folder', spellcheck: 'false', autocomplete: 'off' });
    const upBtn = h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Up one folder', title: 'Up one folder', disabled: true, onclick: () => { if (st.parent) go(st.parent); } }, icon('up'));
    const rows = h('div', { class: 'rows', role: 'listbox', 'aria-label': isExe ? 'Folders and programs' : 'Folders' });
    const useBtn = h('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: confirmPick }, isExe ? 'Add this game' : 'Use this folder');
    const nativeBtn = h('button', { class: 'btn btn-text', type: 'button', onclick: native }, 'Use the Windows picker instead');
    const m = openModal({
      title: isExe ? "Choose a game's program" : 'Choose a folder of games',
      sub: isExe ? "Find the game's .exe file. Steam will start the game with it." : 'Pick the folder that holds your games. It can hold one game or many.',
      body: h('div', { class: 'browser' }, placesEl,
        h('div', { class: 'listing' },
          h('form', { class: 'pathbar', onsubmit: (e) => { e.preventDefault(); go(pathInput.value); } }, upBtn, pathInput),
          rows)),
      foot: [nativeBtn, h('span', { class: 'spacer' }), h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => m.close() }, 'Cancel'), useBtn],
      width: 880,
      cls: 'flush',
    });

    rows.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...rows.querySelectorAll('.row')];
      const i = items.indexOf(activeIn());
      const next = items[e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1)];
      if (next) { e.preventDefault(); next.focus(); }
    });

    function renderPlaces() {
      const groups = [
        ['Places', st.places.filter((p) => ['desktop', 'downloads', 'documents'].includes(p.kind))],
        ['Drives', st.places.filter((p) => p.kind === 'drive')],
        ['Game folders', st.places.filter((p) => p.kind === 'games')],
        ['Recent', (st.recent || []).map((p) => ({ label: baseName(p), path: p, kind: 'recent' }))],
      ];
      const lower = (st.path || '').toLowerCase();
      placesEl.replaceChildren(...groups.filter(([, list]) => list.length).map(([title, list]) =>
        h('div', { class: 'group' }, h('div', { class: 'group-title' }, title), list.map((p) => {
          const pl = p.path.toLowerCase().replace(/[\\/]+$/, '');
          const here = lower === pl || (p.kind !== 'drive' && lower.startsWith(pl + '\\'));
          return h('button', { class: `place${here ? ' here' : ''}${p.silent ? ' silent' : ''}`, type: 'button', title: p.silent ? `${p.label} isn't answering. Click to try it again.` : p.path, onclick: () => go(p.path) },
            icon({ desktop: 'desktop', downloads: 'downloads', documents: 'documents', drive: 'drive', games: 'games', recent: 'clock' }[p.kind] || 'folder'),
            h('span', { text: p.label }), p.silent && h('small', { text: 'not answering' }));
        }))));
    }

    async function go(p) {
      const mine = ++st.seq;
      const spin = setTimeout(() => { if (mine === st.seq) rows.replaceChildren(h('div', { class: 'rows-msg' }, h('span', { class: 'spinner' }))); }, 160);
      try {
        const res = await call(A.list(p, isExe ? 'exe' : 'folder'));
        if (mine !== st.seq || m.closed) return false;
        Object.assign(st, { path: res.path, parent: res.parent, sel: null });
        pathInput.value = res.path;
        if (activeIn() !== pathInput) pathInput.scrollLeft = pathInput.scrollWidth;
        upBtn.disabled = !res.parent;
        const items = [
          ...res.dirs.map((d) => h('button', { class: 'row', type: 'button', role: 'option', title: d.path, onclick: () => go(d.path) },
            icon('folder'), h('span', { class: 'rname', text: d.name }))),
          ...res.files.map((f) => {
            const row = h('button', { class: 'row file', type: 'button', role: 'option', 'aria-selected': 'false', title: f.path },
              icon('app'), h('span', { class: 'rname', text: f.name }), h('span', { class: 'rsize', text: fmtSize(f.size) }));
            row.addEventListener('click', () => selectFile(f, row));
            row.addEventListener('dblclick', () => { selectFile(f, row); confirmPick(); });
            return row;
          }),
        ];
        rows.replaceChildren(...(items.length ? items : [h('div', { class: 'rows-msg' }, isExe ? 'No folders or programs in here.' : 'No folders in here.')]));
        rows.scrollTop = 0;
        if (isExe) {
          useBtn.disabled = true;
          useBtn.replaceChildren('Add this game');
        } else {
          useBtn.disabled = false;
          useBtn.replaceChildren(`Use “${baseName(res.path)}”`);
        }
        renderPlaces();
        return true;
      } catch (e) {
        if (mine === st.seq && !m.closed) rows.replaceChildren(h('div', { class: 'rows-msg', text: e.message }));
        return false;
      } finally {
        clearTimeout(spin);
      }
    }

    function selectFile(f, row) {
      for (const r of rows.querySelectorAll('[aria-selected="true"]')) r.setAttribute('aria-selected', 'false');
      row.setAttribute('aria-selected', 'true');
      st.sel = f.path;
      useBtn.disabled = false;
      useBtn.replaceChildren(`Add “${f.name}”`);
    }

    function confirmPick() {
      if (isExe) {
        if (!st.sel) return;
        const p = st.sel;
        m.close();
        addExe(p);
      } else if (st.path) {
        const p = st.path;
        m.close();
        startScan(p);
      }
    }

    async function native() {
      busy(nativeBtn, true, 'Waiting for the Windows picker…');
      try {
        const picked = await call(isExe ? A.pickExe(st.path || '') : A.pickFolder(st.path || ''));
        if (picked && !m.closed) {
          m.close();
          if (isExe) addExe(picked); else startScan(picked);
        }
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        busy(nativeBtn, false);
      }
    }

    try {
      const pl = await call(A.places());
      if (m.closed) return;
      st.places = pl.places || [];
      st.recent = pl.recent || [];
      renderPlaces();
      const downloads = st.places.find((p) => p.kind === 'downloads');
      const candidates = [S.folder, ...st.recent, downloads && downloads.path, st.places[0] && st.places[0].path].filter(Boolean);
      for (const c of candidates) {
        if (m.closed || (await go(c))) return;
      }
      if (!m.closed) rows.replaceChildren(h('div', { class: 'rows-msg' }, 'Type a folder above, or use the Windows picker.'));
    } catch (e) {
      rows.replaceChildren(h('div', { class: 'rows-msg', text: e.message }));
    }
  }

  // ------------------------------------------------------------------ game details drawer

  let D = null;

  function openDrawer(id) {
    closePopover();
    if (D && D.id === id) return;
    if (D) closeDrawer(true);
    const e = {};
    D = { id, kind: 'cover', opts: {}, matchId: undefined, e, opener: deepActive() };
    e.scrim = h('div', { class: 'scrim', onclick: () => closeDrawer() });
    e.logo = h('div', { class: 'drawer-logo' });
    e.hero = h('div', { class: 'drawer-hero' }, e.logo,
      h('button', { class: 'icon-btn drawer-close', type: 'button', 'aria-label': 'Close', onclick: () => closeDrawer() }, icon('x')));
    e.name = h('input', { class: 'input', id: 'd-name', type: 'text', maxlength: '200', autocomplete: 'off', spellcheck: 'false' });
    e.name.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); e.name.blur(); } });
    e.name.addEventListener('change', saveName);
    e.exe = h('select', { class: 'select', id: 'd-exe' });
    e.exe.addEventListener('change', saveExe);
    e.existing = h('div');
    e.match = h('div');
    e.tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Artwork type' });
    e.options = h('div', { role: 'tabpanel', 'aria-live': 'polite' });
    e.include = h('button', { class: 'switch', id: 'd-include', type: 'button', role: 'switch', onclick: () => toggleInclude(id) });
    e.panel = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Game details', tabindex: '-1' },
      e.hero,
      h('div', { class: 'drawer-body' },
        h('div', { class: 'field' }, h('label', { for: 'd-name' }, 'Name in Steam'), e.name),
        h('div', { class: 'field' }, h('label', { for: 'd-exe' }, 'Program Steam starts'), e.exe),
        e.existing,
        h('div', { class: 'field' }, h('div', { class: 'label' }, 'Artwork from SteamGridDB'), e.match),
        h('div', null, e.tabs, e.options)),
      h('div', { class: 'drawer-foot' },
        h('label', { class: 'switch-row', for: 'd-include' }, e.include, 'Add to Steam'),
        h('button', { class: 'btn btn-text', type: 'button', onclick: removeGame }, icon('trash'), 'Remove from list')));
    layer.append(e.scrim, e.panel);
    lockScroll();
    renderDrawer();
    requestAnimationFrame(() => { if (D && D.e === e) e.panel.focus(); });
  }

  function closeDrawer(instant) {
    if (!D) return;
    const { e, opener } = D;
    D = null;
    if (instant) { e.scrim.remove(); e.panel.remove(); } else { leave(e.scrim); leave(e.panel); }
    lockScroll();
    if (!instant && opener && opener.isConnected && !ui.modal) opener.focus({ preventScroll: true });
  }

  function renderDrawer() {
    if (!D) return;
    const g = games.get(D.id);
    if (!g) { closeDrawer(); return; }
    const e = D.e;
    const matchId = g.match ? g.match.id : null;
    if (matchId !== D.matchId) { D.matchId = matchId; D.opts = {}; }

    // Preview like Steam's game page: background art with the logo on top.
    const heroSrc = g.art.hero ? g.art.hero.thumb : g.art.cover ? g.art.cover.thumb : null;
    const heroKey = `${heroSrc}|${!g.art.hero}`;
    if (heroKey !== D.heroKey) {
      D.heroKey = heroKey;
      const old = e.hero.querySelector('.hero-img');
      if (old) old.remove();
      if (heroSrc) {
        const img = h('img', { class: `hero-img${g.art.hero ? '' : ' blur'}`, alt: '', decoding: 'async', src: heroSrc, draggable: 'false' });
        img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
        e.hero.prepend(img);
      }
    }
    const logoSrc = g.art.logo ? g.art.logo.thumb : null;
    const logoKey = logoSrc || `name:${g.name}`;
    if (logoKey !== D.logoKey) {
      D.logoKey = logoKey;
      if (logoSrc) {
        const img = h('img', { alt: g.name, decoding: 'async', src: logoSrc, draggable: 'false' });
        img.addEventListener('error', () => img.replaceWith(h('h2', { text: g.name })), { once: true });
        e.logo.replaceChildren(img);
      } else {
        e.logo.replaceChildren(h('h2', { text: g.name }));
      }
    }

    if (activeIn() !== e.name) e.name.value = g.name;
    const exes = g.exes.includes(g.exe) ? g.exes : [g.exe, ...g.exes];
    const exeSig = exes.join('|') + '#' + g.exe;
    if (exeSig !== D.exeSig) {
      D.exeSig = exeSig;
      e.exe.replaceChildren(...exes.map((p) => h('option', { value: p, text: relPath(p, g.folder) })));
      e.exe.value = g.exe;
    }

    const exSig = g.existing ? g.existing.name : '';
    if (exSig !== D.exSig) {
      D.exSig = exSig;
      put(e.existing, g.existing ? h('div', { class: 'note' },
        `Already in your Steam library as “${g.existing.name}”. Adding it again refreshes its artwork and doesn't make a copy.`) : '');
    }

    renderMatchRow(g);
    e.include.setAttribute('aria-checked', String(!!g.include));
    renderArt(g);
  }

  function renderMatchRow(g) {
    const sig = `${g.status}|${g.match ? JSON.stringify(g.match) : ''}|${g.message}`;
    if (sig === D.matchSig) return;
    D.matchSig = sig;
    const btn = (label, fn) => h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: fn }, label);
    let row;
    if (g.status === 'matching' || g.status === 'pending') {
      row = h('div', { class: 'match-row' }, h('span', { class: 'spinner' }), h('div', { class: 'grow' }, 'Looking it up on SteamGridDB…'));
    } else if (g.match) {
      row = h('div', { class: 'match-row' },
        h('div', { class: 'grow' }, h('div', { class: 'match-name', text: g.match.name }),
          h('div', { class: 'match-meta' }, g.match.year ? String(g.match.year) : '', g.match.verified ? verifiedMark() : null)),
        btn('Change', () => openMatch(g.id)));
    } else {
      const text = {
        choose: sameName(g) ? 'Not matched yet. SteamGridDB has more than one game with this name.'
          : 'Not matched yet. SteamGridDB has no exact match for this name.',
        notfound: "SteamGridDB didn't find this game.",
        error: g.message || 'The lookup failed.',
        nokey: 'Add your SteamGridDB API key to get artwork.',
        noart: 'You chose to add it without artwork.',
      }[g.status] || 'Not matched.';
      row = h('div', { class: 'match-row' }, h('div', { class: 'grow', text }),
        g.status === 'nokey' ? btn('Add key', openKeyModal) : btn('Find it', () => openMatch(g.id)));
    }
    D.e.match.replaceChildren(row);
  }

  function renderArt(g) {
    const e = D.e;
    const ready = g.match && g.artState === 'ready';
    const marks = KINDS.map((k) => (!ready ? '' : g.art[k] ? 'ok' : g.artErrors[k] ? 'bad' : 'off'));
    const tabSig = D.kind + marks.join();
    if (tabSig !== D.tabSig) {
      D.tabSig = tabSig;
      const a = activeIn();
      const focused = a && e.tabs.contains(a) ? a.dataset.kind : null;
      e.tabs.replaceChildren(...KINDS.map((k, i) => h('button', {
        class: 'tab', type: 'button', role: 'tab', 'data-kind': k, 'aria-selected': String(k === D.kind), tabindex: k === D.kind ? '0' : '-1',
        onclick: () => { D.kind = k; schedule('drawer'); },
        onkeydown: (ev) => {
          if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
          ev.preventDefault();
          D.kind = KINDS[(i + (ev.key === 'ArrowRight' ? 1 : KINDS.length - 1)) % KINDS.length];
          renderDrawer();
          const t = e.tabs.querySelector(`[data-kind="${D.kind}"]`);
          if (t) t.focus();
        },
      }, KIND_LABEL[k], marks[i] ? h('span', { class: `mark${marks[i] === 'ok' ? '' : ' ' + marks[i]}`, 'aria-hidden': 'true' }) : null)));
      if (focused) { const t = e.tabs.querySelector(`[data-kind="${focused}"]`); if (t) t.focus(); }
    }

    const kind = D.kind;
    const chosen = g.artOff.includes(kind) ? null : g.art[kind] ? g.art[kind].url : null;
    const off = g.artOff.includes(kind);
    let state;
    if (!g.match) state = 'nomatch';
    else if (g.artState === 'loading' && !g.art[kind] && !Array.isArray(D.opts[kind])) state = 'loading';
    else {
      const o = D.opts[kind];
      if (o === undefined) { loadOptions(kind); state = 'loading'; }
      else if (o === 'loading') state = 'loading';
      else if (!Array.isArray(o)) state = `error:${o.error}`;
      else state = `list:${o.length}`;
    }
    const panelSig = `${kind}|${D.matchId}|${state}|${g.status}`;
    if (panelSig !== D.panelSig) {
      D.panelSig = panelSig;
      let content;
      if (state === 'nomatch') {
        content = h('div', { class: 'art-msg' }, g.status === 'matching' || g.status === 'pending'
          ? 'Looking up artwork…' : 'Find this game on SteamGridDB first, then pick its artwork here.');
      } else if (state === 'loading') {
        content = h('div', { class: 'art-msg' }, h('span', { class: 'spinner inline' }), 'Loading artwork…');
      } else if (state.startsWith('error:')) {
        content = h('div', { class: 'art-msg' }, state.slice(6), ' ',
          h('button', { class: 'btn btn-text', type: 'button', onclick: () => { delete D.opts[kind]; D.panelSig = ''; schedule('drawer'); } }, 'Try again'));
      } else {
        const list = D.opts[kind];
        if (!list.length) {
          content = h('div', { class: 'art-msg' }, `SteamGridDB has no ${KIND_WORD[kind]} for this game.`);
        } else {
          content = h('div', { class: 'options', 'data-kind': kind },
            h('button', { class: 'opt opt-none', type: 'button', 'data-url': '', onclick: () => pickArt(kind, null) }, `No ${KIND_WORD[kind]}`),
            list.map((o, i) => {
              const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', src: o.thumb, draggable: 'false' });
              img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
              return h('button', { class: 'opt', type: 'button', 'data-url': o.url, onclick: () => pickArt(kind, o.url),
                'aria-label': `${KIND_LABEL[kind]} option ${i + 1}${o.width ? `, ${o.width} by ${o.height}` : ''}` }, img);
            }));
        }
      }
      e.options.replaceChildren(content);
    }
    for (const b of e.options.querySelectorAll('.opt')) {
      const pressed = b.dataset.url === '' ? off : b.dataset.url === chosen;
      b.setAttribute('aria-pressed', String(pressed));
    }
  }

  async function loadOptions(kind) {
    const { id, matchId } = D;
    D.opts[kind] = 'loading';
    let result;
    try {
      const res = await call(A.artOptions(id, kind));
      result = res.options || [];
    } catch (err) {
      result = { error: err.message };
    }
    if (D && D.id === id && D.matchId === matchId) {
      D.opts[kind] = result;
      schedule('drawer');
    }
  }

  async function pickArt(kind, url) {
    if (!D) return;
    const g = games.get(D.id);
    if (!g) return;
    if (url === null) {
      if (!g.artOff.includes(kind)) g.artOff = [...g.artOff, kind];
      g.art = { ...g.art, [kind]: null };
    } else {
      const list = Array.isArray(D.opts[kind]) ? D.opts[kind] : [];
      const option = list.find((o) => o.url === url);
      if (option) g.art = { ...g.art, [kind]: option };
      g.artOff = g.artOff.filter((k) => k !== kind);
    }
    schedule('drawer', 'main');
    try {
      await call(A.update(g.id, { art: { [kind]: url } }));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function saveName() {
    if (!D) return;
    const g = games.get(D.id);
    if (!g) return;
    const input = D.e.name;
    const value = input.value.trim();
    if (!value) { input.value = g.name; toast("The name can't be empty.", 'error'); return; }
    if (value === g.name) return;
    try {
      await call(A.update(g.id, { name: value }));
      toast('Name saved.');
    } catch (e) {
      toast(e.message, 'error');
      if (D && D.e.name === input) input.value = g.name;
    }
  }

  async function saveExe() {
    if (!D) return;
    const id = D.id;
    try {
      await call(A.update(id, { exe: D.e.exe.value }));
    } catch (e) {
      toast(e.message, 'error');
      if (D) { D.exeSig = ''; schedule('drawer'); }
    }
  }

  async function removeGame() {
    if (!D) return;
    const g = games.get(D.id);
    if (!g) return;
    closeDrawer();
    await act(A.remove(g.id), `Removed ${g.name} from the list.`);
  }

  // ------------------------------------------------------------------ add / undo jobs

  // okGames: the games open in Steam that the user agreed may close with it
  async function startAdd(confirmed, idsArg, okGames) {
    const ids = idsArg || order.filter((id) => games.get(id) && games.get(id).include);
    if (!ids.length) return;
    try {
      const res = await call(A.add(ids, !!confirmed, okGames || []));
      if (res && res.needsConfirm) confirmRestart('add', ids.length, res.openGames, (ok) => startAdd(true, ids, ok));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function startUndo(confirmed, okGames) {
    try {
      const res = await call(A.undo(!!confirmed, okGames || []));
      if (res && res.needsConfirm) confirmRestart('undo', S && S.undo ? S.undo.count : 0, res.openGames, (ok) => startUndo(true, ok));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  /** Undo from elsewhere in Lodestar (settings): say what will be removed and ask first. */
  function confirmUndo() {
    if (!S || !S.undo || (S.job && S.job.running)) return;
    const u = S.undo;
    const names = (u.names || []).slice(0, 4);
    const more = u.count - names.length;
    const restart = !!S.steamRunning;
    const yes = h('button', { class: 'btn btn-primary', type: 'button', 'data-autofocus': '' }, restart ? 'Restart Steam and undo' : 'Undo the add');
    const m = openModal({
      title: `Take ${plural(u.count, 'game')} back out of Steam?`,
      body: [
        h('p', { class: 'modal-text' }, names.length
          ? `Added ${u.time ? relTime(u.time) : 'last time'}: ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}. Games you added before that stay.`
          : `These were added ${u.time ? relTime(u.time) : 'last time'}. Games you added before that stay.`),
        restart ? h('p', { class: 'modal-text' }, "Steam only notices removed games when it starts, so I'll close it and start it again. If you're playing something, quit the game first.") : null,
      ],
      foot: [h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => m.close() }, 'Cancel'), yes],
      width: 480,
    });
    yes.addEventListener('click', () => { m.close(true); startUndo(restart); });
  }

  async function dismissJob() {
    const job = S && S.job;
    if (!job || job.running) return;
    ui.hiddenJob = job.id;
    schedule('job');
    try {
      await call(A.dismiss());
    } catch (e) {
      ui.hiddenJob = null;
      schedule('job');
      toast(e.message, 'error');
    }
  }

  function retryJob(job) {
    if (job.kind === 'undo') { startUndo(true); return; }
    const ids = job.items.map((i) => i.id).filter((id) => games.has(id));
    if (!ids.length) { toast("Those games aren't in the list anymore.", 'error'); return; }
    startAdd(true, ids);
  }

  const RING = 2 * Math.PI * 46;
  let J = null;
  const setTitle = (t) => { if (hooks.title) { try { hooks.title(t || null); } catch { /* ignore */ } } };

  function renderJob() {
    const job = S.job;
    if (!job || ui.hiddenJob === job.id) {
      if (J) {
        const w = J.wrap;
        J = null;
        leave(w);
        lockScroll();
        setTitle(null);
      }
      return;
    }
    const mode = job.running ? 'progress' : job.phase === 'done' ? 'done' : 'failed';
    if (!J) {
      closeDrawer(true);
      closePopover();
      if (ui.modal) ui.modal.close(true);
      const panel = h('div', { class: 'job', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'job-title', tabindex: '-1' });
      const wrap = h('div', { class: 'job-wrap' }, panel);
      layer.append(wrap);
      J = { wrap, panel, jobId: null, mode: null };
      lockScroll();
    }
    if (J.jobId !== job.id || J.mode !== mode) {
      const replacing = J.mode !== null;
      J.jobId = job.id;
      J.mode = mode;
      if (mode === 'progress') {
        buildProgress(job);
      } else if (mode === 'done') {
        buildDone(job);
        if (ui.watchedJob === job.id) {
          ui.watchedJob = null;
          if (job.kind === 'add' && hooks.celebrate) { try { hooks.celebrate(); } catch { /* ignore */ } }
        }
      } else {
        buildFailed(job);
      }
      if (replacing && !still() && J.panel.animate) {
        J.panel.animate([{ opacity: 0, transform: 'scale(0.98)' }, { opacity: 1, transform: 'none' }],
          { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      }
      requestAnimationFrame(() => { if (J && visible) (J.panel.querySelector('[data-autofocus]') || J.panel).focus(); });
    }
    if (mode === 'progress') updateProgress(job);
    else setTitle(null);
  }

  function buildProgress(job) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 104 104');
    svg.setAttribute('aria-hidden', 'true');
    const track = document.createElementNS(SVGNS, 'circle');
    const bar = document.createElementNS(SVGNS, 'circle');
    for (const c of [track, bar]) {
      c.setAttribute('cx', '52');
      c.setAttribute('cy', '52');
      c.setAttribute('r', '46');
    }
    track.setAttribute('class', 'track');
    bar.setAttribute('class', 'bar');
    bar.style.strokeDasharray = String(RING);
    bar.style.strokeDashoffset = String(RING);
    svg.append(track, bar);
    J.bar = bar;
    J.pct = h('div', { class: 'pct' });
    J.title = h('h2', { id: 'job-title' });
    J.detail = h('p');
    J.list = h('div', { class: 'job-items' });
    J.items = new Map();
    put(J.panel,
      h('div', { class: 'job-top' },
        h('div', { class: 'ring', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-labelledby': 'job-title' }, svg, J.pct),
        h('div', { class: 'job-phase', 'aria-live': 'polite' }, J.title, J.detail)),
      job.items.length ? J.list : null);
  }

  function updateProgress(job) {
    const p = Math.max(0, Math.min(1, job.progress || 0));
    const pct = Math.round(p * 100);
    J.bar.style.strokeDashoffset = String(RING * (1 - p));
    J.pct.textContent = `${pct}%`;
    J.pct.parentElement.setAttribute('aria-valuenow', String(pct));
    J.title.textContent = job.message || 'Working…';
    const hints = {
      preparing: 'Waiting for SteamGridDB to answer.',
      closing: "It starts again by itself when I'm done.",
      saving: "A backup of Steam's library file is made first.",
    };
    J.detail.textContent = job.detail && job.phase === 'artwork' ? job.detail : hints[job.phase] || '';
    setTitle(`${job.kind === 'undo' ? 'Undoing' : 'Adding games'} (${pct}%)`);
    for (const it of job.items) {
      let row = J.items.get(it.id);
      if (!row) {
        const mini = h('div', { class: 'mini' });
        if (it.cover) mini.append(h('img', { alt: '', src: it.cover, decoding: 'async', draggable: 'false' }));
        row = { el: h('div', { class: 'job-item' }, mini, h('div', { class: 'grow', text: it.name })), state: h('span', { class: 'state' }), sig: '' };
        row.el.append(row.state);
        J.items.set(it.id, row);
        J.list.append(row.el);
      }
      let text;
      let cls = 'state';
      let spin = false;
      if (it.state === 'done') { text = it.mode === 'updated' ? 'Updated' : 'Added'; cls += ' done'; }
      else if (it.state === 'artwork' && job.phase === 'artwork') { spin = true; text = it.art.got.length ? plural(it.art.got.length, 'image') : 'Artwork'; }
      else if (it.state === 'artwork') text = 'Ready';
      else text = 'Waiting';
      const sig = cls + text + spin;
      if (sig !== row.sig) {
        row.sig = sig;
        row.state.className = cls;
        put(row.state, spin ? h('span', { class: 'spinner' }) : it.state === 'done' ? icon('check') : null, text);
      }
    }
  }

  function buildDone(job) {
    const r = job.result || {};
    const acc = S.accountName;
    if (job.kind === 'undo') {
      put(J.panel,
        h('div', { class: 'job-done' },
          h('div', { class: 'seal' }, icon('check', '')),
          h('h2', { class: 'big', id: 'job-title' }, r.removed ? `Removed ${plural(r.removed, 'game')} from Steam` : 'Nothing left to undo'),
          h('p', { class: 'lead' }, r.removed
            ? `Their artwork was moved to the backups folder.${r.steamStarted ? ' Steam is starting again.' : ''}`
            : 'Those games were already gone from Steam.')),
        h('div', { class: 'job-actions' },
          h('button', { class: 'btn btn-primary', type: 'button', 'data-autofocus': '', onclick: dismissJob }, 'Done')));
      return;
    }
    let title;
    if (r.added && r.updated) title = `Added ${plural(r.added, 'game')} and updated ${r.updated}`;
    else if (r.added) title = `Added ${plural(r.added, 'game')} to Steam`;
    else title = `Updated ${plural(r.updated || 0, 'game')} in Steam`;
    const where = acc ? `${acc}'s library` : 'your library';
    let lead;
    if (r.steamStarted) lead = `They're in ${where}. Steam is starting again, so they'll show up in a moment.`;
    else if (r.steamWasRunning) lead = `They're in ${where}. Start Steam again to see them.`;
    else lead = `They're in ${where}. Start Steam to see them.`;
    const problems = r.problems || [];
    const byReason = new Map();   // one line per reason, naming every game it applies to
    for (const p of problems) {
      if (!byReason.has(p.text)) byReason.set(p.text, { text: p.text, many: p.many || p.text, games: [] });
      const g = byReason.get(p.text);
      if (!g.games.includes(p.game)) g.games.push(p.game);
    }
    const steamOpen = r.steamStarted || S.steamRunning;
    put(J.panel,
      h('div', { class: 'job-done' },
        h('div', { class: 'seal' }, icon('check', '')),
        h('h2', { class: 'big', id: 'job-title' }, title),
        h('p', { class: 'lead' }, lead)),
      problems.length ? h('div', { class: 'problems' },
        h('h3', null, 'Some artwork is missing'),
        h('ul', null, [...byReason.values()].map((g) => h('li', null, h('strong', { text: andList(g.games) }), ': ', g.games.length > 1 ? g.many : g.text)))) : null,
      h('div', { class: 'job-actions' },
        h('button', { class: 'btn btn-primary', type: 'button', 'data-autofocus': '', onclick: async () => {
          await act(A.openSteam());
          dismissJob();
        } }, icon('library'), steamOpen ? 'Open Steam library' : 'Start Steam'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: dismissJob }, 'Done'),
        h('span', { class: 'spacer' }),
        r.added && S.undo ? h('button', { class: 'btn btn-text', type: 'button', onclick: () => startUndo(false) }, icon('undo'), 'Undo') : null));
  }

  function buildFailed(job) {
    put(J.panel,
      h('div', { class: 'job-done' },
        h('div', { class: 'seal bad' }, icon('x', '')),
        h('h2', { class: 'big', id: 'job-title' }, job.kind === 'undo' ? "Couldn't undo" : "Couldn't add the games"),
        h('p', { class: 'lead', text: job.error || 'Something went wrong.' }),
        job.touched ? null : h('p', { class: 'lead more' }, 'Nothing in Steam was changed.'),
        job.steamWasRunning && job.steamStarted ? h('p', { class: 'lead more' }, 'Steam has been started again.') : null),
      h('div', { class: 'job-actions' },
        job.retry ? h('button', { class: 'btn btn-primary', type: 'button', 'data-autofocus': '', onclick: () => retryJob(job) }, icon('refresh'), 'Try again') : null,
        h('button', { class: 'btn btn-ghost', type: 'button', 'data-autofocus': job.retry ? null : '', onclick: dismissJob }, 'Close'),
        h('span', { class: 'spacer' }),
        job.touched ? h('button', { class: 'btn btn-text', type: 'button', onclick: () => act(A.showBackups()) }, 'Open backups folder') : null));
  }

  // ------------------------------------------------------------------ drop a folder or a game

  function isFileDrag(e) {
    const t = e.dataTransfer && e.dataTransfer.types;
    return !!t && [...t].includes('Files');
  }
  let dragDepth = 0;
  function bindDrop() {
    const over = (on) => host.classList.toggle('dropping', on);
    host.addEventListener('dragenter', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragDepth++;
      if (!hasLayer() && !ui.scan && !(S && S.job && S.job.running)) over(true);
    });
    host.addEventListener('dragover', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = hasLayer() ? 'none' : 'copy';
    });
    host.addEventListener('dragleave', (e) => {
      if (!isFileDrag(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) over(false);
    });
    host.addEventListener('drop', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragDepth = 0;
      over(false);
      dropPaths(pathsOf(e.dataTransfer));
    });
  }
  function pathsOf(dataTransfer) {
    const files = [...((dataTransfer && dataTransfer.files) || [])];
    return files.map((f) => { try { return pathForFile ? pathForFile(f) : ''; } catch { return ''; } }).filter(Boolean);
  }
  /** Programs are added one by one (up to 20); otherwise the first folder is scanned. */
  function dropPaths(paths) {
    if (!S) { toast('Still getting ready. Try again in a moment.'); return false; }
    if (S.job && S.job.running) { toast('Wait until Steam is finished updating, then drop it again.'); return false; }
    if (ui.scan) { toast("Wait for this folder's scan to finish, then drop it again."); return false; }
    if (hasLayer()) return false;
    if (!paths.length) { toast("I couldn't read what was dropped. Use Choose a folder instead.", 'error'); return false; }
    const exes = paths.filter((p) => /\.exe$/i.test(p));
    if (exes.length) { for (const p of exes.slice(0, 20)) addExe(p); return true; }
    if (paths.length > 1) toast(`Scanning ${baseName(paths[0])}. Drop one folder at a time.`);
    startScan(paths[0]);
    return true;
  }

  // ------------------------------------------------------------------ mount, show, hide

  let pollTimer = 0;
  function mount(opts) {
    if (root) return Promise.resolve();
    A = opts.api;
    hooks = opts.hooks || {};
    host = opts.host;
    chipSlot = opts.chipSlot || null;
    pathForFile = opts.pathForFile || null;
    root = host.attachShadow({ mode: 'open' });
    const css = h('link', { rel: 'stylesheet', href: 'adder.css' });
    bannersEl = h('div', { id: 'banners', 'aria-live': 'polite' });
    main = h('main', { id: 'main' });
    dockSlot = h('div', { id: 'dock-slot' });
    scroller = h('div', { class: 'scroller' }, h('div', { class: 'frame' }, bannersEl, main), dockSlot);
    layer = h('div', { id: 'layer' });
    toasts = h('div', { id: 'toasts', 'aria-live': 'polite' });
    const dropZone = h('div', { class: 'dropzone', 'aria-hidden': 'true' },
      h('div', { class: 'dropzone-card' }, icon('drop'), h('b', null, 'Drop to add'), h('span', null, 'A folder of games, or one game’s .exe')));
    root.append(css, scroller, dropZone, layer, toasts);
    let wasScrolled = false;
    scroller.addEventListener('scroll', () => {
      const now = scroller.scrollTop > 4;
      if (now === wasScrolled) return;
      wasScrolled = now;
      scroller.classList.toggle('scrolled', now);
      if (hooks.scrolled) { try { hooks.scrolled(now); } catch { /* only looks */ } }
    }, { passive: true });
    scroller.addEventListener('animationend', (e) => { if (e.target === scroller) scroller.classList.remove('entering'); });
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', () => closePopover());
    addEventListener('focus', () => { if (visible) refreshStatus(false); });
    bindDrop();
    A.onEvent(onEvent);
    put(main, h('section', { class: 'scanning', role: 'status' }, h('div', { class: 'orbit', 'aria-hidden': 'true' }, h('span')), h('h2', null, 'Getting ready'), h('p', null, 'Looking for Steam on this PC.')));
    return boot();
  }

  function show() {
    const was = visible;
    visible = true;
    if (!was && scroller && !still()) {
      scroller.classList.remove('entering');
      void scroller.offsetWidth;   // restart the fade
      scroller.classList.add('entering');
    }
    if (hooks.scrolled && scroller) { try { hooks.scrolled(scroller.scrollTop > 4); } catch { /* only looks */ } }
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (visible && !document.hidden && document.hasFocus() && !(S && S.job && S.job.running)) refreshStatus(false);
    }, 5000);
    refreshStatus(false);
    if (J) requestAnimationFrame(() => { if (J && visible) (J.panel.querySelector('[data-autofocus]') || J.panel).focus(); });
  }

  function hide() {
    visible = false;
    clearInterval(pollTimer);
    closePopover();
  }

  return {
    mount, show, hide,
    drop: (paths) => dropPaths(Array.isArray(paths) ? paths.filter((p) => typeof p === 'string' && p) : []),
    pathsOf,
    state: () => S,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    chooseAccount, startUndo: confirmUndo, openKey: openKeyModal,
    /** An account's Steam picture (or its first letter) as an element with the given class. */
    avatarEl: (acc, cls) => avatar(acc, cls),
    showBackups: () => act(A.showBackups()),
    refresh: () => refreshStatus(true),
    /** Something of the adder's is open on top (dialog, job, details, menu). */
    hasLayer,
    /** Close menus and dialogs; true if something was closed. */
    escape() {
      if (ui.popover) { closePopover(); return true; }
      if (ui.modal) { ui.modal.close(); return true; }
      if (D) { closeDrawer(); return true; }
      return false;
    },
    get jobRunning() { return !!(S && S.job && S.job.running); },
    get job() { return S ? S.job : null; },
  };
})();
