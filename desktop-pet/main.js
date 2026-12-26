/* main.js · Catching Days desktop pet
   ─────────────────────────────────────────────────────────────────────────
   One of the pond's toads, living on your desktop. Drag it anywhere; push it
   against the left, right or bottom edge of the screen and it hides there with
   only its head peeking out (drag it back out to see all of it). Tap it to
   chat, tick off today's tasks, look at your day, or run a focus session.

   How it talks to Catching Days without ever fighting it:
     · it READS focus-data.json (and re-reads it whenever the app saves);
     · it never writes that file. What you do on the toad goes into
       desktop-pet-inbox.json next to it, and the app, through
       desktop-pet-link.js, applies each one with its own functions (so a
       ticked task releases its fish, a session is saved with its cycles, the
       way the app always does it) and notes how far it got in
       db.desktopPet.upto;
     · while the app is open it hears about each op at once, over a small
       local event stream this process serves on 127.0.0.1 (the app's page
       connects to it); when the app is closed, the ops wait in the inbox and
       land the next time it opens. The toad shows them on top of the file in
       the meantime, so nothing you tick flickers back.

   Runs on Windows, macOS and Linux; what differs (starting at login, a menu
   shortcut, starting the app's server) is worked out in platform.js.

   Windows: a small transparent window for the toad (clicks fall through
   everywhere except the toad itself), a second one for the talk box, and one
   for each sticky note you've put on the desktop. */
'use strict';
const {app,BrowserWindow,ipcMain,screen,Tray,Menu,nativeImage,shell,dialog,powerMonitor}=require('electron');
const path=require('path'), fs=require('fs'), http=require('http'), crypto=require('crypto');
const {spawn}=require('child_process');
const core=require('./core');
const plat=require('./platform');
const os=require('os');

app.setAppUserModelId('days.catching.desktop-toad');
/* Linux on Wayland: a window can't place itself there, so the toad runs through XWayland
   (the install script and the shortcuts also pass --ozone-platform=x11) */
if(plat.wantsX11(process.platform,process.env,process.argv)) app.commandLine.appendSwitch('ozone-platform','x11');
/* Software compositing: the toad's small see-through window animates all day, and on a
   laptop that's cheaper (and steadier) drawn by the CPU than by waking the graphics card.
   --gpu turns hardware acceleration back on. */
if(!process.argv.includes('--gpu')) app.disableHardwareAcceleration();
/* --profile=<folder> keeps a second toad's settings apart (handy for trying things out) */
{ const p=process.argv.find(x=>x.startsWith('--profile=')); if(p) app.setPath('userData',path.resolve(p.slice(10))); }
if(!app.requestSingleInstanceLock()){ app.quit(); return; }

/* ════════════════════ settings (the toad's own, never the app's data) ════════════════════ */
const TOADS=['hasu','ame','sumi','tabi','hotaru','neri','oto','kuri','mame'];
const SIZES={s:96,m:120,l:150};
const SETTINGS_FILE=()=>path.join(app.getPath('userData'),'settings.json');
const CHECK_EVERY=[0,15,30,45,60,90,120];   // minutes between check-ups; 0 is off
const REMIND_OPTS=[0,30,45,60,120];       // minutes between reminders; 0 is off
const DEFAULTS={appDir:'',toad:'hasu',size:'m',pos:null,peek:null,startAtLogin:false,port:8765,page:'',checkEvery:30,remind:45,
  mem:{said:{},recent:[],rung:{},reminded:{},blocks:{}},notes:{}};
let S=null;
function loadSettings(){
  try{ S=Object.assign({},DEFAULTS,JSON.parse(fs.readFileSync(SETTINGS_FILE(),'utf8'))); }catch(e){ S=Object.assign({},DEFAULTS); }
  S.mem=Object.assign({said:{},recent:[],rung:{},reminded:{},blocks:{}},S.mem||{});
  if(!S.mem.reminded||typeof S.mem.reminded!=='object') S.mem.reminded={};
  if(!S.mem.blocks||typeof S.mem.blocks!=='object') S.mem.blocks={};
  if(!REMIND_OPTS.includes(S.remind)) S.remind=DEFAULTS.remind;
  if(!TOADS.includes(S.toad)) S.toad='hasu';
  if(!SIZES[S.size]) S.size='m';
  if(!CHECK_EVERY.includes(S.checkEvery)) S.checkEvery=30;
  if(!S.notes||typeof S.notes!=='object') S.notes={};
}
let saveT=null;
function saveSettings(now){
  clearTimeout(saveT);
  const go=()=>{ try{ fs.mkdirSync(path.dirname(SETTINGS_FILE()),{recursive:true}); writeAtomic(SETTINGS_FILE(),JSON.stringify(S,null,2)); }catch(e){} };
  if(now) go(); else saveT=setTimeout(go,400);
}
function writeAtomic(file,text){
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,text);
  for(let i=0;i<6;i++){
    try{ fs.renameSync(tmp,file); return; }catch(e){
      if(i===5){ try{ fs.writeFileSync(file,text); }catch(_){} try{ fs.unlinkSync(tmp); }catch(_){} return; }
      const until=Date.now()+40; while(Date.now()<until){}       // a cloud-synced folder can hold a file for a moment
    }
  }
}

/* ════════════════════ where Catching Days lives ════════════════════ */
const PAGES=['catching-days.html'];          // or settings.page (--page=<file>) for a renamed copy
const looksLikeApp=d=>{ try{ return !!d&&(fs.existsSync(path.join(d,'focus-data.json'))||PAGES.some(p=>fs.existsSync(path.join(d,p)))); }catch(e){ return false; } };
function argValue(name){ const a=process.argv.find(x=>x.startsWith('--'+name+'=')); return a?a.slice(name.length+3):null; }
async function resolveAppDir(){
  const fromArg=argValue('app-dir');
  const page=argValue('page'); if(page&&/^[\w .-]+\.html$/i.test(page)){ S.page=page; saveSettings(); }
  // Older Windows shortcuts may still name the former OneDrive location.
  const movedFrom=fromArg||S.appDir;
  const movedTo=path.join(os.homedir(),path.basename(movedFrom||''));
  if(movedFrom&&path.dirname(movedFrom)===path.join(os.homedir(),'OneDrive','Desktop')&&
     !looksLikeApp(movedFrom)&&looksLikeApp(movedTo)&&fs.existsSync(path.join(movedTo,'focus-data.json'))){
    S.appDir=movedTo; saveSettings(); return movedTo;
  }
  if(fromArg&&looksLikeApp(fromArg)){ S.appDir=path.resolve(fromArg); saveSettings(); return S.appDir; }
  if(S.appDir&&looksLikeApp(S.appDir)) return S.appDir;
  const parent=path.resolve(__dirname,'..');
  if(looksLikeApp(parent)){ S.appDir=parent; saveSettings(); return parent; }
  const r=await dialog.showOpenDialog({title:'Where is Catching Days?',
    message:'Pick the folder that holds Catching Days (the one with focus-data.json).',properties:['openDirectory']});
  if(r.canceled||!r.filePaths[0]||!looksLikeApp(r.filePaths[0])){
    dialog.showErrorBox('Catching Days toad','That folder doesn’t look like Catching Days. Start the toad again and pick the folder with focus-data.json in it.');
    return null;
  }
  S.appDir=r.filePaths[0]; saveSettings(); return S.appDir;
}
const appPage=()=>S.page&&fs.existsSync(path.join(S.appDir,S.page))?S.page:(PAGES.find(p=>fs.existsSync(path.join(S.appDir,p)))||PAGES[0]);
const DATA=()=>path.join(S.appDir,'focus-data.json');
const INBOX=()=>path.join(S.appDir,'desktop-pet-inbox.json');

