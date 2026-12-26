/* journal.js · Catching Days · the Journal
   The Journal tab (db.diary, "diary" in the code): the lily-pad calendar, an
   entry with its mood, type, activities and photos, and the windows for entry
   types, activity categories and templates. The Vault is journal-vault.js and
   Insights is journal-insights.js.

   Moved out of catching-days.html unchanged. It shares the app's globals (db,
   save, modal, esc, …), so the page loads it before its main script, and it
   only calls into the app at run time. */

/* ═══════════════ diary ("Journal" tab) ═══════════════
   Internal name is "diary" (db.diary) to avoid colliding with the unrelated
   session/cycle .journal fields and journeys[].journal reflections — the
   sidebar label "Journal" is fine since those are never user-facing names. */
/* Mood is expressed as a color, not an emoji — the same color fills that
   day's calendar cell, so a whole month/week reads as a mood heat-map at a
   glance. Ordered as a deliberate green→red gradient. */
const MOODS=[
  {k:'great', label:'Great', hex:'#6fb07d'},
  {k:'good',  label:'Good',  hex:'#a3c96e'},
  {k:'okay',  label:'Okay',  hex:'#c9a227'},
  {k:'rough', label:'Rough', hex:'#c98a52'},
  {k:'bad',   label:'Bad',   hex:'#a96464'},
];
const diaMoodInfo=k=>MOODS.find(m=>m.k===k)||MOODS[2];

/* Builtin tags are re-seeded on read, so a corrupted or hand-edited save can
   never leave the app without a 'daily' (which drives the calendar color) or
   a 'study' (which session write-ups get filed under). */
function diaryTags(){
  db.journalTags=db.journalTags||[];
  DIARY_TAGS_DEFAULT.filter(t=>t.builtin).forEach((t,i)=>{
    if(!db.journalTags.some(x=>x.id===t.id)) db.journalTags.splice(i,0,{...t});
  });
  return bioOn()?db.journalTags:db.journalTags.filter(t=>t.id!=='bio');
}
const diaryTag=id=>diaryTags().find(t=>t.id===id)||null;
const tagHex=id=>diaryTag(id)?.hex||'#9399a0';
function tagPill(id){
  const t=diaryTag(id);
  if(!t) return '';
  return `<span class="tagpill" style="color:${t.hex};border-color:${t.hex}55;background:${t.hex}18">${esc(t.name)}</span>`;
}

/* Saves from before categories get the defaults once; after that an empty
   list means you removed them all, and stays empty. */
function diaryCats(){
  if(!Array.isArray(db.journalCats)) db.journalCats=clone(JOURNAL_CATS_DEFAULT);
  return db.journalCats;
}
function diaryAct(id){
  for(const c of diaryCats()){ const it=(c.items||[]).find(x=>x.id===id); if(it) return {...it,cat:c}; }
  return null;
}
const actNames=e=>(e.acts||[]).map(diaryAct).filter(Boolean).map(a=>a.name);
function actChips(e){
  const a=(e.acts||[]).map(diaryAct).filter(Boolean);
  return a.length?`<div class="row wrapf jr-acts" style="gap:6px">${a.map(x=>`<span class="jr-act">${esc(x.name)}</span>`).join('')}</div>`:'';
}

function diaryEntry(o){ return {id:uid(), mood:o.mood||null, tagId:o.tagId||null, title:o.title||'', body:o.body,
  date:o.date||today(), createdAt:o.createdAt||Date.now(), photos:o.photos||[],
  sessionId:o.sessionId||null, bioEntryId:o.bioEntryId||null, acts:o.acts||[]}; }
/* older entries predate tags — they were mood-first, which is what Daily is now */
const fixDiary=e=>{
  if(e.tagId===undefined) e.tagId=e.mood?'daily':null;
  if(e.sessionId===undefined) e.sessionId=null;
  if(e.bioEntryId===undefined) e.bioEntryId=null;
  if(e.mood===undefined) e.mood=null;
  e.photos=e.photos||[];
  if(!Array.isArray(e.acts)) e.acts=[];
  return e;
};

/* What a given day actually held, derived from sessions and assignments —
   never stored on the entry, so it stays right if you edit a session later
   or backfill a journal entry weeks after the fact. */
function dayStats(dk){
  let net=0, cycles=0; const ratings=[];
  db.sessions.forEach(s=>{
    if(dayKey(s.started)!==dk) return;
    net+=summarize(s).net;
    (s.cycles||[]).forEach(c=>{ cycles++; if(c.rating) ratings.push(c.rating); });
  });
  const tasks=db.assignments.filter(a=>a.done&&!isSkip(a)&&a.doneAt&&dayKey(a.doneAt)===dk).length;
  const exams=(db.exams||[]).filter(e=>e.done&&e.doneAt&&dayKey(e.doneAt)===dk).length;
  const avg=ratings.length?ratings.reduce((x,y)=>x+y,0)/ratings.length:null;
  return {net:Math.max(0,net), cycles, tasks, exams, avg, rated:ratings.length};
}
function dayStatsStrip(dk){
  const st=dayStats(dk);
  if(!st.net&&!st.cycles&&!st.tasks&&!st.exams)
    return `<p class="faint" style="font-size:11.5px;margin:0">No focus time or completed tasks tracked this day.</p>`;
  const scoreCol=st.avg==null?null:st.avg>=4?'var(--focus)':st.avg>=3?'var(--gold)':'var(--over)';
  return `<div class="grid" style="grid-template-columns:repeat(3,1fr)">
    ${stat(dur(st.net),'Focused',st.net?'var(--xptx)':null,
       st.cycles?`${st.cycles} cycle${st.cycles===1?'':'s'}`:'no cycles')}
    ${stat(st.tasks,'Tasks done',st.tasks?'var(--focus)':null,
       st.exams?`plus ${st.exams} exam${st.exams===1?'':'s'} taken`:'assignments completed')}
    ${stat(st.avg==null?'—':st.avg.toFixed(1)+' / 5','Focus score',scoreCol,
       st.rated?`${st.rated} of ${st.cycles} cycles rated`:'nothing rated')}
  </div>`;
}

