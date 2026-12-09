/* ═══════════════ share your pond ═══════════════
   A picture of your pond to keep or send: the species you've found swimming
   among lily pads that carry your last few Daily moods, with your pond's
   name, level and a few numbers along the bottom.

   The water and everything in it is one still SVG, built from the same
   drawings as the live ponds (pond.js) with motion off, in the season the
   live ponds show (pond-seasons.js: the ice and the chickadee in winter,
   blossoms and ducklings in spring, and so on). The browser turns
   it into a bitmap on a canvas, and the words go on with the canvas's own
   text drawing, so they use the app's fonts (an SVG drawn as an image
   can't load web fonts). The result is a PNG you can save, share or copy.

   scene() and pickFish() are pure: no DOM, no database, same picture for
   the same input. The app gathers the numbers (sharePond in
   catching-days.html) and calls PondShare.open(data). */
(function(){
'use strict';

const W=1200, H=800;                 // the scene, in CSS pixels
const SCALE=1.5;                     // drawn at 1800×1200
const RANK={Common:0,Uncommon:1,Rare:2,Legendary:3};
const MAX_FISH=14;

/* Which species make it into the picture: rarest first, then the ones
   you've released most, then catalog order, so the picture shows off what
   took the most finding. Your latest find always gets a place. */
function pickFish(P,d,max){
  max=max||MAX_FISH;
  const count=d.count||{};
  const ks=[...new Set(d.found||[])].filter(k=>P.SP[k]);
  ks.sort((a,b)=>RANK[P.SP[b].rar]-RANK[P.SP[a].rar]||(count[b]||0)-(count[a]||0)||P.SP[a].no-P.SP[b].no);
  const pick=ks.slice(0,max);
  if(d.latest&&P.SP[d.latest]&&!pick.includes(d.latest)){
    if(pick.length<max) pick.push(d.latest); else pick[pick.length-1]=d.latest;
  }
  return pick;
}

/* A drawing from pond.js, made still and shadowless: an SVG drawn as an
   image may ignore CSS filters, so shadows and blur are SVG filters on the
   group around it instead. */
const still=svg=>svg.replace(/style="([^"]*)"/g,(_,s)=>'style="'+s.replace(/(?:^|;)\s*(?:filter|animation)\s*:[^;]*/g,'').replace(/^;+/,'')+'"');

/* a lily pad with its notch, like pond.js's pad(); a mood's plant on top */
let padN=0;
function padSvg(P,x,y,r,rot,col,mood,SS){
  const a=26*Math.PI/180, nx=+(r*Math.sin(a)).toFixed(2), ny=+(-r*Math.cos(a)).toFixed(2), d=`M0 0 L${nx} ${ny} A${r} ${r} 0 1 1 0 ${-r} Z`;
  let s=`<g transform="translate(${x} ${y})" filter="url(#psh-pad)"><g transform="rotate(${rot})">`+
    `<path d="${d}" fill="${SS?SS.padCol(col):col}"/>`+
    `<circle r="${+(r*.78).toFixed(1)}" fill="none" stroke="#ffffff" stroke-opacity=".13"/>${SS?SS.padTop(r,d,'psh-clip'+(++padN)):''}</g></g>`;
  if(mood){
    const size=+r.toFixed(1);
    s+=`<g transform="translate(${+(x-r/2).toFixed(1)} ${+(y-r*.55).toFixed(1)})" filter="url(#psh-bloom)">${still(P.plant(mood,size,true))}</g>`;
  }
  return s;
}

/* one creature, centred on (x,y), turned to its heading, with its shadow */
function placed(svg,x,y,deg,w,h,extra){
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)}) translate(${(-w/2).toFixed(1)} ${(-h/2).toFixed(1)})"${extra||''}>${svg}</g>`;
}

/* The whole picture except the words. d: {found, count, latest, moods,
   seed}. Returns {svg, fish} — fish is the species drawn, in order. */
