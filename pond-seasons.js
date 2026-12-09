/* pond-seasons.js · Catching Days
   The pond through the year. Which season it is (from today's date and
   your time zone's hemisphere, or the one picked in Settings) and the art
   that goes with it: a frozen rim, snow on the pads and falling snow, a
   chickadee on the ice in winter; cherry blossoms and a mallard with her
   ducklings in spring; a darting dragonfly in summer; floating maple
   leaves and a passing V of geese in autumn.

   The app sets Pond.PF.season (null = off, the classic look) before every
   paint, like PF.motion. Pond.petals and Pond.pad follow the season, so
   every scene changes at once; Pond.season(W,H,o) adds the rim and the
   visitors to the scenes that ask for it. Season off (or a page that never
   sets one, like bug-library.html) draws exactly what pond.js always drew.
   The water colours are CSS variables, set per season in pond-seasons.css.

   Loaded after pond.js and before the main script. The date logic has no
   DOM and runs under node for the tests. */
(function(root){
'use strict';

/* ── which season ──
   Meteorological seasons, whole months: winter is December to February
   north of the equator, June to August south of it. The hemisphere comes
   from the time zone, so nobody has to say where they live. */
const SEASONS=['spring','summer','autumn','winter'];
const SOUTH=/^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Tongatapu|Apia|Noumea|Efate|Norfolk)$|^America\/(Argentina\/|Buenos_Aires|Santiago|Punta_Arenas|Montevideo|Asuncion|Sao_Paulo|La_Paz|Lima)|^Africa\/(Johannesburg|Maputo|Harare|Windhoek|Gaborone|Maseru|Mbabane|Lusaka|Blantyre)$|^Indian\/(Mauritius|Reunion|Antananarivo)$|^Atlantic\/(Stanley|South_Georgia)$/;
const hemisphere=tz=>SOUTH.test(String(tz||''))?'south':'north';
function ymd(date){ const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(date||'')); return m?[+m[1],+m[2],+m[3]]:null; }
function seasonOf(date,tz){
  const p=ymd(date); if(!p) return 'summer';
  const m=hemisphere(tz)==='south'?(p[1]+5)%12+1:p[1];
  return m===12||m<=2?'winter':m<=5?'spring':m<=8?'summer':'autumn';
}
/* how far into the cold: the ice is a thin rim in early winter and
   thickest around mid-January (mid-July in the south), 0.35 to 1 */
function iceDepth(date,tz){
  const p=ymd(date); if(!p) return .5;
  const t=Date.UTC(p[0],p[1]-1,p[2]), south=hemisphere(tz)==='south';
  const days=Math.min(...[p[0]-1,p[0],p[0]+1].map(y=>Math.abs(t-Date.UTC(y,south?6:0,15))/864e5));
  return +Math.max(.35,Math.min(1,1-days/60)).toFixed(2);
}
/* the setting ('auto' or missing = follow the date, 'off', or a season)
   to what's drawn: {season:null|'spring'|…, depth} */
function resolve(setting,date,tz){
  if(setting==='off') return {season:null,depth:0};
  const real=seasonOf(date,tz), season=SEASONS.includes(setting)?setting:real;
  return {season,depth:season!=='winter'?0:real==='winter'?iceDepth(date,tz):.7};
}
const LABEL={spring:'Spring',summer:'Summer',autumn:'Autumn',winter:'Winter'};
/* what drifts across the water, for the Settings toggle */
const DRIFT={spring:['Drifting blossoms','cherry blossoms floating past'],summer:['Drifting petals','blossoms floating past'],
  autumn:['Drifting leaves','maple leaves floating past'],winter:['Falling snow','snow drifting down onto the water']};
/* each season's water, centre to edge; pond-seasons.css carries the same
   colours as --pw1..3 (a test keeps the two in step) and summer is unset */
const WATER={winter:['#4b7f89','#2d5966','#1a3a46'],spring:['#2f8b76','#1c6557','#103f3d'],autumn:['#4a8068','#2d5d4f','#1a3d37']};
const API={SEASONS,hemisphere,seasonOf,iceDepth,resolve,LABEL,DRIFT,WATER};
if(typeof module!=='undefined'&&module.exports) module.exports=API;
if(root) root.PondSeasons=API;

const P=root&&root.Pond; if(!P) return;
const PF=P.PF, h=P.h, rnd=P.rnd, orig={petals:P.petals,pad:P.pad};
PF.season=null; PF.ice=.5;
const f1=n=>+(+n).toFixed(1);
/* wall-clock phase, as pond.js swims: a redraw carries on where it was */
const phase=dur=>-((Date.now()/1000)%dur).toFixed(2);
const anim=(name,dur,more)=>PF.motion?`${name} ${dur}s ${more||'linear'} ${phase(dur)}s infinite`:'none';
let idN=0;

