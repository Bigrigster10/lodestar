// Electron host for the UI tests: an empty app that stays open, so each test page can run in Electron's own
// Chromium, the same engine Lodestar ships with. Its data goes to a throwaway folder (pw.js makes and removes
// it), and every page gets its own storage in there (see pw.js), like a fresh browser context. Not in memory: Electron 33 often can't quit
// any more after two or three windows with in-memory partitions.
const { app } = require('electron');

app.setPath('userData', process.env.LODESTAR_UI_HOST_DATA);
// Test windows sit off screen: keep them painting and their timers running.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-accelerated-video-encode');   // as in main.js
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.on('window-all-closed', () => {});   // stay alive between pages
for (const ev of ['render-process-gone', 'child-process-gone']) app.on(ev, (_e, a, b) => { const d = b || a; if (!/clean-exit|killed/.test(d.reason)) console.error(`GONE ${d.type || 'page'}: ${d.reason}, code ${d.exitCode}`); });