/* A session's closing write-up becomes a Study Block entry on the day the
   session started. Keyed by sessionId so re-saving can never duplicate it. */
function diaryFromSession(s){
  if(!s||!s.journal||!s.journal.trim()) return null;
  db.diary=db.diary||[];
  if(db.diary.some(e=>e.sessionId===s.id)) return null;
  const e=diaryEntry({tagId:'study', title:s.name||'Study block', body:s.journal.trim(),
    date:dayKey(s.started), createdAt:s.ended||Date.now(), sessionId:s.id});
  db.diary.push(e);
  return e;
}

let diaryDraft=null, diaryEditId=null, diaryReturnBioId=null;
function diaryModal(entryId,presetDate,bioEntryId){
  const e=entryId?(db.diary||[]).find(x=>x.id===entryId):null;
  if(e) fixDiary(e);
  diaryEditId=entryId||null;
  diaryReturnBioId=bioEntryId||null;
  const date=e?e.date:(presetDate||diaSel||today());
  const linkedBio=bioOn()?bioEntry(bioEntryId||e?.bioEntryId):null;
  // default a new entry to Daily only if that day doesn't already have one
  const defTag=linkedBio?'bio':(diaEntriesFor(date).some(x=>fixDiary(x).tagId==='daily')?null:'daily');
  diaryDraft=e?{mood:e.mood,tagId:e.tagId,title:e.title,body:e.body,photos:[...e.photos],date:e.date,bioEntryId:e.bioEntryId,acts:[...e.acts]}
             :{mood:null,tagId:defTag,title:linkedBio?`About ${linkedBio.title}`:'',body:'',photos:[],date,bioEntryId:linkedBio?.id||null,acts:[]};
  const tpls=db.journalTemplates||[];
  modal(`<div class="dm-h"><h2>${diaryEditId?'Edit entry':'New entry'}</h2>
      <input type="date" id="dm-date" aria-label="Date" value="${diaryDraft.date}"></div>
    ${linkedBio?`<p class="dim" style="font-size:12.5px;margin:5px 0 0">Journal about <b>${esc(linkedBio.title)}</b>. This entry also appears in your Journal calendar and history.</p>`:''}

    <label class="lbl" style="margin-top:16px">Type</label>
    <div class="row wrapf" id="dm-tags" style="gap:6px"></div>

    <label class="lbl" id="dm-mood-lbl" style="margin-top:16px">Mood</label>
    <div class="dm-moods" id="dm-moods">
      ${MOODS.map(m=>`<button class="tile ${diaryDraft.mood===m.k?'on':''}" data-k="${m.k}" onclick="pickDiaryMood('${m.k}')">
        <span class="mood-dot" style="background:${m.hex}"></span><span class="nm">${m.label}</span></button>`).join('')}
    </div>

    ${tpls.length&&!diaryEditId?`<label class="lbl" style="margin-top:16px">Start from a template</label>
    <div class="row wrapf" style="gap:6px">
      ${tpls.map(t=>`<button class="chip" onclick="applyDiaryTemplate('${t.id}')">${esc(t.name)}</button>`).join('')}
    </div>`:''}

    <label class="lbl" for="dm-text" style="margin-top:16px">What's on your mind?</label>
    <input id="dm-title" value="${esc(diaryDraft.title)}" placeholder="Title, optional" aria-label="Title" autocomplete="off">
    <textarea id="dm-text" style="min-height:150px;margin-top:8px" placeholder="Write as much or as little as you want...">${esc(diaryDraft.body)}</textarea>
    <p class="faint" style="font-size:11.5px;margin:5px 2px 0">Write <b>[[Topic]]</b> to link this entry to a topic in your vault. Ctrl+Enter saves.</p>
    <div id="dm-stats" style="margin-top:12px"></div>

    <div id="dm-acts"></div>

    <label class="lbl" style="margin-top:16px">Photos <span class="faint" style="text-transform:none;letter-spacing:0">— optional</span></label>
    <div class="row wrapf" id="dm-photos" style="gap:8px"></div>
    <input type="file" id="dm-file" accept="image/*" multiple class="hide" onchange="pickDiaryPhotos(this)">
    <div class="row dm-foot">
      <button class="primary" id="dm-go">Save entry</button>
      <button class="ghost" onclick="closeModal()">Cancel</button>
    </div>`,true);
  drawDiaryTags(); drawDiaryActs(); drawDiaryStats(); drawDiaryPhotos();
  $('dm-date').oninput=()=>{ diaryDraft.date=$('dm-date').value||diaryDraft.date; drawDiaryStats(); };
  $('dm-go').onclick=saveDiaryEntry;
  $('dm-text').onkeydown=e=>{ if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){ e.preventDefault(); saveDiaryEntry(); } };
}
/* The day's real numbers, shown while you write the Daily so you're not
   guessing at what the day actually held. */