/* ── lily pads through the year ── */
const PAD={
  spring:{'#5f9470':'#62a272','#6f9e7a':'#7db686','#5a8d69':'#5c9b6a','#3f6f55':'#467d5c'},
  winter:{'#5f9470':'#587d6e','#6f9e7a':'#6b8a7f','#5a8d69':'#55786a','#3f6f55':'#3d5e51'},
  autumn:{'#5f9470':'#8d9750','#6f9e7a':'#a6a05a','#5a8d69':'#7d8848','#3f6f55':'#696a3b'}};
const NOTCH='conic-gradient(from 0deg,transparent 0 30deg,#000 30deg 360deg)';
function pad(x,y,r,rot,col,bloom){
  const s=PF.season; if(!s||s==='summer') return orig.pad(x,y,r,rot,col,bloom);
  col=(PAD[s]&&PAD[s][col])||col;
  const bob=(5+rnd()*3).toFixed(1), extra=[];
  if(s==='winter'){
    /* a heap of snow on the leaf, off-centre and lumpy, with a smaller
       clump beside it, the green showing round the edge and the notch clear */
    const heap=(cx,cy,w,ht,br)=>{ const l=f1(r+cx-w/2), t=f1(r+cy-ht/2), m=`conic-gradient(from 0deg at ${f1(r-l)}px ${f1(r-t)}px,transparent 0 30deg,#000 30deg 360deg)`;
      return h('div',{style:{position:'absolute',left:l,top:t,width:f1(w),height:f1(ht),borderRadius:br,
        background:'radial-gradient(ellipse at 38% 32%,#ffffff 0%,#f7fbfc 30%,#e2eef1 66%,#c4d9df 100%)',
        boxShadow:'inset -2px -3px 4px #9fbcc488, 0 1px 2px #0b303633',WebkitMask:m,mask:m}}); };
    const a=rnd()*6.28, d=r*.1, w=r*(1.2+rnd()*.25);
    extra.push(heap(Math.cos(a)*d,Math.sin(a)*d,w,w*(.82+rnd()*.14),'52% 48% 44% 56% / 58% 50% 50% 42%'));
    const b=a+2.2+rnd(), c=r*.56;
    extra.push(heap(Math.cos(b)*c,Math.sin(b)*c,r*.42,r*.34,'50% 46% 54% 48% / 56% 52% 48% 44%'));
  } else if(s==='autumn'){
    /* a leaf turning: a rusty edge creeping in */
    const a=Math.round(rnd()*360);
    extra.push(h('div',{style:{position:'absolute',inset:0,borderRadius:'50%',
      background:`radial-gradient(circle at ${f1(50+Math.cos(a/57.3)*42)}% ${f1(50+Math.sin(a/57.3)*42)}%,#b8692ecc 0%,#b8692e55 28%,transparent 52%)`,WebkitMask:NOTCH,mask:NOTCH}}));
  }
  return h('div',{style:{position:'absolute',left:x-r,top:y-r,width:r*2,height:r*2,zIndex:4,pointerEvents:'none',animation:PF.motion?`pf-bob ${bob}s ease-in-out infinite`:'none'}},
    h('div',{style:{position:'absolute',inset:0,borderRadius:'50%',transform:`rotate(${rot}deg)`,background:`conic-gradient(from 0deg,transparent 0 26deg,${col} 26deg 360deg)`,filter:'drop-shadow(0 8px 7px rgba(5,25,28,.35))'}},
      h('div',{style:{position:'absolute',inset:+(r*.22).toFixed(1),borderRadius:'50%',border:'1px solid #ffffff22'}}),extra),
    bloom?h('div',{style:{position:'absolute',left:r-r*.5,top:r-r*.55}},P.plant(bloom,r)):null);
}

/* ── what drifts across the water ── */
const BLOSSOM=i=>`<svg width="12" height="12" viewBox="-6 -6 12 12" style="display:block;overflow:visible;filter:drop-shadow(0 3px 3px rgba(5,25,28,.3))">${
  [0,72,144,216,288].map(a=>`<ellipse cx="0" cy="-3" rx="2.3" ry="3.1" transform="rotate(${a+(i%2)*12})" fill="${i%3?'#f8c9d8':'#fbe0e8'}"/>`).join('')}<circle r="1.3" fill="#e5879f"/></svg>`;
const MAPLE='M0 -9 L1.6 -5 L4 -6.2 L3.4 -2.4 L7.8 -3.6 L6.2 -.6 L8.6 .6 L4.4 2.6 L5 4.4 L1 3.6 L.5 7 L-.5 7 L-1 3.6 L-5 4.4 L-4.4 2.6 L-8.6 .6 L-6.2 -.6 L-7.8 -3.6 L-3.4 -2.4 L-4 -6.2 L-1.6 -5Z';
const LEAF_INK=[['#d9622b','#a8431c'],['#e59a2f','#b06d1a'],['#c2452d','#8e2c1c'],['#d4a03a','#9c7424']];
const leaf=(i,sz)=>{ const [c,v]=LEAF_INK[i%LEAF_INK.length];
  return `<svg width="${sz}" height="${sz}" viewBox="-10 -10 20 20" style="display:block;overflow:visible;filter:drop-shadow(0 3px 3px rgba(5,25,28,.32))"><path d="${MAPLE}" fill="${c}"/><path d="M0 9.6 L0 -6.5 M0 1.2 L5.8 -2.6 M0 1.2 L-5.8 -2.6 M0 3.4 L3.6 3.2 M0 3.4 L-3.6 3.2" stroke="${v}" stroke-width=".6" fill="none" stroke-linecap="round"/></svg>`; };
