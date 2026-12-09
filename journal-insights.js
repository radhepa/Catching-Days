/* journal-insights.js · Catching Days · Journal → Insights
   ─────────────────────────────────────────────────────────────────────────
   "What your good days had in common." Reads the Journal's moods and the
   activities tapped on each entry (db.diary[].acts, see JOURNAL_CATS_DEFAULT)
   and shows the average mood on days with each thing against days without it,
   the clearest lifts and drags, and a few words from Sumi about it.

   How a day is counted:
     · its mood is the Daily entry's mood (what colours the calendar); a day with
       no Daily mood uses the average of its other entries' moods
     · its activities are everything tapped on any of that day's entries
     · days with a mood but nothing tapped count toward the average mood, but are
       left out of the with/without comparison: we can't tell what they held
   How a thing gets ranked:
     · it needs MIN_DAYS days with it and MIN_DAYS without it, so one entry
       can't make a pattern
     · small samples are pulled toward the overall average (SHRINK pseudo-days)
       before ranking, and a gap under CLEAR points isn't called a lift or a drag
     · Feelings ("Happy", "Tired") describe a mood more than shape it, so they're
       shown but never ranked

   Reads only dates, moods and activity ids: never the words of an entry, as
   Sumi promises. Never writes to db or saves.

   The counting (compute, notes, dayMoods, …) has no DOM and runs under node
   (module.exports), which is how it's tested; the page (paint) is browser-only
   and uses the app's globals (db, PondArt, diaryCats, esc, …) at call time.
   Public: window.JournalInsights = { compute, notes, dayMoods, paint, setRange,
   toggle, openDay, word, … } */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.JournalInsights=api;
})(typeof self!=='undefined'?self:this,function(){
'use strict';

const SCORE={great:5,good:4,okay:3,rough:2,bad:1};
const MOOD_KEYS=['great','good','okay','rough','bad'];
const MOOD_LABEL={great:'Great',good:'Good',okay:'Okay',rough:'Rough',bad:'Bad'};
const MIN_DAYS=3;
const SHRINK=2;
const CLEAR=0.3;
const UNRANKED_CATS=['jc-feel'];
const RANGES=[['30','30 days'],['90','90 days'],['all','All time']];
const DAY=86400000;

/* ── small pure helpers ── */
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const okDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
function addDays(dk,n){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dk), d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3])+n*DAY);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}
/* the first day a range covers, or null for all time */
function rangeStart(range,today){
  const n=parseInt(range,10);
  return n>0&&okDate(today)?addDays(today,-(n-1)):null;
}
/* a score back to the nearest mood: 3.6 → 'good' */
function moodOf(score){
  if(score==null) return null;
  const r=Math.max(1,Math.min(5,Math.round(score)));
  return MOOD_KEYS[5-r];
}
/* where an average sits, in words: "between Okay and Good" */
function band(score){
  if(score==null) return '';
  const lo=Math.max(1,Math.min(5,Math.floor(score+1e-9))), hi=Math.min(5,lo+1);
  if(Math.abs(score-Math.round(score))<0.15) return `about ${MOOD_LABEL[moodOf(score)]}`;
  return `between ${MOOD_LABEL[MOOD_KEYS[5-lo]]} and ${MOOD_LABEL[MOOD_KEYS[5-hi]]}`;
}
const f1=x=>x==null?'—':(Math.round(x*10)/10).toFixed(1);
const signed=x=>(x>=0?'+':'−')+f1(Math.abs(x));
const plural=(n,w,ws)=>`${n} ${n===1?w:(ws||w+'s')}`;

/* One record per day in range: {date, score, mood, acts:Set}. Days with no mood
   at all are skipped; future days too. */
function dayMoods(diary,opts={}){
  const from=opts.from||null, to=opts.to||null, by=new Map();
  (diary||[]).forEach(e=>{
    if(!e||!okDate(e.date)) return;
    if(from&&e.date<from) return;
    if(to&&e.date>to) return;
    const d=by.get(e.date)||{date:e.date,daily:[],other:[],acts:new Set()};
    if(e.mood&&SCORE[e.mood]) (e.tagId==='daily'?d.daily:d.other).push(SCORE[e.mood]);
    (Array.isArray(e.acts)?e.acts:[]).forEach(a=>{ if(typeof a==='string') d.acts.add(a); });
    by.set(e.date,d);
  });
  const out=[];
  by.forEach(d=>{
    const score=mean(d.daily.length?d.daily:d.other);
    if(score==null) return;
    out.push({date:d.date,score,mood:moodOf(score),acts:d.acts});
  });
  return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}