function drawDiaryStats(){
  const el=$('dm-stats'); if(!el) return;
  if(diaryDraft.tagId!=='daily'){ el.innerHTML=''; return; }
  const dk=$('dm-date')?.value||diaryDraft.date;
  el.innerHTML=window.DailyLetter?DailyLetter.render(dk,{mood:diaryDraft.mood})
    :`<span class="lbl">This day</span>${dayStatsStrip(dk)}`;
}
function drawDiaryTags(){
  const el=$('dm-tags'); if(!el) return;
  el.innerHTML=diaryTags().map(t=>{
    const on=diaryDraft.tagId===t.id;
    return `<button class="chip ${on?'on':''}" data-t="${t.id}" style="${on?`border-color:${t.hex}`:''}"
      onclick="pickDiaryTag('${t.id}')"><span class="dot" style="background:${t.hex}"></span>${esc(t.name)}</button>`;
  }).join('');
  // Daily is the one that colors the calendar, so its mood is the one that matters
  const lbl=$('dm-mood-lbl');
  if(lbl) lbl.innerHTML=diaryDraft.tagId==='daily'
    ? `How was your day? <span class="faint" style="text-transform:none;letter-spacing:0">— sets this day's color</span>`
    : `Mood <span class="faint" style="text-transform:none;letter-spacing:0">— optional</span>`;
}
function drawDiaryActs(){
  const el=$('dm-acts'); if(!el) return;
  const cats=diaryCats().filter(c=>(c.items||[]).length);
  el.innerHTML=cats.length?`<label class="lbl" style="margin-top:16px">What was the day made of? <span class="faint" style="text-transform:none;letter-spacing:0">— tap any that fit</span></label>
    <div class="dm-acts">${cats.map(c=>`<div class="dm-actg"><span class="dm-actn">${esc(c.name)}</span>
      <div class="row wrapf" style="gap:6px">${c.items.map(it=>`<button class="chip ${diaryDraft.acts.includes(it.id)?'on':''}" onclick="pickDiaryAct('${it.id}')">${esc(it.name)}</button>`).join('')}</div></div>`).join('')}</div>`:'';
}
function pickDiaryAct(id){
  const a=diaryDraft.acts, i=a.indexOf(id);
  if(i>=0) a.splice(i,1); else a.push(id);
  drawDiaryActs();
}
function pickDiaryTag(id){ diaryDraft.tagId=diaryDraft.tagId===id?null:id; drawDiaryTags(); drawDiaryStats(); }
function pickDiaryMood(k){
  diaryDraft.mood=diaryDraft.mood===k?null:k;
  document.querySelectorAll('#dm-moods .tile').forEach(b=>b.classList.toggle('on',b.dataset.k===diaryDraft.mood));
  if(window.DailyLetter) DailyLetter.mood(diaryDraft.mood);
}
/* Templates never clobber writing that's already there — they append instead. */
function applyDiaryTemplate(id){
  const t=(db.journalTemplates||[]).find(x=>x.id===id); if(!t) return;
  const ta=$('dm-text'), cur=ta.value.trim();
  ta.value=cur?`${cur}\n\n${t.body}`:t.body;
  if(t.tagId){ diaryDraft.tagId=t.tagId; drawDiaryTags(); drawDiaryStats(); }
  if(!$('dm-title').value.trim()&&t.name) $('dm-title').value=t.name;
  ta.focus();
}
function drawDiaryPhotos(){
  const el=$('dm-photos'); if(!el) return;
  el.innerHTML=diaryDraft.photos.map((p,i)=>
      `<div class="dia-thumb fade-in"><img src="${p}"><button class="del" onclick="removeDiaryPhoto(${i})">✕</button></div>`).join('')
    +`<button class="dia-thumb" style="border:1.5px dashed var(--dashline);display:flex;align-items:center;
        justify-content:center;font-size:22px;color:var(--faint)" onclick="$('dm-file').click()">+</button>`;
}
function pickDiaryPhotos(inp){
  const files=[...(inp.files||[])]; if(!files.length) return;
  const MAXD=1100, draft=diaryDraft;
  files.forEach(f=>{
    const r=new FileReader();
    r.onload=()=>{ const im=new Image(); im.onload=()=>{
        const scale=Math.min(1,MAXD/Math.max(im.width,im.height));
        const w=Math.round(im.width*scale), h=Math.round(im.height*scale);
        const c=document.createElement('canvas'); c.width=w; c.height=h;
        const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,w,h); x.drawImage(im,0,0,w,h);   // JPEG has no see-through
        draft.photos.push(c.toDataURL('image/jpeg',.82));
        if(draft===diaryDraft) drawDiaryPhotos();
      }; im.onerror=()=>toast(`${f.name} could not be read as a picture.`); im.src=r.result; };
    r.readAsDataURL(f);
  });
  inp.value='';
}
function removeDiaryPhoto(i){ diaryDraft.photos.splice(i,1); drawDiaryPhotos(); }
function saveDiaryEntry(){
  const body=$('dm-text').value.trim();
  const title=$('dm-title').value.trim();
  if(!body&&!title&&!diaryDraft.mood&&!diaryDraft.photos.length&&!diaryDraft.acts.length){ toast('Write something, or pick how the day went.'); return; }
  // mood is what colors the calendar, so Daily is the one entry type that needs it
  if(diaryDraft.tagId==='daily'&&!diaryDraft.mood){ toast('Pick how the day went — that sets the calendar color.'); return; }
  const date=$('dm-date').value||today();
  db.diary=db.diary||[];
  const fields={mood:diaryDraft.mood,tagId:diaryDraft.tagId,title,body,
    photos:diaryDraft.photos,date,bioEntryId:diaryDraft.bioEntryId||null,acts:diaryDraft.acts||[]};
  let entry=diaryEditId?db.diary.find(x=>x.id===diaryEditId):null;
  // the toad's check-ins stay their own page: retyping one as something else makes a new entry
  if(entry&&entry.tagId==='checkin'&&fields.tagId!=='checkin') entry=null;
  if(entry) Object.assign(fixDiary(entry),fields);
  else {
    entry=diaryEntry(fields);
    db.diary.push(entry);
  }
  const returnBio=diaryReturnBioId;
  const madeTopics=vaultWikiSync(entry);      // [[New Topic]] typed in the text becomes a topic
  save(); closeModal(); toast(madeTopics?`Entry saved · ${madeTopics} new topic${madeTopics===1?'':'s'} in your vault.`:'Entry saved.');
  if(diaMode==='vault'){ diaMode='cal'; diaFromVault=true; }
  diaCal=entry.date.slice(0,7); diaSel=entry.date; diaEntrySel=entry.id;
  if(returnBio&&bioOn()){ paintBio(); bioJournalHub(returnBio); }
  else paintDiary();
}
function deleteDiaryEntry(id){
  const e=(db.diary||[]).find(x=>x.id===id); if(!e) return;
  if(diaEntrySel===id){ diaEntrySel=null; diaSel=diaEntriesFor(e.date).length>1?e.date:null; }
  removeWithUndo('diary',id,e.title||'Untitled',()=>{
    const cut=(key,mine)=>{ const out=(db[key]||[]).filter(mine); db[key]=(db[key]||[]).filter(x=>!mine(x)); return ()=>db[key].push(...out); };
    const back=[cut('vaultTags',g=>g.entryId===id),cut('vaultLinks',l=>l.a===id||l.b===id)];
    return ()=>back.forEach(f=>f());
  });
}

