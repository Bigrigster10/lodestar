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
 const lib=path.join(tmp,'lib'),defs=n=>n.map(x=>({name:x,displayName:'D '+x,description:'x'}));
const ok=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)process.exitCode=1};const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await sleep(50);
 // 6 library folders, 300 games, ~40k sub-folders of junk (like real Unreal/Unity installs)
 const libs=[];let made=0;
 for(let L=0;L<6;L++){const lib=path.join(tmp,'lib'+L);libs.push(lib);
  for(let g=0;g<50;g++){const root=path.join(lib,'Game '+L+'-'+g);
   const bin=path.join(root,'Engine/Binaries/ThirdParty/Steamworks/Steamv153/Win64');fs.mkdirSync(bin,{recursive:true});
   fs.writeFileSync(path.join(bin,'steam_api64.dll'),'x');
   const ss=path.join(root,'steam_settings');fs.mkdirSync(ss,{recursive:true});
   fs.writeFileSync(path.join(ss,'achievements.json'),JSON.stringify([{name:'A',displayName:'A'}]));
   fs.writeFileSync(path.join(root,'steam_appid.txt'),String(10000+L*100+g));
   for(let a=0;a<12;a++)for(let b=0;b<10;b++){fs.mkdirSync(path.join(root,'Content','p'+a,'q'+b,'r'),{recursive:true});made+=2}
  }}
 console.log('folders made ~',made);
 // measure the longest stall of the main thread while scanning
 let maxGap=0,last=Date.now();const iv=setInterval(()=>{const n=Date.now();maxGap=Math.max(maxGap,n-last);last=n},5);
 const progress=[];const origSend=win.webContents.send;win.webContents.send=(ch,m)=>{if(m&&m.source==='scan')progress.push(m.data);origSend(ch,m)};
 const t0=Date.now();
 await handlers['set-dirs']({},libs);
 const res=await Promise.all(libs.map(l=>handlers['scan']({},l)));
 const t1=Date.now();
 const n=res.flat().length;
 ok(n===300,'found all 300 games ('+n+') in '+(t1-t0)+' ms');
 ok(maxGap<250,'window never stalls more than 250 ms (longest stall '+maxGap+' ms)');
 ok(progress.length>0&&progress.some(p=>p.length),'scan progress is reported ('+progress.length+' updates)');
 ok(progress.length&&progress[progress.length-1].length===0,'progress clears when finished');
 maxGap=0;last=Date.now();const t2=Date.now();
 const again=await Promise.all(libs.map(l=>handlers['scan']({},l)));
 ok(again.flat().length===300&&Date.now()-t2<1500,'second scan (window focus) uses the remembered search: '+(Date.now()-t2)+' ms');
 for(let i=0;i<60;i++){await sleep(250);const c=(await handlers['library']({})).data.games.filter(e=>e.source==='local').length;console.log('  t',i,c);if(c===300)break}
 const L2=(await handlers['library']({})).data;
 const local=L2.games.filter(e=>e.source==='local').length;
 ok(local===300,'background tracking recorded all games ('+local+')');
 clearInterval(iv);process.exit();
})();
