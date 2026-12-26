/* panel.js · the toad's talk box
   Opens beside the toad when you tap it: the toad says something (what it
   says depends on your day, see pet-lines.js), and four places sit under it:
   Tasks (add one; today's list, the reeds, what's coming), My day (the
   planner's timeline for today), Notes (jot a sticky note onto the desktop;
   the ones afloat in the app's Sticky notes) and Focus (start a session, or
   the one that's running).
   Every change goes to the main process as an op; nothing here touches your
   data directly. */
'use strict';
(async function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const init=await window.pet.init();
let V=init.view, NAME=init.toad, MEM=init.mem||{said:{},recent:[]}, LOGIN=!!init.login, SIZE=init.size, REMIND=init.remind||0;
const REMIND_OPTS=init.remindOpts||[0,30,45,60,120];
const NAMES=init.names, TOADS=init.toads, KEEPERS=['hasu','ame','sumi','tabi','hotaru'];
const TITLES={neri:'Keeper of the Kiln',oto:'Keeper of the Reeds',kuri:'Keeper of the Roots',mame:'A Small Child of the Pond'};
/* the portrait crops: the app's own for the keepers (toads.js), close-ups for the companions */
const FACE={hasu:'-38 -88 76 76',ame:'-52 -96 104 104',tabi:'-48 -102 96 96',hotaru:'-36 -72 92 92',sumi:'-44 -86 88 88',
  neri:'-44 -92 88 88',oto:'-46 -90 92 92',kuri:'-44 -90 88 88',mame:'-38 -76 76 76'};
const MIN=60000;

function load(src,base){
  return new Promise(res=>{ const s=document.createElement('script'); s.src=(base||'')+src; s.onload=()=>res(true); s.onerror=()=>res(false); document.head.appendChild(s); });
}
await load('pet-lines.js');
await Promise.all(TOADS.map(t=>load('checkin-lines/'+t+'.js')));
await load('checkin.js');
for(const f of ['toad-art.js','toads-design/toad-art-cast.js','toad-companions.js']) await load(f,init.artBase);
try{ window.ToadArt.injectCSS(); window.ToadArt.injectCastCSS&&window.ToadArt.injectCastCSS(); window.ToadCompanions&&window.ToadCompanions.injectCSS(); }catch(e){}

const art=(name,size)=>{
  try{
    if(KEEPERS.includes(name)) return window.ToadArt.svg(name,{size,perch:'none',water:false});
    if(window.ToadCompanions&&window.ToadCompanions.has(name)) return window.ToadCompanions.svg(name,{size});
  }catch(e){}
  return '';
};
const titleOf=n=>KEEPERS.includes(n)&&window.ToadArt&&window.ToadArt.TOADS[n]?window.ToadArt.TOADS[n].title:TITLES[n]||'';
const shortTitle=n=>n==='mame'?'Child of the Pond':titleOf(n).replace(/^Keeper of the /,'');
function paintWho(){
  const pt=$('pt'); pt.innerHTML=art(NAME,52);
  const svg=pt.querySelector('svg'); if(svg&&FACE[NAME]) svg.setAttribute('viewBox',FACE[NAME]);
  $('who-n').textContent=NAMES[NAME]||NAME;
  $('who-t').textContent=titleOf(NAME);
}

/* ════════════════ what the toad says ════════════════ */
const short=(x,n)=>{ x=String(x||''); return x.length>n?x.slice(0,n-1).trimEnd()+'…':x; };
const lines=()=>(window.PET_LINES&&window.PET_LINES[NAME])||null;
let peeking=false;
function state(){
  const s=V.session, ex=V.exams[0]||null;
  return {hr:V.hr,total:V.counts.total,done:V.counts.done,left:V.counts.left,overdue:V.counts.overdue,
    running:!!s,phase:s?s.phase:null,paused:!!(s&&s.paused),cycles:s?s.cycles.length:0,mins:V.mins,goal:V.settings.goal,
    next:V.day.next,now:V.day.now,exam:ex?{title:ex.title,days:ex.days}:null,peeking};
}
const RECENT=40;   // lines the toad won't say again soon (a check-up reply can use three)
function saveMem(){ window.pet.send('mem',{said:MEM.said,recent:MEM.recent}); }
(function prune(){ const keep={}; Object.keys(MEM.said||{}).forEach(k=>{ if(k.includes(V&&V.today)) keep[k]=1; }); MEM.said=keep; MEM.recent=(MEM.recent||[]).slice(-RECENT); })();
function pick(arr){
  if(!arr||!arr.length) return '';
  const fresh=arr.filter(t=>!MEM.recent.includes(t));
  const t=(fresh.length?fresh:arr)[Math.floor(Math.random()*(fresh.length||arr.length))];
  MEM.recent.push(t); MEM.recent=MEM.recent.slice(-RECENT); saveMem();
  return t;
}
function line(kind,task){
  const l=lines(); if(!l) return '';
  const t=pick(l[kind]);
  return t.replace('{task}',short(task||'that one',24));
}
function chatLine(){
  const l=lines(); if(!l) return '';
  const s=state();
  if(peeking&&Math.random()<.6) return line('peek');
  for(const c of l.ctx||[]){
    try{
      if(!c.when(s)) continue;
      if(c.id==='peek') continue;               // the peek lines above cover it
      const key=NAME+'|'+c.id+'|'+V.today+((c.id==='focus'||c.id==='break')&&V.session?'|'+V.session.id+'|'+s.cycles:'');
      if(MEM.said[key]) continue;
      MEM.said[key]=1; saveMem();
      return c.t(s);
    }catch(e){}
  }
  return line(Math.random()<.45?'hello':'idle');
}
/* a reminder from the main process (core.reminder): the planner and tests in
   the toad's own ctx lines, tasks and the focus goal in its remind lines */
function remindLine(r){
  const l=lines(); if(!l||!r) return chatLine();
  if(r.kind==='next'||r.kind==='exam'){
    const c=(l.ctx||[]).find(x=>x.id===r.kind);
    try{ if(c) return c.t(Object.assign(state(),r.kind==='next'?{next:{title:r.title,inMin:r.inMin}}:{exam:{title:r.title,days:r.days}})); }catch(e){}
  }
  const k={today:'remindTask',late:'remindLate',tomorrow:'remindTomorrow',focus:'remindFocus'}[r.kind];
  const t=pick(l[k]); if(!t) return chatLine();
  return t.replace('{task}',short(r.title,28)).replace('{min}',String(r.left||0));
}
/* a planned block starting (main.js showBlock, core.blockStart): a task block
   gets the toad's own blockTask line, a busy one (class, gym, work) its "starting
   now" ctx line */
function blockLine(b){
  const l=lines(); if(!l||!b) return chatLine();
  if(b.kind==='task'&&!(V&&V.session)){
    const t=pick(l.blockTask); if(t) return t.replace('{task}',short(b.title,28)).replace('{min}',String(b.mins||0));
  }
  const c=(l.ctx||[]).find(x=>x.id==='next');
  try{ if(c) return c.t(Object.assign(state(),{next:{title:b.title,inMin:0}})); }catch(e){}
  return chatLine();
}
let sayT=null;
function say(text){
  const el=$('say'); clearInterval(sayT);
  const ch=[...String(text||'')];
  el.innerHTML=ch.map(c=>`<span class="off">${esc(c)}</span>`).join('');
  const spans=el.querySelectorAll('span'); let i=0;
  const ms=Math.min(2200,ch.length*16);
  if(ch.length) window.pet.send('react',{kind:'talk',ms});
  sayT=setInterval(()=>{ for(let k=0;k<2&&i<spans.length;k++,i++) spans[i].classList.remove('off'); if(i>=spans.length) clearInterval(sayT); },16);
}
$('say').addEventListener('click',()=>{ clearInterval(sayT); $('say').querySelectorAll('.off').forEach(s=>s.classList.remove('off')); });

/* ════════════════ the places ════════════════ */
let mode='chat';
/* an optional add-on (main.js loads it when its folder is there) can put a place of its own in the box */
const EXT={};
window.petExt={place:(m,html)=>{ EXT[m]=html; },go:m=>go(m),mode:()=>mode,redraw:()=>render(true),say,esc};
const CHECK='<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3L9.6 3.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function clock(ms){ const n=ms<0; ms=Math.abs(ms); const t=Math.floor(ms/1000), h=Math.floor(t/3600);
  return (n?'+':'')+(h?h+':'+String(Math.floor(t/60)%60).padStart(2,'0'):String(Math.floor(t/60)).padStart(2,'0'))+':'+String(t%60).padStart(2,'0'); }
