// A pretend PC for the tests: what Windows' registry says is installed, in the words of reg.exe, the drives there are, and
// Steam shortcuts of every kind. disk/lists.js reads it through LODESTAR_PC_LISTS, so no test ever looks at the real PC.
const fs = require('fs'), path = require('path');

const LONG = { HKLM: 'HKEY_LOCAL_MACHINE', HKCU: 'HKEY_CURRENT_USER' };
/** { 'HKLM\\SOFTWARE\\…': { name: 'text' or a number } }, printed like `reg query` does. */
const regText = (keys) => Object.entries(keys).map(([key, values]) => `\r\n${key.replace(/^\w+/, (h) => LONG[h] || h)}\r\n`
  + Object.entries(values).map(([n, v]) => `    ${n}    ${typeof v === 'number' ? 'REG_DWORD' : 'REG_SZ'}    ${typeof v === 'number' ? '0x' + v.toString(16) : v}\r\n`).join('')).join('');
const writePc = (file, { registry = {}, drives = [] } = {}) => fs.writeFileSync(file, JSON.stringify({ registry: regText(registry), drives }));

const WOW = 'HKLM\\SOFTWARE\\WOW6432Node\\', UNINSTALL = 'Microsoft\\Windows\\CurrentVersion\\Uninstall\\';
const PACKAGES = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages\\';
const GAMING = 'HKLM\\SOFTWARE\\Microsoft\\GamingServices\\';
/** The entries each launcher makes. */
const entry = {
  gog: (id, name, dir, exe, more = {}) => ({ [`${WOW}GOG.com\\Games\\${id}`]: { gameID: id, gameName: name, path: dir, exe: exe && path.join(dir, exe), workingDir: dir, launchParam: '', dependsOn: '', ...more } }),
  ubisoft: (id, dir, name) => ({ [`${WOW}Ubisoft\\Launcher\\Installs\\${id}`]: { Language: 'en-US', InstallDir: dir.replace(/\\/g, '/') + '/' },
    ...(name ? { [`${WOW}${UNINSTALL}Uplay Install ${id}`]: { DisplayName: name, InstallLocation: dir.replace(/\\/g, '/') + '/', Publisher: 'Ubisoft' } } : {}) }),
  ea: (name, dir, parent = 'EA Games') => ({ [`${WOW}${parent}\\${name}`]: { 'Install Dir': dir + '\\', DisplayName: name }, [`${WOW}${parent}\\${name}\\1.0`]: { DisplayName: name, Language: '1' } }),
  amazon: (name, dir) => ({ [`HKCU\\Software\\${UNINSTALL}AmazonGames/${name}`]: { DisplayName: name, InstallLocation: dir, Publisher: 'Amazon.com Services LLC' } }),
  riot: (name, dir) => ({ [`HKCU\\Software\\${UNINSTALL}Riot Game ${name.toLowerCase()}.live`]: { DisplayName: name, InstallLocation: dir.replace(/\\/g, '/'), Publisher: 'Riot Games, Inc' } }),
  blizzard: (name, dir) => ({ [`${WOW}${UNINSTALL}${name}`]: { DisplayName: name, InstallLocation: dir, Publisher: 'Blizzard Entertainment', UninstallString: '"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe" --lang=enUS --uid=x' } }),
  program: (name, dir) => ({ [`${WOW}${UNINSTALL}${name}`]: { DisplayName: name, InstallLocation: dir, UninstallString: 'x' } }),
  store: (full, dir) => ({ [PACKAGES + full]: { PackageRootFolder: dir, DisplayName: 'x' } }),
  xbox: (full, dir, title, name, app = 'Game') => ({
    [`${GAMING}PackageRepository\\Root\\{1}#{${title}}\\x`]: { Package: full, Root: '\\\\?\\' + dir },
    [`${GAMING}GameConfig\\${full}`]: { TitleId: title }, [`${GAMING}GameConfig\\${full}\\Executable\\00000000`]: { Name: 'Game.exe', Id: app },
    [`${GAMING}GameConfig\\${full}\\ShellVisuals`]: { DefaultDisplayName: name },
  }),
};

/** Writes the shortcuts of an account: [{ name, exe, … }]; `exe` is put down as it is. Returns their ids, for the artwork. */
async function writeShortcuts(steamDir, account, list) {
  const steam = require('../../adder/steam');   // not before the test has set up its pretend drive
  const file = new steam.AccountPaths(steamDir, account).shortcuts, bytes = (s) => Buffer.from(String(s), 'utf8').toString('latin1');
  fs.rmSync(file, { force: true });
  const sf = await steam.ShortcutFile.load(file), ids = [];
  for (const s of list) {
    const id = sf.add(s.name, s.exe.replace(/^"|".*$/g, '')), e = [...sf.entries.values()].pop();
    e.set('Exe', bytes(/^"/.test(s.exe) || s.bare ? s.exe : `"${s.exe}"`));
    if (s.options !== undefined) e.set('LaunchOptions', bytes(s.options));
    if (s.dir !== undefined) e.set('StartDir', bytes(s.dir));
    if (s.last) e.set('LastPlayTime', s.last);
    if (s.hidden) e.set('IsHidden', 1);
    ids.push(id);
  }
  await sf.save();
  return ids;
}
module.exports = { writePc, entry, writeShortcuts, regText };
