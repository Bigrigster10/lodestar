/* "Add ROMs": choose or drop game files, say which console they're for, see what happens with each, and off they go (disk/addroms.js does it). */
(() => {
  let m = null, D = null, turn = 0;   // D: what was chosen so far
  const size = (n) => (n >= 1e9 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1048576) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const fresh = () => ({ paths: [], peek: null, id: '', q: '', plan: null, on: new Set(), move: !!(D && D.move), busy: '', error: '', list: (D && D.list) || [], state: (D && D.state) || { busy: false }, hide: 0 });
  const con = (id) => D.list.find((c) => c.id === id), label = (c) => { const n = sysName(c.id); return n === c.id ? c.name : n; };
  // The names people use for them, next to ES-DE's own
  const ALSO = { psx: 'ps1 psone playstation 1', ps2: 'playstation 2', ps3: 'playstation 3', genesis: 'mega drive md', megadrive: 'genesis', snes: 'super nintendo super nes', nes: 'nintendo entertainment system', gc: 'gamecube ngc', n64: 'nintendo 64', nds: 'ds', n3ds: '3ds', gba: 'game boy advance gameboy', gb: 'game boy gameboy', gbc: 'game boy color gameboy', tg16: 'turbografx pc engine', psvita: 'vita ps vita', dreamcast: 'dc', mastersystem: 'sms', arcade: 'mame', xbox360: '360' };

  async function open(paths) {
    if (!m || !m.isConnected) {
      D = fresh(); m = lModal('addroms', 'Add ROMs', `<div class="artop"><h2>Add ROMs</h2>${lX}</div><div class="arbody"></div>`); wire(); m.onclosed = () => { m = null; turn++; };
    }
    draw();
    try { const r = await call(window.api.addRoms()); if (!m) return; D.list = r.consoles; D.state = r.state; D.ready = true; if (!r.state.busy && r.state.last) D.hide = r.state.last.nr; } catch (e) { D.error = e.message; D.ready = true; }
    draw(); if (paths && paths.length && !D.state.busy) take(paths);
  }
  async function take(paths) {
    if (!paths || !paths.length) return;
    const t = ++turn; Object.assign(D, { paths, peek: null, plan: null, error: '', busy: 'Looking at what you chose…' }); if (D.state.last) D.hide = D.state.last.nr; draw();
    try { const p = await call(window.api.addRomsPeek(paths)); if (t !== turn) return; D.busy = ''; if (!p.files) { D.paths = []; D.error = 'There are no files in there.'; } else D.peek = p; } catch (e) { if (t !== turn) return; D.busy = ''; D.paths = []; D.error = e.message; }
    if (D.id && D.peek) return sort(D.id);
    draw(); const q = m && m.querySelector('.arq'); if (q) q.focus();
  }
  async function sort(id) {
    const t = ++turn; Object.assign(D, { id, plan: null, error: '', busy: 'Checking every game…' }); draw();
    try { const p = await call(window.api.addRomsLook(D.paths, id)); if (t !== turn) return; D.plan = p; D.on = new Set(p.items.filter((x) => x.state === 'ready').map((x) => x.i)); } catch (e) { if (t !== turn) return; D.error = e.message; }
    D.busy = ''; draw(); const b = m && m.querySelector('#argo'); if (b) b.focus();
  }
  const pick = async (folder) => { try { const l = await call(window.api.addRomsPick(folder)); if (l.length && m) take(l); } catch (e) { toastMsg(e.message); } };
  async function begin() {
    if (!D.plan || !D.on.size) return;
    try { await call(window.api.addRomsGo({ nr: D.plan.nr, picks: [...D.on], move: D.move })); D.state = { busy: true, done: 0, total: 1, n: 0, of: D.on.size, at: '' }; D.plan = null; } catch (e) { D.error = e.message; }
    news();
  }
  /** The work got further, or is done. */
  async function news() {
    let s; try { s = await call(window.api.addRomsState()); } catch { return; }
    const was = D && D.state.busy;
    if (!m) { if (!s.busy && s.last && (!D || D.said !== s.last.nr)) { D = D || fresh(); D.said = s.last.nr; toastMsg(sum(s.last)); } return; }
    D.state = s; if (s.busy && was && m.querySelector('.arbar')) return bar(); if (!s.busy && s.last) { D.said = s.last.nr; if (was) { D.paths = []; D.peek = null; D.plan = null; } } draw();
  }
  const sum = (l) => (l.added ? `${plural(l.added, 'game')} added to ${l.name}.` : l.stopped ? 'Stopped. Nothing was added.' : 'Nothing was added.') + (l.stopped && l.added ? ' You stopped the rest.' : '');

  // ---------------------------------------------------------------- what's on it
  function consoles() {
    const q = plainName(D.q).trim(), like = D.peek.like.map(con).filter(Boolean), hit = (c) => !q || q.split(' ').every((w) => plainName(`${c.name} ${label(c)} ${c.id} ${ALSO[c.id] || ''}`).includes(w));
    const all = D.list.filter(hit).sort((a, b) => !!b.n - !!a.n || label(a).localeCompare(label(b))), row = (c, tip) => `<button class="arcon${tip ? ' like' : ''}" data-con="${esc(c.id)}"><b>${esc(label(c))}</b><small>${c.n ? plural(c.n, 'game') : 'none yet'}${D.list.some((x) => x !== c && label(x) === label(c)) ? `, folder ${esc(c.id)}` : ''}</small></button>`;
    const mine = all.filter((c) => c.n), rest = all.filter((c) => !c.n);
    return `<h3>Which console are they for?</h3>${like.length && !q ? `<p class="arsay">Looks like:</p><div class="arcons">${like.map((c) => row(c, true)).join('')}</div>` : ''}
      <input type="search" class="arq" placeholder="Find a console" aria-label="Find a console" value="${esc(D.q)}">
      <div class="arlist">${mine.length ? `<p class="arsay">The ones you have games for</p><div class="arcons">${mine.map((c) => row(c)).join('')}</div>` : ''}${rest.length ? `<p class="arsay">${mine.length ? 'All others' : 'All consoles'}</p><div class="arcons">${rest.map((c) => row(c)).join('')}</div>` : ''}${all.length ? '' : '<p class="arsay">No console is called that.</p>'}</div>`;
  }
  function games() {
    const p = D.plan, of = (...k) => p.items.filter((x) => k.includes(x.state)), go = of('ready'), ask = of('ask'), no = of('no'), there = of('there');
    const row = (x) => `<li class="${x.state}"><label>${x.state === 'ready' || x.state === 'ask' ? `<input type="checkbox" data-i="${x.i}"${D.on.has(x.i) ? ' checked' : ''}>` : '<i></i>'}<span><b>${esc(x.name)}</b>${x.why ? `<small>${esc(x.why)}</small>` : ''}</span><em>${size(x.size)}</em></label></li>`;
    const part = (t, l) => (l.length ? `<p class="arsay">${t}</p><ul class="arrows">${l.slice(0, 400).map(row).join('')}</ul>${l.length > 400 ? `<p class="arsay">And ${(l.length - 400).toLocaleString()} more.</p>` : ''}` : '');
    return `<div class="arlist">${part(plural(go.length, 'game') + ' to add', go)}${part('Not sure about these. Tick the ones you want', ask)}${part("These can't be added", no)}${part('Already there', there)}${p.left ? `<p class="arsay">${plural(p.left, 'other file')} (texts, pictures, saves) ${p.left === 1 ? 'is' : 'are'} left out.</p>` : ''}${p.items.length ? '' : '<p class="arsay">There is no game in what you chose.</p>'}</div>`;
  }
  const foot = () => {
    const n = D.on.size, sz = D.plan.items.filter((x) => D.on.has(x.i)).reduce((a, x) => a + x.size, 0), full = !D.move && D.plan.free >= 0 && sz > D.plan.free;
    return `<div class="seg" role="group" aria-label="Copy or move">${[['', 'Copy'], ['1', 'Move']].map(([v, t]) => `<button data-move="${v}" aria-pressed="${!!v === D.move}" class="${!!v === D.move ? 'on' : ''}">${t}</button>`).join('')}</div>
      <small>${full ? `Not enough room: they need ${size(sz)}, and ${size(D.plan.free)} is free.` : `${D.move ? 'The files leave the folder they are in now.' : 'The files you chose stay where they are.'} They go to ${esc(D.plan.folder)}.`}</small><button class="pick inline" id="argo"${n && !full ? '' : ' disabled'}>${n ? `Add ${plural(n, 'game')}` : 'Nothing chosen'}</button>`;
  };
  function html() {
    const s = D.state, l = !s.busy && s.last && s.last.nr !== D.hide && s.last;
    if (!D.ready) return '<p class="arsay">One moment…</p>';
    if (s.busy) return `<div class="arwork"><h3>Adding your games</h3><div class="arbar" role="progressbar" aria-label="Adding your games" aria-valuemin="0" aria-valuemax="100"><i></i></div><p class="arnow"></p><p class="arsay">You can close this window. Lodestar goes on.</p><button class="pick alt inline" id="arstop">Stop</button></div>`;
    if (!D.list.length) return `<p>Lodestar puts games into ES-DE's folders, one for each console. It didn't find ES-DE on this PC.</p><p class="arsay">If you have it, show Lodestar its folder. It's free, from es-de.org.</p><div class="row"><button class="pick inline" id="ardir">Choose ES-DE's folder</button></div>`;
    const err = D.error ? `<p class="arerr" role="alert">${esc(D.error)}</p>` : '';
    if (!D.paths.length) return (l ? `<div class="ardone" role="status"><h3>${esc(sum(l))}</h3>${l.failed.length ? `<p class="arsay">${plural(l.failed.length, 'game')} couldn't be added:</p><ul class="arrows">${l.failed.slice(0, 50).map((f) => `<li class="no"><label><i></i><span><b>${esc(f.name || 'Something went wrong')}</b><small>${esc(f.why)}</small></span></label></li>`).join('')}</ul>` : ''}<div class="row">${l.added ? '<button class="pick inline" id="arshow">Show them</button>' : ''}${l.undo ? '<button class="pick alt inline" id="arundo">Undo</button>' : ''}</div></div>` : '')
      + `${err}<div class="ardrop"><b>${l ? 'Add more' : 'Drop games here'}</b><span>Files, folders or archives, all for the same console.</span><div class="row"><button class="pick inline" id="arfiles">Choose files</button><button class="pick alt inline" id="arfolder">Choose a folder</button></div></div>`;
    const c = D.id && con(D.id), what = D.peek && `${D.peek.files === 1 ? D.peek.first : plural(D.peek.files, 'file')}, ${size(D.peek.size)}`;
    return `<div class="arsteps"><div><small>Chosen</small><b>${esc(what || D.paths[0].split(/[\\/]/).pop())}</b><button class="llink" id="aragain">Change</button></div>${c ? `<div><small>Console</small><b>${esc(label(c))}</b><button class="llink" id="arcon">Change</button></div>` : ''}</div>${err}
      ${D.busy ? `<p class="arsay" role="status">${esc(D.busy)}</p>` : D.plan ? games() + `<div class="arfoot">${foot()}</div>` : D.peek && !c ? consoles() : ''}`;
  }
  function bar() {
    const s = D.state, pc = Math.min(100, Math.round(s.done / s.total * 100)), b = m.querySelector('.arbar'); if (!b) return;
    b.setAttribute('aria-valuenow', pc); b.firstChild.style.width = pc + '%'; m.querySelector('.arnow').textContent = s.at ? `${s.n} of ${s.of}: ${s.at}` : 'Getting ready…';
  }
  function draw() {
    if (!m) return;
    const box = m.querySelector('.arbody'), id = document.activeElement && box.contains(document.activeElement) && document.activeElement.id;
    box.innerHTML = html(); if (D.state.busy) bar(); if (id && $(id)) $(id).focus();
    if (!m.contains(document.activeElement)) (box.querySelector('button:not(:disabled),input') || m.querySelector('button')).focus();
  }
  function wire() {
    const files = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    m.addEventListener('input', (e) => {
      if (e.target.matches('.arq')) { D.q = e.target.value; const at = e.target.selectionStart; draw(); const q = m.querySelector('.arq'); q.focus(); q.setSelectionRange(at, at); }
      if (e.target.dataset.i) { const i = Number(e.target.dataset.i); if (e.target.checked) D.on.add(i); else D.on.delete(i); m.querySelector('.arfoot').innerHTML = foot(); }
    });
    m.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.arq')) { const b = m.querySelector('.arlist .arcon'); if (b && D.q.trim()) { e.preventDefault(); sort(b.dataset.con); } } });
    m.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.con) sort(b.dataset.con);
      else if ('move' in b.dataset) { D.move = !!b.dataset.move; m.querySelector('.arfoot').innerHTML = foot(); m.querySelector(`[data-move="${b.dataset.move}"]`).focus(); }
      else if (b.id === 'arfiles') pick(false); else if (b.id === 'arfolder') pick(true); else if (b.id === 'argo') begin(); else if (b.id === 'arstop') { b.disabled = true; call(window.api.addRomsStop()).catch(() => {}); }
      else if (b.id === 'aragain') { turn++; Object.assign(D, { paths: [], peek: null, plan: null, busy: '', error: '', id: '', q: '' }); draw(); } else if (b.id === 'arcon') { turn++; Object.assign(D, { id: '', plan: null, busy: '', error: '', q: '' }); draw(); }
      else if (b.id === 'arshow') { const id = D.state.last.id; m.close(); go('lib'); lBrowse({ f: { sys: [id] } }); }
      else if (b.id === 'arundo') { b.disabled = true; try { const r = await call(window.api.addRomsUndo(D.state.last.nr)); toastMsg(r.kept ? `Undone, except for ${plural(r.kept, 'file')} that changed since.` : 'Undone. The files are where they were before.'); } catch (x) { toastMsg(x.message); } news(); }
      else if (b.id === 'ardir') { try { if (await call(window.api.romsPick())) { await loadRoms(); open(); } } catch (x) { toastMsg(x.message); } }
    });
    m.addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = D.state.busy ? 'none' : 'copy'; });
    m.addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); if (!D.state.busy && D.list.length) take(pathsOf(e.dataTransfer)); });
  }
  const pathsOf = (d) => (window.AdderUI && AdderUI.pathsOf ? AdderUI.pathsOf(d) : []);
  /** Files dropped on the Library */
  function drops(el) {
    const files = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    el.addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    el.addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); const l = pathsOf(e.dataTransfer); if (l.length) open(l); });
    el.addEventListener('click', (e) => { if (e.target.closest('[data-addroms]')) open(); });
  }
  window.AddRoms = { open, news, drops };
  drops(document.getElementById('libv'));   // this runs before the page's own script
})();
