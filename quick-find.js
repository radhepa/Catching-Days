/* quick-find.js · Catching Days · Ctrl+K: one box that finds anything
   Tasks, tests, projects, journeys, journal pages, sticky notes, past sessions
   and the screens themselves. Arrows and Enter open a result. A line that
   isn't there yet can be added as a task from the same box, read the way the
   quick-add boxes read it (quick-add.js). */
const QF_SCREENS=[['daily','Today'],['cal','Calendar','planner schedule'],['run','Focus','timer pomodoro'],['asg','Tasks','assignments homework'],['jrn','Journeys','habits'],
  ['proj','Projects'],['dia:cal','Journal','diary entries'],['dia:vault','Vault','topics'],['dia:insights','Insights','mood'],['stk','Sticky notes'],
  ['stats','Stats & history','sessions'],['coll','Collection','fish toads'],['set','Settings','backup sync export']];
const QF_MAX=30;
let _qf=[], _qfAt=0;

/* every word has to be in the title or the smaller print; the start of the
   title counts most, then the start of a word. 0 means no match */
function qfScore(title,more,words){
  const t=String(title||'').toLowerCase(), all=t+'\n'+String(more||'').toLowerCase();
  let n=0;
  for(const w of words){
    const at=all.indexOf(w); if(at<0) return 0;
    n+=t.startsWith(w)?6:(' '+t).includes(' '+w)?4:t.includes(w)?2:1;
  }
  return n;
}
const qfWords=q=>String(q||'').toLowerCase().split(/\s+/).filter(Boolean);
/* {kind, title, note, go}, best first */
function qfResults(q){
  const words=qfWords(q), out=[];
  const add=(kind,title,note,more,boost,go)=>{ const s=words.length?qfScore(title,more,words):0; if(s) out.push({kind,title,note,go,s:s+boost}); };
  if(!words.length){
    const next=db.assignments.filter(a=>!a.done&&!a.ann&&!inArchivedCls(a)&&journeyAssignmentIsActive(a)).sort((a,b)=>(doScore(b)||0)-(doScore(a)||0)).slice(0,4);
    return next.map(a=>({kind:'Task',title:a.title,note:qfTaskNote(a),go:()=>asgModal(a.id)}))
      .concat(QF_SCREENS.map(([k,n])=>({kind:'Go to',title:n,note:'',go:()=>navOpen(k)})));
  }
  QF_SCREENS.forEach(([k,n,more])=>add('Go to',n,'',more,2,()=>navOpen(k)));
  db.assignments.forEach(a=>add(a.ann?'Announcement':a.done?'Finished':'Task',a.title,qfTaskNote(a),clsName(a.classId)+' '+(a.notes||''),a.done?0:3,()=>asgModal(a.id)));
  db.exams.forEach(x=>add(x.kind==='quiz'?'Quiz':'Exam',x.title,[clsShort(x.classId),x.examDate&&dMini(x.examDate)].filter(Boolean).join(' · '),clsName(x.classId)+' '+(x.notes||''),x.done?0:3,()=>examModal(x.id)));
  activeClasses().forEach(c=>add('Class',c.name,'its tasks','',1,()=>{ asgFilter.cls=c.id; asgFilter.q=''; navOpen('asg'); }));
  (db.projects||[]).forEach(p=>add('Project',p.name,'',(p.goal||'')+' '+(p.kind||''),3,()=>{ navOpen('proj'); PJ.open(p.id); }));
  db.journeys.forEach(j=>add('Journey',j.name,'',(j.habits||[]).map(h=>h.name).join(' '),1,()=>navOpen('jrn')));
  (db.diary||[]).forEach(e=>{ const l=JournalCore.lead(e); add('Journal',l.title||'Untitled',dMini(e.date),e.body,0,()=>{ diaCal=e.date.slice(0,7); diaSel=e.date; diaEntrySel=e.id; navOpen('dia:cal'); diaReveal('.jr-panel'); }); });
  (db.stickies||[]).forEach(s=>add('Sticky note',String(s.text||'').split('\n')[0],s.archived?'put away':'',s.text,0,()=>navOpen('stk')));
  db.sessions.forEach(s=>s.name&&add('Session',s.name,dMini(dayKey(s.started)),s.journal,-1,()=>{ navOpen('stats'); expandSession(s.id); }));
  return out.sort((a,b)=>b.s-a.s).slice(0,QF_MAX);
}
function qfTaskNote(a){ return [a.classId&&clsShort(a.classId),a.done?'done '+dMini(dayKey(a.doneAt||a.created)):a.due&&(dDelta(a.due)<0?dRel(a.due):'due '+dMini(a.due))].filter(Boolean).join(' · '); }

function quickFind(){
  if($('qf-q')){ closeModal(); return; }
  modal(`<div class="qf"><input id="qf-q" data-live type="text" placeholder="Find anything, or type a new task" autocomplete="off" spellcheck="false"
      role="combobox" aria-expanded="true" aria-controls="qf-list" aria-label="Find anything" oninput="qfPaint(0)" onkeydown="qfKey(event)">
    <div id="qf-list" role="listbox" onclick="const b=event.target.closest('[data-i]');if(b)qfGo(+b.dataset.i)"></div></div>`,true);
  qfPaint(0); $('qf-q').focus();
}
function qfPaint(at){
  const q=$('qf-q').value.trim();
  _qf=qfResults(q);
  if(q.length>1) _qf.push({kind:'New task',title:quickTask(q).title||q,note:quickHint(q).split(' · ').slice(1).join(' · '),go:()=>{
    const t=quickTask(q); db.assignments.push(newAsg({title:t.title,due:t.due,est:t.est,classId:t.classId,imp:t.imp})); save(); repaint(); toast(`Added “${t.title}” to Tasks`); }});
  _qfAt=Math.max(0,Math.min(at,_qf.length-1));
  $('qf-list').innerHTML=_qf.map((r,i)=>`<button class="qf-r${i===_qfAt?' on':''}" id="qf-${i}" data-i="${i}" role="option" aria-selected="${i===_qfAt}" tabindex="-1">
    <span class="k">${r.kind}</span><b>${esc(r.title)}</b><span class="n">${esc(r.note)}</span></button>`).join('');
  $('qf-q').setAttribute('aria-activedescendant','qf-'+_qfAt);
}
function qfKey(e){
  const step={ArrowDown:1,ArrowUp:-1}[e.key];
  if(step&&_qf.length){ e.preventDefault(); const old=$('qf-'+_qfAt); _qfAt=(_qfAt+step+_qf.length)%_qf.length;
    const now=$('qf-'+_qfAt); old.classList.remove('on'); old.setAttribute('aria-selected','false'); now.classList.add('on'); now.setAttribute('aria-selected','true');
    now.scrollIntoView({block:'nearest'}); $('qf-q').setAttribute('aria-activedescendant','qf-'+_qfAt); }
  else if(e.key==='Enter'&&!e.isComposing){ e.preventDefault(); qfGo(_qfAt); }
}
function qfGo(i){ const r=_qf[i]; if(!r) return; closeModal(); r.go(); }
