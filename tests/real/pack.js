// Packs the source into an app.asar, with the files electron-builder would pack (package.json, build.files). The built
// app runs from such an archive, and some things only go wrong there.
const fs = require('fs'), path = require('path');
const asar = require('@electron/asar');
const ROOT = path.join(__dirname, '..', '..');
module.exports = async function packSource(base) {
  const dir = path.join(base, 'app'), file = path.join(base, 'app.asar');
  for (const f of ['package.json', ...require(path.join(ROOT, 'package.json')).build.files]) {
    const name = f.replace(/\/\*\*$/, '');
    fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  }
  await asar.createPackage(dir, file);
  return file;
};