/* the activity lookup from the Journal's categories: id → {id,name,catId,catName,order} */
function actIndex(cats){
  const ix=new Map(); let order=0;
  (cats||[]).forEach(c=>(c&&Array.isArray(c.items)?c.items:[]).forEach(it=>{
    if(it&&it.id&&!ix.has(it.id)) ix.set(it.id,{id:it.id,name:String(it.name||''),catId:c.id,catName:String(c.name||''),order:order++});
  }));
  return ix;
}

/* Everything the Insights page shows, from the journal and its categories.
   opts: {today:'YYYY-MM-DD', range:'30'|'90'|'all'} */
function compute(diary,cats,opts={}){
  const today=opts.today||null, range=opts.range||'all';
  const from=rangeStart(range,today);
  const days=dayMoods(diary,{from,to:today});
  const ix=actIndex(cats);
  const dist={great:0,good:0,okay:0,rough:0,bad:0};
  days.forEach(d=>{ dist[d.mood]++; });
  const scores=days.map(d=>d.score);
  /* the comparison only looks at days where something was tapped */
  const tappedDays=days.filter(d=>[...d.acts].some(a=>ix.has(a)));
  const base=mean(tappedDays.map(d=>d.score));
  const acts=[];
  ix.forEach(info=>{
    const w=[], wo=[], list=[];
    tappedDays.forEach(d=>{ if(d.acts.has(info.id)){ w.push(d.score); list.push({date:d.date,score:d.score,mood:d.mood}); } else wo.push(d.score); });
    if(!w.length) return;
    const avgWith=mean(w), avgWithout=mean(wo);
    const shrunk=(a,n)=>a==null?base:(a*n+base*SHRINK)/(n+SHRINK);
    const enough=w.length>=MIN_DAYS&&wo.length>=MIN_DAYS;
    const ranked=!UNRANKED_CATS.includes(info.catId);
    const goodWith=list.filter(x=>x.score>=4).length;
    acts.push({...info, nWith:w.length, nWithout:wo.length, avgWith, avgWithout,
      diff:avgWithout==null?null:avgWith-avgWithout,
      score:avgWithout==null?0:shrunk(avgWith,w.length)-shrunk(avgWithout,wo.length),
      enough, ranked, needWith:Math.max(0,MIN_DAYS-w.length), needWithout:Math.max(0,MIN_DAYS-wo.length),
      need:Math.max(0,MIN_DAYS-w.length)+Math.max(0,MIN_DAYS-wo.length),
      goodWith, days:list.reverse()});
  });
  acts.sort((a,b)=>a.order-b.order);
  const pool=acts.filter(a=>a.enough&&a.ranked);
  const lifts=pool.filter(a=>a.score>=CLEAR).sort((a,b)=>b.score-a.score||b.nWith-a.nWith).slice(0,3);
  const drags=pool.filter(a=>a.score<=-CLEAR).sort((a,b)=>a.score-b.score||b.nWith-a.nWith).slice(0,3);
  /* what turned up most on the good days (things you did, not feelings) */
  const goodTapped=tappedDays.filter(d=>d.score>=4).length;
  const common=goodTapped?acts.filter(a=>a.ranked&&a.goodWith>=2).sort((a,b)=>b.goodWith-a.goodWith||b.score-a.score).slice(0,5)
    .map(a=>({id:a.id,name:a.name,n:a.goodWith,share:a.goodWith/goodTapped})):[];
  /* the nearest thing to being ranked, for the "not yet" note */
  const nearest=acts.filter(a=>a.ranked&&!a.enough).sort((a,b)=>a.need-b.need||b.nWith-a.nWith)[0]||null;
  return {range, from, to:today, days, total:days.length, tapped:tappedDays.length,
    avg:mean(scores), base, dist, good:dist.great+dist.good, acts, lifts, drags,
    ranked:pool.length, nearest, goodTapped, common};
}

/* ── Sumi's words ──
   Voice (toad-lines.js): gentle, exact, a little formal. Whole sentences.
   Interested in naming things. Never reads your pages, and says so. "Mm." now
   and then. Each note stands on its own; the first is the one shown first. */