/* ════════════════════ the data: read focus-data.json, keep our ops ════════════════════ */
let DB=null, dbMtime=0, OPS=[], lastT=0, VIEW=null;
function readDb(retry){
  let txt;
  try{ const st=fs.statSync(DATA()); txt=fs.readFileSync(DATA(),'utf8'); dbMtime=st.mtimeMs; }catch(e){ return; }
  try{ const d=JSON.parse(txt); if(d&&Array.isArray(d.assignments)){ DB=d; pruneOps(); refresh(); } }
  catch(e){ if(!retry) setTimeout(()=>readDb(true),180); }     // caught mid-write: the server writes in place
}
function readInbox(){
  try{ const o=JSON.parse(fs.readFileSync(INBOX(),'utf8')); OPS=Array.isArray(o.ops)?o.ops.filter(x=>x&&x.id&&x.t):[]; }catch(e){ OPS=[]; }
  OPS.forEach(o=>{ if(o.t>lastT) lastT=o.t; });
}
let running=true;
function writeInbox(){
  const body={v:1, note:'Written by the Catching Days desktop toad. The app applies these and records how far it got in focus-data.json (desktopPet.upto).',
    running, port:PORT, pid:process.pid, at:Date.now(), blocks:true, ops:OPS};
  try{ writeAtomic(INBOX(),JSON.stringify(body,null,1)); }catch(e){}
}
/* an op leaves the inbox only once focus-data.json itself shows the app took it in */
function pruneOps(){
  const u=core.uptoOf(DB), before=OPS.length;
  OPS=OPS.filter(o=>o.t>u);
  if(OPS.length!==before) writeInbox();
}
let watcher=null, pollT=null, debT=null;
function watchData(){
  try{ watcher=fs.watch(S.appDir,(ev,name)=>{ if(name==='focus-data.json'){ clearTimeout(debT); debT=setTimeout(()=>readDb(),140); } }); }catch(e){}
  /* fs.watch can miss things (sleep, network drives); a cheap mtime check backs it up */
  pollT=setInterval(()=>{ try{ if(fs.statSync(DATA()).mtimeMs!==dbMtime) readDb(); }catch(e){} },4000);
}
function addOp(o){
  const t=Math.max(Date.now(),lastT+1); lastT=t;
  const op=Object.assign({id:crypto.randomBytes(6).toString('hex'),t},o);
  OPS.push(op); writeInbox(); refresh(); sse('ops',{ops:core.pendingOps(DB,OPS)});
  return op;
}

/* ════════════════════ the view both windows draw ════════════════════ */
let changingRenderer=false;
const installed3D=fs.existsSync(path.join(__dirname,'plugins','3d-toads','hasu.js'));
const use3D=()=>installed3D&&S.toads3D!==false;
function refresh(){
  if(!DB){send(toadWin,'view',{hasu3D:use3D(),settings:{}});return}
  VIEW=core.buildView(DB,OPS,Date.now());
  VIEW.hasu3D=use3D();
  VIEW.appOpen=clients.size>0;
  VIEW.appVisible=[...clients].some(c=>c.visible);
  VIEW.appOld=oldApp();
  VIEW.toad=S.toad; VIEW.size=S.size;
  VIEW.desk=[...noteWins.keys()];
  send(toadWin,'view',{session:VIEW.session,settings:VIEW.settings,hasu3D:VIEW.hasu3D});
  if(panelOpen||panelQueue)send(panelWin,'view',VIEW);
  if(EXT) EXT.onView(VIEW,DB);
  syncNotes();
  if(!notesRestored&&toadWin) restoreNotes();
  bellCheck();
}
/* the clock moves on its own: today's list and the timeline roll over at midnight,
   "now" on the timeline moves, so redraw each minute even if nothing was saved */
setInterval(()=>{ if(DB) refresh(); },60000);
function send(win,ch,data){ try{ if(win&&!win.isDestroyed()) win.webContents.send(ch,data); }catch(e){} }

/* ════════════════════ the little event stream the app listens to ════════════════════ */
let PORT=0;
const clients=new Set();
/* an app tab still running last version's desktop-pet-link.js takes ticks and sessions but
   would pass over a new task or note (and, taking a later tick, count it as seen). Until it's
   reloaded, the toad doesn't make them. With the app closed they wait, and its next load is new. */