function drift(hgt,n,inner){
  return Array.from({length:n},(_,i)=>{
    const top=+(30+rnd()*(hgt-60)).toFixed(1), dur=(55+rnd()*35).toFixed(0), dl=(-rnd()*80).toFixed(0);
    return h('div',{style:{position:'absolute',left:PF.motion?0:f1(5+rnd()*85)+'%',top,zIndex:5,pointerEvents:'none',
      animation:PF.motion?`pf-float ${dur}s linear ${dl}s infinite`:'none'}},inner(i)); }).join('');
}
/* snow: flakes coming down onto the water, carried a little by the wind,
   gone as they touch it. The nearer ones are bigger and sharper. */
function snow(n){
  const N=PF.motion?n*7:n*3, out=[];
  for(let i=0;i<N;i++){
    const x=f1(rnd()*100), y=f1(rnd()*92), far=rnd()<.4, r=f1(far?1+rnd()*1.2:1.8+rnd()*1.8), dur=f1(7+rnd()*7);
    const dx=Math.round(26+rnd()*60), dy=Math.round(40+rnd()*80);
    out.push(h('div',{class:'sn-flake',style:{position:'absolute',left:x+'%',top:y+'%',width:r*2,height:r*2,borderRadius:'50%',zIndex:5,pointerEvents:'none',
      background:far?'#e3eff2':'radial-gradient(circle at 40% 35%,#ffffff,#eef6f8)',filter:far?'blur(.7px)':null,boxShadow:far?null:'0 2px 3px rgba(5,25,28,.22)',
      opacity:PF.motion?0:f1(.45+rnd()*.35),'--dx':dx+'px','--dy':dy+'px',
      animation:PF.motion?`sn-snow ${dur}s linear ${(-rnd()*dur).toFixed(1)}s infinite`:'none'}}));
  }
  return out.join('');
}
function petals(hgt,n){
  const s=PF.season; if(!s||s==='summer'||!PF.petals) return orig.petals(hgt,n);
  if(s==='winter') return snow(n);
  if(s==='spring') return drift(hgt,n+2,BLOSSOM);
  return drift(hgt,n+1,i=>leaf(i,13+(i%3)*2));
}

/* ── winter: the frozen rim ──
   Ice creeps in from the banks: a band all round the pond, thicker in the
   corners (the inner edge is a squarish superellipse, nudged in and out),
   frosted, with a few cracks and a dusting of snow. It's see-through, so
   fish swimming under it still show. Drawn once, still. */
