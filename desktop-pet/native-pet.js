/* native-pet.js · the toad drawn by native/toad-native.exe instead of a browser window
   A browser page that only draws a toad costs ~45 MB, all day. The native toad draws the same
   art (native-bake.js reads it off the app's own drawing once, and it's cached) in a few MB.
   This stands in for the toad's BrowserWindow, so main.js runs the same either way: it moves
   it, shows and hides it, and send()s it the same messages; what the native toad says back
   (a tap, a drag, a right-click) arrives as the same ipcMain messages pet.js sends.
   No exe (the public install has none unless it was built), or it dies: main.js falls back
   to pet.html. */
'use strict';
const {app,BrowserWindow,ipcMain,screen,nativeImage}=require('electron');
const path=require('path'), fs=require('fs'), crypto=require('crypto'), readline=require('readline');
const {spawn}=require('child_process');
const {EventEmitter}=require('events');
const {pathToFileURL}=require('url');

const EXES=[path.join(__dirname,'native','toad-native.exe'),path.join(__dirname,'native','target','release','toad-native.exe')];
// A legacy 2D-only binary cannot handle model messages.
const modelPath=name=>path.join(__dirname,'native','models',name+'.mesh');
const CURRENT=[path.join(__dirname,'native','toad-3d.exe'),EXES[1]];
const exe=(model=false)=>process.platform==='win32'?
  (model?CURRENT:[...CURRENT,EXES[0]]).find(f=>fs.existsSync(f)):null;

/* the same as pet.js: which face each toad makes for what, and for how long */
const FACES={
  done:{hasu:'fond',ame:'content',sumi:'pleased',tabi:'proud',hotaru:'delighted'},
  allDone:{hasu:'chuckle',ame:'glad',sumi:'proud',tabi:'excited',hotaru:'glowing'},
  bell:{hasu:'considering',ame:'nodding',sumi:'thoughtful',tabi:'encouraging',hotaru:'earnest'},
  breakOver:{hasu:'amused',ame:'certain',sumi:'thoughtful',tabi:'encouraging',hotaru:'earnest'},
  focusStart:{hasu:'tender',ame:'nodding',sumi:'pleased',tabi:'encouraging',hotaru:'peaceful'},
  sessionEnd:{hasu:'fond',ame:'glad',sumi:'proud',tabi:'proud',hotaru:'glowing'},
  peek:{hasu:'curious',ame:'watchful',sumi:'thoughtful',tabi:'encouraging',hotaru:'drowsy'},
  undone:{hasu:'considering',ame:'certain',sumi:'thoughtful',tabi:'reassuring',hotaru:'peaceful'}
};
const companionFace={done:'content',allDone:'delighted',bell:'curious',breakOver:'curious',focusStart:'nodding',sessionEnd:'delighted',peek:'curious',undone:'thoughtful'};
const FACE_MS={done:3200,allDone:4200,undone:2200,focusStart:3200,sessionEnd:4000,bell:5000,breakOver:5000,peek:2600,remind:3600};
const ART=['toad-art.js','toads-design/toad-art-cast.js','toad-companions.js','toad-expressions.js'];