const oldApp=(v=2)=>[...clients].some(c=>c.v<v);
function sse(event,data){
  const msg=`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients.forEach(c=>{ try{ c.res.write(msg); }catch(e){} });
}
function startServer(){
  return new Promise(resolve=>{
    const srv=http.createServer((req,res)=>{
      const origin=req.headers.origin||'';
      const ok=/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin);
      if(origin&&!ok){ res.writeHead(403); res.end(); return; }
      const cors=ok?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
      const u=new URL(req.url,'http://127.0.0.1');
      if(req.method==='OPTIONS'){ res.writeHead(204,Object.assign({'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type'},cors)); res.end(); return; }
      if(req.method==='GET'&&u.pathname==='/events'){
        res.writeHead(200,Object.assign({'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'},cors));
        res.write('retry: 15000\n\n');
        const c={res,id:String(u.searchParams.get('id')||'').slice(0,40),v:+u.searchParams.get('v')||1,visible:false,cur:'',at:Date.now()};
        clients.add(c);
        res.write(`event: ops\ndata: ${JSON.stringify({ops:DB?core.pendingOps(DB,OPS):OPS})}\n\n`);
        req.on('close',()=>{ clients.delete(c); refresh(); });
        refresh();
        return;
      }
      if(req.method==='POST'&&u.pathname==='/presence'){
        let body=''; req.on('data',d=>{ body+=d; if(body.length>4096) req.destroy(); });
        req.on('end',()=>{
          try{ const o=JSON.parse(body||'{}'), id=String(u.searchParams.get('id')||'');
            clients.forEach(x=>{ if(x.id&&x.id===id){ x.visible=!!o.visible; x.cur=String(o.cur||''); } });
          }catch(e){}
          res.writeHead(204,cors); res.end(); refresh();
        });
        return;
      }
      if(u.pathname==='/ping'){ res.writeHead(200,Object.assign({'Content-Type':'application/json'},cors)); res.end(JSON.stringify({ok:true,toad:S.toad,blocks:true})); return; }
      res.writeHead(404,cors); res.end();
    });
    let port=8771;
    const tryListen=()=>{ srv.once('error',()=>{ port++; if(port>8790){ resolve(0); return; } tryListen(); }); srv.listen(port,'127.0.0.1',()=>resolve(port)); };
    tryListen();
    setInterval(()=>clients.forEach(c=>{ try{ c.res.write(': still here\n\n'); }catch(e){} }),25000);
  });
}

/* ════════════════════ the toad's window: size, place, peeking ════════════════════
   The window is a little bigger than the toad (room for a hop and the timer
   pill under it). Its position on screen is "virtual": while you push the toad
   past the left, right or bottom edge, the window stays at the edge and the
   distance you've pushed becomes how far it has slipped behind it (p, 0..1). */
const PILL=30;
function geo(){
  const s=SIZES[S.size]||120;
  return {S:s, W:Math.round(s*1.6), H:Math.round(s*1.5)+PILL, PILL, travel:Math.round(s*.8)};
}
let toadWin=null, panelWin=null, tray=null;
let virt={x:0,y:0}, peek={edge:null,p:0};
const workAreaAt=(x,y)=>screen.getDisplayNearestPoint({x:Math.round(x),y:Math.round(y)}).workArea;
function layout(vx,vy){
  const g=geo(), wa=workAreaAt(vx+g.W/2,vy+g.H/2);
  const right=wa.x+wa.width, bottom=wa.y+wa.height;
  const x=Math.min(Math.max(vx,wa.x),right-g.W), y=Math.min(Math.max(vy,wa.y),bottom-g.H);
  const o={r:vx+g.W-right, l:wa.x-vx, b:vy+g.H-bottom};
  let edge=null, best=0;
  Object.keys(o).forEach(k=>{ if(o[k]>best){ best=o[k]; edge=k; } });
  return {x:Math.round(x),y:Math.round(y),edge,p:edge?Math.min(1,best/g.travel):0,wa};
}
/* the virtual spot that gives a full peek on an edge, from where the window sits */
function virtFor(x,y,edge){
  const g=geo();
  return edge==='r'?{x:x+g.travel,y}:edge==='l'?{x:x-g.travel,y}:edge==='b'?{x,y:y+g.travel}:{x,y};
}
/* moved with its size spelled out every time: on a 150%-scaled screen setPosition
   rounds the window a pixel bigger on each call, and a few drags left it many
   times the toad's size, hanging off the screen */
function setSpot(x,y){
  const g=geo(), b=toadWin.getBounds();
  if(b.x!==x||b.y!==y||b.width!==g.W||b.height!==g.H) toadWin.setBounds({x,y,width:g.W,height:g.H});
}
function place(vx,vy,animate){
  const L=layout(vx,vy); virt={x:vx,y:vy};
  setSpot(L.x,L.y);
  if(L.edge!==peek.edge||Math.abs(L.p-peek.p)>.004||animate){
    peek={edge:L.edge,p:L.p}; send(toadWin,'peek',Object.assign({animate:!!animate},peek));
  }
  return L;
}
function defaultSpot(){
  const g=geo(), wa=screen.getPrimaryDisplay().workArea;
  return {x:wa.x+wa.width-g.W-24, y:wa.y+wa.height-g.H-8};
}
function restorePlace(){
  const g=geo();
  let p=S.pos&&isFinite(S.pos.x)&&isFinite(S.pos.y)?{x:S.pos.x,y:S.pos.y}:defaultSpot();
  /* a monitor that's gone: start again in the corner */
  const wa=workAreaAt(p.x+g.W/2,p.y+g.H/2);
  if(p.x+g.W<wa.x||p.x>wa.x+wa.width||p.y+g.H<wa.y||p.y>wa.y+wa.height) p=defaultSpot();
  const edge=S.peek&&S.peek.edge||null;
  const L=layout(p.x,p.y);
  const v=virtFor(L.x,L.y,edge);
  place(v.x,v.y,false);
}
function remember(){
  const [x,y]=toadWin.getPosition();
  S.pos={x,y}; S.peek=peek.edge&&peek.p>.5?{edge:peek.edge}:null; saveSettings();
}

/* ── dragging: the cursor is read here, sixty-odd times a second, so a fast
   flick never leaves the toad behind ── */
let drag=null;
/* --test: a cursor the test harness can move (global.__toadTest), instead of the real one */
const TEST=process.argv.includes('--test');
let fakeCursor=null;
const cursor=()=>TEST&&fakeCursor?fakeCursor:screen.getCursorScreenPoint();
function dragStart(press){
  if(stageWin||drag||!toadWin||toadWin.isDestroyed()) return;
  nudgeHome=null;                     // you're placing it yourself now
  closePanel();
  setIgnore(false);
  const c=cursor();
  // The IPC can arrive after the cursor has already crossed the entire drag.
  // Anchor to the original press, not the cursor's position when IPC arrives.
  const start=press&&Number.isFinite(press.x)&&Number.isFinite(press.y)?press:c;
  drag={ox:start.x-virt.x, oy:start.y-virt.y, lastX:c.x, t:setInterval(dragTick,8)};
  dragTick();
  send(toadWin,'drag',{on:true,dx:0});
}
function dragTick(){
  if(!drag) return;
  const c=cursor();
  place(c.x-drag.ox,c.y-drag.oy,false);
  const dx=c.x-drag.lastX; drag.lastX=c.x;
  send(toadWin,'drag',{on:true,dx});
}
function dragEnd(){
  if(!drag) return;
  clearInterval(drag.t); dragTick(); drag=null;
  send(toadWin,'drag',{on:false,dx:0});
  /* let go: a toad that's mostly behind the edge tucks in; otherwise it hops back out */
  const [x,y]=toadWin.getPosition();
  if(peek.edge&&peek.p>=.35){ const v=virtFor(x,y,peek.edge); place(v.x,v.y,true); }
  else { const L=layout(virt.x,virt.y); place(L.x,L.y,true); }
  remember();
}

/* ── clicks fall through the toad's window except over the toad itself ──
   The window ignores the mouse, and the toad's page says when the cursor is over
   the drawing, from the mouse moves Windows forwards to an ignoring window. In
   case one of those goes missing, the cursor is also read here, ten times a
   second while it's over the toad's window, and handed to the page to test. */
let ignoreNow=true, probeIn=false;
function setIgnore(on){
  if(!toadWin||toadWin.isDestroyed()) return;
  if(ignoreNow===on) return;
  try{ toadWin.setIgnoreMouseEvents(on,{forward:true}); ignoreNow=on; }catch(e){}
}
function showToad(){
  if(!toadWin||toadWin.isDestroyed()) return;
  // Restore input before showing the window. Probes reconcile the renderer's
  // hit test even when Windows does not forward a new mouse move after hiding.
  setIgnore(false); probeIn=true;
  send(toadWin,'hit-reset',{});
  toadWin.showInactive();
  keepToadOnTop();
}
setInterval(()=>{
  if(!toadWin||toadWin.native||toadWin.isDestroyed()||drag||!toadWin.isVisible()) return;
  const c=cursor(), b=toadWin.getBounds();
  const inside=c.x>=b.x&&c.x<b.x+b.width&&c.y>=b.y&&c.y<b.y+b.height;
  if(inside||probeIn) send(toadWin,'probe',{x:c.x-b.x,y:c.y-b.y,inside});
  probeIn=inside;
},100);
/* The topmost flag describes a window's band, not its position in that band.
   Another app can cover the pet while isAlwaysOnTop() still returns true.
   Reassert the band and raise it without activating it or taking keyboard focus. */
function keepToadOnTop(){
  if(!toadWin||toadWin.isDestroyed()||!toadWin.isVisible()||stageWin) return;
  try{
    toadWin.setAlwaysOnTop(true,'pop-up-menu');
    /* the native toad's raise lands a moment later, over the talk box raised below: not while it's open */
    if(!(toadWin.native&&panelOpen)) toadWin.moveTop();
    // Keep the pet's own controls usable when they overlap its drawing.
    if(panelOpen&&panelWin&&!panelWin.isDestroyed()&&panelWin.isVisible()) panelWin.moveTop();
  }catch(e){}
}
/* a backstop to 'show'/'blur' above: each raise costs the main process ~1 ms of window calls, so once a second, not four times */
setInterval(()=>{
  keepToadOnTop();
},1000);
/* Pinned notes keep their independent always-on-top setting. */
setInterval(()=>{
  const up=w=>{ try{ if(w&&!w.isDestroyed()&&w.isVisible()&&!w.isAlwaysOnTop()) w.setAlwaysOnTop(true); }catch(e){} };
  noteWins.forEach((w,id)=>{ if(S.notes[id]&&S.notes[id].top) up(w); });
},1000);

/* the toad drawn by native/toad-native.exe when it's there (a few MB, not a ~45 MB page);
   --electron-pet, or the exe dying, puts the page back */
const nativePet=require('./native-pet');
let nativeOff=process.argv.includes('--electron-pet');
function createNativeToad(){
  toadWin=nativePet.create({appDir:S.appDir,name:S.toad,geo:geo(),model:use3D()});
  if(VIEW)send(toadWin,'view',VIEW);
  toadWin.once('ready-to-show',()=>{ restorePlace(); showToad(); });
  toadWin.on('show',keepToadOnTop);
  toadWin.on('hide',()=>dragEnd());
  toadWin.on('crashed',()=>{ dragEnd(); nativeOff=true; toadWin=null; createToad(); });
  toadWin.on('closed',()=>{ toadWin=null; app.quit(); });
}
function createToad(){
  if(!nativeOff&&nativePet.available(use3D(),S.toad)) return createNativeToad();
  const g=geo();
  toadWin=new BrowserWindow({width:g.W,height:g.H,frame:false,transparent:true,resizable:false,movable:false,
    // Accept activation on a real click so Chromium can acquire pointer capture
    // after the focus stage closes. showInactive() still avoids stealing focus
    // when the pet merely appears or returns from a ritual.
    alwaysOnTop:true,skipTaskbar:true,focusable:true,hasShadow:false,fullscreenable:false,maximizable:false,minimizable:false,
    show:false,backgroundColor:'#00000000',title:'Catching Days toad',
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});
  toadWin.setIgnoreMouseEvents(true,{forward:true});
  ignoreNow=true;
  toadWin.loadFile(path.join(__dirname,'pet.html'));
  toadWin.once('ready-to-show',()=>{ restorePlace(); showToad(); });
  toadWin.on('show',keepToadOnTop);
  toadWin.on('blur',()=>setTimeout(keepToadOnTop,0));
  toadWin.on('hide',()=>dragEnd());
  toadWin.webContents.on('render-process-gone',()=>{ dragEnd(); try{ toadWin.reload(); }catch(e){} });
  /* closing the toad's window closes the toad, so no hidden talk box keeps it running unseen */
  toadWin.on('closed',()=>{ toadWin=null; app.quit(); });
}
function resizeToad(){
  const g=geo();
  const [x,y]=toadWin.getPosition(), [w,h]=toadWin.getSize();
  /* keep the toad's feet where they were */
  toadWin.setResizable(true); toadWin.setSize(g.W,g.H); toadWin.setResizable(false);
  const nx=x+Math.round((w-g.W)/2), ny=y+(h-g.H);
  const v=virtFor(nx,ny,peek.edge&&peek.p>.5?peek.edge:null);
  place(v.x,v.y,false);
  send(toadWin,'geo',geo()); remember();
}

/* ════════════════════ the talk box ════════════════════ */
const PANEL_W=388;   // a 340px card with 24px round it for its shadow
let panelOpen=false, panelMode='chat', panelH=300, panelActive=false, panelReason='tap';
/* made when it's first opened and let go a while after it's closed: a hidden talk box is a whole
   page held in memory (~20 MB) for the hours nobody taps the toad. Until its page is up (its
   first 'panel-height'), an open waits in panelQueue. */
const PANEL_KEEP_MS=12000;
let panelReady=false, panelQueue=null, panelDropT=null;
function createPanel(){
  panelWin=new BrowserWindow({width:PANEL_W,height:panelH,frame:false,transparent:true,resizable:false,movable:false,
    alwaysOnTop:true,skipTaskbar:true,hasShadow:false,fullscreenable:false,maximizable:false,minimizable:false,show:false,
    backgroundColor:'#00000000',title:'Catching Days toad · talk',
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});
  panelWin.loadFile(path.join(__dirname,'panel.html'));
  panelWin.on('blur',()=>{ if(panelOpen&&panelActive&&!drag) closePanel(); });
  panelWin.on('focus',()=>{ panelActive=true; });
  panelReady=false;
  const w=panelWin;
  w.on('closed',()=>{ if(panelWin===w){ panelWin=null; panelReady=false; panelOpen=false; } });
}
/* where the visible part of the toad is, in screen pixels */
function toadRect(){
  const g=geo(), [x,y]=toadWin.getPosition(), s=g.S;
  if(peek.edge==='r'&&peek.p>.5) return {x:x+g.W-s*.6,y:y+g.H/2-s*.45,w:s*.6,h:s*.8};
  if(peek.edge==='l'&&peek.p>.5) return {x,y:y+g.H/2-s*.45,w:s*.6,h:s*.8};
  if(peek.edge==='b'&&peek.p>.5) return {x:x+g.W/2-s*.5,y:y+g.H-s*.45,w:s,h:s*.45};
  return {x:x+(g.W-s)/2,y:y+g.H-g.PILL-s,w:s,h:s+g.PILL};
}
function placePanel(){
  const r=toadRect(), wa=workAreaAt(r.x+r.w/2,r.y+r.h/2);
  const right=wa.x+wa.width, bottom=wa.y+wa.height, h=Math.min(panelH,wa.height-16), gap=-6;
  let x,y;
  const roomL=r.x-wa.x, roomR=right-(r.x+r.w);
  if(peek.edge==='b'&&peek.p>.5){
    x=r.x+r.w/2-PANEL_W/2; y=r.y-h-gap;
  } else if(roomL>=PANEL_W||roomL>=roomR){
    x=r.x-PANEL_W-gap; y=r.y+r.h-h+8;
  } else {
    x=r.x+r.w+gap; y=r.y+r.h-h+8;
  }
  x=Math.round(Math.min(Math.max(x,wa.x+4),right-PANEL_W-4));
  y=Math.round(Math.min(Math.max(y,wa.y+4),bottom-h-4));
  const side=x+PANEL_W/2<r.x+r.w/2?'left':'right';
  panelWin.setBounds({x,y,width:PANEL_W,height:h});
  send(panelWin,'side',{side,toadY:Math.round(r.y+r.h/2-y),maxH:Math.round(wa.height-16)});
}
function openPanel(mode,opts){
  opts=opts||{};
  if(!VIEW) return;
  clearTimeout(panelDropT);
  if(!panelWin) createPanel();
  panelMode=mode||'chat'; panelReason=opts.reason||'tap';
  if(!panelReady){ panelQueue={mode,opts}; return; }
  send(panelWin,'view',VIEW);
  send(panelWin,'open',{mode:panelMode,peeking:!!(peek.edge&&peek.p>.5),reason:panelReason,add:!!opts.add,away:!!opts.away,remind:opts.remind||null,block:opts.block||null});
  placePanel();
  panelOpen=true;
  if(opts.quiet){ panelActive=false; panelWin.showInactive(); }
  else { panelActive=true; panelWin.show(); panelWin.focus(); }
  panelWin.setAlwaysOnTop(true,'pop-up-menu');
  send(toadWin,'panel',{open:true});
}
function closePanel(){
  panelQueue=null;
  if(!panelOpen) return;
  panelOpen=false; panelActive=false;
  try{ panelWin.hide(); }catch(e){}
  clearTimeout(panelDropT);
  panelDropT=setTimeout(()=>{ if(!panelOpen&&panelWin) panelWin.destroy(); },PANEL_KEEP_MS);
  send(panelWin,'closed',{});
  send(toadWin,'panel',{open:false});
  tuckBack();
}

/* ════════════════════ sticky notes on the desktop (note.js) ════════════════════
   The app's own sticky notes (Journal · Sticky notes), each in a little window
   of its own. A note made on the toad goes to the app like everything else,
   as an op; which notes sit on the desktop, where, and whether they stay on
   top is the toad's own business (settings.notes). A brand-new blank note is
   only a window until you write something in it. */
const NOTE_HEX={lilac:'#ddd0f2',mint:'#cfeedb',sky:'#d0e5f5',butter:'#f7e9b5',peach:'#f8d6c3',blush:'#f4ccd8'};
const noteWins=new Map();                 // note id → its window
const newId=()=>Date.now().toString(36)+crypto.randomBytes(4).toString('hex').slice(0,5);
const noteOf=id=>VIEW&&(VIEW.notes||[]).find(n=>n.id===id)||null;
function noteSpot(){
  /* beside the toad, each new one a little up and in from the last */
  const r=toadRect(), wa=workAreaAt(r.x+r.w/2,r.y+r.h/2), n=noteWins.size%6, W=240, H=220;
  const left=r.x+r.w/2>wa.x+wa.width/2;
  let x=left?r.x-W-16-n*26:r.x+r.w+16+n*26, y=r.y+r.h-H-n*26;
  x=Math.min(Math.max(x,wa.x+8),wa.x+wa.width-W-8); y=Math.min(Math.max(y,wa.y+8),wa.y+wa.height-H-8);
  return {x:Math.round(x),y:Math.round(y),w:W,h:H};
}
function openNote(id,o){
  o=o||{};
  if(noteWins.has(id)){ const w=noteWins.get(id); if(o.focus){ w.show(); w.focus(); } else w.showInactive(); return w; }
  const n=noteOf(id), had=S.notes[id];
  const spot=had&&isFinite(had.x)&&isFinite(had.y)?Object.assign({},had):Object.assign(noteSpot(),{top:false});
  spot.w=Math.max(170,+spot.w||240); spot.h=Math.max(130,+spot.h||220);
  /* a monitor that's gone: next to the toad again */
  const wa=workAreaAt(spot.x+spot.w/2,spot.y+20);
  if(spot.x+spot.w<wa.x+20||spot.x>wa.x+wa.width-20||spot.y<wa.y-10||spot.y>wa.y+wa.height-30) Object.assign(spot,noteSpot());
  S.notes[id]={x:spot.x,y:spot.y,w:spot.w,h:spot.h,top:!!spot.top};
  if(n) saveSettings();
  const color=(n&&n.color)||o.color||'mint';
  const w=new BrowserWindow({x:spot.x,y:spot.y,width:spot.w,height:spot.h,minWidth:170,minHeight:130,frame:false,resizable:true,
    alwaysOnTop:!!spot.top,skipTaskbar:true,fullscreenable:false,maximizable:false,minimizable:false,show:false,
    backgroundColor:NOTE_HEX[color]||NOTE_HEX.mint,title:'Sticky note',
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
  w.__note={id,draft:!n,color};
  noteWins.set(id,w);
  w.loadFile(path.join(__dirname,'note.html'));
  w.once('ready-to-show',()=>{ if(o.focus){ w.show(); w.focus(); } else w.showInactive(); });
  let mvT=null;
  const keep=()=>{ clearTimeout(mvT); mvT=setTimeout(()=>{ if(w.isDestroyed()||!S.notes[id]) return; const b=w.getBounds();
    Object.assign(S.notes[id],{x:b.x,y:b.y,w:b.width,h:b.height}); if(!w.__note.draft) saveSettings(); },300); };
  w.on('move',keep); w.on('resize',keep);
  w.on('closed',()=>{ noteWins.delete(id); if(w.__note.draft){ delete S.notes[id]; } refresh(); });
  return w;
}
function closeNote(id,forget){
  const w=noteWins.get(id);
  if(forget){ delete S.notes[id]; saveSettings(); }
  if(w&&!w.isDestroyed()) w.close();
}
function newNote(color){ const id=newId(); openNote(id,{focus:true,color:NOTE_HEX[color]?color:'mint'}); return id; }
/* every view goes to the note windows too; a note settled or deleted in the app leaves the desktop */
function syncNotes(){
  noteWins.forEach((w,id)=>{
    if(w.isDestroyed()) return;
    const n=noteOf(id);
    if(!n&&!w.__note.draft){ closeNote(id,true); return; }
    if(n){ w.__note.draft=false; w.__note.color=n.color; }
    send(w,'note',{note:n,top:!!(S.notes[id]&&S.notes[id].top)});
  });
}
/* at start-up: the notes you left on the desktop come back */
let notesRestored=false;
function restoreNotes(){
  if(notesRestored||!VIEW) return; notesRestored=true;
  Object.keys(S.notes).forEach(id=>{ if(noteOf(id)) openNote(id); else delete S.notes[id]; });
  saveSettings(); refresh();
}
function noteFront(){ noteWins.forEach(w=>{ try{ w.showInactive(); w.moveTop(); }catch(e){} }); }

/* ════════════════════ the focus ritual (stage.js) ════════════════════
   Focus, when no session is running, doesn't open a form: the toad comes out
   to the middle of the screen on a window of its own that covers the screen,
   asks if you're ready, counts down, starts the session and slithers off to
   the nearest bottom corner. The desktop toad hides meanwhile and reappears,
   in that corner, exactly where the stage leaves it. */
let stageWin=null, ritual=null;
/* the toad's box (the art's square) in screen pixels, and whether it's hiding */
function toadBox(){
  const g=geo(), [x,y]=toadWin.getPosition();
  if(peek.edge&&peek.p>.5){ const r=toadRect(); return {x:r.x+r.w/2-g.S/2,y:r.y+r.h/2-g.S/2,s:g.S,fade:true}; }
  return {x:x+(g.W-g.S)/2,y:y+g.H-g.PILL-g.S,s:g.S,fade:false};
}
function startRitual(o){
  o=o||{};
  if(stageWin||!VIEW||!toadWin) return;
  if(VIEW.session){ openPanel('focus'); return; }
  dragEnd();
  closePanel();
  const g=geo(), box=toadBox(), wa=workAreaAt(box.x+g.S/2,box.y+g.S/2);
  const right=box.x+g.S/2>=wa.x+wa.width/2;
  /* a little up from the very bottom, clear of a taskbar that pops up from the edge */
  const corner={x:right?wa.x+wa.width-g.W:wa.x,y:wa.y+wa.height-g.H-10};
  const usual=[VIEW.settings.focus,VIEW.settings.brk], last=Array.isArray(S.mem.rhythm)?S.mem.rhythm:usual;
  const fixed=o.f!=null;
  ritual={wa,corner,home:{x:virt.x,y:virt.y},
    params:{f:fixed?+o.f:+last[0]||25,b:fixed?+o.b:+last[1]||5,ids:Array.isArray(o.ids)?o.ids.slice(0,12):[],fixed,usual,
      name:typeof o.name==='string'?o.name.slice(0,80):'',
      sound:VIEW.settings.sound,
      from:{x:box.x-wa.x,y:box.y-wa.y,s:box.s,fade:box.fade},
      to:{x:corner.x+(g.W-g.S)/2-wa.x,y:corner.y+g.H-g.PILL-g.S-wa.y}}};
  send(toadWin,'react',{kind:'pulled'});
  stageWin=new BrowserWindow({x:wa.x,y:wa.y,width:wa.width,height:wa.height,frame:false,transparent:true,resizable:false,movable:false,
    alwaysOnTop:true,skipTaskbar:true,hasShadow:false,fullscreenable:false,maximizable:false,minimizable:false,show:false,
    backgroundColor:'#00000000',title:'Catching Days toad · focus',
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});
  stageWin.setAlwaysOnTop(true,'pop-up-menu');
  stageWin.loadFile(path.join(__dirname,'stage.html'));
  const stage=stageWin;
  stage.on('closed',()=>{
    if(stageWin!==stage) return;
    stageWin=null; ritual=null;
    showToad();
  });
  stage.webContents.on('render-process-gone',()=>{ if(!stage.isDestroyed()) stage.destroy(); });
  stage.webContents.on('did-fail-load',()=>{ if(!stage.isDestroyed()) stage.destroy(); });
  /* if the stage never comes up, the toad mustn't stay hidden */
  setTimeout(()=>{ if(!stage.isDestroyed()&&!stage.isVisible()){ try{ stage.close(); }catch(e){} } },8000);
}
function endRitual(d){
  const r=ritual; if(!r) return; ritual=null;
  if(d&&d.started){
    /* the desktop toad takes over in the corner, out of hiding */
    virt={x:r.corner.x,y:r.corner.y}; peek={edge:null,p:0};
    setSpot(r.corner.x,r.corner.y);
    send(toadWin,'peek',{edge:null,p:0,animate:false});
    remember();
  }
  /* the set-up opens before the stage closes: closing the window that has the focus
     hands it to whatever's behind, which could take it straight off the new panel */
  if(d&&d.pick) openPanel('setup');
  // The old fullscreen stage must be gone before the desktop toad accepts
  // another press. Restoring it on 'closed' also covers Escape and crashes.
  if(stageWin&&!stageWin.isDestroyed()) stageWin.close();
  else showToad();
  if(d&&d.started) setTimeout(()=>send(toadWin,'react',{kind:'focusStart'}),200);
}

/* ════════════════════ an optional add-on ════════════════════
   A studymon folder beside this file (its own project, not part of Catching Days) is loaded
   if it's there: it sees each view, answers its own windows' 'ext' requests, and can add a
   place to the talk box (panel.js: window.petExt). The toad is whole without it. */
let EXT=null;
function loadExt(){
  if(!fs.existsSync(path.join(__dirname,'studymon','main.js'))) return;
  EXT=require('./studymon/main.js')({preload:path.join(__dirname,'preload.js'),toads:TOADS,toad:()=>S.toad,openPanel,closePanel});
}

/* ════════════════════ the bell: focus time up, break over ════════════════════ */
function bellCheck(){
  const s=VIEW&&VIEW.session;
  if(!s||s.paused) return;
  const rem=s.target-core.elapsed(s,Date.now());
  if(rem>0) return;
  let key=null, kind=null;
  if(s.phase==='focus'){ key=s.id+'|f'+(s.cycles.length+1); kind='bell'; }
  else if(s.phase==='break'){ key=s.id+'|b'+s.cycles.length; kind='breakOver'; }
  if(!key||S.mem.rung[key]) return;
  S.mem.rung[key]=Date.now();
  /* keep only today's few */
  const cut=Date.now()-2*core.DAY; Object.keys(S.mem.rung).forEach(k=>{ if(S.mem.rung[k]<cut) delete S.mem.rung[k]; });
  saveSettings();
  /* the app's own Focus screen rings by itself when you're looking at it */
  const appRinging=[...clients].some(c=>c.visible&&c.cur==='run');
  send(toadWin,'react',{kind,sound:!appRinging&&VIEW.settings.sound});
  if(appRinging) return;
  if(panelOpen&&panelActive) send(panelWin,'open',{mode:kind==='bell'?'rate':'break-over',reason:kind});
  else openPanel(kind==='bell'?'rate':'break-over',{quiet:true,reason:kind});
}
setInterval(()=>{ if(VIEW&&VIEW.session) bellCheck(); },1000);

/* ════════════════════ check-ups: every so often, while you're at the computer, the toad asks what you're up to ════════════════════ */
let checkNext=0, awayFrom=0, wasAway=false;
// Discretionary nudges share one cooldown. Timer bells and manual check-ins never wait.
let lastNudge=0;
function quietNow(){ return !!VIEW&&S.quietDay===VIEW.today; }
function deferNudge(now){
  return quietNow()||now-lastNudge<15*core.MIN||!!blockPend||
    !!(VIEW.blockRemind&&core.blockStart(VIEW,S.mem.blocks,now));
}
function checkTick(){
  if(!S||!S.checkEvery||!VIEW||!toadWin) return;
  const now=Date.now(), every=S.checkEvery*60000;
  if(!checkNext) checkNext=now+every;
  /* away or locked: wait, and ask once you're back */
  if(powerMonitor.getSystemIdleState(90)!=='active'){ if(!awayFrom) awayFrom=now-powerMonitor.getSystemIdleTime()*1000; return; }
  if(awayFrom){ if(now-awayFrom>10*60000) wasAway=true; awayFrom=0; }
  if(now<checkNext||deferNudge(now)) return;
  /* not in the middle of something: the ritual, a drag, the talk box (or a bell in it), a running focus block */
  const s=VIEW.session;
  if(stageWin||drag||panelOpen||(s&&s.phase==='focus'&&!s.paused)) return;
  lastNudge=now; checkNext=now+every;
  openPanel('checkup',{quiet:true,reason:'checkup',away:wasAway});
  wasAway=false;
}
setInterval(checkTick,20000);

/* nobody at the computer (locked, or two minutes with no input outside a running session): the toad
   rests almost still, so its window draws next to nothing. Each idle frame costs a few ms; there's no
   one there to see them. A running session doesn't count: you may be reading, the toad in view.
   Sent every 2 s, not just on a change, so a reloaded window hears it too. */
let locked=false;
const awayNow=()=>{
  if(locked) return true;
  const s=VIEW&&VIEW.session;
  return !(s&&!s.paused)&&powerMonitor.getSystemIdleState(120)!=='active';
};
setInterval(()=>send(toadWin,'away',awayNow()),2000);
app.whenReady().then(()=>{
  powerMonitor.on('lock-screen',()=>{ locked=true; send(toadWin,'away',true); });
  powerMonitor.on('unlock-screen',()=>{ locked=false; send(toadWin,'away',awayNow()); });
});
function checkupNow(){ if(S.checkEvery) checkNext=Date.now()+S.checkEvery*60000; openPanel('checkup',{reason:'checkup'}); }
function setCheckEvery(m){
  m=+m; if(!CHECK_EVERY.includes(m)) return;
  S.checkEvery=m; saveSettings(); checkNext=m?Date.now()+m*60000:0; rebuildTray();
  send(panelWin,'checkup',{every:m});
}
const checkLabel=m=>m?'Every '+(m<60?m+' minutes':m===60?'hour':m/60+' hours'):'Off';

/* ════════════════════ reminders: between sessions, one thing to do ════════════════════
   Every S.remind minutes (0: never) without a session or a word from you, the
   toad opens its talk box quietly and brings up one thing (core.reminder picks
   it from your day: the planner's next thing, a test, today's top task, one in
   the reeds, tomorrow's, the focus goal). Never during a session, the focus
   ritual or a drag, never while the talk box is open, and not between 10 PM and
   8 AM. Left alone, the box goes away again by itself. */
let lastTouch=Date.now(), remindT=null;
const touch=()=>{ lastTouch=Date.now(); };
function remindCheck(){
  const every=S.remind||0, now=Date.now();
  if(!every||!VIEW||!toadWin||toadWin.isDestroyed()) return;
  /* a session, the ritual, a drag or the open box all count as being with the toad */
  if(VIEW.session||stageWin||drag||panelOpen){ touch(); return; }
  if(!toadWin.isVisible()||VIEW.hr<8||VIEW.hr>=22) return;
  if(now-lastTouch<every*core.MIN||deferNudge(now)) return;
  touch();
  const r=core.reminder(VIEW,S.mem.reminded,now); if(!r) return;
  lastNudge=now; S.mem.reminded[r.key]=now;
  const cut=now-core.DAY; Object.keys(S.mem.reminded).forEach(k=>{ if(S.mem.reminded[k]<cut) delete S.mem.reminded[k]; });
  saveSettings();
  send(toadWin,'react',{kind:'remind',sound:VIEW.settings.sound});
  openPanel('chat',{quiet:true,reason:'remind',remind:r});
  clearTimeout(remindT);
  remindT=setTimeout(()=>{ if(panelOpen&&!panelActive&&panelReason==='remind') closePanel(); },45000);
}
setInterval(remindCheck,20000);
function setRemind(m){ m=+m; if(!REMIND_OPTS.includes(m)) return; S.remind=m; touch(); saveSettings(); rebuildTray(); }

/* ════════════════════ a planned block starts: the toad hops out and offers Focus ════════════════════
   The moment a task or busy block you planned in the app's Calendar starts
   (core.blockStart: the same moment the app's own reminder picks), the toad
   hops, pings softly, comes out from behind the screen's edge if it was hiding
   there, and quietly opens its talk box on that block: Focus (the ritual, with
   the task already brought in) or Not now. Unlike the reminders above it isn't
   held back by quiet hours or the Reminders setting: you planned it. It follows
   the Calendar's own "Remind me when a planned block starts" switch.
   With the app on screen, its own reminder (with its own Focus button) is right
   there, so the toad only hops. While you're dragging the toad, in the focus
   ritual or using the talk box, it waits until you're done (up to 8 minutes).
   Left alone, the box closes after 3 minutes and the toad tucks back in. */
const BLOCK_HOLD=8*60000, BLOCK_SHOW=3*60000;
let blockPend=null, blockT=null, nudgeHome=null;
function blockCheck(){
  if(!VIEW||!toadWin||toadWin.isDestroyed()) return;
  const now=Date.now(), b=core.blockStart(VIEW,S.mem.blocks,now);
  if(b){
    b.keys.forEach(k=>{ S.mem.blocks[k]=now; });
    const cut=now-2*core.DAY; Object.keys(S.mem.blocks).forEach(k=>{ if(S.mem.blocks[k]<cut) delete S.mem.blocks[k]; });
    saveSettings();
    blockPend=Object.assign(b,{until:now+BLOCK_HOLD});
  }
  if(quietNow()||VIEW.session){ blockPend=null;return; }
  if(!blockPend) return;
  if(now>blockPend.until){ blockPend=null; return; }
  if(stageWin||drag||(panelOpen&&panelActive)||!toadWin.isVisible()) return;
  if(panelWin&&!panelWin.isDestroyed()&&panelWin.webContents.isLoading()) return;   // just started: the talk box isn't ready to hear it yet
  const r=blockPend; blockPend=null;
  showBlock(r);
}
setInterval(blockCheck,15000);
function showBlock(r){
  lastNudge=Date.now(); touch();
  const appShowing=[...clients].some(c=>c.visible);
  send(toadWin,'react',{kind:'remind',sound:!appShowing&&VIEW.settings.sound});
  if(appShowing) return;
  /* hiding at an edge: out it comes (and back in when the box closes) */
  if(peek.edge&&peek.p>.5&&!nudgeHome){
    nudgeHome={x:virt.x,y:virt.y};
    const L=layout(virt.x,virt.y); place(L.x,L.y,true);
  }
  openPanel('block',{quiet:true,reason:'block',block:r});
  clearTimeout(blockT);
  blockT=setTimeout(()=>{ if(panelOpen&&!panelActive&&panelReason==='block') closePanel(); },BLOCK_SHOW);
}
function tuckBack(){
  if(!nudgeHome||drag||!toadWin||toadWin.isDestroyed()) return;
  const h=nudgeHome; nudgeHome=null;
  place(h.x,h.y,true);
}

/* ════════════════════ opening the app itself ════════════════════ */
function appUrl(){ return `http://127.0.0.1:${S.port||8765}/${encodeURI(appPage())}`; }
function serverUp(){
  return new Promise(res=>{
    const r=http.get({host:'127.0.0.1',port:S.port||8765,path:'/',timeout:1200},x=>{ x.resume(); res(true); });
    r.on('error',()=>res(false)); r.on('timeout',()=>{ r.destroy(); res(false); });
  });
}
async function openApp(){
  if(await serverUp()){ shell.openExternal(appUrl()); return; }
  const files=fs.readdirSync(S.appDir);
  const c=plat.serverCommand({platform:process.platform,appDir:S.appDir,port:S.port||8765,execPath:process.execPath,
    bat:files.find(f=>/^start catching days\.bat$/i.test(f)),hasServerJs:files.includes('server.js')});
  if(!c){ shell.openPath(path.join(S.appDir,appPage())); return; }
  try{
    spawn(c.cmd,c.args,{cwd:S.appDir,detached:true,stdio:'ignore',windowsHide:true,env:c.env?Object.assign({},process.env,c.env):process.env}).unref();
  }catch(e){ shell.openPath(path.join(S.appDir,appPage())); return; }
  if(c.env){                                    // our own server: open the page once it answers (the .bat opens it itself)
    for(let i=0;i<20;i++){ await new Promise(r=>setTimeout(r,300)); if(await serverUp()){ shell.openExternal(appUrl()); return; } }
  }
}

/* ════════════════════ menus: right-click the toad, or the tray ════════════════════ */
const NAMES={hasu:'Hasu',ame:'Ame',sumi:'Sumi',tabi:'Tabi',hotaru:'Hotaru',neri:'Neri',oto:'Oto',kuri:'Kuri',mame:'Mame'};
function setToad(name){
  if(!TOADS.includes(name)||name===S.toad) return;
  S.toad=name; saveSettings(); refresh();
  if(!switchRenderer())send(toadWin,'toad',{name});
  send(panelWin,'toad',{name});
  rebuildTray();
}
function switchRenderer(){
  const native=!nativeOff&&nativePet.available(use3D(),S.toad);
  if(!toadWin||((!!toadWin.native===!!native)&&(!native||toadWin.model===use3D())))return false;
  changingRenderer=true;
  try{
    dragEnd();toadWin.removeAllListeners('closed');toadWin.destroy();
    createToad();
  }finally{changingRenderer=false}
  return true;
}
function setSize(k){ if(!SIZES[k]||k===S.size) return; S.size=k; saveSettings(); resizeToad(); refresh(); rebuildTray(); }
/* the toad starts again the way it was started this time (its folder, its settings folder, where the app is) */
const keepArgs=()=>plat.keepArgs(process.argv);
const launchArgs=()=>(app.isPackaged?[]:[app.getAppPath()]).concat(keepArgs());
const launch=()=>({exec:process.execPath,args:launchArgs(),cwd:__dirname});
const iconPng=()=>[path.join(__dirname,'assets','toad.png'),path.join(S.appDir,'icons','icon-192.png')].find(f=>fs.existsSync(f))||'';
function writeFile(f,body,mode){ fs.mkdirSync(path.dirname(f),{recursive:true}); fs.writeFileSync(f,body,mode?{mode}:undefined); }
function setLogin(on){
  S.startAtLogin=!!on; saveSettings();
  try{
    if(process.platform==='linux'){
      const f=plat.linuxPaths(os.homedir()).autostart;
      if(on) writeFile(f,plat.desktopEntry(Object.assign(launch(),{icon:iconPng(),autostart:true})));
      else fs.rmSync(f,{force:true});
    } else if(process.platform==='darwin'){
      const f=plat.macPaths(os.homedir()).agent;
      if(on) writeFile(f,plat.launchAgent(launch()));     // read at your next login
      else fs.rmSync(f,{force:true});
    } else app.setLoginItemSettings({openAtLogin:!!on,path:process.execPath,args:launchArgs()});
  }catch(e){}
  rebuildTray();
}
/* --make-shortcut: a "Catching Days Toad" entry in the Start menu, the Linux app menu, or ~/Applications on a Mac */
function makeShortcut(){
  try{
    if(process.platform==='linux'){
      writeFile(plat.linuxPaths(os.homedir()).menu,plat.desktopEntry(Object.assign(launch(),{icon:iconPng()})));
      return;
    }
    if(process.platform==='darwin'){
      const dir=plat.macPaths(os.homedir()).app, icns=path.join(__dirname,'assets','toad.icns');
      const hasIcon=fs.existsSync(icns), m=plat.macLauncher(Object.assign(launch(),hasIcon?{icon:'toad.icns'}:{}));
      if(hasIcon) writeFile(path.join(dir,'Contents','Resources','toad.icns'),fs.readFileSync(icns));
      writeFile(path.join(dir,'Contents','Info.plist'),m.plist);
      writeFile(path.join(dir,'Contents','MacOS','launch'),m.script,0o755);
      return;
    }
  }catch(e){ return; }
  const icon=[path.join(S.appDir,'catching-days.ico'),path.join(__dirname,'assets','toad.ico')].find(f=>fs.existsSync(f));
  const q=a=>/\s/.test(a)?'"'+a+'"':a;
  try{
    shell.writeShortcutLink(path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs','Catching Days Toad.lnk'),
      {target:process.execPath,args:launchArgs().map(q).join(' '),cwd:__dirname,description:'A toad from Catching Days, on your desktop',
       icon:icon||process.execPath,iconIndex:0});
  }catch(e){}
}
function menuTemplate(){
  return [
    {label:'Talk to '+NAMES[S.toad],click:()=>openPanel('chat')},
    {label:'Today’s tasks',click:()=>openPanel('tasks')},
    {label:'My day',click:()=>openPanel('day')},
    {label:'Focus',click:()=>{ if(VIEW&&!VIEW.session) startRitual(); else openPanel('focus'); }},
    {type:'separator'},
    {label:'New task…',click:()=>openPanel('tasks',{add:true})},
    {label:'New sticky note',click:()=>newNote()},
    {label:'Sticky notes',click:()=>openPanel('notes')},
    ...(noteWins.size?[{label:'Bring my notes to the front',click:noteFront}]:[]),
    {type:'separator'},
    {label:'Quiet until tomorrow',type:'checkbox',checked:!!VIEW&&quietNow(),enabled:!!VIEW,click:m=>{
      S.quietDay=m.checked?VIEW.today:null; saveSettings(); rebuildTray();
    }},
    {label:'Check in now',click:checkupNow},
    {label:'Check-ups',submenu:CHECK_EVERY.map(m=>({label:checkLabel(m),type:'radio',checked:S.checkEvery===m,click:()=>setCheckEvery(m)}))},
    {type:'separator'},
    ...(installed3D?[{label:'3D Toads',type:'checkbox',checked:S.toads3D!==false,click:m=>{
      S.toads3D=m.checked;saveSettings();switchRenderer();refresh();rebuildTray();
    }}]:[]),
    {label:'Choose a toad',submenu:TOADS.map(t=>({label:NAMES[t],type:'radio',checked:S.toad===t,click:()=>setToad(t)}))},
    {label:'Size',submenu:[['s','Small'],['m','Medium'],['l','Large']].map(([k,l])=>({label:l,type:'radio',checked:S.size===k,click:()=>setSize(k)}))},
    {label:'Reminders',submenu:REMIND_OPTS.map(m=>({label:m?'Every '+(m<60?m+' minutes':m===60?'hour':m/60+' hours'):'Off',type:'radio',checked:S.remind===m,click:()=>{ setRemind(m); send(panelWin,'remind-set',m); }}))},
    {label:'Bring the toad back',click:()=>{ const d=defaultSpot(); place(d.x,d.y,true); remember(); showToad(); }},
    {type:'separator'},
    {label:'Open Catching Days',click:openApp},
    {label:plat.loginLabel(process.platform),type:'checkbox',checked:!!S.startAtLogin,click:m=>setLogin(m.checked)},
    {type:'separator'},
    {label:'Quit the toad',click:()=>app.quit()}
  ];
}
function rebuildTray(){ if(tray) tray.setContextMenu(Menu.buildFromTemplate(menuTemplate())); }
function trayIcon(){
  const own=path.join(__dirname,'assets','tray.png');
  const img=nativeImage.createFromPath(fs.existsSync(own)?own:path.join(S.appDir,'icons','icon-192.png'));
  return img.isEmpty()?img:img.resize({width:16,height:16});
}

/* ════════════════════ messages from the two windows ════════════════════ */
ipcMain.handle('init',e=>{
  const nw=noteFor(e.sender);
  const who=e.sender===toadWin?.webContents?'toad':e.sender===stageWin?.webContents?'stage':nw?'note':'panel';
  return {who, view:VIEW, hasu3D:use3D(), note:nw?{id:nw.__note.id,draft:nw.__note.draft,color:nw.__note.color,top:!!(S.notes[nw.__note.id]&&S.notes[nw.__note.id].top),data:noteOf(nw.__note.id)}:null, ritual:who==='stage'&&ritual?ritual.params:null, toad:S.toad, size:S.size, geo:geo(), peek, mem:S.mem, login:!!S.startAtLogin, loginLabel:plat.loginLabel(process.platform), checkEvery:S.checkEvery, checkOpts:CHECK_EVERY, remind:S.remind, remindOpts:REMIND_OPTS, ext:EXT?EXT.panel:null,
    artBase:require('url').pathToFileURL(S.appDir+path.sep).href, names:NAMES, toads:TOADS};
});
ipcMain.on('pet-ready',e=>{
  if(e.sender!==toadWin?.webContents) return;
  send(toadWin,'peek',Object.assign({animate:false},peek));
  if(!stageWin) showToad();
});
ipcMain.on('ignore',(e,on)=>{ if(toadWin&&!drag) setIgnore(!!on); });
ipcMain.on('drag-start',(e,press)=>{ if(e.sender===toadWin?.webContents) dragStart(press); });
ipcMain.on('drag-end',()=>dragEnd());
ipcMain.on('toad-click',()=>{ if(stageWin) return; touch(); if(panelOpen) closePanel(); else openPanel('chat'); });
ipcMain.on('toad-menu',(e,pt)=>{
  const m=Menu.buildFromTemplate(menuTemplate());
  /* the native toad has no BrowserWindow to hang a menu on: the tray's pops up where it was right-clicked */
  if(toadWin&&toadWin.native){ if(tray) tray.popUpContextMenu(m,pt&&{x:Math.round(pt.x),y:Math.round(pt.y)}); }
  else m.popup({window:toadWin});
});
ipcMain.on('panel-open',(e,mode)=>{ if(mode==='focus'&&VIEW&&!VIEW.session) startRitual(); else openPanel(mode); });
ipcMain.on('focus-ritual',(e,o)=>startRitual(o));
ipcMain.on('stage-ready',e=>{ if(!stageWin||!ritual||e.sender!==stageWin.webContents) return; setIgnore(true); toadWin.hide(); stageWin.show(); stageWin.focus(); send(stageWin,'go',{}); });
ipcMain.on('stage-done',(e,d)=>{ if(stageWin&&e.sender===stageWin.webContents) endRitual(d); });
ipcMain.on('panel-close',()=>closePanel());
ipcMain.on('panel-height',(e,h)=>{
  if(panelWin&&e.sender===panelWin.webContents&&!panelReady){ panelReady=true; if(panelQueue){ const q=panelQueue; panelQueue=null; setImmediate(()=>openPanel(q.mode,q.opts)); } }
  h=Math.max(120,Math.min(900,Math.round(+h||0))); if(h!==panelH){ panelH=h; if(panelOpen) placePanel(); } });
ipcMain.on('panel-pin',()=>{ panelActive=true; });
ipcMain.on('react',(e,r)=>send(toadWin,'react',r));
ipcMain.on('set-toad',(e,n)=>setToad(n));
ipcMain.on('set-size',(e,k)=>setSize(k));
ipcMain.on('set-login',(e,on)=>setLogin(on));
ipcMain.on('set-checkup',(e,m)=>setCheckEvery(m));
ipcMain.on('set-remind',(e,m)=>setRemind(m));
ipcMain.on('open-app',()=>openApp());
ipcMain.on('quit',()=>app.quit());
ipcMain.on('tray-icon',(e,url)=>{
  try{ if(tray&&typeof url==='string'&&url.startsWith('data:image/png;base64,')){ const img=nativeImage.createFromDataURL(url); if(!img.isEmpty()) tray.setImage(img.resize({width:16,height:16,quality:'best'})); } }catch(err){}
});
function noteFor(sender){ for(const w of noteWins.values()) if(!w.isDestroyed()&&w.webContents===sender) return w; return null; }
ipcMain.on('note-new',(e,c)=>newNote(c));
ipcMain.on('note-show',(e,id)=>{ if(typeof id==='string'&&noteOf(id)){ closePanel(); openNote(id,{focus:true}); refresh(); } });
ipcMain.on('note-hide',(e,id)=>{ if(typeof id==='string'){ closeNote(id,true); refresh(); } });
ipcMain.on('note-close',e=>{ const w=noteFor(e.sender); if(w) closeNote(w.__note.id,true); });
ipcMain.on('note-top',(e,on)=>{ const w=noteFor(e.sender); if(!w) return; const id=w.__note.id;
  if(S.notes[id]){ S.notes[id].top=!!on; if(!w.__note.draft) saveSettings(); } w.setAlwaysOnTop(!!on); send(w,'note',{note:noteOf(id),top:!!on}); });
ipcMain.on('mem',(e,m)=>{ if(m&&typeof m==='object'){ S.mem=Object.assign(S.mem,m); saveSettings(); } });
/* ops: everything that changes your data goes through here, checked against what's showing */
ipcMain.handle('op',(e,o)=>{
  if(!o||!VIEW) return {ok:false};
  const s=VIEW.session;
  if(o.k==='task'){
    if(typeof o.aid!=='string') return {ok:false};
    const a=(DB.assignments||[]).find(x=>x.id===o.aid)||core.addOverlay(DB,core.pendingOps(DB,OPS)).find(x=>x.id===o.aid);
    if(!a||a.ann) return {ok:false};
    return {ok:true,op:addOp({k:'task',aid:o.aid,on:!!o.on})};
  }
  /* a new task: due today or tomorrow on the app's clock, a date, or none */
  if((o.k==='add'||o.k==='note')&&oldApp()) return {ok:false,why:'reload'};
  /* a check-up answer: a line in today's Check-ins page of the Journal */
  if(o.k==='checkin'){
    if(oldApp(3)) return {ok:false,why:'reload'};
    const text=String(o.text||'').replace(/\s+/g,' ').trim().slice(0,500); if(!text) return {ok:false};
    const kind=typeof o.kind==='string'?o.kind.slice(0,20):'';
    return {ok:true,op:addOp({k:'checkin',text,kind,toad:S.toad})};
  }
  if(o.k==='add'){
    const title=String(o.title||'').replace(/\s+/g,' ').trim().slice(0,200); if(!title) return {ok:false};
    const today=VIEW.today;
    const due=o.due==='today'?today:o.due==='tomorrow'?core.addDays(today,1):/^\d{4}-\d{2}-\d{2}$/.test(o.due||'')?o.due:'';
    const cls=typeof o.cls==='string'&&(DB.classes||[]).some(c=>c.id===o.cls&&!c.archived)?o.cls:null;
    const op=addOp({k:'add',aid:newId(),title,due,cls,plan:o.due==='plan'?today:''});
    return {ok:true,op,aid:op.aid};
  }
  /* sticky notes: add one (with its note window's id, or a new one), edit it, settle it */
  if(o.k==='note'){
    const text=String(o.text||'').trim().slice(0,5000), color=NOTE_HEX[o.color]?o.color:null;
    if(o.act==='add'){
      if(!text) return {ok:false};
      const id=typeof o.nid==='string'&&/^[a-z0-9]{6,24}$/.test(o.nid)&&!noteOf(o.nid)?o.nid:newId();
      if(noteWins.has(id)) noteWins.get(id).__note.draft=false;
      const op=addOp({k:'note',act:'add',nid:id,text,color:color||'mint'});
      if(o.desk) openNote(id);
      saveSettings(); refresh();
      return {ok:true,op,nid:id};
    }
    if(typeof o.nid!=='string'||!noteOf(o.nid)) return {ok:false};
    if(o.act==='edit'){ if(!text&&!color) return {ok:false}; return {ok:true,op:addOp({k:'note',act:'edit',nid:o.nid,text,color})}; }
    if(o.act==='archive'){ const op=addOp({k:'note',act:'archive',nid:o.nid}); closeNote(o.nid,true); return {ok:true,op}; }
    return {ok:false};
  }
  if(o.k!=='focus') return {ok:false};
  if(o.act==='start'){
    if(s) return {ok:false,why:'running'};
    const f=Math.max(5,Math.min(180,Math.round(+o.f||VIEW.settings.focus))), b=Math.max(1,Math.min(90,Math.round(+o.b||VIEW.settings.brk)));
    const ids=(Array.isArray(o.ids)?o.ids:[]).filter(id=>typeof id==='string').slice(0,12);
    return {ok:true,op:addOp({k:'focus',act:'start',sid:Date.now().toString(36)+crypto.randomBytes(3).toString('hex'),f,b,ids,name:String(o.name||'').slice(0,80)})};
  }
  if(!s) return {ok:false,why:'none'};
  if(o.act==='pause'||o.act==='resume') return {ok:true,op:addOp({k:'focus',act:o.act,sid:s.id})};
  if(o.act==='rate') return {ok:true,op:addOp({k:'focus',act:'rate',sid:s.id,n:s.phase==='rating'&&s.pending?s.pending.n:s.cycles.length+1,
    r:o.r>=1&&o.r<=5?Math.round(o.r):null,j:String(o.j||'').slice(0,2000)})};
  if(o.act==='break-end') return {ok:true,op:addOp({k:'focus',act:'break-end',sid:s.id,n:s.cycles.length})};
  if(o.act==='finish'){
    /* a block still running is rated first, so it's never lost */
    if(o.r!=null&&(s.phase==='focus'||s.phase==='rating')) addOp({k:'focus',act:'rate',sid:s.id,n:s.phase==='rating'&&s.pending?s.pending.n:s.cycles.length+1,r:o.r>=1&&o.r<=5?Math.round(o.r):null,j:''});
    return {ok:true,op:addOp({k:'focus',act:'finish',sid:s.id,name:String(o.name||'').slice(0,80),j:String(o.j||'').slice(0,4000)})};
  }
  return {ok:false};
});

if(TEST) global.__toadTest={dragStart,dragEnd,dragTick,setCursor:(x,y)=>{ fakeCursor={x,y}; },
  state:()=>({virt,peek,ignoreNow,dragging:!!drag,pos:toadWin.getPosition(),size:toadWin.getSize(),geo:geo(),panelOpen,panelMode,ops:OPS,view:VIEW,clients:clients.size}),
  place,showToad,keepToadOnTop,openPanel,closePanel,setToad,setSize,startRitual,remindCheck,setRemind,blockCheck,showBlock,openApp,serverUp,touchAgo:ms=>{ lastTouch=Date.now()-ms; },stage:()=>stageWin,toad:()=>toadWin,newNote,notes:()=>[...noteWins.keys()],noteWin:id=>noteWins.get(id),settings:()=>S};

/* ════════════════════ start up, shut down ════════════════════ */
const wakeToad=()=>{ if(toadWin&&!toadWin.isDestroyed()){ showToad(); openPanel('chat'); } };
app.on('second-instance',wakeToad);
app.whenReady().then(async()=>{
  if(process.platform==='darwin'&&app.dock) app.dock.hide();     // a desktop pet, not a Dock app: it lives in the menu bar
  loadSettings();
  if(process.argv.includes('--start-at-login')) S.startAtLogin=true;
  const dir=await resolveAppDir(); if(!dir){ app.quit(); return; }
  PORT=await startServer();
  readInbox(); running=true; writeInbox();
  loadExt();
  readDb(); watchData();
  createToad();
  restoreNotes();
  require('./hotkeys')('catching-days-desktop-toad',wakeToad);   // Ctrl+\ for the toad, Ctrl+] for Music Buddies
  tray=new Tray(trayIcon()); tray.setToolTip('Catching Days toad'); rebuildTray();
  tray.on('click',()=>{ showToad(); openPanel('chat'); });
  if(S.startAtLogin) setLogin(true);
  if(process.argv.includes('--make-shortcut')) makeShortcut();
  screen.on('display-metrics-changed',()=>place(virt.x,virt.y,false));
  screen.on('display-removed',()=>restorePlace());
});
app.on('before-quit',()=>{ running=false; try{ writeInbox(); }catch(e){} saveSettings(true); });
/* with the native toad, closing the last page (the talk box, a bake) isn't the toad going */
app.on('window-all-closed',()=>{ if(!changingRenderer&&(!toadWin||toadWin.isDestroyed())) app.quit(); });