function dur(ms){ const m=Math.round(Math.abs(ms)/MIN); return m<60?m+'m':Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m'; }
const elapsed=s=>s.paused?(s.pausedAt-s.phaseStart-(s.pausedMs||0)):(Date.now()-s.phaseStart-(s.pausedMs||0));
const fTime=ts=>new Intl.DateTimeFormat('en-US',{timeZone:V.tz,hour:'numeric',minute:'2-digit'}).format(ts);

function paintTabs(){
  const c=V.counts, s=V.session, d=V.day;
  /* four tabs share the width: the late count is a short red number, the words are in the tooltip */
  const lateN=c.overdue?`<b class="lt">${c.overdue} late</b>`:'';
  $('tab-tasks').innerHTML=!c.total&&!c.overdue?'nothing due':c.total&&!c.left?'all caught'+(c.overdue?' · '+lateN:''):
    [c.total?`${c.left} left`:'',c.overdue?(c.total?`<b class="lt">+${c.overdue}</b>`:lateN):''].filter(Boolean).join(' · ');
  $('tab-tasks').title=[c.total?`${c.left} of ${c.total} left today`:'',c.overdue?`${c.overdue} late, in the reeds`:''].filter(Boolean).join(' · ');
  $('tab-day').textContent=d.now?'now: '+d.now.title:d.next?'next '+d.next.at:'clear';
  const nn=(V.notes||[]).length;
  $('tab-notes').textContent=nn?`${nn} afloat`:'jot one';
  const ft=document.querySelector('.tabs [data-v="focus"]');
  if(s){ const rem=s.target-elapsed(s);
    $('tab-focus').textContent=s.phase==='rating'?'rate it':s.paused?'paused':(s.phase==='break'?'break ':'')+clock(rem);
    ft.classList.add('live'); }
  else { $('tab-focus').textContent=`${V.settings.focus} min`; ft.classList.remove('live'); }
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.v===mode||(b.dataset.v==='focus'&&['rate','end','break-over','setup'].includes(mode))));
}
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>{
  const v=b.dataset.v;
  /* Focus with nothing running: the toad comes out and asks (stage.js) */
  if(v==='focus'&&!V.session){ window.pet.send('focus-ritual',{}); return; }
  go(mode===v?'chat':v);
}));