function notes(r){
  const out=[];
  const span=r.range==='all'?'':r.range==='30'?' in the last 30 days':' in the last 90 days';
  if(!r.total){
    out.push(r.range==='all'
      ?'Nothing to count yet. Give a Daily entry a mood, and tap what the day was made of. In a week or two I can tell you what the good days shared.'
      :`No days with a mood${span}. Try All time, or write tonight’s page and we’ll begin there.`);
    out.push('I only count the marks beside your pages: the mood, and the things you tapped. Never the words.');
    return out;
  }
  const L=r.lifts[0], D=r.drags[0];
  if(L) out.push(L.diff>=1
    ?`Mm. Days with ${L.name} averaged ${f1(L.avgWith)}. Days without it, ${f1(L.avgWithout)}. Across ${plural(L.nWith,'day')}, that is a clear mark.`
    :`Mm. Days with ${L.name} averaged ${f1(L.avgWith)}, and days without it ${f1(L.avgWithout)}. Across ${plural(L.nWith,'day')}, that is not nothing.`);
  if(D) out.push(`${D.name} keeps heavier company: ${f1(D.avgWith)} on those days, ${f1(D.avgWithout)} on the rest. I wouldn’t call it a cause. I would call it worth noticing.`);
  if(!L&&!D){
    if(r.ranked) out.push(`Nothing pulls your days very far up or down${span}. They are rather even, whatever they hold. That is a finding too.`);
    else if(!r.tapped) out.push(`You’ve given ${plural(r.total,'day')} a mood${span}, but nothing is tapped on them yet. Tap what a day was made of, and I’ll start keeping count.`);
    else {
      const n=r.nearest;
      const close=!n?'':n.needWith&&n.needWithout?` ${n.name} is closest: ${n.needWith} more with it, ${n.needWithout} more without.`
        :` ${n.name} is closest: ${plural(n.needWith||n.needWithout,'more day')} ${n.needWith?'with':'without'} it.`;
      out.push(`${plural(r.tapped,'day')} with something tapped so far. I’d like three days with a thing and three without before I say anything about it.${close} Patience suits ink.`);
    }
  }
  const L2=r.lifts[1];
  if(L2) out.push(`${L2.name} helps as well, more quietly: ${f1(L2.avgWith)} with it, ${f1(L2.avgWithout)} without.`);
  out.push(`Across ${plural(r.total,'day')}${span}, your average is ${f1(r.avg)}, ${band(r.avg)}. ${r.good===r.total?'Every one of them good or great.':r.good?`${r.good} of them good or great.`:'None of them good or great yet. They will come.'}`);
  const D2=r.drags[1];
  if(D2) out.push(`${D2.name} leans the other way too: ${f1(D2.avgWith)} with it, ${f1(D2.avgWithout)} without.`);
  out.push(L||D?'These are patterns, not reasons. You know the reasons better than I do.'
    :'I only count the marks beside your pages: the mood, and the things you tapped. Never the words.');
  return out;
}

/* ════════════════════ the page (browser only) ════════════════════ */
const S={range:'all', open:null, note:0, sig:''};
/* the app's own top-level names (db, esc, today, diaryCats, PondArt, dMini, …)
   are read when the page paints, never when this file loads */
const escH=s=>esc(s);
function current(){
  return compute(db.diary||[],diaryCats(),{today:today(),range:S.range});
}

