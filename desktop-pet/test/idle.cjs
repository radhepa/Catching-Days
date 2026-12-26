// Run via Electron with --art-dir=... . Sample data only, no changes to desktop settings.
const {app,BrowserWindow,powerMonitor}=require('electron');
// Benchmark an attended desk even when the test machine is idle.
powerMonitor.getSystemIdleState=()=> 'active';
const fs=require('fs'),path=require('path'),os=require('os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pond-idle-'));
const src=process.argv.find(x=>x.startsWith('--art-dir='))?.slice(10)||path.resolve(__dirname,'../..');
for(const f of ['toad-art.js','toad-companions.js','toad-expressions.js','toads-design/toad-art-cast.js']){
 fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.copyFileSync(path.join(src,f),path.join(dir,f));
}
fs.writeFileSync(path.join(dir,'focus-data.json'),JSON.stringify({assignments:[],settings:{sound:false}}));
process.argv.push('--profile='+dir,'--app-dir='+dir,'--test');
process.env.TOAD_NATIVE_QUIET='1';
require.cache[require.resolve('../hotkeys')]={exports:()=>{}};
app.on('browser-window-created',(_,w)=>w.setOpacity(0.01));
const {Menu}=require('electron');
let toggle;
const originalMenu=Menu.buildFromTemplate;
Menu.buildFromTemplate=function(items){
 toggle=items.find(i=>i.label==='3D Toads')||toggle;
 return originalMenu.call(this,items);
};
require('../main');
const api=global.__toadTest;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 await wait(8500);
 const w=api.toad();
 if(!w?.isVisible())throw Error('No pet');
 if(!w.native&&!await w.webContents.executeJavaScript('!!document.querySelector("#art canvas")'))throw Error('No model');
 const metrics=()=>app.getAppMetrics().map(m=>({id:m.pid,type:m.type,privateKB:m.memory.privateBytes,ws:m.memory.workingSetSize}));
 const pids=metrics().map(m=>m.id);if(w.native)pids.push(w.p.pid);
 const sample=()=>JSON.parse(require('child_process').execFileSync('powershell.exe',['-NoProfile','-Command',
 'Get-Process -Id '+pids.join(',')+' | Select-Object Id,ProcessName,WorkingSet64,PrivateMemorySize64,CPU | ConvertTo-Json -Compress'],{encoding:'utf8',windowsHide:true}));
 const a=sample(),t=Date.now();await wait(12000);const b=sample();
 const sum=(a,k)=>a.reduce((s,p)=>s+p[k],0);
 console.log(JSON.stringify({processes:b,metrics:metrics(),privateMiB:sum(b,'PrivateMemorySize64')/1048576,oneCorePct:100000*(sum(b,'CPU')-sum(a,'CPU'))/(Date.now()-t),state:w.native?await w.state():null}));
 if(process.argv.includes('--exercise')){
  const assert=require('node:assert/strict');
  assert.ok(w.native&&w.model);
  for(const name of ['ame','sumi','tabi','hotaru','neri','oto','kuri','mame','hasu']){
   api.setToad(name);
   for(const size of ['s','m','l']){
    api.setSize(size);
    const state=await w.state();
    assert.ok(state?.visible&&state.size[0]>0);
   }
   w.webContents.send('react',{kind:'done'});
   assert.notEqual((await w.state()).face,'neutral');
  }
  const send=(c,data)=>w.webContents.send(c,data);
  send('view',{session:{phase:'focus',phaseStart:Date.now(),target:60000,paused:true,pausedAt:Date.now()}});
  // Wait for the preceding 3.2 s reaction to revert, including its last timer tick.
  for(let n=0;n<55 && (await w.state()).interval!==0;n++)await wait(100);
  const a=await w.state();await wait(700);const b=await w.state();
  assert.equal(a.interval,0);assert.ok(a.pill);assert.equal(b.frames,a.frames);
  send('view',{session:null});await wait(500);
  assert.equal((await w.state()).pill,null);
  for(const checked of [false,true]){
   toggle.click({checked});
   for(let n=0;n<110&&!api.toad()?.ready;n++)await wait(100);
   assert.ok(api.toad()?.ready);
   assert.equal(api.toad().model,checked);
  }
  console.log('PASS native switching, sizes, expressions, paused redraws, timer and 2D/3D toggle');
 }
 app.quit()
}).catch(e=>{console.error(e);app.exit(1)});
setTimeout(()=>app.exit(2),75000);
