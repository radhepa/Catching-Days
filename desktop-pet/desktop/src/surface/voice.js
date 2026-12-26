// Pure dialogue selector. No document, network, native callbacks or file access.
function speak(q){
const V=q.view, NAME=q.toad, MEM=q.mem, peeking=q.peeking;
const short=(s,n)=>s&&s.length>n?s.slice(0,n-1)+'…':s;
const lines=()=>PET_LINES[NAME];
function state(){
  const s=V.session, ex=V.exams[0]||null;
  return {hr:V.hr,total:V.counts.total,done:V.counts.done,left:V.counts.left,overdue:V.counts.overdue,
    running:!!s,phase:s?s.phase:null,paused:!!(s&&s.paused),cycles:s?s.cycles.length:0,mins:V.mins,goal:V.settings.goal,
    next:V.day.next,now:V.day.now,exam:ex?{title:ex.title,days:ex.days}:null,peeking};
}
const RECENT=40;   // lines the toad won't say again soon (a check-up reply can use three)
function saveMem(){}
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

let text='',kind=q.kind;
if(kind==='chat')text=chatLine();
else if(kind==='remind')text=remindLine(q.data);
else if(kind==='block')text=blockLine(q.data);
else if(kind==='ask'||kind==='answer'){
 const ctx={toad:NAME,hr:V.hr,away:q.away,onBreak:!!V.session&&V.session.phase==='break',prev:MEM.ckPrev,prevDid:MEM.ckDid,first:MEM.ckDay!==V.today,weekend:[0,6].includes(new Date(V.today+'T12:00:00Z').getUTCDay())};
 if(kind==='ask') text=pick(CHECKIN.questions(ctx));
 else {const r=CHECKIN.read(q.data,ctx);kind=r.kind;text=CHECKIN.reply(r,ctx,pick);MEM.ckPrev=r.next&&'HESR'.includes(r.nextCat)?'rest':r.kind;MEM.ckDid=r.next||r.did||r.want||'';MEM.ckDay=V.today}
}else text=line(kind,q.data);
return {text:text,kind:kind,mem:MEM}
}