/* a 1–5 track with "without" as a ring and "with" as a dot, joined by the gap */
function track(a,tone){
  const x=v=>((v-1)/4*100).toFixed(1);
  if(a.avgWithout==null) return `<div class="ji-track"><i class="ji-w" style="left:${x(a.avgWith)}%"></i></div>`;
  const lo=Math.min(a.avgWith,a.avgWithout), hi=Math.max(a.avgWith,a.avgWithout);
  return `<div class="ji-track ${tone}" aria-hidden="true"><b style="left:${x(lo)}%;width:${(x(hi)-x(lo)).toFixed(1)}%"></b>
    <i class="ji-wo" style="left:${x(a.avgWithout)}%"></i><i class="ji-w" style="left:${x(a.avgWith)}%"></i></div>`;
}
function dayChips(a){
  const P=PondArt;
  const list=a.days.slice(0,28);
  return `<div class="ji-days">${list.map(d=>`<button class="ji-day" onclick="event.stopPropagation();JournalInsights.openDay('${d.date}')" title="Open ${escH(dMini(d.date))}">
      <span class="ji-day-p">${P?P.plant(d.mood,20,true):''}</span><span>${escH(dMini(d.date))}</span></button>`).join('')}
    ${a.days.length>list.length?`<span class="ji-more">and ${a.days.length-list.length} earlier</span>`:''}</div>`;
}
function liftRow(a,tone){
  const open=S.open===a.id;
  return `<div class="ji-row ${tone}${open?' open':''}" role="button" tabindex="0" aria-expanded="${open}"
      onclick="JournalInsights.toggle('${a.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();JournalInsights.toggle('${a.id}')}">
    <div class="ji-row-h">
      <div class="ji-name"><b>${escH(a.name)}</b><span>${escH(a.catName)} · ${plural(a.nWith,'day')} with it</span></div>
      <div class="ji-delta">${signed(a.diff)}</div>
    </div>
    ${track(a,tone)}
    <div class="ji-legend"><span><i class="ji-w"></i>with it ${f1(a.avgWith)}</span><span><i class="ji-wo"></i>without ${f1(a.avgWithout)}</span>
      <span class="ji-open">${open?'Hide the days':'See the days'}</span></div>
    ${open?dayChips(a):''}
  </div>`;
}
function allRows(r){
  const groups=[]; let last=null;
  r.acts.forEach(a=>{ if(!last||last.id!==a.catId){ last={id:a.catId,name:a.catName,items:[]}; groups.push(last); } last.items.push(a); });
  if(!groups.length) return '';
  const row=a=>{
    const open=S.open===a.id, tone=!a.enough||!a.ranked?'':a.score>=CLEAR?'ji-up':a.score<=-CLEAR?'ji-down':'';
    return `<div class="ji-all-r${a.enough?'':' thin'}${open?' open':''}" role="button" tabindex="0" aria-expanded="${open}"
        onclick="JournalInsights.toggle('${a.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();JournalInsights.toggle('${a.id}')}">
      <span class="n">${escH(a.name)}</span>
      <span class="c">${plural(a.nWith,'day')}</span>
      <span class="t">${a.enough?track(a,tone):`<em>${a.need} more day${a.need===1?'':'s'} to count</em>`}</span>
      <span class="d ${tone}">${a.diff==null?'—':signed(a.diff)}</span>
      ${open?`<div class="ji-all-x">${a.enough?`<p>${f1(a.avgWith)} with it, ${f1(a.avgWithout)} on the ${plural(a.nWithout,'other day')}.</p>`:`<p>Needs ${MIN_DAYS} days with it and ${MIN_DAYS} without before it counts. So far ${a.nWith} with, ${a.nWithout} without.</p>`}${dayChips(a)}</div>`:''}
    </div>`;
  };
  return `<details class="ji-all"${S.open&&r.acts.some(a=>a.id===S.open&&!r.lifts.includes(a)&&!r.drags.includes(a))?' open':''}>
    <summary><span>Everything you’ve tapped</span><span>${plural(r.acts.length,'thing')} <i>⌄</i></span></summary>
    ${groups.map(gr=>`<div class="ji-all-g"><span class="eyebrow">${escH(gr.name)}</span>
      ${UNRANKED_CATS.includes(gr.id)?'<p class="ji-fine">Feelings describe a mood more than shape it, so they’re shown here but never ranked.</p>':''}
      ${gr.items.map(row).join('')}</div>`).join('')}
  </details>`;
}

function header(){
  return `<div class="phead">
    <div><h1 class="ptitle">Insights</h1>
      <div class="psub">What your good days had in common.</div></div>
    <div class="row wrapf" style="gap:10px">
      <div class="ji-range" role="group" aria-label="How far back">${RANGES.map(([k,l])=>`<button class="${S.range===k?'on':''}" aria-pressed="${S.range===k}" onclick="JournalInsights.setRange('${k}')">${l}</button>`).join('')}</div>
      <button class="pbtn" onclick="catsModal()">Categories</button>
    </div>
  </div>`;
}