function taskRow(r,extra){
  const meta=[r.cls?`<i style="background:${esc(r.color)}"></i>${esc(short(r.cls,22))}`:'',
    r.ann?'reminder':r.done?'released':r.late?`<span class="late">${r.late} day${r.late===1?'':'s'} late</span>`:r.dueLabel&&r.dueLabel!=='Today'?esc(r.dueLabel):'',
    r.est&&!r.done?`est ${r.est}m`:''].filter(Boolean).join(' · ');
  return `<div class="tk${r.done?' done':''}${r.late&&!r.done?' reed':''}${r.ann?' ann':''}" data-id="${esc(r.id)}">
    <button class="ck" title="${r.done?'Untick':'Finish it'}" aria-label="${r.done?'Untick':'Finish'} ${esc(r.title)}">${CHECK}</button>
    <div class="tk-b"><span class="tk-t">${esc(r.title)}</span>${meta?`<span class="tk-m">${meta}</span>`:''}</div></div>`;
}
let showAllReeds=false, showSoon=false;
function tasksHTML(){
  const T=V.tasks, c=V.counts;
  const today=T.today.filter(r=>!r.ann||true);
  const scored=today.filter(r=>!r.ann);
  let h=`<div class="sec"><b>Today</b><span>${scored.length?`${c.done} of ${c.total} released`:''}</span></div>`;
  if(scored.length) h+=`<div class="pips">${scored.slice(0,16).map(r=>`<i class="${r.done?'on':''}"></i>`).join('')}</div>`;
  h+=today.length?today.map(r=>taskRow(r)).join(''):`<p class="empty">Nothing due today. Pull a task onto today in the app and it shows up here.</p>`;
  if(T.reeds.length){
    const shown=showAllReeds?T.reeds:T.reeds.slice(0,4);
    h+=`<div class="sec"><b>In the reeds</b><span>${T.reeds.length} overdue</span>${T.reeds.length>4?`<button class="lnk" data-act="reeds">${showAllReeds?'Fewer':'All '+T.reeds.length}</button>`:''}</div>`;
    h+=shown.map(r=>taskRow(r)).join('');
  }
  if(T.soon.length){
    h+=`<div class="sec"><b>Coming up</b><span>next 3 days</span><button class="lnk" data-act="soon">${showSoon?'Hide':'Show '+T.soon.length}</button></div>`;
    if(showSoon) h+=T.soon.map(r=>taskRow(r)).join('');
  }
  return h;
}
function dayHTML(){
  const d=V.day, ex=V.exams;
  let h='';
  if(d.now) h+=`<div class="nowc"><i style="--c:${esc(d.now.color)}"></i><div><span>Now · until ${esc(d.now.until)}</span><b>${esc(d.now.title)}</b></div></div>`;
  else if(d.next) h+=`<div class="nowc"><i style="--c:${esc(d.next.color)}"></i><div><span>Next · ${d.next.inMin<60?'in '+d.next.inMin+' min':'at '+esc(d.next.at)}</span><b>${esc(d.next.title)}</b></div></div>`;
  const all=d.all.concat(ex.filter(x=>x.days>0).map(x=>({title:`${x.kind==='quiz'?'Quiz':'Exam'} in ${x.days} day${x.days===1?'':'s'}: ${x.title}`,color:x.color})));
  if(all.length) h+=`<div class="chips">${all.map(a=>`<span class="chip" style="--c:${esc(a.color)}" title="${esc(a.title)}"><i></i><span>${a.kind==='due'?'Due: ':''}${esc(a.title)}</span></span>`).join('')}</div>`;
  h+=`<div class="sec"><b>${esc(V.todayLabel)}</b></div>`;
  if(!d.items.length) h+=`<p class="empty">Nothing on the clock today. Plan your day in the app’s Calendar and it shows here.</p>`;
  let lined=false;
  d.items.forEach(i=>{
    if(!lined&&i.s>d.nowMin&&d.nowMin>=0&&d.nowMin<=1440){ lined=true; h+=`<div class="nowline">${esc(fTime(V.now))}</div>`; }
    h+=`<div class="ag${i.past?' past':''}${i.now?' now':''}${i.kind==='busy'?' busy':''}${i.done?' done':''}" style="--c:${esc(i.color)}">
      <span class="tm">${esc(i.range)}</span><span class="bar"></span>
      <span class="tt"><b>${esc(i.title)}</b>${i.sub?`<span>${esc(i.sub)}</span>`:''}</span></div>`;
  });
  return h;
}

/* ── adding a task (the bar above the list) ── */
const RELOAD='Reload the Catching Days tab once (it’s from before the toad could add things), then try again. Nothing’s lost: what you typed is still here.';
let addDue='plan', addCls=null, addedT=null;
/* a picked day (YYYY-MM-DD): its label, and how far off it is */
const isDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const dUtc=s=>Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10));
const daysOff=s=>Math.round((dUtc(s)-dUtc(V.today))/864e5);
const fDue=s=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'}).format(dUtc(s));
const dueBtn=([k,l])=>`<button class="opt${addDue===k?' on':''}" data-due="${k}">${l}</button>`;
/* the calendar is drawn in the card: Windows' own date popup opens behind the topmost panel */
let calOpen=false, calMonth='';
function calHTML(){
  if(!calOpen) return '';
  const y=+calMonth.slice(0,4), m=+calMonth.slice(5,7);
  const lead=new Date(Date.UTC(y,m-1,1)).getUTCDay(), n=new Date(Date.UTC(y,m,0)).getUTCDate();
  const pick=addDue==='today'?V.today:addDue==='tomorrow'?addDays(V.today,1):addDue;
  let cells='<span></span>'.repeat(lead);
  for(let d=1;d<=n;d++){
    const k=`${calMonth}-${String(d).padStart(2,'0')}`;
    cells+=`<button class="cd${k===V.today?' td':''}${k===pick?' on':''}" data-day="${k}"${k<V.today?' disabled':''}>${d}</button>`;
  }
  const name=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',year:'numeric'}).format(Date.UTC(y,m-1,1));
  return `<div class="cal"><div class="cal-h"><button class="cal-n" data-cm="-1"${calMonth<=V.today.slice(0,7)?' disabled':''} aria-label="Previous month">‹</button>
    <b>${name}</b><button class="cal-n" data-cm="1" aria-label="Next month">›</button></div>
    <div class="cal-g">${['S','M','T','W','T','F','S'].map(c=>`<i>${c}</i>`).join('')}${cells}</div></div>`;
}
const addDays=(s,n)=>new Date(dUtc(s)+n*864e5).toISOString().slice(0,10);
function paintCal(){ const w=$('cal-w'); if(w) w.innerHTML=calHTML(); }
function addBarHTML(){
  const cl=V.classes||[];
  if(addCls&&!cl.some(c=>c.id===addCls)) addCls=null;
  if(isDay(addDue)&&addDue<V.today) addDue='plan';
  return `<div class="add"><input id="add-t" maxlength="200" placeholder="Add a task…" autocomplete="off" aria-label="New task"><button class="add-go" id="add-go" disabled>Add</button></div>
    <div class="add-o" id="add-o">${[['plan','Plan today'],['today','Due today'],['tomorrow','Due tomorrow']].map(dueBtn).join('')}
    <button class="opt${isDay(addDue)?' on':''}" id="add-d" title="Pick a date">${isDay(addDue)?esc(fDue(addDue)):'Pick a date…'}</button>
    ${dueBtn(['','No date'])}<div class="cal-w" id="cal-w">${calHTML()}</div>
    ${cl.length?`<span class="opt-br"></span><button class="opt${!addCls?' on':''}" data-cls="">No class</button>${cl.map(c=>`<button class="opt${addCls===c.id?' on':''}" data-cls="${esc(c.id)}" style="--c:${esc(c.color)}" title="${esc(c.name)}"><i></i><span>${esc(short(c.name,18))}</span></button>`).join('')}`:''}</div>`;
}
function paintAddOpts(){
  document.querySelectorAll('#add-o [data-due]').forEach(b=>b.classList.toggle('on',b.dataset.due===addDue));
  const d=$('add-d'); if(d){ d.classList.toggle('on',isDay(addDue)); d.textContent=isDay(addDue)?fDue(addDue):'Pick a date…'; }
  document.querySelectorAll('#add-o [data-cls]').forEach(b=>b.classList.toggle('on',(b.dataset.cls||null)===addCls));
}
async function addTask(){
  const el=$('add-t'); if(!el) return;
  const title=el.value.replace(/\s+/g,' ').trim(); if(!title) return;
  const res=await op({k:'add',title,due:addDue,cls:addCls});
  if(res&&res.why==='reload'){ say(RELOAD); return; }
  if(!res||!res.ok) return;
  el.value=''; $('add-go').disabled=true; el.focus();
  const soonish=addDue==='tomorrow'||(isDay(addDue)&&daysOff(addDue)<=3);
  if(soonish) showSoon=true;
  const where=addDue==='plan'?'On today’s list · no deadline':addDue==='today'?'':addDue==='tomorrow'?'Added for tomorrow · under Coming up'
    :isDay(addDue)?`Added for ${fDue(addDue)} · ${soonish?'under Coming up':'it’s in the app’s Tasks'}`:'Added with no date · it’s in the app’s Tasks';
  /* where it went, in the empty field: nothing below moves when it goes */
  if(where){ el.placeholder=where; clearTimeout(addedT); addedT=setTimeout(()=>{ const x=$('add-t'); if(x) x.placeholder='Add a task…'; },4000); }
  window.pet.send('react',{kind:'done'});
  say(line('added',title));
}

