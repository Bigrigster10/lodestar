process.env.AM_SGDB_GAP='5';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module=require('module'),fs=require('fs'),os=require('os'),path=require('path'),EE=require('events');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'am-')),handlers={},notes=[],sent=[];
process.env.APPDATA=path.join(tmp,'appdata');process.env.LOCALAPPDATA=path.join(tmp,'local');process.env.USERPROFILE=path.join(tmp,'home');
delete process.env.PUBLIC;delete process.env.PROGRAMDATA;
for(const d of [process.env.APPDATA,process.env.LOCALAPPDATA,process.env.USERPROFILE])fs.mkdirSync(d,{recursive:true});
class N extends EE{constructor(o){super();this.o=o}show(){notes.push(this.o)}static isSupported(){return true}}
const win={webContents:{send:(...a)=>sent.push(a)},on(){},loadFile(){},show(){},focus(){},isMinimized:()=>false,isDestroyed:()=>false,hide(){}};
let clip='';
const electron={app:{commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {},on(){},getPath:()=>tmp,whenReady:()=>Promise.resolve(),setAppUserModelId(){},setLoginItemSettings(){},isPackaged:true,getAppPath:()=>'/x'},ipcMain:{handle:(n,f)=>{handlers[n]=f}},BrowserWindow:function(){return win},dialog:{},shell:{openExternal:async()=>{}},
 safeStorage:{isEncryptionAvailable:()=>false},Tray:function(){this.setToolTip=()=>{};this.on=()=>{};this.setContextMenu=()=>{}},Menu:{buildFromTemplate:t=>t},Notification:N,nativeImage:{createFromPath:()=>({resize:()=>({})})},clipboard:{writeText:t=>{clip=t}}};
const o=Module._load;Module._load=function(r,...a){return r==='electron'?electron:o.call(this,r,...a)};
const J=x=>({status:200,text:async()=>JSON.stringify(x)});
global.fetch=async(u)=>{u=String(u);
 if(/GetSchemaForGame.*appid=777/.test(u))return J({game:{gameName:'Schema Game',availableGameStats:{achievements:[{name:'S1',displayName:'Real One',description:'d1',hidden:0,icon:'i1',icongray:'g1'},{name:'S2',displayName:'Real Two',description:'d2',hidden:1},{name:'S3',displayName:'Real Three'}]}}});
 if(/GetOwnedGames/.test(u))return J({response:{games:[{appid:1,name:'x',playtime_forever:1}]}});
 return {status:404,text:async()=>''}};
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)process.exitCode=1};const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const w=(p,c)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,typeof c==='string'?c:JSON.stringify(c))};
(async()=>{await sleep(50);
 const lib=path.join(tmp,'lib'),defs=n=>n.map(x=>({name:x,displayName:'D '+x,description:'x'}));
 // A: classic goldberg, local save next to dll
 w(lib+'/Alpha/bin/x64/steam_settings/achievements.json',defs(['A1','A2']));w(lib+'/Alpha/bin/x64/steam_appid.txt','100');w(lib+'/Alpha/bin/x64/local_save.txt','./sv');
 w(lib+'/Alpha/bin/x64/sv/100/achievements.json',{A1:{earned:true,earned_time:5}});
 // B: app id only in game root, emulator ini in bin\x64, progress in APPDATA\GSE Saves\<id>\Stats
 w(lib+'/Beta/steam_appid.txt','200');w(lib+'/Beta/bin/x64/steam_emu.ini','[Settings]\nAppId=200\n');w(lib+'/Beta/steam_settings/achievements.json',defs(['B1','B2','B3']));
 w(process.env.APPDATA+'/GSE Saves/200/Stats/achievements.json',{B1:{earned:true,earned_time:9},B3:{earned:true,earned_time:10}});
 // C: unusual save location found by app id (APPDATA\Whatever\Saves\300\achievements.ini, CODEX style)
 w(lib+'/Gamma/steam_settings/achievements.json',defs(['G1','G2']));w(lib+'/Gamma/steam_settings/steam_appid.txt','300');
 w(process.env.APPDATA+'/WeirdFolder/Saves/300/achievements.ini','[G1]\nAchieved=1\nUnlockTime=77\n[G2]\nAchieved=0\n[SteamAchievements]\nCount=2\n');
 // D: no app id anywhere, progress matched by achievement names
 w(lib+'/Delta/steam_settings/achievements.json',defs(['D1','D2','D3','D4']));
 w(process.env.LOCALAPPDATA+'/SomeEmu/data/achievements.json',{D1:{earned:true,earned_time:1},D2:{earned:false},D3:{earned:false},D4:{earned:true,earned_time:2}});
 // E: only an emulator ini + App ID, no definitions on disk -> Steam schema (needs steam login)
 w(lib+'/Echo/Echo.exe','x');w(lib+'/Echo/ali213.ini','[Settings]\nAppID=777\n');
 w(process.env.APPDATA+'/GSE Saves/777/achievements.json',{S1:{earned:true,earned_time:3}});
 // F: plain steam-style folder with only a dll -> ignored
 w(lib+'/Plain/steam_api64.dll','x');
 await handlers['set-dirs']({},[lib]);
 let g=await handlers['scan']({},lib);const by=n=>g.find(x=>x.folderName===n);
 ok(by('Alpha')&&by('Alpha').achievements.filter(a=>a.earned).length===1&&by('Alpha').progressVia==='save folder','A: local_save progress read');
 ok(by('Beta')&&by('Beta').appId==='200'&&by('Beta').achievements.filter(a=>a.earned).length===2,'B: app id from parent folder / ini, GSE Saves\\id\\Stats read');
 ok(by('Gamma')&&by('Gamma').achievements[0].earned&&by('Gamma').achievements[0].time===77&&/App ID/.test(by('Gamma').progressVia),'C: unusual folder found by App ID, ini parsed');
 ok(by('Delta')&&!by('Delta').appId&&by('Delta').achievements.filter(a=>a.earned).length===2&&/names/.test(by('Delta').progressVia),'D: no App ID, matched by achievement names');
 ok(!by('Plain'),'F: bare steam_api64.dll folder ignored');
 let e=by('Echo');ok(e&&e.appId==='777'&&e.defsFrom===null&&e.achievements[0].id==='S1','E: ali213.ini App ID read, raw ids shown without a Steam login');
 await handlers['prov-connect']({},'steam',{key:'K',profile:'12345678901234567'});
 await handlers['scan']({},lib);await sleep(300);
 e=(await handlers['scan']({},lib)).find(x=>x.folderName==='Echo');
 ok(e&&e.defsFrom==='Steam schema'&&e.achievements.length===3&&e.achievements[0].name==='Real One'&&e.achievements[0].earned&&e.achievements[1].hidden,'E: official names borrowed from Steam schema once connected');
 ok(sent.some(s=>s[1].source==='meta'),'window told new names arrived');
 const rep=(await handlers['scan-report']({})).data;
 ok(/Possible game folders found: 7/.test(rep)&&/Echo/.test(rep)&&/Plain[\s\S]*result: ignored[\s\S]*Steam store lookup for "Plain"/.test(rep),'report lists games, and the DLL-only folder as ignored with the store lookup');
 ok(/WeirdFolder/.test(rep)&&/Saved-progress files found/.test(rep),'report lists discovered progress files');
 console.log(rep.split('\n').filter(l=>/found:|^\* |files:|result/.test(l)).join('\n'));await handlers['copy-text']({},'hello');ok(clip==='hello','copy-text works');
 // background: unlock in unusual folder -> notification
 const before=notes.length;// bg covered separately
 process.exit(process.exitCode||0)})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