/* the Journal app, keeping ?mode= so a hosted test stays hosted */
function journalUrl(k,v){
  const u=new URL(location.protocol==='file:'?'journal/index.html':'journal/',location.href);
  const m=new URLSearchParams(location.search).get('mode'); if(m) u.searchParams.set('mode',m);
  if(k) u.searchParams.set(k,v); return u.href;
}

/* ── tags ── */
const TAG_PALETTE=['#4f86b3','#715c95','#3f774d','#a96464','#c9a227','#2f7b7a','#965253','#96518f'];
function tagsModal(){
  const tags=diaryTags();
  modal(`<h2>Entry types</h2>
    <p class="dim" style="font-size:12.5px;margin:5px 0 0">Every entry gets a dot on its day in this color.
      <strong>Daily</strong> is the one that colors the day itself.</p>
    <div id="tg-list" style="margin-top:16px"></div>
    <label class="lbl" style="margin-top:16px">Add a type</label>
    <div class="row wrapf" style="gap:8px">
      <input id="tg-name" placeholder="e.g. Reading" autocomplete="off" maxlength="24" style="flex:1;min-width:140px">
      <button class="sm primary" onclick="addDiaryTag()">Add</button>
    </div>
    <button class="ghost" style="width:100%;margin-top:18px" onclick="closeModal()">Done</button>`);
  drawTagList();
}
function drawTagList(){
  const el=$('tg-list'); if(!el) return;
  el.innerHTML=diaryTags().map(t=>`
    <div class="row" style="gap:9px;padding:6px 2px;border-bottom:1px solid var(--line2)">
      <span class="mood-dot" style="width:16px;height:16px;background:${t.hex}"></span>
      <span style="flex:1;font-size:13.5px">${esc(t.name)}</span>
      ${t.builtin?`<span class="faint" style="font-size:11px">built in</span>`
                 :`<button class="x" title="Remove" onclick="delDiaryTag('${t.id}')">✕</button>`}
    </div>`).join('');
}
function addDiaryTag(){
  const name=$('tg-name').value.trim();
  if(!name){ toast('Give the type a name.'); return; }
  const tags=diaryTags();
  if(tags.some(t=>t.name.toLowerCase()===name.toLowerCase())){ toast('That type already exists.'); return; }
  db.journalTags.push({id:uid(),name,hex:TAG_PALETTE[tags.length%TAG_PALETTE.length]});
  $('tg-name').value=''; save(); drawTagList();
  if(cur==='dia') paintDiary();
}
/* Removing a type leaves its entries in place, just untagged — deleting
   writing because a label went away would be the wrong trade. */
function delDiaryTag(id){
  const t=diaryTag(id); if(!t||t.builtin) return;
  db.journalTags=db.journalTags.filter(x=>x.id!==id);
  (db.diary||[]).forEach(e=>{ if(fixDiary(e).tagId===id) e.tagId=null; });
  (db.journalTemplates||[]).forEach(tp=>{ if(tp.tagId===id) tp.tagId=null; });
  save(); drawTagList();
  if(cur==='dia') paintDiary();
}