/* ── sticky notes: the jot box above, the notes afloat below ── */
const NCOL=[['lilac','Lilac','#ddd0f2'],['mint','Mint','#cfeedb'],['sky','Sky','#d0e5f5'],['butter','Butter','#f7e9b5'],['peach','Peach','#f8d6c3'],['blush','Rose','#f4ccd8']];
const nhex=k=>(NCOL.find(c=>c[0]===k)||NCOL[1])[2];
let jotColor='mint';
function jotBarHTML(){
  return `<div class="jot" style="--nc:${nhex(jotColor)}"><textarea id="jot" maxlength="5000" placeholder="Jot a thought… (Ctrl+Enter sticks it on the desktop)" aria-label="New sticky note"></textarea>
    <div class="jot-r"><div class="sw">${NCOL.map(([k,l,h])=>`<button class="${k===jotColor?'on':''}" data-jc="${k}" title="${l}" aria-label="${l}" style="background:${h}"></button>`).join('')}</div>
    <button class="jot-go" id="jot-go" disabled>Stick it</button></div></div>`;
}
async function stickJot(){
  const el=$('jot'); if(!el) return;
  const text=el.value.trim(); if(!text) return;
  const res=await op({k:'note',act:'add',text,color:jotColor,desk:true});
  if(res&&res.why==='reload'){ say(RELOAD); return; }
  if(!res||!res.ok) return;
  el.value=''; $('jot-go').disabled=true; el.focus();
  window.pet.send('react',{kind:'done'});
  say(line('noted'));
}
const fDay=ts=>ts?new Intl.DateTimeFormat('en-US',{timeZone:V.tz,month:'short',day:'numeric'}).format(ts):'';
function notesHTML(){
  const N=V.notes||[], desk=new Set(V.desk||[]);
  let h=`<div class="sec"><b>Afloat</b><span>${N.length?`${N.length} note${N.length===1?'':'s'} · ${desk.size} on the desktop`:''}</span><button class="lnk" data-act="note-blank">Blank note</button></div>`;
  if(!N.length) return h+`<p class="empty">No notes afloat. Jot one above and it sticks to your desktop, and in the app’s Sticky notes.</p>`;
  h+=N.slice(0,30).map(n=>{ const on=desk.has(n.id);
    return `<div class="nt" data-nid="${esc(n.id)}" style="--c:${nhex(n.color)}" title="${on?'Show it':'Put it on the desktop'}">
      <div class="nt-t">${esc(n.text)}</div>
      <div class="nt-m">${on?'<span class="desk">On the desktop</span> · ':''}<span>${esc(fDay(n.created))}</span>
        ${on?`<button class="lnk" data-nact="hide">Take off</button>`:`<button class="lnk" data-nact="show">Put on desktop</button>`}
        <button class="lnk" data-nact="settle" title="Archive it: still readable in Sticky notes">Settle</button></div></div>`; }).join('');
  if(N.length>30) h+=`<p class="empty">And ${N.length-30} more in the app’s Sticky notes.</p>`;
  return h;
}