function iceRim(W,H,depth){
  const s=Math.max(.7,Math.min(1.5,Math.min(W,H)/340)), t=(6+26*depth)*s, cx=W/2, cy=H/2, N=40, e=2/5;
  const off=rnd()*6.28, pts=[];
  for(let i=0;i<N;i++){
    const a=off+i/N*6.283, c=Math.cos(a), sn=Math.sin(a), k=t*(.55+rnd()*.9);
    pts.push([cx+Math.sign(c)*Math.pow(Math.abs(c),e)*(cx-k), cy+Math.sign(sn)*Math.pow(Math.abs(sn),e)*(cy-k)]);
  }
  const smooth=(q)=>{ const n=q.length; let d=`M${f1(q[0][0])} ${f1(q[0][1])}`;
    for(let i=0;i<n;i++){ const p0=q[(i-1+n)%n], p1=q[i], p2=q[(i+1)%n], p3=q[(i+2)%n];
      d+=` C${f1(p1[0]+(p2[0]-p0[0])/6)} ${f1(p1[1]+(p2[1]-p0[1])/6)} ${f1(p2[0]-(p3[0]-p1[0])/6)} ${f1(p2[1]-(p3[1]-p1[1])/6)} ${f1(p2[0])} ${f1(p2[1])}`; }
    return d+'Z'; };
  const inner=smooth(pts), lip=smooth(pts.map(([x,y])=>{ const dx=cx-x, dy=cy-y, l=Math.hypot(dx,dy)||1; return [x+dx/l*3.5,y+dy/l*3.5]; }));
  /* a point a fraction u of the way from the inner edge out to the bank */
  const band=(i,u)=>{ const [x,y]=pts[i], dx=x-cx, dy=y-cy, lam=Math.min(cx/Math.abs(dx||1e-6),cy/Math.abs(dy||1e-6)); return [x+(dx*lam-dx)*u, y+(dy*lam-dy)*u]; };
  const id='snice'+(++idN), cracks=[], dust=[], drifts=[];
  for(let j=0;j<9;j++){ const i=Math.floor(rnd()*N); let [x,y]=band(i,.06), d=`M${f1(x)} ${f1(y)}`;
    const [bx,by]=band(i,.75); for(let k=1;k<=3;k++){ const u=k/3, j2=(rnd()-.5)*t*.35; x=pts[i][0]+(bx-pts[i][0])*u+j2; y=pts[i][1]+(by-pts[i][1])*u-j2; d+=` L${f1(x)} ${f1(y)}`; }
    cracks.push(d); }
  for(let j=0;j<Math.round(36*s);j++){ const [x,y]=band(Math.floor(rnd()*N),.12+rnd()*.85); dust.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(.6+rnd()*1.3)}" opacity="${f1(.45+rnd()*.45)}"/>`); }
  for(let j=0;j<10;j++){ const [x,y]=band(Math.floor(rnd()*N),.7+rnd()*.3); drifts.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1((8+rnd()*16)*s)}" ry="${f1((5+rnd()*8)*s)}"/>`); }
  return `<svg class="sn-ice" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" style="position:absolute;left:0;top:0;z-index:3;pointer-events:none;overflow:hidden">
    <defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1f8fa" stop-opacity=".7"/><stop offset=".5" stop-color="#d9eaee" stop-opacity=".5"/><stop offset="1" stop-color="#eaf4f6" stop-opacity=".66"/></linearGradient>
      <filter id="${id}b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${f1(3*s)}"/></filter></defs>
    <path d="${inner}" fill="none" stroke="#04202a" stroke-opacity=".28" stroke-width="${f1(7*s)}" filter="url(#${id}b)"/>
    <path d="M-4 -4H${W+4}V${H+4}H-4Z ${inner}" fill="url(#${id}g)" fill-rule="evenodd"/>
    <g fill="#ffffff" opacity=".4" filter="url(#${id}b)">${drifts.join('')}</g>
    <path d="${lip}" fill="none" stroke="#bcdde4" stroke-opacity=".45" stroke-width="1"/>
    <path d="${inner}" fill="none" stroke="#f6fcfd" stroke-opacity=".92" stroke-width="1.7"/>
    <g fill="none" stroke="#ffffff" stroke-opacity=".5" stroke-width=".8" stroke-linejoin="round">${cracks.map(d=>`<path d="${d}"/>`).join('')}</g>
    <g fill="#ffffff">${dust.join('')}</g></svg>`;
}

/* ── winter visitor: a chickadee hopping along the ice ──
   Side on, like the toads. It hops, stops to peck, turns round and hops
   back, and its little three-toed tracks stay in the frost. */
const CHICKADEE=`<svg width="30" height="25" viewBox="0 0 30 25" style="display:block;overflow:visible">
  <path d="M7 12.6 L.4 10.4 L.8 13 L6.6 15.2Z" fill="#6e787e"/><path d="M1.2 11.2 L6.4 13.1" stroke="#9aa4a9" stroke-width=".5"/>
  <path d="M12.6 19.2 L12 23.4 M12 23.4 l-1.4 .5 M12 23.4 l1.5 .3 M15.8 19.4 L16.2 23.4 M16.2 23.4 l-1.3 .5 M16.2 23.4 l1.5 .2" stroke="#3f4447" stroke-width=".8" stroke-linecap="round" fill="none"/>
  <ellipse cx="14" cy="13.4" rx="9.2" ry="6.8" fill="#9ea9ae"/>
  <path d="M6.2 14.4 Q10 21.4 18 20 Q22.4 18.6 22.6 14.8 Q16 17.6 6.2 14.4Z" fill="#efe4cf"/><path d="M8 16.6 Q12 19.6 16.4 19" stroke="#d9bf95" stroke-width="1.4" fill="none" opacity=".8"/>
  <path d="M7.4 11.4 Q12.4 8.4 18.6 11 Q15.8 14.8 9 14.4Z" fill="#6f7a80"/><path d="M9 12.4 L15.6 12.2 M9.6 13.3 L15 13.3" stroke="#e8ecee" stroke-width=".55" opacity=".8"/>
  <circle cx="22" cy="8.4" r="5.6" fill="#f6f3ec"/>
  <path d="M16.5 8.6 Q16.8 2.6 22 2.6 Q27 2.8 27.6 7.8 Q24.4 7.2 21.8 8.6 Q19 9.8 16.5 8.6Z" fill="#1d2124"/>
  <path d="M21.2 12.4 Q23.6 11 26.2 11.6 Q25.6 14.8 22.8 14.8 Q21.4 14.2 21.2 12.4Z" fill="#1d2124"/>
  <circle cx="24.1" cy="6.2" r=".95" fill="#050607"/><circle cx="24.4" cy="5.9" r=".35" fill="#ffffff"/>
  <path d="M27.2 7.6 L29.6 8.3 L27.2 9.1Z" fill="#2a2d30"/></svg>`;
