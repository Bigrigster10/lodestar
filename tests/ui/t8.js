const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(600);
  // simulate a slow scan: count scan calls and resolve later
  await p.evaluate(() => { window.__scanCalls = 0; window.__rel = []; window.api.scan = () => { window.__scanCalls++; return new Promise((r) => window.__rel.push(() => r(JSON.parse(JSON.stringify(window.__games))))); }; });
  await p.evaluate(() => { S.dirs = ['C:\\\\Games', 'D:\\\\SteamRIP']; rescan(); rescan(); rescan(); });
  await p.evaluate(() => window.__fire('scan', [{ dir: 'D:\\\\SteamRIP', dirs: 18234, found: 41 }]));
  await p.waitForTimeout(200);
  ok(await p.isVisible('#scanbar') && /18,234 folders checked/.test(await p.textContent('#scanbar')), 'scanning banner shows progress');
  ok(await p.evaluate(() => window.__scanCalls) === 2, 'repeated refreshes while scanning do not start new scans (' + await p.evaluate(() => window.__scanCalls) + ')');
  await p.screenshot({ path: 's1_scanbar.png' });
  await p.evaluate(() => window.__rel.splice(0).forEach((f) => f())); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__scanCalls) === 4, 'one queued refresh runs after the first finishes');
  await p.evaluate(() => window.__rel.splice(0).forEach((f) => f())); await p.waitForTimeout(300);
  await p.evaluate(() => window.__fire('scan', [])); await p.waitForTimeout(150);
  ok(!(await p.isVisible('#scanbar')), 'banner hides when finished');
  ok(await p.locator('#games .game').count() > 0, 'games listed');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