/* ── focus ── */
const RHY=[['gentle','Gentle',15,3],['classic','Classic',25,5],['deep','Deep',50,10],['custom','Custom',null,null]];
let setF=null, setB=null, setK=null, pickIds=new Set(), pickAll=false;
function focusSetupHTML(){
  if(setF==null){ setF=V.settings.focus; setB=V.settings.brk; setK=(RHY.find(r=>r[2]===setF&&r[3]===setB)||['custom'])[0]; }
  const T=V.tasks, seen=new Set(), cand=[];
  T.today.concat(T.reeds,T.soon,T.open).forEach(r=>{ if(!r.done&&!r.ann&&!seen.has(r.id)){ seen.add(r.id); cand.push(r); } });
  const shown=pickAll?cand.slice(0,14):cand.slice(0,3);
  const goal=V.settings.goal, pct=goal?Math.min(100,Math.round(V.mins/goal*100)):0;
  return `<div class="sec"><b>Rhythm</b><span>focus · break</span></div>
    <div class="pre">${RHY.map(([k,n,f,b])=>`<button class="${setK===k?'on':''}" data-rhy="${k}"><b>${n}</b><span>${f?f+' · '+b:setF+' · '+setB}</span></button>`).join('')}</div>
    ${setK==='custom'?`<div class="btns"><button data-step="f-5">− focus</button><button data-step="f5">+ focus</button><button data-step="b-1">− break</button><button data-step="b1">+ break</button></div>`:''}
    <button class="go" data-act="begin">Start focusing · ${setF} min${pickIds.size?` · ${pickIds.size} task${pickIds.size===1?'':'s'}`:''}</button>
    ${goal?`<div class="lotus"><div class="bar"><i style="width:${pct}%"></i></div><span>${V.mins} / ${goal} min today</span></div>`:''}
    <div class="sec"><b>Bring tasks in</b><span>optional · ${pickIds.size} picked</span></div>
    ${shown.map(r=>`<button class="pk${pickIds.has(r.id)?' on':''}" data-pick="${esc(r.id)}"><span class="pk-ck">${pickIds.has(r.id)?'✓':''}</span>
      <span class="tk-b"><span class="tk-t">${esc(r.title)}</span><span class="tk-m">${r.cls?`<i style="background:${esc(r.color)}"></i>${esc(short(r.cls,22))} · `:''}${r.late?`<span class="late">${r.late}d late</span>`:esc(r.dueLabel||'no date')}</span></span></button>`).join('')||'<p class="empty">Nothing open. You can still just focus.</p>'}
    ${cand.length>3?`<button class="lnk" data-act="pickall" style="margin:2px 0 6px">${pickAll?'Show fewer':'Show more tasks'}</button>`:''}`;
}
function runHTML(){
  const s=V.session, brk=s.phase==='break';
  const tasks=(s.assignmentIds||[]).map(id=>V.tasks.today.concat(V.tasks.reeds,V.tasks.soon,V.tasks.open).find(r=>r.id===id)).filter(Boolean);
  const btn2=brk?['break-end','Back to focus']:s.phase==='rating'?['rate-now','Rate it']:['rate-now','Break now'];
  return `<div class="run${brk?' brk':''}" id="run">
      <div class="ph" id="r-ph"></div><div class="clk" id="r-clk"></div><div class="sub" id="r-sub"></div>
      <div class="rbar"><i id="r-bar"></i></div></div>
    <div class="btns">
      ${s.phase==='rating'?'':`<button data-act="${s.paused?'resume':'pause'}">${s.paused?'Resume':'Pause'}</button>`}
      <button class="pri" data-act="${btn2[0]}">${btn2[1]}</button>
      <button class="end" data-act="end">End</button></div>
    ${tasks.length?`<div class="sec"><b>This session</b><span>tick one to release it</span></div>${tasks.map(r=>taskRow(r)).join('')}`:''}`;
}
function tickRun(){
  const s=V.session; if(!s||!$('r-clk')) return;
  const e=elapsed(s), rem=s.target-e, brk=s.phase==='break', over=rem<0;
  const put=(id,v)=>{ const el=$(id); if(el&&el.textContent!==v) el.textContent=v; };
  put('r-ph',s.phase==='rating'?'Rate the block':brk?(over?'Break overrun':'Break'):s.paused?'Paused':over?'Overtime':'Focus');
  put('r-clk',s.phase==='rating'?'·':clock(rem));
  const n=s.cycles.length+(brk?0:1);
  put('r-sub',s.phase==='rating'?'Tell me how it went':brk?(over?'counting against you · back when you can':'rest · the water is still')
    :`Cycle ${Math.max(1,n)} · started ${fTime(s.started)}`+(over?` · break now worth ${dur(e*s.ratio)}`:''));
  const b=$('r-bar'); if(b) b.style.width=(Math.max(0,Math.min(1,e/Math.max(1,s.target)))*100).toFixed(2)+'%';
}
let rateVal=0;
const WORDS=['','Scattered','Patchy','Okay','Locked in','Flow state'];
function rateHTML(end){
  const s=V.session; if(!s) return '<p class="empty">No session running.</p>';
  const inFocus=s.phase==='focus'||s.phase==='rating';
  const actual=s.phase==='rating'&&s.pending?s.pending.actual:inFocus?Math.max(1000,elapsed(s)):0;
  const earned=Math.round(actual*s.ratio);
  const n=s.phase==='rating'&&s.pending?s.pending.n:s.cycles.length+1;
  let h='<div class="rate">';
  if(inFocus){
    h+=`<h3>${end?'Last block':'Cycle '+n+' done'}</h3><p>${dur(actual)} focused → <b>${dur(earned)} break earned</b></p>
      <div class="peb">${[1,2,3,4,5].map(i=>`<button class="${rateVal===i?'on':''}" data-rate="${i}" title="${WORDS[i]}">${i}</button>`).join('')}</div>
      <div class="pw" id="pw">${WORDS[rateVal]||'How focused were you?'}</div>`;
    if(!end) h+=`<div class="fld"><span>Cycle note · optional</span><textarea id="cj" placeholder="What happened in these ${dur(actual)}?"></textarea></div>`;
  } else h+=`<h3>Wrap up</h3>`;
  if(end){
    const sm=summ(s);
    h+=`<p style="margin-top:8px">${sm.cycles} cycle${sm.cycles===1?'':'s'} · ${dur(sm.net+(inFocus?actual:0))} of focus</p>
      <div class="fld"><span>Name · optional</span><input id="sn" maxlength="80" placeholder="${esc(s.name||'Study session')}"></div>
      <div class="fld"><span>Session journal · optional</span><textarea id="sj" placeholder="What worked? What pulled you away?"></textarea></div>
      <button class="go" data-act="finish">Save session</button>
      <button class="lnk" data-act="back-run" style="display:block;margin:2px auto 6px">Back to the timer</button>`;
  } else h+=`<button class="go" data-act="start-break" ${rateVal?'':'disabled'}>Start break</button>`;
  return h+'</div>';
}
function summ(s){ const c=s.cycles||[]; const f=c.reduce((x,y)=>x+(y.actual||0),0), ob=c.reduce((x,y)=>x+(y.overBreak||0),0); return {cycles:c.length,net:f-ob}; }
function breakOverHTML(){
  return `<div class="btns" style="margin-top:10px"><button class="pri" data-act="break-end">Back to focus</button><button class="end" data-act="end">End session</button></div>`;
}
/* ── a planned block starting: Focus on it, or not now ── */
let BLK=null;
function blockHTML(){
  const b=BLK; if(!b) return '<p class="empty">Nothing starting right now.</p>';
  let h=`<div class="nowc"><i style="--c:${esc(b.color)}"></i><div><span>${b.kind==='task'?'Time for':'Starting now'} · ${esc(b.range)}</span><b>${esc(b.title)}</b></div></div>`;
  if(b.focus&&!V.session) h+=`<button class="go" data-act="blk-focus">Focus on it</button>
    <button class="lnk" data-act="blk-later" style="display:block;margin:2px auto 6px">Not now</button>`;
  else h+=`<div class="btns"><button class="pri" data-act="blk-later">${V.session?'Back to it':'Okay'}</button>${V.session?'<button data-act="blk-run">See the timer</button>':''}</div>`;
  return h;
}
/* ── check-ups: the toad asks what you're up to, reads the answer, answers back, keeps it in the Journal ── */
let ckEvery=init.checkEvery, ckAway=false, ckSaid='', ckT=null;
const CK_OPTS=init.checkOpts||[0,15,30,45,60,90,120];
const ckName=m=>m?m<60?m+'m':m/60+'h':'Off';
const hourNow=()=>+new Intl.DateTimeFormat('en-US',{timeZone:V.tz,hour:'numeric',hourCycle:'h23'}).format(Date.now());
const weekend=()=>/^(Sat|Sun)/.test(new Intl.DateTimeFormat('en-US',{timeZone:V.tz,weekday:'short'}).format(Date.now()));
const ckCtx=()=>({toad:NAME,hr:hourNow(),away:ckAway,onBreak:!!(V.session&&V.session.phase==='break'),prev:MEM.ckPrev,prevDid:MEM.ckDid,
  first:MEM.ckDay!==V.today,weekend:weekend()});
