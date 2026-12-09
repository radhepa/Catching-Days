/* stats.js · Catching Days · You → Stats & history
   The Stats & history page (the tiles, the week's bars, the 26 weeks of
   days, how your cycles were rated, procrastination) and the list of past
   sessions, where one opens, is renamed or deleted.

   Moved out of catching-days.html unchanged. It shares the app's globals (db,
   save, modal, esc, summarize, stat, …), so the page loads it before its main
   script, and it only calls into the app at run time. */

/* ═══════════════ STATS ═══════════════ */
function weekChart(byDay){
  let cursor=Date.now(), guard=0;
  while(fWk(cursor)!=='Mon'&&guard++<8) cursor-=DAY;
  const days=[]; for(let i=0;i<7;i++) days.push(cursor+i*DAY);
  const vals=days.map(ts=>byDay[dayKey(ts)]||0);
  const mx=Math.max(...vals,MIN), t=today();
  const bars=vals.map((v,i)=>`<div class="b ${dayKey(days[i])===t?'today':''}" style="height:${Math.max(2,v/mx*100).toFixed(1)}%" title="${dur(v)}"></div>`).join('');
  const axis=['M','T','W','T','F','S','S'].map((l,i)=>`<span style="${dayKey(days[i])===t?'color:var(--focus);font-weight:700':''}">${l}</span>`).join('');
  return {bars,axis,vals,weekMs:sum(vals,v=>v)};
}
/* Procrastination — only meaningful once assignments carry an assignedDate,
   so it renders nothing at all rather than a wall of zeros on day one.
   Included in the no-sessions branch too: this data comes from assignments,
   not sessions, so it can be worth showing before a single pomodoro exists. */
function procrastinationCard(){
  const withLead=db.assignments.filter(a=>fix(a).assignedDate&&a.due);
  if(!withLead.length) return '';
  const withStart=withLead.map(a=>({a,first:firstWorkedAt(a.id)})).filter(x=>x.first);
  const leadDays=withLead.map(a=>daysBetween(a.assignedDate,a.due)).filter(v=>v!==null);
  const startLagDays=withStart.map(({a,first})=>daysBetween(a.assignedDate,dayKey(first))).filter(v=>v!==null);
  const crunch=withStart.length
    ? withStart.filter(({a,first})=>{ const v=daysBetween(dayKey(first),a.due); return v!==null&&v<=1; }).length/withStart.length
    : null;
  const mean=arr=>arr.length?arr.reduce((x,y)=>x+y,0)/arr.length:null;
  const avgLead=mean(leadDays), avgLag=mean(startLagDays);
  const lagRatio=(avgLead&&avgLead>0&&avgLag!==null)?avgLag/avgLead:null;
  const lagCol=lagRatio===null?null:lagRatio<0.5?'var(--focus)':lagRatio<0.8?'var(--over)':'var(--bad)';
  const crunchCol=crunch===null?null:crunch<0.25?'var(--focus)':crunch<0.5?'var(--over)':'var(--bad)';
  const d1=n=>n===null?'—':(Math.round(n*10)/10)+'d';
  return `
  <div class="card" style="margin-top:16px">
    <span class="lbl">Procrastination</span>
    <div class="grid" style="grid-template-columns:repeat(3,1fr)">
      ${stat(crunch===null?'—':Math.round(crunch*100)+'%','Crunch rate',crunchCol,
         withStart.length?`started within a day of due, ${withStart.length} tracked`:'no started work tracked yet')}
      ${stat(d1(avgLag),'Avg start lag',lagCol,
         avgLag===null?'nothing started yet':'how long before you begin')}
      ${stat(d1(avgLead),'Avg lead time',null,`runway you get · ${withLead.length} with both dates`)}
    </div>
  </div>`;
}

