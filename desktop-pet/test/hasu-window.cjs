// Run with Electron. No user settings, normal application data or desktop hooks.
const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const folder=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'hasu-window-'));
app.setPath('userData',dir);app.disableHardwareAcceleration();
const view={hasu3D:true,settings:{sound:false,pondMotion:true}};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const run=async()=>{
 const p=new BrowserWindow({width:230,height:240,show:false,transparent:true,frame:false,webPreferences:{
  offscreen:true,preload:path.join(folder,'preload.js'),sandbox:true,contextIsolation:true,backgroundThrottling:false}});
 const wc=p.webContents;
 const errors=[];wc.on('console-message',(_e,_level,m)=>{if(/Uncaught/.test(m))errors.push(m)});
 const js=code=>wc.executeJavaScript(code),send=(c,d)=>wc.send(c,d);
 const geo=S=>({S,W:230,H:240,PILL:36});
 ipcMain.handle('init',()=>({geo:geo(120),toad:'hasu',view:null,hasu3D:true,artBase:require('url').pathToFileURL((process.argv.find(a=>a.startsWith('--art-dir='))?.slice(10)||path.resolve(folder,'..'))+path.sep).href}));
 const ready=new Promise(r=>ipcMain.once('pet-ready',r));
 await p.loadFile(path.join(folder,'pet.html'));await ready;
 const painted=()=>js("document.querySelector('#art canvas')?.toDataURL()||''");
 for(const size of [96,120,150]){
  send('geo',geo(size));await delay(350);
  assert.ok((await painted()).length>2000);
  assert.equal(await js("document.querySelector('canvas').width"),2*size);
 }
 for(const name of ['ame','sumi','tabi','hotaru','neri','oto','kuri','mame','hasu']){
  send('toad',{name});await delay(260);
  assert.ok((await painted()).length>2000,name+' canvas');
 }
 const start=Date.now()-30000;
 view.session={phase:'focus',target:60000,phaseStart:start,pausedMs:0};
 send('view',view);await delay(380);
 assert.ok(await js("!document.querySelector('#pill').classList.contains('hide')"));
 const sample=await painted();assert.ok(sample.length>2000);
 view.session.paused=true;view.session.pausedAt=Date.now();
 send('view',view);await delay(450);
 const frozen=await painted();await delay(300);assert.equal((await painted())===frozen,true);
 view.session.phase='break';view.session.paused=false;send('view',view);await delay(500);
 assert.ok((await painted())!==frozen);
 send('react',{kind:'done'});send('peek',{edge:'b',p:.7});await delay(200);
 view.hasu3D=false;send('view',view);await delay(350);
 assert.equal(await painted(),'');assert.equal(await js("!!document.querySelector('#art svg')"),true);
 send('toad',{name:'ame'});await delay(220);assert.ok(await js("!!document.querySelector('#art .td-ame')"));
 assert.deepEqual(errors,[]);
 console.log('PASS nine-toad desktop renderer, all sizes, timer, pause, break, reaction, peek, SVG fallback and Ame');
};
setTimeout(()=>{console.error('Window timed out');app.exit(1)},20000);
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)});
