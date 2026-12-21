// Build step: put the Lodestar icon (and the app name) into the Windows .exe.
// Pure JavaScript, so building works without extra Windows tools.
const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');

exports.default = async function setIcon(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  const pe = ResEdit.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(pe);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const id = groups.length ? groups[0].id : 1, lang = groups.length ? groups[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map((i) => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (vi) {
    for (const l of vi.getAllLanguagesForStringValues()) vi.setStringValues(l, { ProductName: 'Lodestar', FileDescription: 'Lodestar', CompanyName: 'Lodestar', InternalName: 'Lodestar', OriginalFilename: 'Lodestar.exe', LegalCopyright: '', FileVersion: ctx.packager.appInfo.version, ProductVersion: ctx.packager.appInfo.version });
    vi.outputToResourceEntries(res.entries);
  }
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
};
