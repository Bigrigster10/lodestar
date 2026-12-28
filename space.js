/* Storage: how much room your games take, on which drive, and which of the big ones you don't play. */
(() => {
  let d = null, busy = null, drive = '', old = '', by = new Map();
  const GB = 2 ** 30, size = (b) => (b >= 1024 * GB ? `${(b / GB / 1024).toFixed(1)} TB` : b >= GB ? `${(b / GB).toFixed(b < 100 * GB ? 1 : 0)} GB` : `${Math.max(1, Math.round(b / 2 ** 20))} MB`);
  function look() { return busy = busy || call(window.api.space()).then((x) => { d = x; by = new Map(x.games.filter((y) => y.bytes).map((y) => [y.key, y.bytes])); if (V.cur === 'lib' && (L.page === 'space' || L.panel || L.sort === 'size')) renderLib(); }).catch(() => { d = d || { games: [], drives: [] }; }).finally(() => { busy = null; }); }
  const OLD = { '': ['All', () => true], year: ['Not played for a year', (g) => !!g && !lNew(g) && Date.now() / 1000 - (g.last || 0) > 365 * 86400], never: ['Never played', (g) => !!g && lNew(g)] };
  function page(out) {
    if (!d) { look(); out.push(['space', loading('Looking at your games…')]); return; }
    const seen = new Set(), l = d.games.map((x) => ({ ...x, g: lFind1(x.key) })).filter((x) => { const k = x.key; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (b.bytes || 0) - (a.bytes || 0) || a.name.localeCompare(b.name));
    if (!l.length) { out.push(['space', emptyState('No installed games found', 'Games from Steam and from your own folders show up here with their size.')]); return; }
    const show = l.filter((x) => (!drive || x.drive === drive) && OLD[old][1](x.g)), most = l[0].bytes || 1, sum = show.reduce((n, x) => n + (x.bytes || 0), 0), blank = l.filter((x) => x.bytes === null).length, own = l.filter((x) => /^local:/.test(x.key)).length;
    const chip = (attr, v, name, on) => `<button class="lchip${on ? ' on' : ''}" data-${attr}="${esc(v)}" aria-pressed="${on}">${esc(name)}</button>`, where = [...new Set(l.map((x) => x.drive).filter(Boolean))].sort();
    out.push(['space', `<div class="lshelf"><div class="lshead"><h2>Storage</h2>${own ? `<button class="lact small" id="spmeasure"${d.busy ? ' disabled' : ''}>${d.busy ? `Measuring, ${d.busy.done} of ${d.busy.total}` : blank ? `Measure ${plural(blank, 'game')}` : 'Measure again'}</button>` : ''}</div>
      <div class="spdrives">${d.drives.map((x) => { const pct = Math.round((1 - x.free / x.total) * 100); return `<div><b>${esc(x.name)}</b><span>${size(x.free)} free of ${size(x.total)}</span><i class="lprog" role="img" aria-label="${pct}% full"><i style="width:${pct}%"></i></i></div>`; }).join('')}</div>
      <div class="spchips">${Object.entries(OLD).map(([k, [n]]) => chip('spold', k, n, old === k)).join('')}${where.length > 1 ? '<span class="spsep"></span>' + chip('spdrive', '', 'Every drive', !drive) + where.map((w) => chip('spdrive', w, w, drive === w)).join('') : ''}</div>
      <p class="spsum">${show.length ? `${plural(show.length, 'game')}, ${size(sum)}${show.some((x) => x.bytes === null) ? `, and ${show.filter((x) => x.bytes === null).length} not measured yet` : ''}` : 'No games like that.'}</p>
      <ul class="splist">${show.map((x) => { const app = /^steam:(\d+)$/.exec(x.key); return `<li class="sprow" data-k="${esc(x.key)}">${x.g ? lIcon(x.g) : lBlank(x.name, 'lico')}<div class="spmid"><button class="plname"${x.g ? ' data-open' : ' disabled'}>${esc(x.g ? x.g.name : x.name)}</button><small>${esc([x.g ? (x.g.last ? `Played ${agoLow(x.g.last)}` : lNew(x.g) ? 'Never played' : '') : '', x.drive].filter(Boolean).join(', '))}</small><i class="lprog"><i style="width:${x.bytes ? Math.max(0.6, (x.bytes / most) * 100) : 0}%"></i></i></div><em>${x.bytes === null ? 'Not measured' : size(x.bytes)}</em>${app ? `<button class="lact small" data-un="${app[1]}">Uninstall</button>` : '<button class="lact small" data-dir>Open folder</button>'}</li>`; }).join('')}</ul></div>`]);
  }
  function wire(el) {
    const again = (q) => { const b = document.querySelector(q); if (b) b.focus({ preventScroll: true }); }, key = (b) => b.closest('[data-k]').dataset.k;
    el.querySelectorAll('[data-spold]').forEach((b) => b.onclick = () => { old = b.dataset.spold; renderLib(); again(`[data-spold="${old}"]`); }); el.querySelectorAll('[data-spdrive]').forEach((b) => b.onclick = () => { drive = b.dataset.spdrive; renderLib(); again(`[data-spdrive="${drive}"]`); });
    el.querySelectorAll('.sprow [data-open]').forEach((b) => b.onclick = () => lOpen(lFind1(key(b)).key));
    el.querySelectorAll('[data-un]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); call(window.api.steamUninstall(b.dataset.un)).then(() => toastMsg('Steam asks you whether to uninstall it')).catch((x) => toastMsg(x.message)); });
    el.querySelectorAll('[data-dir]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); call(window.api.openFolder(key(b).slice(6))).catch((x) => toastMsg(x.message)); });
    const m = el.querySelector('#spmeasure'); if (m) m.onclick = () => { m.disabled = true; call(window.api.spaceMeasure()).catch((e) => toastMsg(e.message)); };
  }
  /** Word from the program while it measures: how far it is, or null when it's done. */
  let soon = 0;
  function news(b) { if (!d) return; d.busy = b; if (b) { const m = $('spmeasure'); if (m) { m.disabled = true; m.textContent = `Measuring, ${b.done} of ${b.total}`; } return; } clearTimeout(soon); soon = setTimeout(look, 50); }
  /** A game's size, as far as it's known. */
  const bytes = (g) => { let n = 0; for (const k of g.keys || [g.key]) n = Math.max(n, by.get(k) || 0); return n || null; }, want = () => { if (!d) look(); };
  window.Space = { bytes, want, look, page, wire, news }; window.onSpace = news;
})();