function checkupHTML(){
  if(ckSaid) return `<p class="empty">${esc(ckSaid)}</p>
    <div class="btns"><button class="pri" data-act="ck-close">Okay</button></div>`;
  return `<div class="fld"><input id="ck-t" maxlength="500" placeholder="I’m…" autocomplete="off" aria-label="What you’re doing"></div>
    <div class="btns"><button class="pri" data-act="ck-send" id="ck-go" disabled>Tell ${esc(NAMES[NAME])}</button><button data-act="ck-close">Not now</button></div>`;
}
async function checkupSend(){
  const el=$('ck-t'); if(!el) return;
  const text=el.value.replace(/\s+/g,' ').trim(); if(!text) return;
  const ctx=ckCtx(), r=window.CHECKIN.read(text,ctx);
  const res=await op({k:'checkin',text,kind:r.kind});
  if(res&&res.why==='reload'){ say('Reload the Catching Days tab once (it’s from before check-ups), then tell me again. What you typed is still here.'); return; }
  if(!res||!res.ok) return;
  clearTimeout(ckT);
  say(window.CHECKIN.reply(r,ctx,pick));
  if(['switched','resisted','finished','turnaround'].includes(r.kind)) window.pet.send('react',{kind:'done'});
  MEM.ckPrev=r.next&&'HESR'.includes(r.nextCat)?'rest':r.kind; MEM.ckDid=r.next||r.did||r.want||''; MEM.ckDay=V.today;
  window.pet.send('mem',{ckPrev:MEM.ckPrev,ckDid:MEM.ckDid,ckDay:MEM.ckDay});
  ckSaid=V.appOpen?'Kept in your Journal, under Check-ins.':'Kept for your Journal. It lands under Check-ins when you open Catching Days.';
  render(true);
}
function settingsHTML(){
  return `<div class="sec"><b>Check-ups</b><span>${ckEvery?esc(NAMES[NAME])+' asks what you’re up to':'off'}</span></div>
    <div class="seg">${CK_OPTS.map(m=>`<button class="${ckEvery===m?'on':''}" data-ck="${m}">${ckName(m)}</button>`).join('')}</div>
    <div class="sec"><b>Your desktop toad</b></div>
    <div class="grid9">${TOADS.map(t=>`<button class="${t===NAME?'on':''}" data-toad="${t}"><span class="fig">${art(t,64)}</span><b>${esc(NAMES[t])}</b><span>${esc(shortTitle(t))}</span></button>`).join('')}</div>
    <div class="sec"><b>Size</b></div>
    <div class="seg">${[['s','Small'],['m','Medium'],['l','Large']].map(([k,l])=>`<button class="${SIZE===k?'on':''}" data-size="${k}">${l}</button>`).join('')}</div>
    <div class="sec"><b>Reminders</b><span>between sessions, 8 AM – 10 PM</span></div>
    <div class="seg">${REMIND_OPTS.map(m=>`<button class="${REMIND===m?'on':''}" data-remind="${m}">${m?m<60?m+'m':m/60+'h':'Off'}</button>`).join('')}</div>
    <label class="row"><input type="checkbox" id="login" ${LOGIN?'checked':''}> ${esc(init.loginLabel||'Start with Windows')}</label>
    <button class="wide" data-act="open-app">Open Catching Days</button>
    <button class="wide quiet" data-act="quit">Put the toad away (quit)</button>`;
}

let bodySig='';
function render(force){
  paintTabs();
  const b=$('body'); let h='';
  if(mode==='tasks') h=tasksHTML();
  else if(mode==='day') h=dayHTML();
  else if(mode==='notes') h=notesHTML();
  else if(mode==='focus'||mode==='setup') h=V.session?runHTML():focusSetupHTML();
  else if(mode==='rate') h=V.session?rateHTML(false):focusSetupHTML();
  else if(mode==='end') h=V.session?rateHTML(true):focusSetupHTML();
  else if(mode==='break-over') h=V.session?breakOverHTML():'';
  else if(mode==='settings') h=settingsHTML();
  else if(mode==='checkup') h=checkupHTML();
  else if(mode==='block') h=blockHTML();
  else if(EXT[mode]) h=EXT[mode]();
  /* redraw only when it changed (keeps your scroll, your hover, anything typed) */
  const sig=mode+'|'+h.replace(/id="(r-clk|r-sub|r-ph)"[^<]*/g,'');
  if(!force&&sig===bodySig) { tickRun(); return; }
  if(['rate','end'].includes(mode)&&!force&&b.querySelector('textarea,input:not([type=checkbox])')&&bodySig.startsWith(mode+'|')) return;
  const top=b.scrollTop; bodySig=sig; b.innerHTML=h; b.scrollTop=top;
  tickRun();
}
let barMode='';
function paintBar(){
  const want=mode==='tasks'?'tasks':mode==='notes'?'notes':'';
  if(want===barMode) return;
  barMode=want;
  const b=$('bar'); b.classList.remove('open');
  b.innerHTML=want==='tasks'?addBarHTML():want==='notes'?jotBarHTML():'';
}
function go(m){
  mode=m; showAllReeds=false; rateVal=(m==='rate'||m==='end')?rateVal:0;
  paintBar();
  render(true);
  $('body').scrollTop=0;
}

