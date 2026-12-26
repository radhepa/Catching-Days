/* native-bake.js · turns one toad's art into what the native toad (native/) draws
   Runs once per toad in a hidden, off-screen window (native-pet.js), and the result is
   cached, so no page stays open for the toad. Nothing here parses CSS: the art is drawn
   with its own stylesheets, and each moving part's computed transform and opacity are
   read off the browser over time. So the native toad moves exactly as the app's does,
   whatever the art files say (expressions, CSS variables, delays, one-shot intros).

   Out, per face (neutral plus the toad's expressions):
     svg     the drawing, with each moving part's transform/opacity as {T<id>}/{O<id>}
     idle    a track for every moving part, from when the toad is drawn
     hop     tracks that differ while it hops (td-hop), from the moment it hops
     talking the same while it talks (td-talking)
   A track is samples at RATE a second: [d, d+p) repeats for a loop (d = when it starts),
   and the last sample holds for a one-shot. m = 6 numbers a sample (a b c d e f), o = 1. */
'use strict';
const RATE=30, SIZE=100;
const q=new URLSearchParams(location.search);
const BASE=q.get('base'), NAME=q.get('name'), FACES=(q.get('faces')||'').split(',').filter(Boolean);
const KEEPERS=['hasu','ame','sumi','tabi','hotaru'];
/* the tray icon is this toad's face, drawn small (pet.js trayFace) */
const FACE={hasu:'-38 -88 76 76',ame:'-52 -96 104 104',tabi:'-48 -102 96 96',hotaru:'-36 -72 92 92',sumi:'-44 -86 88 88',
  neri:'-44 -92 88 88',oto:'-46 -90 92 92',kuri:'-44 -90 88 88',mame:'-38 -76 76 76'};
const GRAPHIC=new Set(['g','path','circle','ellipse','rect','line','polyline','polygon','use','image','text']);

const load=src=>new Promise(res=>{ const s=document.createElement('script'); s.src=BASE+src; s.onload=()=>res(true); s.onerror=()=>res(false); document.head.appendChild(s); });
const frame=()=>new Promise(r=>setTimeout(r,30));   // a hidden page gets no animation frames
const r4=x=>Math.round(x*1e4)/1e4;

function draw(){
  const h=document.getElementById('h');
  let s='';
  try{
    if(KEEPERS.includes(NAME)&&window.ToadArt.TOADS[NAME]) s=window.ToadArt.svg(NAME,{size:SIZE,perch:NAME==='hasu'?'pad':'own',water:false});
    else if(window.ToadCompanions&&window.ToadCompanions.has(NAME)) s=window.ToadCompanions.svg(NAME,{size:SIZE});
  }catch(e){}
  if(!s) s=window.ToadArt.svg('hasu',{size:SIZE,perch:'pad',water:false});
  h.innerHTML=s;
  const svg=h.querySelector('svg');
  svg.classList.add('td-mv');
  return svg;
}
function matrix(t){
  if(!t||t==='none') return [1,0,0,1,0,0];
  const n=t.slice(t.indexOf('(')+1,-1).split(',').map(Number);
  return t.startsWith('matrix3d')?[n[0],n[1],n[4],n[5],n[12],n[13]]:n;
}
const animsOf=el=>el.getAnimations().filter(a=>a.effect&&a.effect.target===el);
/* every element with an animation, and the names it runs */
function running(svg){
  const m=new Map();
  for(const a of svg.getAnimations({subtree:true})){
    const el=a.effect&&a.effect.target; if(!el) continue;
    if(!m.has(el)) m.set(el,[]);
    const t=a.effect.getTiming();   // the same name at another speed (talking's throat) is another animation
    m.get(el).push([a.animationName,t.duration,t.delay,t.iterations,t.direction].join('|'));
  }
  return m;
}
/* one element's track: its anims set to each moment in turn, its computed style read back */
function track(el,{from=0}={}){
  const anims=animsOf(el);
  anims.forEach(a=>a.pause());
  const tm=anims.map(a=>a.effect.getComputedTiming());
  /* one infinite animation makes it a loop; any one-shots on the same part (an intro) play out before it repeats */
  const inf=tm.filter(t=>t.iterations===Infinity), once=tm.filter(t=>t.iterations!==Infinity);
  const loop=inf.length>0;
  let d=0, p=1/RATE, end=0;
  if(loop){
    d=Math.max(0,...inf.map(t=>t.delay),...once.map(t=>t.endTime))/1000;
    const ds=[...new Set(inf.map(t=>Math.round(t.duration)))];
    p=ds.reduce((x,y)=>{ let a=x,b=y; while(b){ [a,b]=[b,a%b]; } return x*y/a; })/1000;   // all of them line up again
    if(p>60) p=Math.max(...ds)/1000;                                                       // shortcut: very long cycles rare in the art, approximated by the longest
  } else if(tm.length) end=Math.max(...tm.map(t=>t.endTime))/1000;
  const n=Math.min(loop?Math.ceil((d+p)*RATE):Math.ceil(end*RATE)+2,90*RATE);
  const m=[], o=[];
  for(let i=0;i<n;i++){
    const t=from+i/RATE;
    anims.forEach(a=>{ a.currentTime=t*1000; });
    const cs=getComputedStyle(el);
    m.push(...matrix(cs.transform).map(r4)); o.push(r4(+cs.opacity));
  }
  const same=(arr,k)=>{ for(let i=k;i<arr.length;i++) if(arr[i]!==arr[i%k]) return false; return true; };
  return {loop, d:r4(d), p:r4(p), m:same(m,6)?m.slice(0,6):m, o:same(o,1)?o.slice(0,1):o};
}
function differs(a,b){ return !b||a.length!==b.length||a.some((x,i)=>x!==b[i]); }

