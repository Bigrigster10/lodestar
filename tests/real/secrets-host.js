// A tiny Electron app for t_secrets.js: encrypts or decrypts a made-up secret with safeStorage, using the given
// data folder. Usage: electron secrets-host.js <data folder> <enc|dec> <file>. The result goes to <file>.out.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const [dir, mode, file] = process.argv.slice(-3);
app.setPath('userData', dir);
app.whenReady().then(() => {
  let out;
  try {
    if (mode === 'enc') { fs.writeFileSync(file, safeStorage.encryptString('lodestar-secret-check').toString('base64')); out = 'saved'; }
    else out = safeStorage.decryptString(Buffer.from(fs.readFileSync(file, 'utf8'), 'base64'));
  } catch (e) { out = 'error: ' + (e && e.message); }
  fs.writeFileSync(file + '.out', out);
  app.quit();
});