/* ════════════════ clicks ════════════════ */
async function op(o){ try{ return await window.pet.op(o); }catch(e){ return {ok:false}; } }
const bar=$('bar');
/* the options stay put while you click them: they never take the focus from the field */
bar.addEventListener('mousedown',e=>{ if(e.target.closest('.opt,.add-go,.cal,[data-jc],.jot-go')) e.preventDefault(); });
bar.addEventListener('click',e=>{
  const d=e.target.closest('[data-due]'); if(d){ addDue=d.dataset.due; calOpen=false; paintCal(); paintAddOpts(); return; }
  const c=e.target.closest('[data-cls]'); if(c){ addCls=c.dataset.cls||null; paintAddOpts(); return; }
  if(e.target.closest('#add-d')){
    calOpen=!calOpen; calMonth=(isDay(addDue)?addDue:V.today).slice(0,7); paintCal(); return;
  }
  const cm=e.target.closest('[data-cm]');
  if(cm){ calMonth=new Date(Date.UTC(+calMonth.slice(0,4),+calMonth.slice(5,7)-1+(+cm.dataset.cm),1)).toISOString().slice(0,7); paintCal(); return; }
  /* a day from the calendar: today and tomorrow light their own buttons */
  const dy=e.target.closest('[data-day]');
  if(dy){ const n=daysOff(dy.dataset.day); addDue=n===0?'today':n===1?'tomorrow':dy.dataset.day; calOpen=false; paintCal(); paintAddOpts(); return; }
  if(e.target.closest('#add-go')){ addTask(); return; }
  const j=e.target.closest('[data-jc]');
  if(j){ jotColor=j.dataset.jc; bar.querySelectorAll('[data-jc]').forEach(b=>b.classList.toggle('on',b===j)); const w=bar.querySelector('.jot'); if(w) w.style.setProperty('--nc',nhex(jotColor)); return; }
  if(e.target.closest('#jot-go')){ stickJot(); return; }
});
bar.addEventListener('input',e=>{
  if(e.target.id==='add-t'){ $('add-go').disabled=!e.target.value.trim(); bar.classList.add('open'); }
  if(e.target.id==='jot') $('jot-go').disabled=!e.target.value.trim();
});bar.addEventListener('focusin',e=>{ if(e.target.id==='add-t') bar.classList.add('open'); });
bar.addEventListener('focusout',e=>{ if(e.target.id==='add-t'&&!e.target.value.trim()) bar.classList.remove('open'); });
bar.addEventListener('keydown',e=>{
  if(e.target.id==='add-t'&&e.key==='Enter'){ e.preventDefault(); addTask(); }
  if(e.target.id==='jot'&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){ e.preventDefault(); stickJot(); }
});
$('body').addEventListener('click',async e=>{
  const t=e.target;
  const ck=t.closest('.ck');
  if(ck){
    const row=ck.closest('.tk'), id=row.dataset.id;
    const all=V.tasks.today.concat(V.tasks.reeds,V.tasks.soon,V.tasks.open), r=all.find(x=>x.id===id); if(!r) return;
    const on=!row.classList.contains('done');
    row.classList.toggle('done',on);
    const lastOne=on&&!r.ann&&V.tasks.today.some(x=>x.id===id)&&V.counts.left===1;
    const res=await op({k:'task',aid:id,on});
    if(!res||!res.ok){ row.classList.toggle('done',!on); return; }
    window.pet.send('react',{kind:lastOne?'allDone':on?'done':'undone'});
    say(lastOne?line('allDone'):on?line('done',r.title):line('undone'));
    return;
  }
  const na=t.closest('[data-nact]'), nt=t.closest('.nt');
  if(nt){
    const nid=nt.dataset.nid, k=na?na.dataset.nact:'show';
    if(k==='show') window.pet.send('note-show',nid);
    else if(k==='hide') window.pet.send('note-hide',nid);
    else if(k==='settle'){ const r=await op({k:'note',act:'archive',nid}); if(r&&r.ok){ nt.remove(); say(line('settled')); } }
    return;
  }
  const a=t.closest('[data-act]'); const act=a&&a.dataset.act;
  if(act==='note-blank'){ window.pet.send('note-new',jotColor); return; }
  if(act==='reeds'){ showAllReeds=!showAllReeds; render(true); return; }
  if(act==='soon'){ showSoon=!showSoon; render(true); return; }
  if(act==='pickall'){ pickAll=!pickAll; render(true); return; }
  if(act==='begin'){
    /* the toad still asks first; it starts the session after its 3, 2, 1 */
    window.pet.send('focus-ritual',{f:setF,b:setB,ids:[...pickIds]});
    pickIds=new Set();
    return;
  }
  if(act==='pause'||act==='resume'){ await op({k:'focus',act}); return; }
  if(act==='rate-now'){ rateVal=0; go('rate'); return; }
  if(act==='start-break'){
    if(!rateVal) return;
    const j=$('cj')?$('cj').value.trim():'';
    const res=await op({k:'focus',act:'rate',r:rateVal,j});
    if(res&&res.ok){ rateVal=0; go('focus'); window.pet.send('react',{kind:'done'}); say(line('breakStart')); }
    return;
  }
  if(act==='break-end'){ const res=await op({k:'focus',act:'break-end'}); if(res&&res.ok){ go('focus'); say(line('focusStart')); } return; }
  if(act==='end'){ rateVal=0; go('end'); return; }
  if(act==='back-run'){ go('focus'); return; }
  if(act==='finish'){
    const s=V.session, inFocus=s&&(s.phase==='focus'||s.phase==='rating');
    const res=await op({k:'focus',act:'finish',r:inFocus?(rateVal||null):undefined,name:$('sn')?$('sn').value.trim():'',j:$('sj')?$('sj').value.trim():''});
    if(res&&res.ok){ rateVal=0; go('chat'); window.pet.send('react',{kind:'sessionEnd'}); say(line('sessionEnd')); }
    return;
  }
  if(act==='ck-send'){ checkupSend(); return; }
  if(act==='blk-focus'){
    const b=BLK; if(!b) return;
    window.pet.send('focus-ritual',{ids:b.aid?[b.aid]:[],name:b.name||''});
    return;
  }
  if(act==='blk-later'){ window.pet.send('panel-close'); return; }
  if(act==='blk-run'){ go('focus'); return; }
  if(act==='ck-close'){ clearTimeout(ckT); window.pet.send('panel-close'); return; }
  const ckb=t.closest('[data-ck]');
  if(ckb){ ckEvery=+ckb.dataset.ck; window.pet.send('set-checkup',ckEvery); render(true); return; }
  if(act==='open-app'){ window.pet.send('open-app'); return; }
  if(act==='quit'){ window.pet.send('quit'); return; }
  const rh=t.closest('[data-rhy]');
  if(rh){ const r=RHY.find(x=>x[0]===rh.dataset.rhy); setK=r[0]; if(r[2]){ setF=r[2]; setB=r[3]; } render(true); return; }
  const st=t.closest('[data-step]');
  if(st){ const k=st.dataset.step; if(k[0]==='f') setF=Math.max(5,Math.min(180,setF+ +k.slice(1))); else setB=Math.max(1,Math.min(90,setB+ +k.slice(1))); render(true); return; }
  const pk=t.closest('[data-pick]');
  if(pk){ const id=pk.dataset.pick; pickIds.has(id)?pickIds.delete(id):pickIds.add(id); render(true); return; }
  const rt=t.closest('[data-rate]');
  if(rt){ rateVal=+rt.dataset.rate; document.querySelectorAll('.peb button').forEach(b=>b.classList.toggle('on',+b.dataset.rate===rateVal));
    const pw=$('pw'); if(pw) pw.textContent=WORDS[rateVal]; const sb=document.querySelector('[data-act="start-break"]'); if(sb) sb.disabled=false; return; }
  const td=t.closest('[data-toad]');
  if(td){ window.pet.send('set-toad',td.dataset.toad); return; }
  const sz=t.closest('[data-size]');
  if(sz){ SIZE=sz.dataset.size; window.pet.send('set-size',SIZE); render(true); return; }
  const rm=t.closest('[data-remind]');
  if(rm){ REMIND=+rm.dataset.remind; window.pet.send('set-remind',REMIND); render(true); return; }
});
$('body').addEventListener('input',e=>{ if(e.target.id==='ck-t'){ $('ck-go').disabled=!e.target.value.trim(); clearTimeout(ckT); } });
$('body').addEventListener('keydown',e=>{ if(e.target.id==='ck-t'&&e.key==='Enter'){ e.preventDefault(); checkupSend(); } });
$('body').addEventListener('change',e=>{ if(e.target.id==='login'){ LOGIN=e.target.checked; window.pet.send('set-login',LOGIN); } });
$('b-x').addEventListener('click',()=>window.pet.send('panel-close'));
$('b-set').addEventListener('click',()=>go(mode==='settings'?'chat':'settings'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){ e.preventDefault(); window.pet.send('panel-close'); return; }
  const typing=e.target&&e.target.matches&&e.target.matches('input,textarea');
  if(!typing&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='n'){ e.preventDefault(); window.pet.send('note-new',jotColor); return; }
  if(!typing&&(mode==='rate'||mode==='end')&&/^[1-5]$/.test(e.key)){ const b=document.querySelector(`[data-rate="${e.key}"]`); if(b) b.click(); }
});
/* the toad's window activates this one when you click into it, even after a quiet open */
document.addEventListener('mousedown',()=>window.pet.send('panel-pin'));