async function bakeFace(face){
  const svg=draw();
  if(face!=='neutral'&&window.ToadExpressions) window.ToadExpressions.apply(svg,NAME,face);
  await frame();
  const idle=running(svg);
  const looks=[...svg.querySelectorAll('.td-look')];
  /* which parts change while it hops or talks */
  const states={};
  for(const st of ['hop','talking']){
    svg.classList.add('td-'+st); getComputedStyle(svg).color; await frame();
    const now=running(svg), changed=[];
    now.forEach((names,el)=>{ if(differs(names,idle.get(el))) changed.push(el); });
    states[st]=changed;
    svg.classList.remove('td-'+st); getComputedStyle(svg).color; await frame();
  }
  const moving=new Set([...idle.keys(),...looks,...states.hop,...states.talking]);
  const ids=new Map(); [...moving].forEach((el,i)=>ids.set(el,i));
  const out={svg:'',looks:looks.map(el=>ids.get(el)),idle:{},hop:{},talking:{}};
  /* a look the face hasn't fixed lifts on hover (toad-art.js :hover rule): native does that one itself */
  out.lookHover=looks.every(el=>!el.style.getPropertyValue('transform'));
  svg.getAnimations({subtree:true}).forEach(a=>a.pause());
  ids.forEach((id,el)=>{ out.idle[id]=track(el); });
  /* how far each moving part reaches from its own origin: the native toad skips a frame where nothing moved a third of a pixel */
  out.ext={};
  ids.forEach((id,el)=>{ try{ const b=el.getBBox(); out.ext[id]=r4(Math.max(1,Math.abs(b.x),Math.abs(b.x+b.width),Math.abs(b.y),Math.abs(b.y+b.height))); }catch(e){} });
  for(const st of ['hop','talking']){
    svg.classList.add('td-'+st); getComputedStyle(svg).color;
    for(const el of states[st]) out[st][ids.get(el)]=track(el);
    svg.classList.remove('td-'+st); getComputedStyle(svg).color;
  }
  /* the drawing: everything still gets its computed look written in, the moving parts a placeholder */
  svg.getAnimations({subtree:true}).forEach(a=>{ a.pause(); a.currentTime=0; });
  const fixed=[];
  for(const el of svg.querySelectorAll('*')){
    if(!GRAPHIC.has(el.tagName)) continue;
    const cs=getComputedStyle(el);
    fixed.push([el,{display:cs.display==='none'?'none':null,visibility:cs.visibility!=='visible'?cs.visibility:null,
      transform:ids.has(el)||cs.transform==='none'?null:'matrix('+matrix(cs.transform).map(r4).join(' ')+')',
      opacity:ids.has(el)||+cs.opacity===1?null:String(r4(+cs.opacity)),
      'data-nid':ids.has(el)?String(ids.get(el)):null,
      style:null}]);   // inline styles (a face's transforms, CSS variables) are in the computed values above
  }
  for(const [el,a] of fixed) for(const k in a){ if(a[k]===null) el.removeAttribute(k); else el.setAttribute(k,a[k]); }
  svg.removeAttribute('class');
  out.svg=new XMLSerializer().serializeToString(svg).replace(/data-nid="(\d+)"/g,'transform="{T$1}" opacity="{O$1}"');
  return out;
}

/* eyes, as shares of the art's height (pet.js measureEyes): how far a toad hides behind an edge */
function eyes(){
  const svg=draw(), looks=[...svg.querySelectorAll('.td-look')];
  const r0=svg.getBoundingClientRect(); let top=Infinity, bot=-Infinity;
  looks.forEach(el=>{ const r=el.getBoundingClientRect(); if(r.height>0){ top=Math.min(top,r.top); bot=Math.max(bot,r.bottom); } });
  return isFinite(top)&&r0.height?{top:(top-r0.top)/r0.height,bot:(bot-r0.top)/r0.height}:{top:.36,bot:.48};
}
function trayFace(){
  return new Promise(res=>{
    const c=draw().cloneNode(true);
    c.setAttribute('xmlns','http://www.w3.org/2000/svg'); c.setAttribute('width','64'); c.setAttribute('height','64');
    if(FACE[NAME]) c.setAttribute('viewBox',FACE[NAME]);
    const img=new Image();
    img.onload=()=>{ try{
      const cv=document.createElement('canvas'); cv.width=cv.height=64; const x=cv.getContext('2d');
      x.beginPath(); x.arc(32,32,31,0,Math.PI*2); x.fillStyle='#1a5c60'; x.fill(); x.save(); x.clip();
      x.drawImage(img,0,0,64,64); x.restore(); res(cv.toDataURL('image/png'));
    }catch(e){ res(null); } };
    img.onerror=()=>res(null);
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(c));
  });
}

window.bake=(async()=>{
  for(const f of ['toad-art.js','toads-design/toad-art-cast.js','toad-companions.js','toad-expressions.js']) await load(f);
  try{ window.ToadArt.injectCSS(); }catch(e){}
  try{ window.ToadArt.injectCastCSS&&window.ToadArt.injectCastCSS(); }catch(e){}
  try{ window.ToadCompanions&&window.ToadCompanions.injectCSS(); }catch(e){}
  try{ window.ToadExpressions&&window.ToadExpressions.injectCSS&&window.ToadExpressions.injectCSS(); }catch(e){}
  const out={name:NAME,size:SIZE,rate:RATE,eye:eyes(),tray:await trayFace(),faces:{}};
  for(const f of ['neutral',...FACES]) out.faces[f]=await bakeFace(f);
  return JSON.stringify(out);
})();