function pond(r,lines){
  const P=PondArt, motion=pondMotionOn();
  let amb='';
  if(P){ P.PF.motion=motion; P.reseed(11);
    amb=[P.deep('koi',P.loop(280,260,200,180,6,.4),60,false,1.3),P.caustics(520,760,.2),P.ripple(140,420,170,1),P.ripple(380,180,140,3),P.glints(520,700,7)].join(''); }
  const max=Math.max(1,...MOOD_KEYS.map(k=>r.dist[k]));
  const m=moodOf(r.avg);
  const span=r.range==='all'?'All time':r.range==='30'?'The last 30 days':'The last 90 days';
  const note=lines[S.note%lines.length];
  return `<div class="ji-pond water">
    <div class="amb">${amb}</div>
    <span class="eyebrow ey">${span} · ${plural(r.total,'day')} with a mood</span>
    <div class="ji-avg">
      <div class="ji-avg-p">${m&&P?P.plant(m,58):''}</div>
      <div><b>${f1(r.avg)}</b><span>${r.total?`average day, ${band(r.avg)}`:'no moods yet'}</span></div>
    </div>
    <div class="ji-dist">${MOOD_KEYS.map(k=>`<div class="ji-dist-r"><span class="p">${P?P.plant(k,22,true):''}</span><span class="l">${MOOD_LABEL[k]}</span>
      <span class="bar"><i style="width:${(r.dist[k]/max*100).toFixed(1)}%;background:${diaMoodInfo(k).hex}"></i></span><span class="c">${r.dist[k]}</span></div>`).join('')}</div>
    ${r.common.length?`<div class="ji-common"><span class="eyebrow ey">Most often on your good days</span>
      <div>${r.common.map(c=>`<span class="k">${escH(c.name)} <em>${Math.round(c.share*100)}%</em></span>`).join('')}</div>
      <p>Of ${plural(r.goodTapped,'good or great day')} with something tapped.</p></div>`:''}
    <div class="ji-note">
      <span class="eyebrow">Sumi · Keeper of the Ink</span>
      <p class="ji-note-t" aria-live="polite">${escH(note)}</p>
      ${lines.length>1?`<button type="button" onclick="JournalInsights.word()">Another thought <span aria-hidden="true">↻</span></button>`:''}
    </div>
  </div>`;
}

function panel(r){
  const sect=(title,list,tone,none)=>`<div class="ji-sect"><span class="eyebrow">${title}</span>
    ${list.length?list.map(a=>liftRow(a,'ji-'+tone)).join(''):`<p class="ji-none">${none}</p>`}</div>`;
  const body=!r.total
    ?`<div class="jr-empty" style="padding:50px 20px">
        <div class="d">Nothing to compare yet</div>
        <p>Write a Daily entry, give it a mood, and tap what the day was made of. After a week or two, the good days start to show what they share.</p>
        <button class="pbtn go" onclick="diaryModal()">+ New entry</button></div>`
    :`${sect('Lifts · days with these went better',r.lifts,'up',r.ranked?'Nothing lifts your days clearly yet.':'Nothing has enough days to rank yet.')}
      ${sect('Drags · days with these went worse',r.drags,'down',r.ranked?'Nothing drags your days down clearly. Good.':'Nothing has enough days to rank yet.')}
      ${allRows(r)}`;
  return `<div class="jr-panel ji-panel fade-in">
    <div><h2 class="ji-h">What your good days had in common</h2>
      <p class="ji-sub">The average mood on days with each thing, against days without it, on a scale from Bad (1) to Great (5).</p></div>
    ${body}
    <p class="ji-fine">Patterns, not causes. Only moods and the things you tapped are counted, never your words.
      A thing needs ${MIN_DAYS} days with it and ${MIN_DAYS} without before it’s ranked, small samples are counted cautiously,
      and days with nothing tapped are left out of the comparison.</p>
  </div>`;
}

function paint(){
  const el=document.getElementById('dia-body'); if(!el) return;
  const r=current(), lines=notes(r);
  /* a new set of numbers starts Sumi's notes from the top */
  const sig=r.range+'|'+r.total+'|'+r.tapped+'|'+r.lifts.map(a=>a.id).join()+'|'+r.drags.map(a=>a.id).join();
  if(sig!==S.sig){ S.sig=sig; S.note=0; }
  el.innerHTML=`<div class="jr ji">${header()}
    <div class="jr-grid">
      <div class="jr-left">${pond(r,lines)}</div>
      ${panel(r)}
    </div></div>`;
}
function setRange(k){ if(RANGES.some(x=>x[0]===k)){ S.range=k; S.open=null; paint(); } }
function toggle(id){
  const y=window.scrollY;
  S.open=S.open===id?null:id; paint();
  window.scrollTo(0,y);
}
function word(){
  const r=current(), lines=notes(r);
  S.note=(S.note+1)%lines.length;
  const p=document.querySelector('#dia-body .ji-note-t'); if(p) p.textContent=lines[S.note];
}
/* a day from the evidence opens on the Calendar, with a way back here */
function openDay(dk){ diaInsightsGo(dk); }

return {compute, notes, dayMoods, actIndex, moodOf, band, rangeStart,
  MIN_DAYS, SHRINK, CLEAR, SCORE, paint, setRange, toggle, word, openDay,
  get range(){ return S.range; }};
});