/* ── activity categories ── */
function catsModal(){
  modal(`<h2>Categories</h2>
    <p class="dim" style="font-size:12.5px;margin:5px 0 0">Groups of things you can tap on any entry.
      Add your own, and remove any you don't use.</p>
    <div id="jc-list" style="margin-top:14px"></div>
    <label class="lbl" style="margin-top:16px">Add a category</label>
    <div class="row wrapf" style="gap:8px">
      <input id="jc-new" placeholder="e.g. Work" autocomplete="off" maxlength="24" style="flex:1;min-width:140px"
        onkeydown="if(event.key==='Enter')addDiaryCat()">
      <button class="sm primary" onclick="addDiaryCat()">Add</button>
    </div>
    <button class="ghost" style="width:100%;margin-top:18px" onclick="closeModal()">Done</button>`);
  drawCatList();
}
/* how often an activity shows up, and the mood it usually comes with */
function actStats(){
  const st={};
  (db.diary||[]).forEach(e=>{ (e.acts||[]).forEach(id=>{ const x=st[id]=st[id]||{n:0,m:{}}; x.n++; if(e.mood) x.m[e.mood]=(x.m[e.mood]||0)+1; }); });
  return st;
}
function drawCatList(){
  const el=$('jc-list'); if(!el) return;
  const st=actStats();
  el.innerHTML=diaryCats().map(c=>`<div style="padding:10px 2px;border-bottom:1px solid var(--line2)">
      <div class="row" style="gap:9px"><b style="flex:1;font-size:13.5px">${esc(c.name)}</b>
        <button class="x" title="Remove this category" onclick="delDiaryCat('${c.id}')">✕</button></div>
      <div class="row wrapf" style="gap:6px;margin-top:8px">${(c.items||[]).map(it=>{ const x=st[it.id];
          const top=x&&Object.entries(x.m).sort((a,b)=>b[1]-a[1])[0];
          const tip=x?`Used ${x.n}×${top?' · mostly '+diaMoodInfo(top[0]).label:''}`:'Not used yet';
          return `<span class="chip" title="${esc(tip)}" style="display:inline-flex;align-items:center;gap:6px">
            ${top?`<span class="mood-dot" style="width:9px;height:9px;background:${diaMoodInfo(top[0]).hex}"></span>`:''}${esc(it.name)}${x?` <span class="faint">${x.n}</span>`:''}
            <button class="x" style="font-size:10px;padding:0 0 0 2px" title="Remove" onclick="delDiaryAct('${c.id}','${it.id}')">✕</button></span>`; }).join('')}
        <input placeholder="+ add" maxlength="24" autocomplete="off" style="width:96px;padding:5px 10px;font-size:12.5px"
          onkeydown="if(event.key==='Enter')addDiaryAct('${c.id}',this)"></div>
    </div>`).join('')||'<p class="faint" style="font-size:12.5px">No categories. Add one below.</p>';
}
function addDiaryCat(){
  const inp=$('jc-new'), name=inp.value.trim();
  if(!name){ toast('Give the category a name.'); return; }
  if(diaryCats().some(c=>c.name.toLowerCase()===name.toLowerCase())){ toast('That category already exists.'); return; }
  db.journalCats.push({id:uid(),name,items:[]});
  inp.value=''; save(); drawCatList();
}
function addDiaryAct(cid,inp){
  const c=diaryCats().find(x=>x.id===cid), name=inp.value.trim(); if(!c||!name) return;
  if(c.items.some(x=>x.name.toLowerCase()===name.toLowerCase())){ toast('Already in this category.'); return; }
  c.items.push({id:uid(),name});
  save(); drawCatList();
  document.querySelector(`#jc-list input[onkeydown*="${cid}"]`)?.focus();
}
/* Taking a label away takes it off old entries too; the writing stays. */
function stripActs(ids){ (db.diary||[]).forEach(e=>{ if(Array.isArray(e.acts)) e.acts=e.acts.filter(a=>!ids.includes(a)); }); }
function delDiaryAct(cid,id){
  const c=diaryCats().find(x=>x.id===cid); if(!c) return;
  c.items=c.items.filter(x=>x.id!==id); stripActs([id]);
  save(); drawCatList(); if(cur==='dia') paintDiary();
}
function delDiaryCat(cid,sure){
  const c=diaryCats().find(x=>x.id===cid); if(!c) return;
  const n=(c.items||[]).length;
  if(n&&!sure){
    modal(`<h2>Remove ${esc(c.name)}?</h2>
      <p class="dim" style="font-size:13px">Its ${n} activit${n===1?'y':'ies'} come off past entries too. Your writing stays.</p>
      <div class="row" style="gap:9px;margin-top:18px">
        <button class="primary" style="background:var(--bad);color:#fff" onclick="delDiaryCat('${cid}',true);catsModal()">Remove</button>
        <button class="ghost" onclick="catsModal()">Cancel</button></div>`);
    return;
  }
  stripActs((c.items||[]).map(x=>x.id));
  db.journalCats=db.journalCats.filter(x=>x.id!==cid);
  save(); drawCatList(); if(cur==='dia') paintDiary();
}

/* ── templates ── */
function templatesModal(){
  modal(`<h2>Templates</h2>
    <p class="dim" style="font-size:12.5px;margin:5px 0 0">Prompts you reuse. Picking one in the composer drops its
      text in — up to ${MAX_JOURNAL_TEMPLATES}.</p>
    <div id="tp-list" style="margin-top:16px"></div>
    <div id="tp-form" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--line2)"></div>
    <button class="ghost" style="width:100%;margin-top:18px" onclick="closeModal()">Done</button>`);
  drawTemplateList(); drawTemplateForm();
}
function drawTemplateList(){
  const el=$('tp-list'); if(!el) return;
  const tpls=db.journalTemplates||[];
  el.innerHTML=tpls.length?tpls.map(t=>`
    <div class="row" style="gap:9px;padding:7px 2px;border-bottom:1px solid var(--line2);align-items:flex-start">
      <div style="flex:1;min-width:0">
        <div style="font-size:13.5px;font-weight:700">${esc(t.name)} ${tagPill(t.tagId)}</div>
        <div class="faint" style="font-size:11.5px;white-space:pre-wrap;margin-top:2px">${esc(t.body.slice(0,120))}${t.body.length>120?'…':''}</div>
      </div>
      <button class="x" title="Remove" onclick="delTemplate('${t.id}')">✕</button>
    </div>`).join('')
    :'<p class="empty" style="font-size:12.5px">No templates yet.</p>';
}
function drawTemplateForm(){
  const el=$('tp-form'); if(!el) return;
  const tpls=db.journalTemplates||[];
  if(tpls.length>=MAX_JOURNAL_TEMPLATES){
    el.innerHTML=`<p class="empty" style="font-size:12.5px">That's all ${MAX_JOURNAL_TEMPLATES} — remove one to add another.</p>`;
    return;
  }
  el.innerHTML=`
    <label class="lbl">New template</label>
    <input id="tp-name" placeholder="Name, e.g. Gym log" autocomplete="off" maxlength="30">
    <label class="lbl" style="margin-top:12px">Type <span class="faint" style="text-transform:none;letter-spacing:0">— optional</span></label>
    <div class="row wrapf" id="tp-tags" style="gap:6px"></div>
    <label class="lbl" style="margin-top:12px">Prompt text</label>
    <textarea id="tp-body" style="min-height:88px" placeholder="Lifts:&#10;Cardio:&#10;How it felt:"></textarea>
    <button class="sm primary" style="margin-top:11px" onclick="addTemplate()">Add template</button>`;
  drawTemplateTagPicker();
}
let tplTagPick=null;
function drawTemplateTagPicker(){
  const el=$('tp-tags'); if(!el) return;
  el.innerHTML=diaryTags().map(t=>`<button class="chip ${tplTagPick===t.id?'on':''}"
    style="${tplTagPick===t.id?`border-color:${t.hex}`:''}" onclick="pickTemplateTag('${t.id}')">
    <span class="dot" style="background:${t.hex}"></span>${esc(t.name)}</button>`).join('');
}
function pickTemplateTag(id){ tplTagPick=tplTagPick===id?null:id; drawTemplateTagPicker(); }
function addTemplate(){
  const tpls=db.journalTemplates=db.journalTemplates||[];
  if(tpls.length>=MAX_JOURNAL_TEMPLATES){ toast(`You've reached the ${MAX_JOURNAL_TEMPLATES}-template limit — remove one to add another.`); return; }
  const name=$('tp-name').value.trim(), body=$('tp-body').value.trim();
  if(!name){ toast('Give the template a name.'); return; }
  if(!body){ toast('Add the prompt text.'); return; }
  tpls.push({id:uid(),name,tagId:tplTagPick,body,created:Date.now()});
  tplTagPick=null; save(); drawTemplateList(); drawTemplateForm();
}
function delTemplate(id){
  db.journalTemplates=(db.journalTemplates||[]).filter(t=>t.id!==id);
  save(); drawTemplateList(); drawTemplateForm();
}

