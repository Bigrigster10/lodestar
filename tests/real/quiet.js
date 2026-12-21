// Test windows open off screen and never take the focus, so a test run can't tab anyone out of a game.
// Loaded into the app before it starts (electron -r tests/real/quiet.js app.asar), or run inside it by Playwright.
function quiet({ app, BrowserWindow }) {
  const P = BrowserWindow.prototype;
  P.show = function () { this.setPosition(-32000, -32000); this.showInactive(); };
  P.focus = function () {};
  if (!app.isReady()) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');   // keep drawing out there
}
module.exports = { quiet };
if (process.versions.electron && process.type === 'browser') quiet(require('electron'));
