// Builds the setup file people download: npm run setup, then dist\Lodestar-Setup-<version>.exe
// The tool that makes it (NSIS) can't open files whose path is longer than 260 characters, and a project folder can be deep
// down. So the build runs through a short link to the project in the temp folder, which is removed again afterwards.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');

function viaShortPath(script, args = [], options = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-')), link = path.join(base, 'p');
  fs.symlinkSync(__dirname, link, 'junction');
  try {
    return spawnSync(process.execPath, [path.join(link, script), ...args], { cwd: link, stdio: 'inherit', windowsHide: true, ...options, env: { ...process.env, NODE_PRESERVE_SYMLINKS: '1', NODE_PRESERVE_SYMLINKS_MAIN: '1' } });
  } finally {
    fs.rmdirSync(link);   // only the link: never a recursive delete here, that could follow it into the project
    fs.rmdirSync(base);
  }
}
module.exports = { viaShortPath };

if (require.main === module) require('./privacy-text').write();
if (require.main === module) process.exitCode = viaShortPath('node_modules/electron-builder/cli.js', ['--win', 'nsis', '--publish', 'never']).status ?? 1;