const PRINT=(x,y,flip)=>`<path transform="translate(${f1(x)} ${f1(y)})${flip?' scale(-1 1)':''}" d="M0 0 l2.4 -1.2 M0 0 l2.7 0 M0 0 l2.4 1.2 M0 0 l-1.6 0"/>`;
function chickadee(W,H,o){
  const s=1.45*Math.max(.9,Math.min(1.3,H/340)), t=(6+26*PF.ice)*Math.max(.7,Math.min(1.5,Math.min(W,H)/340));
  const x=f1(W*(o.bird??.6)), y=f1(H-Math.max(6,t*.42)), dur=17;
  const prints=[]; for(let i=0;i<4;i++) prints.push(PRINT(i*14*s,-1.6*s,false),PRINT(i*14*s+1.2*s,1.4*s,false));
  return h('div',{class:'sn-bird',style:{position:'absolute',left:x,top:y,width:0,height:0,zIndex:5,pointerEvents:'none'}},
    `<svg width="${f1(60*s)}" height="12" viewBox="${f1(-4*s)} -6 ${f1(60*s)} 12" style="position:absolute;left:${f1(-4*s)}px;top:-6px;overflow:visible" aria-hidden="true"><g stroke="#7fa4ad" stroke-width=".75" stroke-linecap="round" fill="none" opacity=".75">${prints.join('')}</g></svg>`,
    h('div',{style:{position:'absolute',left:0,top:0,'--s':s,transform:`scale(${s})`,transformOrigin:'0 0'}},
      h('div',{style:{position:'absolute',left:-15,top:-24,width:30,height:25,transformOrigin:'50% 100%',
        animation:anim('sn-hop',dur,'ease-in-out'),filter:'drop-shadow(0 3px 2px rgba(5,25,28,.3))'}},
        h('div',{style:{transformOrigin:'60% 85%',animation:anim('sn-peck',dur,'ease-in-out')}},CHICKADEE))));
}

/* ── spring visitor: a mallard and her ducklings, in a line, crossing ── */
const MALLARD=`<svg width="40" height="22" viewBox="-19 -11 40 22" style="display:block;overflow:visible">
  <path d="M-17 0 L-11 -3.4 L-11 3.4Z" fill="#5a4430"/>
  <ellipse cx="-1" cy="0" rx="12.4" ry="7.4" fill="#8b6a47" stroke="#c9a77a" stroke-opacity=".55" stroke-width=".7"/>
  <ellipse cx="-3" cy="-3.4" rx="8.4" ry="3.1" fill="#76583a"/><ellipse cx="-3" cy="3.4" rx="8.4" ry="3.1" fill="#76583a"/>
  <ellipse cx="-8.6" cy="-4.4" rx="2.4" ry="1.05" fill="#3e5fb0"/><ellipse cx="-8.6" cy="4.4" rx="2.4" ry="1.05" fill="#3e5fb0"/>
  <path d="M-6 -1.2 q2 1.6 4 0 M-1 -1.4 q2 1.6 4 0 M-6 1.2 q2 -1.6 4 0 M-1 1.4 q2 -1.6 4 0 M4 -.2 q1.6 1.2 3.2 0" stroke="#5f4630" stroke-width=".7" fill="none" opacity=".75"/>
  <ellipse cx="9.4" cy="0" rx="3.2" ry="3.4" fill="#86664a"/>
  <ellipse cx="13" cy="0" rx="4.6" ry="3.6" fill="#94744e"/>
  <path d="M11 -1.9 L15.6 -1.7 M11 1.9 L15.6 1.7" stroke="#4a3624" stroke-width=".7"/>
  <circle cx="14.4" cy="-2" r=".6" fill="#1d1410"/><circle cx="14.4" cy="2" r=".6" fill="#1d1410"/>
  <path d="M16.8 -1.7 Q21 -1.5 21.2 0 Q21 1.5 16.8 1.7Z" fill="#d08a3a"/><ellipse cx="18.6" cy="0" rx="1.5" ry=".8" fill="#6b4a2a" opacity=".7"/></svg>`;
const DUCKLING=`<svg width="18" height="11" viewBox="-8.5 -5.5 18 11" style="display:block;overflow:visible">
  <ellipse cx="-1" cy="0" rx="5.4" ry="3.8" fill="#e2c25a"/><ellipse cx="-1.6" cy="0" rx="3.4" ry="2.2" fill="#7d6238"/>
  <circle cx="4.6" cy="0" r="2.7" fill="#ecd068"/><path d="M3.4 -.6 L6.4 -.9 M3.4 .6 L6.4 .9" stroke="#7d6238" stroke-width=".55"/>
  <circle cx="5.6" cy="-1.2" r=".42" fill="#1d1410"/><circle cx="5.6" cy="1.2" r=".42" fill="#1d1410"/><path d="M7.1 -.8 L8.9 0 L7.1 .8Z" fill="#5a4a3a"/></svg>`;