function scene(P,d){
  const motion=P.PF.motion;
  P.PF.motion=false;                     // every drawing still: no wag, no sway
  try{
    const rnd=P.hs('share·'+(d.seed||''));
    const kinds=pickFish(P,d);
    const k=[];
    /* this season's water and visitors (null: the classic pond) */
    if(P.reseed) P.reseed(Math.floor(rnd()*233280));
    const SS=P.PF.season&&P.seasonStill?P.seasonStill(W,H,{perch:[W-196,176]}):null;   // the chickadee sits on the small pad up top
    const water=SS&&SS.water||['#2a7d78','#1a5c60','#0f3b41'];
    /* the deep: a big blurred koi under everything */
    const deep=P.creature('koi','#0a2a2f','#0a2a2f',3.4,0,'flat');
    k.push(placed(still(deep),W*.42,H*.5,-12,64*3.4,32*3.4,' opacity=".4" filter="url(#psh-deep)"'));
    /* light on the water */
    k.push(`<rect width="${W}" height="${H}" filter="url(#psh-caus)" opacity=".16" style="mix-blend-mode:screen"/>`);
    /* ripples */
    [[W*.2,H*.3,120],[W*.78,H*.24,90],[W*.6,H*.7,150],[W*.12,H*.78,80]].forEach(([x,y,r])=>{
      k.push(`<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r}" fill="none" stroke="#cfe9e3" stroke-width="1.5" stroke-opacity=".22"/>`+
        `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r+6}" fill="none" stroke="#cfe9e3" stroke-width="6" stroke-opacity=".04"/>`);
    });
    /* the fish: spread over the open water, not on top of each other */
    const n=kinds.length, K=n<=3?2.3:n<=6?2:n<=10?1.75:1.55;
    const spots=SS&&SS.visitor&&SS.visitor.r?[{x:SS.visitor.x,y:SS.visitor.y,r:SS.visitor.r}]:[];
    const fish=kinds.map(key=>{
      const sp=P.SP[key], s=+(sp.s*K).toFixed(2);
      const svg=still(P.fish(key,s,0,{filter:'none'}));
      const m=/\swidth="([\d.]+)"\s+height="([\d.]+)"/.exec(svg), w=m?+m[1]:64*s, h=m?+m[2]:32*s;
      const r=Math.max(w,h)/2;
      let best=null;
      for(let t=0;t<80;t++){
        const x=150+rnd()*(W-300), y=120+rnd()*(H-330);
        const gap=Math.min(...spots.map(o=>Math.hypot(o.x-x,o.y-y)-(o.r+r)*.78),9e9);
        if(!best||gap>best.gap) best={x,y,gap};
        if(gap>0) break;
      }
      const deg=(rnd()-.5)*56+(rnd()<.5?180:0);
      spots.push({x:best.x,y:best.y,r});
      return placed(svg,best.x,best.y,deg,w,h,' filter="url(#psh-shadow)"');
    });
    k.push(...fish);
    if(SS) k.push(still(SS.under));       // the frozen rim, leaves resting on the water
    /* lily pads at the edges, carrying the last few Daily moods */
    const moods=d.moods||[];
    k.push(padSvg(P,W-92,86,66,30,'#5f9470',moods[0]||null,SS));
    k.push(padSvg(P,W-196,176,30,200,'#6f9e7a',null,SS));
    k.push(padSvg(P,74,128,48,120,'#5a8d69',moods[1]||null,SS));
    k.push(padSvg(P,150,232,24,280,'#6f9e7a',null,SS));
    k.push(padSvg(P,W-58,H-318,46,250,'#5a8d69',moods[2]||null,SS));
    /* what drifts on the water (the season's, else petals), the visitor, glints */
    if(SS&&SS.drift) k.push(`<g filter="url(#psh-pad)">${still(SS.drift)}</g>`);
    if(SS&&SS.visitor) k.push(still(SS.visitor.svg));
    for(let i=0;i<(SS&&SS.drift?0:5);i++){
      const x=60+rnd()*(W-120), y=60+rnd()*(H-260);
      k.push(`<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="5" ry="3.2" transform="rotate(${(rnd()*180).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})" fill="${i%2?'#f7c1d4':'#fde3d0'}" filter="url(#psh-pad)"/>`);
    }
    for(let i=0;i<22;i++){
      const x=rnd()*W, y=rnd()*(H-120), gw=10+rnd()*16;
      k.push(`<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${gw.toFixed(0)}" height="2" rx="1" fill="#ffffff" opacity="${(.25+rnd()*.5).toFixed(2)}"/>`);
    }
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <radialGradient id="psh-water" cx="60%" cy="45%" r="80%"><stop offset="0" stop-color="${water[0]}"/><stop offset=".42" stop-color="${water[1]}"/><stop offset="1" stop-color="${water[2]}"/></radialGradient>${SS?SS.defs:''}
  <radialGradient id="psh-edge" cx="50%" cy="50%" r="72%"><stop offset=".6" stop-color="#07252a" stop-opacity="0"/><stop offset="1" stop-color="#07252a" stop-opacity=".75"/></radialGradient>
  <linearGradient id="psh-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07252a" stop-opacity="0"/><stop offset=".55" stop-color="#07252a" stop-opacity=".55"/><stop offset="1" stop-color="#07252a" stop-opacity=".88"/></linearGradient>
  <filter id="psh-caus" x="0" y="0" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency="0.011 0.019" numOctaves="2" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 0.82  0 0 0 0 1  0 0 0 0 0.94  -3.4 0 0 0 1.25"/></filter>
  <filter id="psh-shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="6" stdDeviation="2.5" flood-color="rgb(5,25,28)" flood-opacity=".45"/></filter>
  <filter id="psh-pad" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="8" stdDeviation="3.5" flood-color="rgb(5,25,28)" flood-opacity=".35"/></filter>
  <filter id="psh-bloom" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="1" flood-color="rgb(5,25,28)" flood-opacity=".35"/></filter>
  <filter id="psh-deep" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#psh-water)"/>
${k.join('\n')}
<rect width="${W}" height="${H}" fill="url(#psh-edge)"/>
<rect y="${H-300}" width="${W}" height="300" fill="url(#psh-shade)"/>
<g transform="translate(40 34)">${still(P.mark(46))}</g>
</svg>`;
    return {svg,fish:kinds,season:SS?SS.season:null};
  }finally{ P.PF.motion=motion; }
}

/* ── the words, drawn on the canvas over the water ── */
const SERIF="'Young Serif',Georgia,serif", SANS="'Outfit',system-ui,sans-serif";
function words(g,d){
  g.textBaseline='alphabetic';
  g.fillStyle='#f4efe6'; g.font=`400 22px ${SERIF}`;
  g.fillText('Catching Days',98,64);
  /* title and level, bottom left */
  const title=d.name?`${d.name}’s pond`:'My pond';
  g.fillStyle='#fbf8f2'; g.font=`400 58px ${SERIF}`;
  g.shadowColor='rgba(5,25,28,.5)'; g.shadowBlur=12;
  g.fillText(fit(g,title,620),56,H-104);
  g.shadowBlur=0;
  g.fillStyle='#f7c7a6'; g.font=`500 21px ${SANS}`;
  g.fillText(`${d.lvName||'Puddle'} · Pond level ${d.lv||1}`,58,H-66);
  /* the numbers, bottom right */
  const stats=[[`${d.foundN||0}`,`of ${d.total||0} species found`],[`${d.tasks||0}`,'fish released']];
  if(d.path>1) stats.push([`${d.path}`,'day lotus path']);
  else if(d.focusH>=1) stats.push([`${Math.round(d.focusH)}`,`hour${Math.round(d.focusH)===1?'':'s'} of focus`]);
  let x=W-56;
  for(let i=stats.length-1;i>=0;i--){
    const [num,lab]=stats[i];
    g.font=`400 40px ${SERIF}`; const nw=g.measureText(num).width;
    g.font=`400 16px ${SANS}`; const lw=g.measureText(lab).width;
    const w=Math.max(nw,lw);
    g.textAlign='left';
    g.fillStyle='#fbf8f2'; g.font=`400 40px ${SERIF}`; g.fillText(num,x-w,H-100);
    g.fillStyle='#9fc2bb'; g.font=`400 16px ${SANS}`; g.fillText(lab,x-w,H-72);
    x-=w+44;
  }
  g.textAlign='right'; g.fillStyle='#9fc2bb'; g.font=`400 15px ${SANS}`;
  const S=typeof window!=='undefined'&&window.PondSeasons;
  g.fillText((d.dateLabel||'')+(d.season&&S?` · ${S.LABEL[d.season]}`:''),W-56,H-36);
  g.textAlign='left';
  if(!(d.found||[]).length){
    g.fillStyle='#cfe9e3'; g.font=`italic 400 22px ${SERIF}`; g.textAlign='center';
    g.fillText('The water is waiting for its first fish.',W/2,H*.42);
    g.textAlign='left';
  }
}
function fit(g,s,max){
  if(g.measureText(s).width<=max) return s;
  while(s.length>1&&g.measureText(s+'…').width>max) s=s.slice(0,-1);
  return s+'…';
}

/* ── to a PNG ── */
function loadImage(src){
  return new Promise((ok,no)=>{ const im=new Image(); im.onload=()=>ok(im); im.onerror=()=>no(new Error('The pond picture could not be drawn.')); im.src=src; });
}
async function fontsReady(){
  if(!document.fonts||!document.fonts.load) return;
  try{ await Promise.race([Promise.all([`400 58px 'Young Serif'`,`500 21px 'Outfit'`,`400 16px 'Outfit'`].map(f=>document.fonts.load(f))),new Promise(r=>setTimeout(r,1500))]); }catch(e){}
}
async function render(d){
  const P=window.Pond;
  if(P.whenArt) await P.whenArt();       // the real fish, not their placeholders
  const sc=scene(P,d);
  const url=URL.createObjectURL(new Blob([sc.svg],{type:'image/svg+xml'}));
  try{
    const [img]=await Promise.all([loadImage(url),fontsReady()]);
    const cv=document.createElement('canvas'); cv.width=W*SCALE; cv.height=H*SCALE;
    const g=cv.getContext('2d'); g.scale(SCALE,SCALE);
    g.drawImage(img,0,0,W,H);
    words(g,{...d,season:sc.season});
    const blob=await new Promise(r=>cv.toBlob(r,'image/png'));
    if(!blob) throw new Error('The pond picture could not be saved.');
    return {blob,fish:sc.fish};
  }finally{ URL.revokeObjectURL(url); }
}

/* ── the dialog: a preview, then save, share or copy ── */
let cur=null;
const $=id=>document.getElementById(id);
const fileName=d=>`my-pond-${d.date||'today'}.png`;
function altText(P,fish,d){
  const names=fish.slice(0,6).map(k=>P.SP[k].name);
  const more=fish.length>6?` and ${fish.length-6} more`:'';
  return names.length?`${d.name?d.name+'’s':'My'} pond: ${names.join(', ')}${more} swimming among lily pads.`:'An empty pond with lily pads, waiting for its first fish.';
}
async function draw(){
  const c=cur; if(!c) return;
  const img=$('psh-img'), wait=$('psh-wait'), btns=document.querySelectorAll('[data-psh]');
  btns.forEach(b=>b.disabled=true);
  if(wait){ wait.textContent='Drawing your pond…'; wait.hidden=false; }
  try{
    const r=await render(c.d);
    if(cur!==c) return;                  // closed or redrawn meanwhile
    if(c.url) URL.revokeObjectURL(c.url);
    c.blob=r.blob; c.url=URL.createObjectURL(r.blob);
    if(img){ img.src=c.url; img.alt=altText(window.Pond,r.fish,c.d); img.hidden=false; }
    if(wait) wait.hidden=true;
    const file=new File([r.blob],fileName(c.d),{type:'image/png'});
    const share=$('psh-share');
    if(share) share.hidden=!(navigator.canShare&&navigator.canShare({files:[file]}));
    const copy=$('psh-copy');
    if(copy) copy.hidden=!(navigator.clipboard&&navigator.clipboard.write&&window.ClipboardItem);
  }catch(e){
    if(wait){ wait.textContent=e.message||'The pond picture could not be drawn.'; wait.hidden=false; }
  }finally{ if(cur===c) btns.forEach(b=>b.disabled=false); }
}
function open(d){
  if(typeof window.modal!=='function'||!window.Pond) return;
  close();
  cur={d:{...d,seed:d.seed||d.date||''},n:0};
  window.modal(`<h2>Share your pond</h2>
    <p class="mdim">A picture of your pond as it is today, to keep or send.</p>
    <div class="psh-frame"><img id="psh-img" alt="" hidden><span id="psh-wait" class="psh-wait" role="status">Drawing your pond…</span></div>
    <div class="mrow">
      <button class="pbtn go" data-psh onclick="PondShare.save()">Save picture</button>
      <button class="pbtn" id="psh-share" data-psh hidden onclick="PondShare.share()">Share…</button>
      <button class="pbtn" id="psh-copy" data-psh hidden onclick="PondShare.copy()">Copy</button>
      <button class="pbtn" data-psh onclick="PondShare.shuffle()" title="Let the fish swim somewhere else">Rearrange</button>
      <button class="pbtn" style="margin-left:auto" onclick="PondShare.close();closeModal()">Close</button>
    </div>`,true);
  document.onkeydown=e=>{ if(e.key==='Escape'){ close(); window.closeModal(); } };
  draw();
}
function close(){ if(cur&&cur.url) URL.revokeObjectURL(cur.url); cur=null; }
function say(t){ if(typeof window.toast==='function') window.toast(t); }
function save(){
  if(!cur||!cur.blob) return;
  const a=document.createElement('a'); a.href=cur.url; a.download=fileName(cur.d);
  document.body.appendChild(a); a.click(); a.remove();
  say('Pond picture saved.');
}
async function share(){
  if(!cur||!cur.blob) return;
  const file=new File([cur.blob],fileName(cur.d),{type:'image/png'});
  try{ await navigator.share({files:[file],title:cur.d.name?`${cur.d.name}’s pond`:'My pond'}); }
  catch(e){ if(e&&e.name!=='AbortError') say('Sharing didn’t work here. Try Save picture.'); }
}
async function copy(){
  if(!cur||!cur.blob) return;
  try{ await navigator.clipboard.write([new ClipboardItem({'image/png':cur.blob})]); say('Pond picture copied.'); }
  catch(e){ say('Copying didn’t work here. Try Save picture.'); }
}
function shuffle(){ if(!cur) return; cur.n++; cur.d.seed=(cur.d.date||'')+'·'+cur.n; draw(); }

const api={W,H,SCALE,pickFish,scene,still,render,open,close,save,share,copy,shuffle};
if(typeof window!=='undefined') window.PondShare=api;
if(typeof module!=='undefined'&&module.exports) module.exports=api;
})();