let diaCal=null, diaSel=null, diaEntrySel=null;
function diaEntriesFor(dk){ return (db.diary||[]).filter(e=>e.date===dk).sort((a,b)=>b.createdAt-a.createdAt); }
function diaShiftMonth(n){
  if(!diaCal) diaCal=today().slice(0,7);
  const y=+diaCal.slice(0,4), m=+diaCal.slice(5,7);
  const d=new Date(Date.UTC(y,m-1+n,1));
  diaCal=`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
  // an open day/entry belongs to the month you just left — don't leave it
  // hanging under a calendar it isn't part of
  if(diaSel&&diaSel.slice(0,7)!==diaCal){ diaSel=null; diaEntrySel=null; }
  paintDiary();
}
function diaOpenDay(dk){
  const es=diaEntriesFor(dk);
  // a day holding only the toad's check-ins opens on the day, so its Daily is written fresh
  diaSel=dk; diaEntrySel=es.length===1&&es[0].tagId!=='checkin'?es[0].id:null;
  paintDiary(); diaReveal('.jr-panel');
}
function diaOpenEntry(id){ diaEntrySel=id; paintDiary(); diaReveal('.jr-panel'); }
/* where the page sits under the calendar (phones, small windows), bring what was picked into view */
function diaReveal(sel){
  if(!matchMedia('(max-width:1180px)').matches) return;
  const el=document.querySelector('#dia-body '+sel); if(el) el.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
}
function diaBack(){
  if(diaBackToInsights()&&(!diaEntrySel||diaEntriesFor(diaSel).length<=1)){
    diaFromInsights=null; diaMode='insights'; diaSel=null; diaEntrySel=null; paintDiary(); return;
  }
  if(diaFromVault){ diaFromVault=false; diaMode='vault'; diaEntrySel=null; diaSel=null; paintDiary(); return; }
  if(diaEntrySel){ diaEntrySel=null; const es=diaEntriesFor(diaSel); if(es.length<=1) diaSel=null; }
  else diaSel=null;
  paintDiary(); if(!diaSel) diaReveal('.calp');
}
function diaHeader(){
  const vault=diaMode==='vault';
  return `<div class="phead">
    <div><h1 class="ptitle">${vault?'The Vault':'Journal'}</h1>
      <div class="psub">${vault?'Topics and connections across everything you have written.':'A private place for how the days go.'}</div></div>
    <div class="row wrapf" style="gap:10px">${vault
      ?`<label class="vt-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.5" stroke="#8f978f" stroke-width="1.8"/><path d="M16 16l4 4" stroke="#8f978f" stroke-width="1.8" stroke-linecap="round"/></svg>
          <input id="vault-q" type="search" placeholder="Search topics and entries…" value="${esc(vaultQ)}" oninput="vaultSearch(this.value)" autocomplete="off"></label>
        <button class="pswitch${vaultShowEntries?' on':''}" onclick="vaultShowEntries=!vaultShowEntries;paintVault()"><i></i>Show entries</button>`
      :`<button class="pbtn" onclick="tagsModal()">Tags</button>
        <button class="pbtn" onclick="catsModal()">Categories</button>
        <button class="pbtn" onclick="templatesModal()">Templates</button>
        <a class="pbtn" href="${esc(journalUrl())}" target="_blank" rel="noopener" title="The Journal app: a quiet page just for writing, with the same entries" style="text-decoration:none;color:inherit">Writing app ↗</a>
        <button class="pbtn go" onclick="diaryModal()">+ New entry</button>`}</div>
  </div>`;
}
/* Journal colours come in two strengths: the tag's own ink for text on
   paper, and a lighter wash of it for dots on the dark water. */
function hexMix(hex,to,f){
  const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const a=p(hex.length===4?'#'+[...hex.slice(1)].map(c=>c+c).join(''):hex), b=p(to);
  return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*f).toString(16).padStart(2,'0')).join('');
}
const tagWater=id=>hexMix(tagHex(id),'#ffffff',.42);
/* the little picture an entry is known by: its mood's plant, or a koi in its tag's colour */
function entryGlyph(e,size){
  return e.mood?PondArt.plant(e.mood,size,true):PondArt.creature('koi',tagWater(e.tagId),'#fbf8f2',size/70,0,'flat');
}
function entryStatTiles(dk){
  const st=dayStats(dk);
  const tile=(n,l,sub,col)=>`<div><b style="color:${col}">${n}</b><em>${l}</em><span>${sub}</span></div>`;
  return `<div class="jr-st">
    ${tile(dur(st.net),'Focused',st.cycles?`${st.cycles} cycle${st.cycles===1?'':'s'}`:'no cycles',st.net?'#2f7a74':'#8f978f')}
    ${tile(st.tasks||'—','Tasks done',st.exams?`plus ${st.exams} exam${st.exams===1?'':'s'}`:st.tasks?'finished that day':'none completed',st.tasks?'#2f7a74':'#8f978f')}
    ${tile(st.avg==null?'—':st.avg.toFixed(1),'Focus score',st.rated?`${st.rated} of ${st.cycles} rated`:'nothing rated',st.avg==null?'#8f978f':st.avg>=4?'#2f7a74':st.avg>=3?'#a8762f':'#b0524a')}
  </div>`;
}
function paintDiary(){
  navSync();
  /* Calendar <-> Vault swaps in place, so give it the fade a tab switch gets
     (tab() fades the whole view itself and sets diaShownMode first) */
  const swap=cur==='dia'&&diaShownMode!==diaMode; diaShownMode=diaMode;
  if(diaMode==='vault'){ paintVault(); if(swap) flashIn($('v-dia')); return; }
  if(typeof releaseVault==='function') releaseVault();
  if(diaMode==='insights'&&window.JournalInsights){ JournalInsights.paint(); if(swap) flashIn($('v-dia')); return; }
  if(!diaCal) diaCal=today().slice(0,7);
  const y=+diaCal.slice(0,4), mo=+diaCal.slice(5,7);
  const firstWd=weekdayOf(`${diaCal}-01`);
  const nDays=new Date(Date.UTC(y,mo,0)).getUTCDate();
  const t=today();
  const P=PondArt; P.PF.motion=pondMotionOn();
  const goalMs=(+db.settings.goal||0)*MIN;
  /* which day the right-hand page is about: the one you picked, else today */
  const selDay=diaSel||(t.slice(0,7)===diaCal?t:null);

  P.reseed(5);
  let cells=WEEKDAY_LETTERS.map(l=>`<div class="wd">${l}</div>`).join('');
  for(let i=0;i<firstWd;i++) cells+=`<div class="lp blank"></div>`;
  for(let d=1;d<=nDays;d++){
    const dk=`${diaCal}-${String(d).padStart(2,'0')}`;
    const es=diaEntriesFor(dk).map(fixDiary);
    const daily=es.find(x=>x.tagId==='daily'&&x.mood), m=daily?daily.mood:null;
    const past=dk<=t, sel=dk===selDay, isToday=dk===t;
    const net=past?netFocusMsOn(dk):0, fd=goalMs&&net>0?net/goalMs:net>0?.5:0;
    const ordered=[...es].sort((a,b)=>a.createdAt-b.createdAt);
    const dots=ordered.slice(0,3).map(x=>`<i style="background:${tagWater(x.tagId)}"></i>`).join('');
    const col=es.length?'#6fa57d':'#4f8762';
    const shadow=sel?'0 0 0 3px #ec7a45, 0 8px 16px rgba(5,25,28,.4)':isToday?'0 0 0 2px #fbf8f2'
      :fd?`0 0 0 3px #f0b35a${fd>.8?'88':'55'}, 0 6px 10px rgba(5,25,28,.3)`:past?'0 5px 9px rgba(5,25,28,.3)':'none';
    const tip=[m?`${diaMoodInfo(m).label} · ${P.PLANT[m]}`:'',ordered.length?`${ordered.length} entr${ordered.length===1?'y':'ies'}`:'',net>0?dur(net)+' focus':''].filter(Boolean).join(' · ');
    cells+=`<div class="lp${sel?' sel':''}${m?' fl':''}${past?'':' fut'}" onclick="diaOpenDay('${dk}')" title="${esc(tip)}">
      <div class="pd" style="background:${past?`conic-gradient(from 0deg,transparent 0 24deg,${col} 24deg 360deg)`:'transparent'};border:${past?'none':'1.5px dashed #ffffff33'};transform:rotate(${(d*47)%360}deg);box-shadow:${shadow}"></div>
      <div class="in">${m?P.plant(m,30):''}<div class="nm"><span>${d}</span>${dots}</div></div>
      ${sel&&P.PF.motion?`<div class="orb"><div>${P.creature('koi','#ec7a45','#fbf8f2',.42,.4)}</div></div>`:''}
    </div>`;
  }

  /* the page on the right */
  let panel='';
  const monthName=MONTH_NAMES[mo-1];
  const e=diaEntrySel?(db.diary||[]).find(x=>x.id===diaEntrySel):null;
  if(e){
    fixDiary(e);
    const mi=e.mood?diaMoodInfo(e.mood):null, tg=diaryTag(e.tagId);
    panel=`<div class="jr-top">
        <button class="jr-back" onclick="diaBack()">${diaFromVault?'← The Vault':diaEntriesFor(e.date).length>1?'← The day':diaBackToInsights()?'← Insights':`← ${monthName}`}</button>
        <div class="row" style="gap:8px"><a class="pbtn sm" href="${esc(journalUrl('open',e.id))}" target="_blank" rel="noopener" title="Open this page in the Journal app">Open ↗</a>
          <button class="pbtn sm" onclick="diaryModal('${e.id}')">Edit</button>
          <button class="pbtn sm" style="border-color:transparent;color:var(--faint)" onclick="deleteDiaryEntry('${e.id}')">Delete</button></div>
      </div>
      <div class="row" style="gap:18px;align-items:center">
        <div class="jr-orb" style="width:64px;height:64px">${entryGlyph(e,46)}</div>
        <div style="display:flex;flex-direction:column;gap:10px;min-width:0">
          <div class="jr-title">${esc(e.title)||'Untitled'}</div>
          <div class="row wrapf" style="gap:8px">
            ${tg?`<span class="jr-tag" style="color:${tg.hex};background:${tg.hex}18">${esc(tg.name)}</span>`:''}
            ${bioOn()?diaryBioPill(e):''}
            <span class="jr-meta">${mi?mi.label+' · ':''}${dMini(e.date)} · ${fTime(e.createdAt)}${e.sessionId?' · from a study session':''}</span>
          </div>
        </div>
      </div>
      ${actChips(e)}
      ${e.tagId==='daily'&&window.DailyLetter?DailyLetter.render(e.date,{mood:e.mood,reader:true}):entryStatTiles(e.date)}
      ${(e.body||'').trim()?`<div class="jr-body">${vaultBodyHTML(e.body)}</div>`:''}
      ${e.audio&&e.audio.length?`<p class="jr-meta">${e.audio.length===1?'A voice memo is':e.audio.length+' voice memos are'} on this page. Play ${e.audio.length===1?'it':'them'} in the writing app.</p>`:''}
      ${e.photos.length?`<div class="row wrapf" style="gap:8px">${e.photos.map(ph=>`<div class="dia-photo"><img src="${ph}"></div>`).join('')}</div>`:''}
      ${vaultEntryMeta(e)}`;
  } else if(selDay){
    const es=diaEntriesFor(selDay).map(fixDiary);
    const nice=dDayName(selDay).replace(/, \d{4}$/,'');
    if(!es.length){
      const future=selDay>t;
      panel=`<div class="jr-empty">
        <div class="jr-orb" style="width:96px;height:96px">${P.creature('koi','#9fc2bb','#fbf8f2',.9,0,'flat')}</div>
        <div class="d">${esc(nice)}</div>
        <p>${future?'Nothing written yet. You can start an entry for this day now.':'Nothing written this day. Write a Daily entry and its mood decides what grows on the pad.'}</p>
        <button class="pbtn go" style="margin-top:6px" onclick="diaryModal(null,'${selDay}')">Write about this day</button>
      </div>`;
    } else {
      panel=`<div class="jr-top">
          <button class="jr-back" onclick="diaBack()">← ${diaBackToInsights()?'Insights':monthName}</button>
          <button class="pbtn sm" onclick="diaryModal(null,'${selDay}')">+ Add another</button>
        </div>
        <div class="jr-title" style="font-size:30px">${esc(nice)}</div>
        ${entryStatTiles(selDay)}
        <div style="display:flex;flex-direction:column;gap:4px">${es.map(x=>{ const tg=diaryTag(x.tagId);
          return `<div class="jr-row" onclick="diaOpenEntry('${x.id}')">
            <div class="jr-orb" style="width:44px;height:44px">${entryGlyph(x,30)}</div>
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px">
              <span style="font:500 16px/1.3 'Outfit',sans-serif;color:var(--tx)">${esc(x.title)||'Untitled'}</span>
              <span class="jr-meta">${tg?esc(tg.name)+' · ':''}${x.mood?diaMoodInfo(x.mood).label+' · ':''}${fTime(x.createdAt)}${x.acts.length?' · '+esc(actNames(x).slice(0,3).join(', ')):''}</span>
            </div><span style="color:var(--faint)">→</span></div>`; }).join('')}</div>`;
    }
  } else {
    panel=`<div class="jr-empty">
      <div class="jr-orb" style="width:96px;height:96px">${P.creature('koi','#9fc2bb','#fbf8f2',.9,0,'flat')}</div>
      <div class="d">${monthName} ${y}</div>
      <p>Pick a lily pad to read that day, or start a new entry.</p>
      <button class="pbtn go" style="margin-top:6px" onclick="diaryModal()">+ New entry</button></div>`;
  }

  const monthEntries=(db.diary||[]).filter(x=>x.date&&x.date.slice(0,7)===diaCal);
  const blooms=monthEntries.filter(x=>x.tagId==='daily'&&x.mood==='great').length;
  P.reseed(8);
  const water=[P.deep('koi',P.loop(260,300,200,220,6,.4),55,false,1.4),P.deep('catfish',P.loop(300,380,160,200,5,.5),70,true,1.5),
    P.caustics(520,820,.2),P.ripple(120,520,180,1),P.ripple(400,200,150,3.5),P.glints(520,700,8)].join('');
  $('dia-body').innerHTML=`<div class="jr">${diaHeader()}
  <div class="jr-grid">
    <div class="jr-left">
      <div class="calp water">
        <div class="amb">${water}</div>
        <div class="calp-nav"><button onclick="diaShiftMonth(-1)" aria-label="Previous month">‹</button>
          <strong>${monthName} ${y}</strong><button onclick="diaShiftMonth(1)" aria-label="Next month">›</button></div>
        <div class="cal7">${cells}</div>
        <div class="calkey">
          <span class="eyebrow ey">What grows on each pad · your Daily mood</span>
          <div class="moods5">${MOODS.map(m=>`<div>${P.plant(m.k,34)}<b>${m.label}</b><span>${P.PLANT[m.k]}</span></div>`).join('')}</div>
          <div class="tg">
            <span class="eyebrow ey">Gold ring · focus that day</span>
            <span class="eyebrow ey" style="margin-left:6px">Dots · entries</span>
            ${diaryTags().map(tg=>`<span><i style="background:${tagWater(tg.id)}"></i>${esc(tg.name)}</span>`).join('')}
          </div>
        </div>
      </div>
      <div class="jr-stats">
        <div><b>${monthEntries.length}</b><span>entr${monthEntries.length===1?'y':'ies'} in ${monthName}</span></div>
        <div><b>${blooms}</b><span>lotus day${blooms===1?'':'s'} this month</span></div>
      </div>
    </div>
    <div class="jr-panel fade-in">${panel}</div>
  </div></div>`;
  if(swap) flashIn($('v-dia'));
}