function ducks(W,H,o){
  const s=1.35*Math.max(.9,Math.min(1.3,H/380)), y0=H*(.62+rnd()*.14), y1=H*(.42+rnd()*.14), x0=-120*s, x1=W+260*s;
  const ang=f1(Math.atan2(y1-y0,x1-x0)*180/Math.PI), dur=Math.round((x1-x0)/(15*s));
  const kids=[h('div',{style:{position:'absolute',left:-20,top:-11,animation:PF.motion?`pf-bob ${f1(3.4+rnd())}s ease-in-out ${f1(-rnd()*4)}s infinite`:'none'}},MALLARD)];
  for(let i=0;i<5;i++) kids.push(h('div',{style:{position:'absolute',left:f1(-46-i*15),top:f1(-5.5+Math.sin(i*1.7)*3.4),
    animation:PF.motion?`pf-bob ${f1(2.6+rnd())}s ease-in-out ${f1(-rnd()*3)}s infinite`:'none'}},DUCKLING));
  /* the V of the mother's wake, and a small one behind each duckling */
  const vee=(x,len,spread,op)=>`<path d="M${x} 0 Q${x-len*.45} ${-spread*.3} ${x-len} ${-spread} M${x} 0 Q${x-len*.45} ${spread*.3} ${x-len} ${spread}" stroke="#d8efe9" stroke-opacity="${op}" stroke-width="1.1" stroke-linecap="round" fill="none"/>`;
  const wake=`<svg width="1" height="1" style="position:absolute;left:0;top:0;overflow:visible" aria-hidden="true">${vee(16,86,22,.3)}${vee(10,46,10,.18)}${
    [0,1,2,3,4].map(i=>vee(-38-i*15,16,5,.2)).join('')}</svg>`;
  const at=.55, sx=f1(x0+(x1-x0)*at), sy=f1(y0+(y1-y0)*at);
  return h('div',{class:'sn-ducks',style:{position:'absolute',left:0,top:0,width:0,height:0,zIndex:4,pointerEvents:'none',
    '--x0':f1(x0)+'px','--y0':f1(y0)+'px','--x1':f1(x1)+'px','--y1':f1(y1)+'px',transform:`translate(${sx}px,${sy}px)`,animation:anim('sn-cross',dur)}},
    h('div',{style:{position:'absolute',left:0,top:0,transform:`rotate(${ang}deg) scale(${s})`,filter:'drop-shadow(0 5px 3px rgba(5,25,28,.38))'}},wake,kids));
}

/* ── summer visitor: a dragonfly, darting and hovering ──
   Four perches over the water; it holds still at each, then darts. */
const DRAGONFLY=`<svg width="34" height="30" viewBox="-17 -15 34 30" style="display:block;overflow:visible">
  <g class="sn-wings" fill="#e8f4f6" fill-opacity=".55" stroke="#a9d0d6" stroke-width=".4">
    <path d="M5 -1 Q2 -13.6 6.6 -14 Q9.4 -12.6 6.6 -1Z"/><path d="M5 1 Q2 13.6 6.6 14 Q9.4 12.6 6.6 1Z"/>
    <path d="M2.2 -1 Q-2.2 -12.8 1.8 -13.4 Q4.6 -12.2 3.8 -1Z"/><path d="M2.2 1 Q-2.2 12.8 1.8 13.4 Q4.6 12.2 3.8 1Z"/></g>
  <g fill="#34495a"><ellipse cx="6.4" cy="-12.6" rx=".8" ry=".45"/><ellipse cx="6.4" cy="12.6" rx=".8" ry=".45"/><ellipse cx="1.6" cy="-12" rx=".8" ry=".45"/><ellipse cx="1.6" cy="12" rx=".8" ry=".45"/></g>
  <path d="M2.4 0 L-15 0" stroke="#2f78b8" stroke-width="1.9" stroke-linecap="round"/>
  <path d="M0 0 L-13.6 0" stroke="#1d3550" stroke-width="2" stroke-dasharray=".7 2.1"/>
  <ellipse cx="4.2" cy="0" rx="3.1" ry="2.1" fill="#3b8fd6"/>
  <circle cx="7.6" cy="-1.25" r="1.65" fill="#1d4a74"/><circle cx="7.6" cy="1.25" r="1.65" fill="#1d4a74"/>
  <circle cx="8" cy="-1.6" r=".5" fill="#cfe8ff"/><circle cx="8" cy=".9" r=".5" fill="#cfe8ff"/></svg>`;