/* ════════════════ footer ════════════════ */
function paintFoot(){
  const f=$('ft');
  f.className='ft'+(V.appOpen?' on':'');
  const wait=V.pending;
  f.innerHTML=`<i></i><span>${V.appOpen?(wait?'Catching Days is open · catching up…':'Catching Days is open · it all lands right away')
    :(wait?`${wait} change${wait===1?'':'s'} saved · ${wait===1?'it lands':'they land'} when you open Catching Days`:'Catching Days is closed · anything you do here waits for it')}</span>
    ${V.appOpen?'':'<button class="lnk" id="ft-open">Open</button>'}`;
  const o=$('ft-open'); if(o) o.onclick=()=>window.pet.send('open-app');
}

/* ════════════════ sizing: the window fits the card ════════════════
   and the card fits the screen: on a short one the list scrolls sooner,
   so the bar and the footer are never cut off below the window */
let maxH=0;
function fitMain(){
  const m=$('body'); if(!maxH||!m) return;
  const other=$('card').offsetHeight-m.offsetHeight;
  const h=Math.max(150,Math.min(430,maxH-48-other))+'px';
  if(m.style.maxHeight!==h) m.style.maxHeight=h;
}
new ResizeObserver(()=>{ fitMain(); window.pet.send('panel-height',$('card').offsetHeight+48); }).observe($('card'));
window.pet.on('side',d=>{ if(d&&d.maxH){ maxH=d.maxH; fitMain(); } });

/* ════════════════ messages ════════════════ */
window.pet.on('view',v=>{
  const hadSession=!!(V&&V.session); V=v;
  if(hadSession&&!V.session&&['rate','end','break-over'].includes(mode)) mode='chat';
  if(barMode==='tasks'&&!$('add-t').value&&document.activeElement!==$('add-t')){ barMode=''; paintBar(); }   // new classes show up
  render(false); paintFoot();
});
window.pet.on('toad',t=>{ NAME=t.name; paintWho(); say(line('choose')); if(mode==='settings') render(true); });
window.pet.on('open',o=>{
  peeking=!!o.peeking;
  const m=o.mode||'chat';
  if(o.reason==='block') BLK=o.block||null;
  rateVal=0; barMode=''; addDue='plan'; addCls=null; calOpen=false; ckSaid=''; ckAway=!!o.away; clearTimeout(ckT);
  go(m);
  if(m==='checkup'){
    setTimeout(()=>{ const i=$('ck-t'); if(i) i.focus(); },60);
    /* asked while you were busy elsewhere and never answered: it quietly goes again */
    if(o.reason==='checkup') ckT=setTimeout(()=>{ if(mode==='checkup'&&!ckSaid&&!($('ck-t')&&$('ck-t').value.trim())) window.pet.send('panel-close'); },4*MIN);
    say(pick(window.CHECKIN.questions(ckCtx())));
    paintFoot();
    const c=$('card'); c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
    return;
  }
  if(o.add&&$('add-t')) setTimeout(()=>{ const i=$('add-t'); if(i) i.focus(); },60);
  if(m==='notes'&&$('jot')) setTimeout(()=>{ const i=$('jot'); if(i) i.focus(); },60);
  if(o.reason==='block') say(blockLine(BLK));
  else if(o.reason==='remind') say(remindLine(o.remind));
  else if(o.reason==='bell') say(line('bell'));
  else if(o.reason==='breakOver') say(line('breakOver'));
  else if(m==='chat') say(chatLine());
  else say(line('hello'));
  paintFoot();
  const c=$('card'); c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
});
window.pet.on('checkup',d=>{ ckEvery=d.every; if(mode==='settings') render(true); });
window.pet.on('remind-set',m=>{ REMIND=+m||0; if(mode==='settings') render(true); });
window.pet.on('closed',()=>{ $('card').classList.remove('show'); clearInterval(sayT); });

setInterval(()=>{ if(V&&V.session&&!document.hidden){ tickRun(); paintTabs(); } },250);
paintWho(); render(true); paintFoot();
if(init.ext) await load(init.ext);
})();
