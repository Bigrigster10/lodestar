// An empty home folder for the app under test, so it doesn't find the saves and launchers of whoever runs the tests.
const fs = require('fs'), path = require('path');
module.exports = (base) => {
  const home = path.join(base, 'home'), at = (...p) => { const d = path.join(home, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
  at('Documents');
  return { USERPROFILE: home, APPDATA: at('AppData', 'Roaming'), LOCALAPPDATA: at('AppData', 'Local'), PUBLIC: at('Public'), PROGRAMDATA: at('ProgramData') };
};