function dragonfly(W,H,o){
  const [a0,a1]=o.area||[.12,.92], pts=[], vars={};
  for(let i=0;i<4;i++) pts.push([W*(a0+(a1-a0)*(i%2?.55+rnd()*.45:rnd()*.45)),H*(.18+rnd()*.6)]);
  let prev=null;
  pts.forEach((p,i)=>{ const q=pts[(i+3)%4]; let a=Math.atan2(p[1]-q[1],p[0]-q[0])*180/Math.PI;
    if(prev!=null){ while(a-prev>180) a-=360; while(a-prev<-180) a+=360; } prev=a;
    vars['--x'+i]=f1(p[0])+'px'; vars['--y'+i]=f1(p[1])+'px'; vars['--a'+i]=f1(a)+'deg'; });
  vars['--a4']=f1(+vars['--a0'].slice(0,-3)+Math.round((prev-+vars['--a0'].slice(0,-3))/360)*360)+'deg';
  const s=1.3*Math.max(.9,Math.min(1.3,H/380));
  return h('div',{class:'sn-dfly',style:{position:'absolute',left:0,top:0,width:0,height:0,zIndex:6,pointerEvents:'none',...vars,
    transform:`translate(${vars['--x0']},${vars['--y0']}) rotate(${vars['--a0']})`,animation:anim('sn-dart',26,'ease-in-out')}},
    h('div',{style:{position:'absolute',left:-17,top:-15,transform:`scale(${s})`,filter:'drop-shadow(0 12px 4px rgba(5,25,28,.32))'}},
      PF.motion?DRAGONFLY.replace('class="sn-wings"','class="sn-wings mv"'):DRAGONFLY));
}

/* ── autumn: leaves resting on the water, and now and then the shadow of
   a V of geese passing over ── */
const GOOSE='<path d="M8 0 L4.5 -.9 L1.6 -1.3 L-.8 -11 L-3.4 -11.2 L-2.6 -1.4 L-8 -1 L-10.4 0 L-8 1 L-2.6 1.4 L-3.4 11.2 L-.8 11 L1.6 1.3 L4.5 .9Z M4.5 -.6 L10.4 -.45 Q11.8 0 10.4 .45 L4.5 .6Z"/>';
function geese(W,H){
  if(!PF.motion) return '';
  const s=Math.max(.9,Math.min(1.5,H/340)), y0=H*(.75+rnd()*.25), y1=H*(rnd()*.25), x0=-180*s, x1=W+180*s;
  const ang=f1(Math.atan2(y1-y0,x1-x0)*180/Math.PI), v=[[0,0]];
  for(let i=1;i<=3;i++) v.push([-16*i,-12*i],[-16*i,12*i]);
  return h('div',{class:'sn-geese',style:{position:'absolute',left:0,top:0,width:0,height:0,zIndex:3,pointerEvents:'none',opacity:0,
    '--x0':f1(x0)+'px','--y0':f1(y0)+'px','--x1':f1(x1)+'px','--y1':f1(y1)+'px',animation:anim('sn-geese',52)}},
    `<svg width="1" height="1" style="position:absolute;left:0;top:0;overflow:visible;transform:rotate(${ang}deg) scale(${s});filter:blur(2.2px)" aria-hidden="true"><g fill="#04202a" fill-opacity=".3">${
      v.map(([x,y])=>`<g transform="translate(${x} ${y})">${GOOSE}</g>`).join('')}</g></svg>`);
}
function restingLeaves(W,H,n){
  return Array.from({length:n},(_,i)=>{ const x=f1(W*(.3+rnd()*.65)), y=f1(H*(.15+rnd()*.7)), rot=Math.round(rnd()*360);
    return h('div',{style:{position:'absolute',left:x,top:y,zIndex:4,pointerEvents:'none',transform:`rotate(${rot}deg)`}},
      h('div',{style:{animation:PF.motion?`pf-bob ${f1(5+rnd()*3)}s ease-in-out infinite`:'none'}},leaf(i+1,15+(i%2)*4))); }).join('');
}

/* The season's own layer for a scene W×H. o.visitors:false leaves the
   animals out (small scenes); o.bird places the chickadee (0–1 across),
   o.area the dragonfly's stretch of water ([from,to], 0–1). */
function season(W,H,o){
  const s=PF.season; o=o||{}; if(!s||!W||!H) return '';
  const vis=o.visitors!==false, k=[];
  if(s==='winter'){ k.push(iceRim(W,H,PF.ice)); if(vis) k.push(chickadee(W,H,o)); }
  else if(s==='spring'){ if(vis) k.push(ducks(W,H,o)); }
  else if(s==='summer'){ if(vis) k.push(dragonfly(W,H,o)); }
  else if(s==='autumn'){ k.push(restingLeaves(W,H,o.leaves??3)); if(vis) k.push(geese(W,H)); }
  return k.join('');
}
/* ── the season in a still picture (pond-share.js) ──
   The same art, as SVG with nothing moving, for a picture of the pond:
   the water's colours, the pads' colour and what lies on them, what
   drifts on the water, what lies under the pads (the ice, resting
   leaves), and one visitor (with the spot it takes,
   so the fish can keep clear of it). null with no season. Uses the seeded
   rnd, so reseed first for the same picture every time. */
