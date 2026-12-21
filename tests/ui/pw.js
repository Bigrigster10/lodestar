// Shared Playwright setup for the UI tests. Pages run in Electron's own Chromium by default: the engine
// Lodestar ships with, so a layout difference between browser versions can't slip through.
// PW_ENGINE=edge runs them in Microsoft Edge, PW_ENGINE=chromium in Playwright's Chromium.
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
// LODESTAR_UI_UNSEEN=1 shows no window at all, not even off screen: the page is drawn in memory.
const { chromium, _electron } = require('playwright');

let pageNo = 0;
async function launchElectron() {
  const exe = require('electron');   // from Node, this is the path of electron.exe
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-ui-host-'));
  const env = { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true', LODESTAR_UI_HOST_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ executablePath: exe, args: [path.join(__dirname, 'electron-host.js')], env });
  app.process().stderr.on('data', (d) => { for (const l of String(d).split('\n')) if (/^GONE/.test(l)) console.log('(test browser) ' + l.trim()); });
  return {
    engine: 'electron',
    // Same options the tests pass to a browser's newPage: viewport and reducedMotion (deviceScaleFactor is the screen's).
    async newPage(opts = {}) {
      const vp = opts.viewport || { width: 1280, height: 720 };
      const [page] = await Promise.all([
        app.waitForEvent('window'),
        app.evaluate(({ BrowserWindow }, a) => {
          const w = new BrowserWindow({
            width: a.vp.width, height: a.vp.height, useContentSize: true, x: -32000, y: -32000, show: false, focusable: false, frame: false, skipTaskbar: true,
            webPreferences: { backgroundThrottling: false, partition: a.partition, offscreen: a.unseen },
          });
          if (!a.unseen) w.showInactive();   // never takes the focus: a test run must not tab anyone out of a game
          w.loadURL('about:blank');
        }, { vp, partition: `persist:page-${++pageNo}`, unseen: !!process.env.LODESTAR_UI_UNSEEN }),
      ]);
      await page.setViewportSize(vp);
      if (opts.reducedMotion) await page.emulateMedia({ reducedMotion: opts.reducedMotion });
      return page;
    },
    async close() { await app.close(); try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); } catch { /* Windows clears the temp folder one day */ } },
  };
}
function launch() {
  const engine = String(process.env.PW_ENGINE || 'electron').toLowerCase();
  if (engine === 'electron') return launchElectron();
  let channel = engine === 'edge' ? 'msedge' : process.env.PW_CHANNEL || '';
  if (!channel) { try { if (!fs.existsSync(chromium.executablePath())) channel = 'msedge'; } catch { channel = 'msedge'; } }
  return chromium.launch(channel ? { channel } : {});
}
// file:// address of a page in the built test site (correct on Windows too).
const site = (file) => pathToFileURL(path.join(__dirname, 'site', file)).href;
module.exports = { chromium, launch, site };