/* ── the bake: once per toad and art version, in a hidden off-screen page that's closed after ── */
async function bake(appDir,name){
  const faces=[...new Set(Object.values(FACES).map(m=>m[name]).filter(Boolean))];
  const stamp=[...ART.map(f=>path.join(appDir,f)),path.join(__dirname,'native-bake.js'),path.join(__dirname,'native-bake.html')]
    .map(f=>{ try{ const s=fs.statSync(f); return f+':'+s.size+':'+s.mtimeMs; }catch(e){ return f+':-'; } });
  const key=crypto.createHash('sha1').update(JSON.stringify([name,faces,stamp])).digest('hex').slice(0,12);
  const dir=path.join(app.getPath('userData'),'native-art'), file=path.join(dir,name+'-'+key+'.json');
  if(fs.existsSync(file)) return file;
  let last=null;
  for(let i=0;i<2;i++){
    const w=new BrowserWindow({show:false,width:100,height:100,
      webPreferences:{offscreen:true,contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
    try{
      await w.loadFile(path.join(__dirname,'native-bake.html'),{query:{base:pathToFileURL(appDir+path.sep).href,name,faces:faces.join(',')}});
      const json=await w.webContents.executeJavaScript('window.bake');
      fs.mkdirSync(dir,{recursive:true});
      for(const f of fs.readdirSync(dir)) if(f.startsWith(name+'-')) try{ fs.unlinkSync(path.join(dir,f)); }catch(e){}
      fs.writeFileSync(file+'.tmp',json); fs.renameSync(file+'.tmp',file);
      return file;
    }catch(e){ last=e; }
    /* closed and waited for: a page loaded straight after another is destroyed can fail to load */
    finally{ if(!w.isDestroyed()) await new Promise(r=>{ w.once('closed',r); w.close(); }); }
  }
  throw last||new Error('bake failed');
}

class NativePet extends EventEmitter{
  constructor({appDir,name,geo,model=false}){
    super();
    this.native=true; this.model=model; this.loadId=0; this.dead=false; this.shown=false; this.ready=false;
    this.b={x:0,y:0,width:0,height:0}; this.appDir=appDir; this.name=name;
    this.peek={edge:null,p:0}; this.sess=undefined; this.calls=new Map(); this.seq=0;
    const self=this;
    this.webContents={send:(ch,d)=>self._send(ch,d),on(){},once(){},reload(){},isDestroyed:()=>self.dead};
    this.p=spawn(exe(model),[],{stdio:['pipe','pipe','ignore'],windowsHide:true});
    this.p.stdin.on('error',()=>{});
    readline.createInterface({input:this.p.stdout}).on('line',l=>{ let m; try{ m=JSON.parse(l); }catch(e){ return; } this._msg(m); });
    this.p.on('error',()=>this._fail());
    this.p.on('exit',()=>this._fail());
    this.onQuit=()=>this.destroy();
    app.once('will-quit',this.onQuit);
    /* a screen's scale changed under the same DIP bounds: the native window's pixel size changes */
    this.onMetrics=()=>{ if(!this.dead) this.setBounds({}); };
    screen.on('display-metrics-changed',this.onMetrics);
    this._out({t:'geo',...geo});
    queueMicrotask(()=>{ if(!this.dead)this._load(name); });
  }
  /* the art for a toad: baked if need be, then handed over; the tray gets its face */
  async _load(name){
    const id=++this.loadId;
    try{
      if(this.model){
        this.name=name;
        this._out({t:'model',path:modelPath(name)});
        try{
        const data=fs.readFileSync(modelPath(name).replace(/\.mesh$/,'.bgra'));
        const icon=nativeImage.createFromBitmap(data,{width:48,height:48}).toDataURL();
        this._ipc('tray-icon',icon);
        }catch(e){ console.warn('Could not load 3D tray portrait',e.message); }
        return;
      }
      const file=await bake(this.appDir,name);
      if(this.dead||this.loadId!==id) return;
      this.name=name;
      try{ const tray=JSON.parse(fs.readFileSync(file,'utf8')).tray; if(tray) this._ipc('tray-icon',tray); }catch(e){}
      this._out({t:'art',path:file});
    }catch(e){ if(this.dead||this.loadId!==id)return; console.error('native toad: no art',e&&e.message); this._fail(); }
  }
  _detach(){
    this.dead=true;
    app.removeListener('will-quit',this.onQuit);
    screen.removeListener('display-metrics-changed',this.onMetrics);
  }
  _fail(){ if(this.dead) return; this._detach(); try{ this.p.kill(); }catch(e){} this.emit('crashed'); }
  _out(o){ if(this.dead) return; try{ this.p.stdin.write(JSON.stringify(o)+'\n'); }catch(e){} }
  _ipc(ch,...a){ ipcMain.emit(ch,{sender:this.webContents},...a); }
  _dip(m){ return screen.screenToDipPoint({x:m.x,y:m.y}); }
  _msg(m){
    if(m.t==='ready'){ if(!this.ready){ this.ready=true; this.emit('ready-to-show'); this._ipc('pet-ready'); } }
    else if(m.t==='drag-start') this._ipc('drag-start',this._dip(m));
    else if(m.t==='drag-end') this._ipc('drag-end');
    else if(m.t==='click'){
      if(m.pill) this._ipc('panel-open','focus');
      else{ this._ipc('toad-click'); if(this.peek.edge&&this.peek.p>.5) this._face('peek',2400); }
    }
    else if(m.t==='menu') this._ipc('toad-menu',this._dip(m));
    else if(m.t==='error') console.error('native toad:',m.error);
    if(m.id!=null&&this.calls.has(m.id)){ this.calls.get(m.id)(m); this.calls.delete(m.id); }
  }
  _face(kind,ms){ const f=FACES[kind]?.[this.name]||(this.model&&companionFace[kind]); if(f) this._out({t:'face',name:f,ms}); }
  /* what main.js send()s the toad's page, turned into what the native toad needs */
  _send(ch,d){
    if(ch==='view'){
      const motion=d?.settings?.pondMotion!==false;
      if(this.model&&motion!==this.motion){this.motion=motion;this._out({t:'motion',on:motion})}
      const s=d&&d.session, o=s?{phase:s.phase,phaseStart:s.phaseStart,target:s.target,pausedMs:s.pausedMs||0,paused:!!s.paused,pausedAt:s.pausedAt||0}:null;
      const k=JSON.stringify(o); if(k!==this.sess){ this.sess=k; this._out({t:'session',s:o}); }
    }
    else if(ch==='peek'){ this.peek={edge:d.edge,p:d.p}; this._out({t:'peek',edge:d.edge,p:d.p,animate:!!d.animate}); }
    else if(ch==='drag') this._out({t:'drag',on:!!d.on,dx:d.dx||0});
    else if(ch==='react'){
      const fk=d.kind==='remind'?'peek':d.kind, f=FACES[fk]?.[this.name]||(this.model&&companionFace[fk]);
      this._out({t:'react',kind:d.kind,sound:!!d.sound,ms:d.ms,face:f||null,faceMs:FACE_MS[d.kind]||3200});
    }
    else if(ch==='toad') this._load(d.name);
    else if(ch==='geo') this._out({t:'geo',S:d.S,W:d.W,H:d.H,PILL:d.PILL});
    else if(ch==='away'&&this.away!==!!d){this.away=!!d;this._out({t:'away',on:!!d});}
    else if(ch==='hit-reset') this._out({t:'reset'});
    /* 'probe' and 'panel' are for the page's own hit testing and pace: the native toad needs neither */
  }

  /* ── the bits of BrowserWindow main.js uses ── */
  getBounds(){ return {...this.b}; }
  setBounds(r){
    this.b={...this.b,...r};
    if(!this.b.width) return;
    const p=screen.dipToScreenRect(null,this.b);
    this._out({t:'bounds',x:p.x,y:p.y,w:p.width,h:p.height,scale:p.width/this.b.width});
  }
  getPosition(){ return [this.b.x,this.b.y]; }
  getSize(){ return [this.b.width,this.b.height]; }
  setSize(w,h){ this.setBounds({width:w,height:h}); }
  setResizable(){}
  setIgnoreMouseEvents(){}   // see-through pixels let clicks through by themselves
  isDestroyed(){ return this.dead; }
  isVisible(){ return this.shown&&!this.dead; }
  show(){ this.showInactive(); }
  showInactive(){ this.shown=true; this._out({t:'show'}); this.emit('show'); }
  hide(){ if(!this.shown) return; this.shown=false; this._out({t:'hide'}); this.emit('hide'); }
  setAlwaysOnTop(){}
  isAlwaysOnTop(){ return true; }
  moveTop(){ this._out({t:'top'}); }
  close(){ this.destroy(); }
  destroy(){ if(this.dead) return; this._out({t:'quit'}); this._detach(); try{ this.p.stdin.end(); }catch(e){} this.emit('closed'); }
  /* tests: what the native toad says it's doing, and a frame of it to a file */
  call(o){ return new Promise(r=>{ const id=++this.seq; this.calls.set(id,r); this._out({...o,id}); setTimeout(()=>{ if(this.calls.delete(id)) r(null); },3000); }); }
  state(){ return this.call({t:'state'}); }
  png(file){ return this.call({t:'png',path:file}); }
}

module.exports={available:(model,name)=>!!exe(model)&&(!model||fs.existsSync(modelPath(name))),create:o=>new NativePet(o),bake,FACES};