function seasonStill(W,H,o){
  o=o||{};
  const s=PF.season; if(!s) return null;
  const motion=PF.motion; PF.motion=false;
  try{
    const out={season:s,water:WATER[s]||null,padCol:col=>(PAD[s]&&PAD[s][col])||col,padTop:()=>'',drift:'',under:'',visitor:null,
      defs:`<radialGradient id="sn-snowg" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".3" stop-color="#f7fbfc"/><stop offset=".66" stop-color="#e2eef1"/><stop offset="1" stop-color="#c4d9df"/></radialGradient>
        <radialGradient id="sn-rust"><stop offset="0" stop-color="#b8692e" stop-opacity=".8"/><stop offset=".55" stop-color="#b8692e" stop-opacity=".33"/><stop offset="1" stop-color="#b8692e" stop-opacity="0"/></radialGradient>
        <filter id="sn-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter>`};
    const place=(svg,x,y,deg,sc,w,ht)=>`<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(deg)}) scale(${sc}) translate(${f1(-w/2)} ${f1(-ht/2)})">${svg}</g>`;
    const spread=(n,fn)=>Array.from({length:n},(_,i)=>fn(i,60+rnd()*(W-120),60+rnd()*(H-260))).join('');
    if(s==='winter'){
      /* pads: a lumpy heap of snow, clipped to the leaf (the caller's path d) */
      out.padTop=(r,d,id)=>{ const a=rnd()*6.28, o=r*.1;
        return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})"><path d="${P.loop(Math.cos(a)*o,Math.sin(a)*o,r*.66,r*.6,9,.22)}" fill="url(#sn-snowg)" stroke="#a9c4cb" stroke-opacity=".5" stroke-width=".8"/></g>`; };
      out.drift=spread(48,(i,x,y)=>`<circle cx="${f1(x)}" cy="${f1(rnd()*(H-120))}" r="${f1(1.2+rnd()*2.6)}" fill="#ffffff" opacity="${f1(.45+rnd()*.45)}"/>`);
      out.under=iceRim(W,H,PF.ice);
      /* the chickadee, side on, perched on a snowy pad (o.perch: its centre) */
      const [x,y]=o.perch||[W*.84,H*.22], sc=1.9;
      const prints=[0,1].map(i=>PRINT(x-38+i*12,y-1.6,false)+PRINT(x-37+i*12,y+1.6,false)).join('');
      out.visitor={x,y:y-18,r:44,svg:`<g stroke="#7fa4ad" stroke-width="1" stroke-linecap="round" fill="none" opacity=".8">${prints}</g>`+
        `<g filter="url(#psh-bloom)">${place(CHICKADEE,x,y-11.5*sc+2,0,sc,30,25)}</g>`};
    } else if(s==='spring'){
      out.drift=spread(9,(i,x,y)=>place(BLOSSOM(i),x,y,rnd()*72,1.5,12,12));
      const parts=[place(MALLARD,0,0,0,1,40,22)];
      for(let i=0;i<5;i++) parts.push(place(DUCKLING,-46-i*15+9,Math.sin(i*1.7)*3.4,0,1,18,11));
      const vee=(x,len,spread,op)=>`<path d="M${x} 0 Q${x-len*.45} ${-spread*.3} ${x-len} ${-spread} M${x} 0 Q${x-len*.45} ${spread*.3} ${x-len} ${spread}" stroke="#d8efe9" stroke-opacity="${op}" stroke-width="1.1" stroke-linecap="round" fill="none"/>`;
      const x=W*.58, y=H*.34;
      out.visitor={x:x-60,y,r:90,svg:`<g transform="translate(${f1(x)} ${f1(y)}) rotate(-8) scale(2)">${vee(16,86,22,.3)}${vee(10,46,10,.18)}${[0,1,2,3,4].map(i=>vee(-38-i*15,16,5,.2)).join('')}<g filter="url(#psh-shadow)">${parts.join('')}</g></g>`};
    } else if(s==='summer'){
      const x=W*.68, y=H*.26;
      out.visitor={x,y,r:40,svg:`<g filter="url(#psh-pad)">${place(DRAGONFLY,x,y,-28,2.2,34,30)}</g>`};
    } else if(s==='autumn'){
      out.padTop=(r,d,id)=>{ const a=rnd()*6.28;
        return `<clipPath id="${id}"><path d="${d}"/></clipPath><circle clip-path="url(#${id})" cx="${f1(Math.cos(a)*r*.84)}" cy="${f1(Math.sin(a)*r*.84)}" r="${f1(r*.55)}" fill="url(#sn-rust)"/>`; };
      out.drift=spread(8,(i,x,y)=>place(leaf(i,15),x,y,rnd()*360,1.5,15,15));
      out.under=spread(3,(i,x,y)=>place(leaf(i+1,17),x,y,rnd()*360,1.6,17,17));
      const v=[[0,0]]; for(let i=1;i<=3;i++) v.push([-16*i,-12*i],[-16*i,12*i]);
      out.visitor={x:W*.5,y:H*.3,r:0,svg:`<g transform="translate(${f1(W*.5)} ${f1(H*.3)}) rotate(-14) scale(3)" filter="url(#sn-blur)" fill="#04202a" fill-opacity=".5">${v.map(([x,y])=>`<g transform="translate(${x} ${y})">${GOOSE}</g>`).join('')}</g>`};
    }
    return out;
  }finally{ PF.motion=motion; }
}
Object.assign(P,{pad,petals,season,seasonStill,seasons:API});
})(typeof window!=='undefined'?window:null);