/* ═══════════════ You · Stats & history ═══════════════ */
let statsRange='26w';
function paintStats(){
  const el=$('stats-body'); if(!el) return;
  const S=db.sessions, all=S.map(summarize);
  const byDay={}; S.forEach((s,i)=>{ const k=dayKey(s.started); byDay[k]=(byDay[k]||0)+Math.max(0,all[i].net); });
  const totalNet=Object.values(byDay).reduce((a,b)=>a+b,0);
  const first=S.length?Math.min(...S.map(s=>s.started)):null;
  const t=today(), goal=+db.settings.goal||0;
  const weekAgo=addDays(t,-6);
  const doneWk=db.assignments.filter(a=>a.done&&a.doneAt&&dayKey(a.doneAt)>=weekAgo).length;
  const overdue=db.assignments.filter(a=>!a.done&&!a.ann&&a.due&&a.due<t&&!inArchivedCls(a)&&journeyAssignmentIsActive(a)).length;
  const tile=(l,n,s,col)=>`<div class="pcard st-tile"><span class="eyebrow">${l}</span><b style="color:${col}">${n}</b><span>${s}</span></div>`;
  /* focus by week (or by day, for the week view) */
  let bars=[];
  if(statsRange==='7d'){
    for(let i=6;i>=0;i--){ const dk=addDays(t,-i); bars.push({l:i===0?'Today':['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][weekdayOf(dk)],v:Math.round((byDay[dk]||0)/MIN),cur:i===0}); }
  } else {
    const sun=addDays(t,-weekdayOf(t));
    const firstSun=first?addDays(dayKey(first),-weekdayOf(dayKey(first))):sun;
    let n=statsRange==='26w'?9:Math.max(1,Math.round(daysBetween(firstSun,sun)/7)+1);
    n=Math.min(n,26);
    for(let i=n-1;i>=0;i--){ const ws=addDays(sun,-7*i); let v=0; for(let d=0;d<7;d++) v+=byDay[addDays(ws,d)]||0;
      bars.push({l:dMini(ws).replace(/^\w+, /,''),v:Math.round(v/MIN),cur:i===0}); }
  }
  const mx=Math.max(1,...bars.map(b=>b.v));
  /* how cycles felt */
  const cyc=S.flatMap(s=>s.cycles||[]), rated=cyc.filter(c=>c.rating);
  const avg=rated.length?rated.reduce((a,c)=>a+c.rating,0)/rated.length:0;
  const dist=[5,4,3,2,1].map(r=>({r,n:rated.filter(c=>c.rating===r).length}));
  const dmx=Math.max(1,...dist.map(d=>d.n));
  let worst=null; S.forEach(s=>{ const ob=summarize(s).overBreak; if(ob>MIN&&(!worst||ob>worst.ob)) worst={ob,at:s.started}; });
  /* 26 weeks of lily pads, a column per week */
  const endSat=addDays(t,6-weekdayOf(t)), start=addDays(endSat,-181);
  const heat=[]; const months=[];
  for(let i=0;i<182;i++){ const dk=addDays(start,i), v=Math.round((byDay[dk]||0)/MIN), fut=dk>t;
    if(i%7===0){ const m=MONTH_NAMES[+dk.slice(5,7)-1]; if(!months.length||months[months.length-1]!==m) months.push(m); }
    const sz=v?12+Math.min(8,v/11):7;
    heat.push(`<div title="${dMini(dk)}${v?' · '+v+'m':''}" style="visibility:${fut?'hidden':'visible'}"><i style="width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;background:${v?(goal&&v>=goal||v>50?'radial-gradient(circle at 40% 35%,#b5cf9f,#3f774d)':'radial-gradient(circle at 40% 35%,#cfe0bf,#6f9e7a)'):dk===t?'#ec7a45':'#e6dfd1'};box-shadow:${v>50?'0 0 0 3px #f0b35a55':'none'}"></i></div>`); }
  /* session history */
  const hist=S.slice(0,statsHistN).map(s=>{ const x=summarize(s), parts=dParts(s.started);
    const warn=x.overBreak>MIN?[`break ran ${dur(x.overBreak)} over`,'#b0524a']:x.over>MIN?[`${dur(x.over)} past the bell`,'#a8762f']:['',''];
    const q=s.journal||(s.cycles||[]).map(c=>c.journal).filter(Boolean)[0]||'';
    return `<div class="pcard sh" onclick="expandSession('${s.id}')">
      <div class="d"><span>${parts.month.slice(0,3)}</span><b>${+parts.day}</b></div>
      <div class="b"><div class="h"><span class="t">${esc(s.name||'Untitled session')}</span><b>${dur(Math.max(0,x.net))}</b></div>
        <div class="m"><span>${s.focusMin||'—'} · ${s.brkMin||'—'}</span>
          <div class="cys">${(s.cycles||[]).map(c=>`<span>${pebbles(c.rating||0)}</span>`).join('')}</div>
          ${warn[0]?`<span style="color:${warn[1]}">${warn[0]}</span>`:''}</div>
        ${q?`<span class="q">“${esc(q.length>240?q.slice(0,239)+'…':q)}”</span>`:''}</div></div>`; }).join('');
  el.innerHTML=`<div class="scr" style="gap:22px">
    ${pHead('Stats &amp; history',S.length?`${S.length} session${S.length===1?'':'s'} and ${(m=>m>=60?Math.floor(m/60)+'h '+(m%60)+'m':m+'m')(Math.round(totalNet/MIN))} of focus since ${MONTH_NAMES[+dayKey(first).slice(5,7)-1]}.`:'Finish a focus session and this page fills up.',
      `<div class="co-filt">${[['7d','Week'],['26w','26 weeks'],['all','All time']].map(([k,l])=>`<button class="${statsRange===k?'on':''}" onclick="statsRange='${k}';paintStats()">${l}</button>`).join('')}</div>`)}
    <div class="st-tiles">
      ${tile('Today',dur(byDay[t]||0),goal?`of a ${goal} min goal`:'focused today','#1f2e2c')}
      ${tile('Done this week',doneWk,'tasks released into the pond','#2f7a74')}
      ${(ps=>tile('Lotus path',ps.cur+' day'+(ps.cur===1?'':'s'),!goal?'set a daily goal to start one':`days in a row at your goal · best ${ps.best}`,'#1f2e2c'))(pathState())}
      ${tile('Overdue',overdue,'in the reeds right now','#b0524a')}
    </div>
    <div class="st-two">
      <div class="pcard" style="padding:22px 24px;display:flex;flex-direction:column;gap:16px">
        <div class="pcard-h"><span class="pcard-t">Focus by ${statsRange==='7d'?'day':'week'}</span><span class="pcard-s">net minutes</span></div>
        <div class="wbars">${bars.map(b=>`<div><span class="v">${b.v?b.v+'m':''}</span>
          <i style="height:${Math.round(b.v/mx*100)}%;background:${b.cur&&!b.v?'repeating-linear-gradient(45deg,#e0d8c8 0 4px,#ebe4d6 4px 8px)':b.v?'linear-gradient(180deg,#3f9a8f,#0f3b41)':'#ebe4d6'}"></i><span class="l">${b.l}</span></div>`).join('')}</div>
      </div>
      <div class="pcard" style="padding:22px 24px;display:flex;flex-direction:column;gap:14px">
        <div class="pcard-h"><span class="pcard-t">How cycles felt</span><span class="pcard-s">${rated.length} rated${rated.length?' · avg '+avg.toFixed(1):''}</span></div>
        ${dist.map(d=>`<div class="rdist"><span class="pb">${pebbles(d.r)}</span><div class="pbar" style="flex:1;height:10px;background:#ebe4d6"><i style="width:${Math.round(d.n/dmx*100)}%"></i></div><b>${d.n}</b></div>`).join('')}
        <div style="font:400 13px/1.45 'Outfit',sans-serif;color:var(--dim);padding-top:10px;border-top:1px solid #ebe4d6">${worst?`Breaks ran ${dur(worst.ob)} past the bell on ${fMD(worst.at).replace(/(st|nd|rd|th)$/,'')}. Overruns come out of net focus.`:'No break has run over yet. Overruns come out of net focus.'}</div>
      </div>
    </div>
    <div class="pcard" style="padding:22px 24px;display:flex;flex-direction:column;gap:14px">
      <div class="pcard-h"><span class="pcard-t">Last 26 weeks</span><span class="pcard-s">each lily pad is a day · bigger pads, more focus</span></div>
      <div class="heat26">${heat.join('')}</div>
      <div style="display:flex;justify-content:space-between;font:400 12px/1 'Outfit',sans-serif;color:var(--faint)">${months.map(m=>`<span>${m}</span>`).join('')}</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:12px">
      <span class="pcard-t" style="padding:0 4px">Session history</span>
      ${S.length?`<div class="sh-grid">${hist}</div>`:'<p class="pcard-s">Nothing logged yet.</p>'}
      ${S.length>statsHistN?`<button class="pbtn" style="align-self:center;background:var(--panel);color:var(--tx);font-weight:600" onclick="statsHistN+=20;paintStats()">Show ${Math.min(20,S.length-statsHistN)} more sessions</button>`:''}
    </div></div>`;
}
let statsHistN=20;
function paintLog(){ paintStats(); }

function fmtHr(h){ return (h%12||12)+(h<12?'am':'pm'); }

function heatmap(byDay){
  const el=$('heat'); if(!el) return;
  const vals=Object.values(byDay).filter(v=>v>0), mx=Math.max(...vals,MIN);
  const cells=[];
  let cursor=Date.now(), guard=0;
  while(fWk(cursor)!=='Sat'&&guard++<8) cursor+=DAY;
  for(let i=181;i>=0;i--){
    const ts=cursor-i*DAY, k=dayKey(ts), v=byDay[k]||0;
    const lvl=v?Math.min(4,Math.ceil(v/mx*4)):0;
    const col=['#e5ecf3','rgba(111,176,125,.28)','rgba(111,176,125,.5)','rgba(111,176,125,.72)','rgba(111,176,125,.95)'][lvl];
    cells.push(`<i style="background:${col}" title="${fDate(ts)} — ${v?dur(v):'nothing'}"></i>`);
  }
  el.innerHTML=cells.join('');
}
function sparkline(all){
  const el=$('spark'); if(!el) return;
  const pts=all.map(x=>x.avg).filter(v=>v>0).slice(0,45).reverse();
  if(pts.length<2){ el.innerHTML='<p class="empty">Need at least two rated sessions.</p>'; return; }
  const W=100,H=100,n=pts.length, x=i=>(i/(n-1))*W, y=v=>H-((v-1)/4)*H;
  const line=pts.map((v,i)=>`${i?'L':'M'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const area=`M0,${H} `+pts.map((v,i)=>`L${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ')+` L${W},${H} Z`;
  const mean=sum(pts,v=>v)/n;
  el.innerHTML=`<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:132px;overflow:visible">
    <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#6fb07d" stop-opacity=".26"/><stop offset="100%" stop-color="#6fb07d" stop-opacity="0"/></linearGradient></defs>
    ${[1,2,3,4,5].map(v=>`<line x1="0" y1="${y(v)}" x2="100" y2="${y(v)}" stroke="#e3e9ee" stroke-width=".5" vector-effect="non-scaling-stroke"/>`).join('')}
    <line x1="0" y1="${y(mean)}" x2="100" y2="${y(mean)}" stroke="#c9a227" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" opacity=".65"/>
    <path d="${area}" fill="url(#fill)"/>
    <path d="${line}" fill="none" stroke="#6fb07d" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="2.4" fill="#6fb07d" vector-effect="non-scaling-stroke"/>`).join('')}
  </svg>
  <div class="row sp faint" style="font-size:11px;margin-top:7px">
    <span>oldest</span><span style="color:var(--gold)">mean ${mean.toFixed(2)}</span><span>newest</span></div>`;
}

/* ═══════════════ HISTORY ═══════════════ */
let logEditingId=null, logDraft='';
function renderLogRows(){
  const el=$('log-rows'); if(!el) return;
  const byDay={}; db.sessions.forEach(s=>{ const k=dayKey(s.started); byDay[k]=(byDay[k]||0)+summarize(s).net; });
  let lastDay=null;
  el.innerHTML=db.sessions.map(s=>{
    const k=dayKey(s.started);
    const dayLabel = k===today()?`Today · ${fDay(s.started)}`:k===dayKey(Date.now()-DAY)?`Yesterday · ${fDay(s.started)}`:fDay(s.started);
    const showDay = k!==lastDay; lastDay=k;
    const dayTotal=byDay[k];
    const daySummary=dur(dayTotal)+' focused';
    const editing=logEditingId===s.id;
    return `${showDay?`<div class="row sp" style="align-items:baseline;margin:22px 2px 8px">
        <span class="lbl" style="margin:0">${esc(dayLabel)}</span>
        <span class="faint" style="font-size:11px">${esc(daySummary)}</span>
      </div>`:''}
      <div class="row" style="gap:14px;background:var(--panel);border:1px solid ${editing?'var(--renameline)':'var(--line)'};border-radius:16px;padding:12px 14px;margin-bottom:8px">
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
          ${editing?`<input id="log-rn-inp" value="${esc(logDraft)}" autocomplete="off" placeholder="Name this session"
              style="width:100%;box-sizing:border-box;font-weight:700;font-size:14px;color:var(--tx);padding:5px 9px;border-radius:9px;border:1.5px solid var(--focus);background:var(--renamebg);outline:none"
              oninput="logDraft=this.value" onkeydown="logRenameKey(event,'${s.id}')" onblur="commitLogRename('${s.id}')">`
            :`<div style="font-weight:700;font-size:14px;color:${s.name?'var(--tx)':'var(--ghost)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer" onclick="expandSession('${s.id}')">${esc(s.name||'Untitled session')}</div>`}
          <div class="faint" style="font-size:11.5px">${Math.max(1,Math.round((s.ended-s.started)/MIN))} min · ${fTime(s.started)}</div>
        </div>
        <button class="iconbtn" title="Rename session" onclick="startLogRename('${s.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M4 20h4L20 8l-4-4L4 16v4z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="iconbtn" title="Session detail" onclick="expandSession('${s.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>`;
  }).join('');
}
function startLogRename(id){
  logEditingId=id; const s=db.sessions.find(x=>x.id===id); logDraft=s?.name||'';
  renderLogRows();
  setTimeout(()=>{ const i=$('log-rn-inp'); if(i){ i.focus(); i.select(); } },0);
}
function commitLogRename(id){
  if(logEditingId!==id) return;
  const s=db.sessions.find(x=>x.id===id); if(s){ const n=logDraft.trim(); if(n) s.name=n; }
  logEditingId=null; save(); renderLogRows();
}
function logRenameKey(e,id){
  if(e.key==='Enter'){ e.target.blur(); }
  else if(e.key==='Escape'){ logEditingId=null; renderLogRows(); }
}
function expandSession(id){
  const s=db.sessions.find(x=>x.id===id); if(!s) return;
  const x=summarize(s), att=s.assignmentIds||[];
  modal(`<div class="row" style="gap:12px;align-items:center">
      <div><h2>${esc(s.name||'Untitled session')}</h2>
      <p class="dim" style="font-size:12.5px;margin:2px 0 0">${fDay(s.started)} · ${fTime(s.started)}–${s.ended?fTime(s.ended):'—'}</p></div>
    </div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px;margin:16px 0 14px">
      ${stat(dur(x.focus),'Raw focus')}${stat('+'+dur(x.over),'Overtime','var(--over)')}
      ${stat('−'+dur(x.overBreak),'Overrun','var(--bad)')}${stat(dur(x.net),'Net')}
      ${stat(x.avg?x.avg.toFixed(2):'—','Rating')}
    </div>
    ${cycTable(s.cycles)}
    ${att.length?`<div style="margin-top:14px"><span class="lbl">Assignments (${x.done}/${att.length})</span>
      ${att.map(id2=>{ const a=asg(id2);
        const t=a?a.title:(s.cycles.flatMap(c=>c.done||[]).find(d=>d.id===id2)?.title||'(deleted)');
        const dn=s.cycles.flatMap(c=>c.done||[]).find(d=>d.id===id2);
        return `<div class="row" style="gap:8px;padding:3px 0;font-size:13px">
          <span style="color:${dn?'var(--focus)':'var(--faint)'}">${dn?'✓':'○'}</span>
          ${a?.classId?classDot(a.classId):''}
          <span style="flex:1;${dn?'':'opacity:.55'}">${esc(t)}</span>
          ${dn?`<span class="faint mono" style="font-size:11.5px">${fStamp(dn.at)}</span>`:''}</div>`;
      }).join('')}</div>`:''}
    ${s.journal?`<div style="margin-top:16px"><span class="lbl">Journal</span>
      <p style="white-space:pre-wrap;margin:0;font-size:14px;line-height:1.65">${esc(s.journal)}</p></div>`:''}
    <div class="row" style="gap:8px;margin-top:18px">
      <button class="xs ghost" onclick="closeModal();startLogRename('${s.id}')">Rename</button>
      <button class="xs danger" onclick="delSession('${s.id}')">Delete</button>
      <button class="ghost" style="margin-left:auto" onclick="closeModal()">Close</button>
    </div>`,true);
}
function delSession(id){
  modal(`<h2>Delete this session?</h2>
    <p class="dim" style="font-size:13px">Its cycles, ratings and journal go with it. Assignment completion timestamps stay.</p>
    <div class="row" style="gap:9px;margin-top:18px">
      <button class="primary" style="background:var(--bad);color:#fff" onclick="db.sessions=db.sessions.filter(s=>s.id!=='${id}');save();closeModal();paintStats()">Delete</button>
      <button class="ghost" onclick="closeModal()">Cancel</button></div>`);
}
