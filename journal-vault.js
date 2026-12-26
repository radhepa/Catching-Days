/* journal-vault.js · Catching Days · Journal → Vault
   Topics, the links between entries and the map of them all, and Hermes'
   suggestions for them arriving through inbox.json. The Journal itself is
   journal.js.

   Moved out of catching-days.html unchanged. It shares the app's globals (db,
   save, modal, esc, …), so the page loads it before its main script, and it
   only calls into the app at run time. */

/* ═══════════════ vault (Journal → Vault) ═══════════════
   An Obsidian-style layer over the journal: topics are notes, entries link to
   them, and a graph shows the whole web at once. Three flat id-lists, so cloud
   sync merges them record by record like everything else:
     vaultTopics  {id,name,summary,aliases[],hex,by,created,updated}
     vaultTags    {id,entryId,topicId,why,by,at,off}    entry <-> topic
     vaultLinks   {id,a,b,why,by,at,off}                entry <-> entry
   Hermes proposes all three through inbox.json and you approve them in a
   preview. A tag or link you remove is kept with off:true instead of deleted,
   so the agent is told not to suggest it again. Entry text is never touched:
   a [[Topic]] typed in an entry is read live from the body, never stored. */
const VAULT_PALETTE=['#4f86b3','#715c95','#3f774d','#a96464','#b08d1e','#2f7b7a','#965253','#96518f','#5b7fa6','#8a6f3a'];
function vaultHexFor(name){
  const h=[...vNorm(name)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
  return VAULT_PALETTE[h%VAULT_PALETTE.length];
}
function ensureVault(d){
  ['vaultTopics','vaultTags','vaultLinks'].forEach(k=>{ if(!Array.isArray(d[k])) d[k]=[]; });
  d.vaultTopics.forEach(t=>{
    if(!Array.isArray(t.aliases)) t.aliases=[];
    if(typeof t.summary!=='string') t.summary='';
    if(!t.hex) t.hex=vaultHexFor(t.name||'');
  });
  return d;
}
const vNorm=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
const vTopics=()=>db.vaultTopics||(db.vaultTopics=[]);
const vTags  =()=>db.vaultTags  ||(db.vaultTags=[]);
const vLinks =()=>db.vaultLinks ||(db.vaultLinks=[]);
const vTopic =id=>vTopics().find(t=>t.id===id)||null;
const diaryById=id=>(db.diary||[]).find(e=>e.id===id)||null;
function vTopicByName(name){
  const n=vNorm(name); if(!n) return null;
  return vTopics().find(t=>vNorm(t.name)===n)
      || vTopics().find(t=>(t.aliases||[]).some(a=>vNorm(a)===n)) || null;
}
/* [[Name]] and Obsidian's [[Name|shown text]] */
const WIKI_RE=/\[\[([^\[\]\n|]{1,80})(?:\|([^\[\]\n]{1,80}))?\]\]/g;
function wikiNames(body){
  const out=[]; String(body||'').replace(WIKI_RE,(m,n)=>{ out.push(n.trim()); return m; });
  return out.filter(Boolean);
}
function vaultMakeTopic(name,o){
  o=o||{};
  const nm=String(name).trim().slice(0,80);
  const t={id:uid(),name:nm,summary:o.summary||'',aliases:o.aliases||[],hex:o.hex||vaultHexFor(nm),
    by:o.by||'you',created:Date.now(),updated:Date.now()};
  vTopics().push(t); return t;
}
/* typing [[Something]] that isn't a topic yet makes it one — same as Obsidian
   letting you link to a note before it exists */
function vaultWikiSync(e){
  let made=0;
  wikiNames(e&&e.body).forEach(n=>{ if(!vTopicByName(n)){ vaultMakeTopic(n,{by:'you'}); made++; } });
  return made;
}
function vaultTagEntry(entryId,topicId,by,why){
  const ex=vTags().find(g=>g.entryId===entryId&&g.topicId===topicId);
  if(ex){ ex.off=false; ex.at=Date.now(); if(why) ex.why=why; if(by) ex.by=by; return ex; }
  const g={id:uid(),entryId,topicId,why:why||'',by:by||'you',at:Date.now(),off:false};
  vTags().push(g); return g;
}
function vaultLinkEntries(a,b,by,why){
  const ex=vLinks().find(l=>(l.a===a&&l.b===b)||(l.a===b&&l.b===a));
  if(ex){ ex.off=false; ex.at=Date.now(); if(why) ex.why=why; return ex; }
  const l={id:uid(),a,b,why:why||'',by:by||'you',at:Date.now(),off:false};
  vLinks().push(l); return l;
}

/* One pass over the journal: which topics each entry belongs to (explicit
   tags plus [[wikilinks]]) and the reverse. Built once per paint. */
function vaultIndex(){
  const byEntry=new Map(), byTopic=new Map();
  const tagsBy=new Map();
  vTags().forEach(g=>{ if(g.off) return; (tagsBy.get(g.entryId)||tagsBy.set(g.entryId,[]).get(g.entryId)).push(g); });
  (db.diary||[]).forEach(e=>{
    fixDiary(e);
    const refs=new Map();
    (tagsBy.get(e.id)||[]).forEach(g=>{ const t=vTopic(g.topicId); if(t) refs.set(t.id,{topic:t,tag:g,wiki:false}); });
    wikiNames(e.body).forEach(n=>{ const t=vTopicByName(n); if(!t) return;
      const r=refs.get(t.id); if(r) r.wiki=true; else refs.set(t.id,{topic:t,tag:null,wiki:true}); });
    const arr=[...refs.values()];
    byEntry.set(e.id,arr);
    arr.forEach(r=>{ (byTopic.get(r.topic.id)||byTopic.set(r.topic.id,[]).get(r.topic.id)).push({entry:e,ref:r}); });
  });
  byTopic.forEach(list=>list.sort((x,y)=>(y.entry.date||'').localeCompare(x.entry.date||'')));
  return {byEntry,byTopic};
}
function entryLinksFor(id){
  return vLinks().filter(l=>!l.off&&(l.a===id||l.b===id))
    .map(l=>({link:l,other:diaryById(l.a===id?l.b:l.a)})).filter(x=>x.other);
}
function vaultChip(t,extra){
  return `<span class="vchip" style="color:${t.hex};border-color:${t.hex}66;background:${t.hex}14"${extra||''}>${esc(t.name)}</span>`;
}
const byWho=b=>b==='hermes'?'Hermes':b==='agent'?'agent':'you';

/* the entry body, formatted as in the Journal app, with [[links]] made clickable */
function vaultBodyHTML(body){
  const links=[];
  const s=String(body||'').replace(/[\uE000\uE001]/g,'').replace(WIKI_RE,(m,name,shown)=>{
    const t=vTopicByName(name);
    links.push(`<span class="wikilink${t?'':' ghost'}" onclick="vaultWikiClick('${esc(encodeURIComponent(name.trim()))}')">${esc((shown||name).trim())}</span>`);
    return '\uE000'+(links.length-1)+'\uE001';
  });
  return JournalCore.renderText(s).replace(/\uE000(\d+)\uE001/g,(m,i)=>links[i]);
}
function vaultWikiClick(enc){
  const name=decodeURIComponent(enc);
  const t=vTopicByName(name)||vaultMakeTopic(name,{by:'you'});
  save(); vaultOpenTopic(t.id);
}

/* ── the Topics + Connections block under an entry (calendar view) ── */
function vaultEntryMeta(e){
  const ix=vaultIndex();
  const refs=ix.byEntry.get(e.id)||[];
  const links=entryLinksFor(e.id);
  return `<div class="jr-links">
    <div class="row wrapf" style="gap:8px">
      <span class="eyebrow" style="margin-right:6px">Topics</span>
      ${refs.map(r=>`<span class="tchip" style="color:${r.topic.hex};background:${r.topic.hex}24"
          title="${esc(r.tag&&r.tag.why?r.tag.why+' — added by '+byWho(r.tag.by):r.wiki?'Linked with [[ ]] in the text':'Added by '+byWho(r.tag&&r.tag.by))}"
          onclick="vaultOpenTopic('${r.topic.id}')"><i style="background:${r.topic.hex}"></i>${esc(r.topic.name)}${r.tag&&!r.wiki
          ?`<button class="vx" title="Remove from this entry" onclick="event.stopPropagation();vaultUntag('${e.id}','${r.topic.id}')">×</button>`:''}</span>`).join('')}
      <button class="tadd" onclick="vaultAddTopicModal('${e.id}')">+ Topic</button>
      <button class="tadd" onclick="vaultLinkModal('${e.id}')">+ Connect</button>
    </div>
    ${links.map(({link,other})=>`<div class="jlink" onclick="vaultOpenEntry('${other.id}',true)">
      <i style="background:${entryInk(other)}"></i>
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
        <span style="font:500 14.5px/1.2 'Outfit',sans-serif;color:var(--tx)">${esc(other.title||'Untitled')} <span style="color:var(--faint);font-weight:400">· ${dMini(other.date)}</span></span>
        ${link.why?`<span style="font:400 13px/1.3 'Outfit',sans-serif;color:var(--dim)">${esc(link.why)}</span>`:''}
      </div>
      <button class="vx" title="Disconnect" onclick="event.stopPropagation();vaultUnlink('${link.id}')">×</button>
      <span style="color:var(--faint)">→</span>
    </div>`).join('')}
  </div>`;
}
function vaultUntag(entryId,topicId){
  const g=vTags().find(x=>x.entryId===entryId&&x.topicId===topicId);
  if(g){ g.off=true; g.at=Date.now(); }
  save(); paintDiary();
}
function vaultUnlink(id){
  const l=vLinks().find(x=>x.id===id); if(l){ l.off=true; l.at=Date.now(); }
  save(); paintDiary();
}
function vaultAddTopicModal(entryId){
  const names=vTopics().map(t=>t.name).sort((a,b)=>a.localeCompare(b));
  modal(`<h2>Add a topic</h2>
    <p class="dim" style="font-size:12.5px;margin:5px 0 14px">Pick one you already have or type a new one.
      You can also write <b>[[Topic]]</b> anywhere in an entry.</p>
    <input id="vt-name" list="vt-list" placeholder="Sleep, Calc anxiety, Mom…" autocomplete="off">
    <datalist id="vt-list">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
    ${names.length?`<div class="row wrapf" style="gap:6px;margin-top:12px">${vTopics().slice(0,24).map(t=>
      vaultChip(t,` onclick="$('vt-name').value=this.textContent;vaultAddTopic('${entryId}')"`)).join('')}</div>`:''}
    <div class="row" style="gap:9px;margin-top:18px">
      <button class="primary" onclick="vaultAddTopic('${entryId}')">Add</button>
      <button class="ghost" onclick="closeModal()">Cancel</button></div>`);
  const inp=$('vt-name'); inp.focus();
  inp.onkeydown=ev=>{ if(ev.key==='Enter'){ ev.preventDefault(); vaultAddTopic(entryId); } };
}
function vaultAddTopic(entryId){
  const name=$('vt-name').value.trim(); if(!name){ toast('Type a topic name.'); return; }
  const t=vTopicByName(name)||vaultMakeTopic(name,{by:'you'});
  vaultTagEntry(entryId,t.id,'you');
  save(); closeModal(); paintDiary();
}
function vaultLinkModal(entryId){
  const others=(db.diary||[]).filter(x=>x.id!==entryId).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  if(!others.length){ toast('Write another entry first — there is nothing to connect this to yet.'); return; }
  modal(`<h2>Connect to another entry</h2>
    <label class="lbl" style="margin-top:14px">Entry</label>
    <select id="vl-to">${others.map(o=>`<option value="${o.id}">${esc(dShort(o.date))} · ${esc(o.title||'Untitled')}</option>`).join('')}</select>
    <label class="lbl" style="margin-top:14px">Why <span class="faint" style="text-transform:none;letter-spacing:0">— optional</span></label>
    <input id="vl-why" placeholder="Same worry, a month apart" autocomplete="off">
    <div class="row" style="gap:9px;margin-top:18px">
      <button class="primary" onclick="vaultLinkSave('${entryId}')">Connect</button>
      <button class="ghost" onclick="closeModal()">Cancel</button></div>`);
}
function vaultLinkSave(entryId){
  vaultLinkEntries(entryId,$('vl-to').value,'you',$('vl-why').value.trim());
  save(); closeModal(); paintDiary();
}

/* ── navigation between the calendar and the vault ── */
let diaMode='cal', diaFromVault=false, diaShownMode='cal';
let vaultSel=null, vaultQ='', vaultShowEntries=true;
function diaSetMode(m){ diaMode=m; diaFromVault=false; diaFromInsights=null; if(m==='vault'){ diaSel=null; diaEntrySel=null; } paintDiary(); }
/* Insights → a day it counted, on the calendar, with a way back. Remembered by
   the day, so picking another pad drops the way back on its own. */
let diaFromInsights=null;
const diaBackToInsights=()=>!!diaFromInsights&&diaFromInsights===diaSel;
function diaInsightsGo(dk){
  diaMode='cal'; diaFromVault=false; diaFromInsights=dk; diaCal=dk.slice(0,7);
  diaOpenDay(dk); window.scrollTo(0,0);
}
function vaultOpenTopic(id){
  diaMode='vault'; diaFromVault=false; diaSel=null; diaEntrySel=null;
  vaultSel=id; vaultQ='';
  if(cur!=='dia') tab('dia'); else paintDiary();
  if(VG){ VG.focus='t:'+id; vgKick(); }
  const p=$('vault-panel'); if(p&&window.innerWidth<=760) p.scrollIntoView({behavior:'smooth',block:'start'});
}
function vaultOpenEntry(id,keepReturn){
  const e=diaryById(id); if(!e) return;
  diaFromVault=keepReturn?diaFromVault:(diaMode==='vault');
  diaMode='cal'; diaCal=e.date.slice(0,7); diaSel=e.date; diaEntrySel=e.id;
  paintDiary();
}

/* an entry's colour on the water: its mood if it has one, else its tag */
const entryInk=e=>e.mood?MOOD_INK[e.mood]||diaMoodInfo(e.mood).hex:tagWater(e.tagId);
/* ── the vault page ── */
let VX=null;     // index for the current paint
function paintVault(){
  releaseVault();
  VX=vaultIndex();
  const topics=vTopics(), n=(db.diary||[]).length;
  const loose=(db.diary||[]).filter(e=>!(VX.byEntry.get(e.id)||[]).length).length;
  const hermes=MODE!=='hosted';
  const P=PondArt; P.PF.motion=pondMotionOn(); P.reseed(23);
  const amb=[P.deep('koi',P.loop(450,310,330,220,6,.4),70,false,1.8),P.deep('ray',P.loop(420,300,260,180,5,.5),90,true,2.2),
    P.deep('catfish',P.loop(500,330,280,160,6,.5),80,false,1.6),P.caustics(900,620,.2),
    P.ripple(440,290,260,0),P.ripple(640,170,160,2),P.ripple(230,200,180,4),P.glints(900,620,12)].join('');
  const nothing=!topics.length&&(!vaultShowEntries||!n);
  $('dia-body').innerHTML=`<div class="vt">${diaHeader()}
  ${loose&&n?`<div class="vt-ban"><div class="pie"></div>
    <p><b>${loose===n?`None of your ${n} entr${n===1?'y is':'ies are'}`:`${loose} of your ${n} entries ${loose===1?'isn’t':'aren’t'}`} in the vault yet.</b>
      ${hermes?'Hermes can tag and connect them for you. Nothing is added until you approve it.':'Add a topic from any entry, or write [[Topic]] in its text.'}</p>
    ${hermes?`<button onclick="vaultCopyAsk(this)">Copy request for Hermes</button><button class="gh" onclick="checkInbox()">Check inbox</button>`:''}
  </div>`:''}
  <div class="vt-grid">
    <div class="vt-map water">
      <div class="amb" style="inset:auto;left:50%;top:50%;width:900px;height:620px;margin:-310px 0 0 -450px">${amb}</div>
      <canvas id="vg"></canvas>
      <div class="vt-leg">
        <span><i style="width:12px;height:12px;border-radius:50%;background:#6f9e7a"></i>Topic</span>
        <span><svg width="18" height="9" viewBox="-32 -12 56 24"><path d="M-17 0 L-30 -8 Q-26 0 -30 8 Z" fill="#f0b35a"/><ellipse cx="-2" cy="0" rx="17" ry="7" fill="#f0b35a"/><ellipse cx="9" cy="0" rx="10" ry="6.5" fill="#f0b35a"/></svg>Entry</span>
        <span><i style="width:18px;height:0;border-top:1.5px dashed #f7c7a6"></i>Connection</span>
      </div>
      <div class="vt-ctl">
        <button onclick="vgZoom(1.25)" title="Zoom in">+</button>
        <button onclick="vgZoom(0.8)" title="Zoom out">−</button>
        <button onclick="vgFit()" title="Fit everything" style="font-size:14px">⤢</button>
      </div>
      <div class="vt-hint">Drag to pan · scroll to zoom · click a pad</div>
      ${nothing?`<div class="vt-empty"><b>A still pond, for now</b>${n?'Turn on “Show entries” to see every entry swimming here.':'Write a few journal entries and they’ll swim here. Topics become lily pads they gather around.'}</div>`
        :!topics.length?`<div class="vt-empty" style="top:auto;bottom:40px;transform:translateX(-50%)">No topics yet, so every entry swims free.</div>`:''}
    </div>
    <div class="vt-side" id="vault-panel"></div>
  </div></div>`;
  paintVaultSide();
  vgInit();
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>vgDraw());
}
function vaultSearch(q){ vaultQ=q; if(q) vaultSel=null; paintVaultSide(); vgDraw(); }
function vaultMatchTopic(t,q){
  return vNorm(t.name).includes(q)||(t.aliases||[]).some(a=>vNorm(a).includes(q))||vNorm(t.summary).includes(q);
}
function vaultMatchEntry(e,q){ return vNorm(e.title).includes(q)||vNorm(e.body).includes(q); }
function paintVaultSide(){
  if(!VX) VX=vaultIndex();
  const q=vNorm(vaultQ);
  const P=$('vault-panel'); if(!P) return;
  const count=t=>(VX.byTopic.get(t.id)||[]).length;
  const list=vTopics().slice().sort((a,b)=>count(b)-count(a)||a.name.localeCompare(b.name));
  const MAXT=14;
  const tabs=`<div class="vt-tabs">${list.slice(0,MAXT).map(t=>`<button class="${vaultSel===t.id?'on':''}" onclick="vaultPick('${t.id}')"><i style="background:${t.hex}"></i>${esc(t.name)}</button>`).join('')}
    <button class="add" onclick="vaultNewTopicModal()">+ Topic</button></div>
    ${list.length>MAXT?`<span class="pcard-s" style="margin-top:-8px">${list.length-MAXT} more topic${list.length-MAXT===1?'':'s'} — search to find them</span>`:''}`;
  const t=vaultSel&&vTopic(vaultSel);
  P.innerHTML=tabs+(t?vaultTopicPage(t):q?vaultSearchResults(q):vaultOverview());
}
function vaultPick(id){
  vaultSel=vaultSel===id?null:id;
  if(vaultSel){ vaultQ=''; const qi=$('vault-q'); if(qi) qi.value=''; if(VG){ VG.focus='t:'+id; vgKick(); } }
  paintVaultSide(); vgDraw();
}
function vaultEntryRow(e,why,extra){
  return `<div class="vt-e" onclick="vaultOpenEntry('${e.id}')">
    <i style="background:${entryInk(e)}"></i>
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px">
      <span class="t">${esc(e.title||'Untitled')}</span>
      <span class="d">${dMini(e.date)}${e.date.slice(0,4)!==today().slice(0,4)?', '+e.date.slice(0,4):''}</span>
      ${why?`<span class="w">${why}</span>`:''}
    </div>${extra||''}
  </div>`;
}
function vaultSnippet(body,q){
  const s=String(body||'').replace(/\s+/g,' '); const i=vNorm(s).indexOf(q);
  if(i<0) return esc(s.slice(0,120))+(s.length>120?'…':'');
  const a=Math.max(0,i-50), b=Math.min(s.length,i+q.length+70);
  return (a?'…':'')+esc(s.slice(a,i))+`<mark>${esc(s.slice(i,i+q.length))}</mark>`+esc(s.slice(i+q.length,b))+(b<s.length?'…':'');
}
function vaultSearchResults(q){
  const ts=vTopics().filter(t=>vaultMatchTopic(t,q));
  const es=(db.diary||[]).filter(e=>vaultMatchEntry(e,q)).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  return `<div style="display:flex;flex-direction:column;gap:12px">
    <span class="eyebrow">Search · “${esc(vaultQ.trim())}”</span>
    ${ts.length?`<div class="vt-tabs">${ts.map(t=>`<button onclick="vaultPick('${t.id}')"><i style="background:${t.hex}"></i>${esc(t.name)}</button>`).join('')}</div>`:''}
    <div class="vt-es" style="border:none;padding:0">${es.length?es.map(e=>vaultEntryRow(e,vaultSnippet(e.body,q))).join('')
      :`<p class="pcard-s" style="line-height:1.5">No entries mention that.</p>`}</div></div>`;
}
function vaultOverview(){
  const topics=vTopics(), n=(db.diary||[]).length;
  const loose=(db.diary||[]).filter(e=>!(VX.byEntry.get(e.id)||[]).length).length;
  const hermes=MODE!=='hosted';
  const tile=(v,l,col)=>`<div><b style="color:${col||'var(--tx)'}">${v}</b><em>${l}</em></div>`;
  return `<div style="display:flex;flex-direction:column;gap:14px;padding-top:6px">
    <div class="vt-tn"><i style="background:conic-gradient(from 200deg,transparent 0 34deg,#6f9e7a 34deg 360deg)"></i><b>Your vault</b></div>
    <p class="vt-sum" style="font-size:15px;white-space:normal">Every fish is a journal entry and every lily pad a topic. Entries that share a topic
      gather around the same pad, so the themes you keep coming back to form little schools.</p>
    <div class="jr-st">${tile(topics.length,'Topics')}${tile(n,'Entries')}${tile(loose,'Free-swimming',loose?'#a8762f':null)}</div>
    <div style="background:#f1ebdf;border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:8px">
      <b style="font:600 14px/1.2 'Outfit',sans-serif">${hermes?'Let Hermes build it':'Building the vault'}</b>
      <p style="margin:0;font:400 13.5px/1.5 'Outfit',sans-serif;color:var(--label)">${hermes
        ?`Hermes reads your journal, names the topics that recur, tags each entry and connects entries that belong together.
          Everything it suggests arrives as a preview you approve.`
        :`On your computer, Hermes can tag and connect entries for you. Here you can add topics by hand.`}
        You can also add a topic from any entry, or write <b>[[Topic]]</b> in its text.</p>
      ${hermes?`<div class="row wrapf" style="gap:8px"><button class="pbtn sm" onclick="vaultCopyAsk(this)">Copy request for Hermes</button>
        <button class="pbtn sm" onclick="checkInbox()">Check for suggestions</button></div>`:''}
    </div></div>`;
}
function vaultCopyAsk(btn){
  const txt='Open my Catching Days folder, read AGENTS.md and agent-context.md, and do Job 3: organize my journal vault. '+
    'Tag the entries that are not in the vault yet, connect entries that belong together, and write everything to inbox.json.';
  navigator.clipboard.writeText(txt).then(()=>{ const o=btn.textContent; btn.textContent='Copied'; setTimeout(()=>btn.textContent=o,1400); })
    .catch(()=>toast('Copy failed.'));
}
function vaultTopicPage(t){
  const list=VX.byTopic.get(t.id)||[];
  const co=new Map();
  list.forEach(({entry})=>(VX.byEntry.get(entry.id)||[]).forEach(r=>{ if(r.topic.id!==t.id) co.set(r.topic.id,(co.get(r.topic.id)||0)+1); }));
  const related=[...co.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([id,n])=>({t:vTopic(id),n})).filter(x=>x.t);
  const dates=list.map(x=>x.entry.date).filter(Boolean).sort();
  const who=t.by==='hermes'?'added by Hermes, approved by you':t.by==='agent'?'added by an agent, approved by you':'added by you';
  return `<div style="display:flex;flex-direction:column;gap:12px;padding-top:6px">
      <div class="vt-tn"><i style="background:conic-gradient(from 200deg,transparent 0 34deg,${t.hex} 34deg 360deg)"></i><b>${esc(t.name)}</b></div>
      <div class="pcard-s" style="line-height:1.45">${list.length} entr${list.length===1?'y':'ies'} · ${who}${
        dates.length>1?` · ${dShort(dates[0])} to ${dShort(dates[dates.length-1])}`:''}</div>
      ${t.summary?`<p class="vt-sum">${esc(t.summary)}</p>`
        :`<p class="pcard-s" style="line-height:1.5;margin:0">No summary yet. Hermes writes one when it tags entries, or add your own with Edit.</p>`}
      ${t.aliases.length?`<div class="vt-al"><em class="eyebrow" style="font-style:normal;margin-right:4px">Also called</em>${t.aliases.map(a=>`<span>${esc(a)}</span>`).join('')}</div>`:''}
      <div class="row" style="gap:8px"><button class="pbtn sm" onclick="vaultEditTopicModal('${t.id}')">Edit</button>
        <button class="pbtn sm" style="border-color:transparent;color:var(--faint)" onclick="vaultDeleteTopicModal('${t.id}')">Delete</button></div>
    </div>
    ${related.length?`<div style="display:flex;flex-direction:column;gap:8px"><span class="eyebrow">Often alongside</span>
      <div class="vt-tabs">${related.map(x=>`<button onclick="vaultPick('${x.t.id}')" title="${x.n} shared entr${x.n===1?'y':'ies'}"><i style="background:${x.t.hex}"></i>${esc(x.t.name)}</button>`).join('')}</div></div>`:''}
    <div class="vt-es"><span class="eyebrow" style="margin-bottom:4px">Entries</span>
      ${list.length?list.map(({entry,ref})=>vaultEntryRow(entry,
          ref.tag&&ref.tag.why?`“${esc(ref.tag.why)}”`:ref.wiki?'Linked in the text':'',
          ref.tag&&!ref.wiki?`<button class="vx" title="Remove from this entry" onclick="event.stopPropagation();vaultUntagHere('${entry.id}','${t.id}')">×</button>`:'')).join('')
        :`<p class="pcard-s" style="line-height:1.5">Nothing tagged with this yet.</p>`}
    </div>`;
}
function vaultUntagHere(entryId,topicId){
  const g=vTags().find(x=>x.entryId===entryId&&x.topicId===topicId);
  if(g){ g.off=true; g.at=Date.now(); }
  save(); paintVault();
}
function vaultNewTopicModal(){ vaultEditTopicModal(null); }
function vaultEditTopicModal(id){
  const t=id?vTopic(id):null;
  modal(`<h2>${t?'Edit topic':'New topic'}</h2>
    <label class="lbl" style="margin-top:14px">Name</label>
    <input id="vte-name" value="${esc(t?t.name:'')}" autocomplete="off">
    <label class="lbl" style="margin-top:14px">Also called <span class="faint" style="text-transform:none;letter-spacing:0">— comma separated; [[links]] with these names land here too</span></label>
    <input id="vte-al" value="${esc(t?t.aliases.join(', '):'')}" autocomplete="off">
    <label class="lbl" style="margin-top:14px">Summary</label>
    <textarea id="vte-sum" style="min-height:90px">${esc(t?t.summary:'')}</textarea>
    <label class="lbl" style="margin-top:14px">Color</label>
    <div class="row wrapf" id="vte-sw" style="gap:7px">${VAULT_PALETTE.map(h=>`<button class="stk-sw${(t?t.hex:VAULT_PALETTE[0])===h?' on':''}" data-k="${h}"
      style="background:${h}" onclick="document.querySelectorAll('#vte-sw .stk-sw').forEach(b=>b.classList.toggle('on',b===this))"></button>`).join('')}</div>
    <div class="row" style="gap:9px;margin-top:20px">
      <button class="primary" onclick="vaultSaveTopic(${t?`'${t.id}'`:'null'})">Save</button>
      <button class="ghost" onclick="closeModal()">Cancel</button></div>`);
  $('vte-name').focus();
}
function vaultSaveTopic(id){
  const name=$('vte-name').value.trim(); if(!name){ toast('A topic needs a name.'); return; }
  const clash=vTopicByName(name); if(clash&&clash.id!==id){ toast(`“${clash.name}” already exists.`); return; }
  const aliases=$('vte-al').value.split(',').map(s=>s.trim()).filter(Boolean);
  const hex=(document.querySelector('#vte-sw .stk-sw.on')||{}).dataset?.k||VAULT_PALETTE[0];
  let t=id?vTopic(id):null;
  if(!t) t=vaultMakeTopic(name,{by:'you'});
  Object.assign(t,{name:name.slice(0,80),aliases,summary:$('vte-sum').value.trim(),hex,updated:Date.now()});
  vaultSel=t.id; save(); closeModal(); if(cur==='dia'&&diaMode==='vault') paintVault(); else paintDiary();
}
function vaultDeleteTopicModal(id){
  const t=vTopic(id); if(!t) return;
  modal(`<h2>Delete “${esc(t.name)}”?</h2>
    <p class="dim" style="font-size:13px">The entries stay exactly as they are — only the topic and its tags go.
      Anywhere you wrote [[${esc(t.name)}]] turns back into plain text you can click to recreate it.</p>
    <div class="row" style="gap:9px;margin-top:18px">
      <button class="primary" style="background:var(--bad);color:#fff" onclick="vaultDeleteTopic('${id}')">Delete</button>
      <button class="ghost" onclick="closeModal()">Cancel</button></div>`);
}
function vaultDeleteTopic(id){
  db.vaultTopics=vTopics().filter(t=>t.id!==id);
  db.vaultTags=vTags().filter(g=>g.topicId!==id);
  if(vaultSel===id) vaultSel=null;
  save(); closeModal(); paintVault();
}

/* ── graph ──
   A small force layout on a canvas: nodes push each other apart, links pull
   them together, a weak pull keeps everything near the middle. Positions are
   kept by node id between repaints so the picture doesn't reshuffle every
   time you click something. */
let VG=null, vgView=null, vgFocus=null;
// Keep pan, zoom and positions across visits, but release the canvas,
// its pixel buffer and references to journal entries when the graph closes.
function releaseVault(){
  VX=null;
  if(!VG) return;
  vgView=VG.view; vgFocus=VG.focus;
  VG.observer.disconnect();
  cancelAnimationFrame(VG.raf);
  VG.cv.width=VG.cv.height=0;
  VG=null;
}
const VG_POS=new Map();
function vgBuild(){
  const nodes=[], edges=[], by=new Map();
  const add=n=>{ const p=VG_POS.get(n.id);
    if(p){ n.x=p.x; n.y=p.y; } else { const a=Math.random()*Math.PI*2, r=40+Math.random()*120; n.x=Math.cos(a)*r; n.y=Math.sin(a)*r; }
    n.vx=0; n.vy=0; nodes.push(n); by.set(n.id,n); };
  vTopics().forEach(t=>{ const c=(VX.byTopic.get(t.id)||[]).length;
    add({id:'t:'+t.id,kind:'topic',ref:t.id,label:t.name,hex:t.hex,r:18+7*Math.sqrt(c),count:c,t}); });
  if(vaultShowEntries){
    (db.diary||[]).forEach(e=>add({id:'e:'+e.id,kind:'entry',ref:e.id,e,
      label:`${e.title||'Untitled'} · ${dShort(e.date)}`,hex:entryInk(e),ang:vgAng(e.id),r:10}));
    VX.byEntry.forEach((refs,eid)=>refs.forEach(r=>edges.push({a:'e:'+eid,b:'t:'+r.topic.id,len:100})));
    vLinks().forEach(l=>{ if(!l.off) edges.push({a:'e:'+l.a,b:'e:'+l.b,len:80,link:true}); });
  } else {
    const co=new Map();
    VX.byEntry.forEach(refs=>{ const ids=refs.map(r=>r.topic.id).sort();
      for(let i=0;i<ids.length;i++) for(let j=i+1;j<ids.length;j++){ const k=ids[i]+'|'+ids[j]; co.set(k,(co.get(k)||0)+1); } });
    co.forEach((w,k)=>{ const [a,b]=k.split('|'); edges.push({a:'t:'+a,b:'t:'+b,len:200/Math.sqrt(w),w}); });
  }
  const E=edges.filter(ed=>{ ed.s=by.get(ed.a); ed.d=by.get(ed.b); return ed.s&&ed.d; });
  const nb=new Map(nodes.map(n=>[n.id,new Set()]));
  E.forEach(ed=>{ nb.get(ed.a).add(ed.b); nb.get(ed.b).add(ed.a); });

  return {nodes,edges:E,by,nb};
}
function vgInit(){
  const cv=$('vg'); if(!cv) return;
  const g=vgBuild();
  const keep=vgView;
  VG={cv,ctx:cv.getContext('2d'),...g,view:keep||{x:0,y:0,k:1},alpha:1,hover:null,drag:null,
    focus:vgFocus,raf:0,fitted:!!keep,ptrs:new Map()};
  const newcomers=g.nodes.some(n=>!VG_POS.has(n.id));
  if(!newcomers) VG.alpha=0.25;
  vgSize();
  const ro=VG.observer=new ResizeObserver(()=>{ if(!cv.isConnected||VG?.cv!==cv){ ro.disconnect(); return; } vgSize(); vgDraw(); });
  ro.observe(cv.parentNode);
  cv.addEventListener('pointerdown',vgDown);
  cv.addEventListener('pointermove',vgMove);
  cv.addEventListener('pointerup',vgUp);
  cv.addEventListener('pointercancel',vgUp);
  cv.addEventListener('pointerleave',()=>{ if(VG&&!VG.drag){ VG.hover=null; vgDraw(); } });
  cv.addEventListener('wheel',vgWheel,{passive:false});
  if(!keep){ for(let i=0;i<320&&VG.alpha>0.02;i++) vgStep(); vgFit(true); }
  vgKick();
}
function vgSize(){
  const cv=VG.cv, r=cv.parentNode.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
  VG.w=r.width; VG.h=r.height;
  cv.width=Math.round(r.width*dpr); cv.height=Math.round(r.height*dpr);
  cv.style.width=r.width+'px'; cv.style.height=r.height+'px';
  VG.dpr=dpr;
}
function vgStep(){
  const N=VG.nodes, a=VG.alpha;
  for(let i=0;i<N.length;i++){ const p=N[i];
    for(let j=i+1;j<N.length;j++){ const q=N[j];
      let dx=q.x-p.x, dy=q.y-p.y, d2=dx*dx+dy*dy;
      if(d2<1){ dx=Math.random()-.5; dy=Math.random()-.5; d2=1; }
      if(d2>360000) continue;
      const d=Math.sqrt(d2), f=Math.min(30,(p.kind==='topic'&&q.kind==='topic'?320:p.kind==='topic'||q.kind==='topic'?150:110)*a/d);
      const fx=dx/d*f, fy=dy/d*f;
      p.vx-=fx; p.vy-=fy; q.vx+=fx; q.vy+=fy;
    } }
  VG.edges.forEach(ed=>{ const p=ed.s, q=ed.d;
    const dx=q.x-p.x, dy=q.y-p.y, d=Math.sqrt(dx*dx+dy*dy)||1;
    const f=(d-ed.len)*0.08*a*(ed.w?Math.min(2,ed.w):1), fx=dx/d*f, fy=dy/d*f;
    const wp=p.kind==='topic'?0.35:1, wq=q.kind==='topic'?0.35:1;
    p.vx+=fx*wp; p.vy+=fy*wp; q.vx-=fx*wq; q.vy-=fy*wq; });
  N.forEach(n=>{
    const deg=VG.nb.get(n.id).size;
    const pull=deg?0.008:0.02;       // loose entries sit in a ring just outside the clusters
    n.vx-=n.x*pull*a; n.vy-=n.y*pull*a;
    if(VG.drag&&VG.drag.node===n){ n.vx=0; n.vy=0; return; }
    n.vx*=0.62; n.vy*=0.62; n.x+=n.vx; n.y+=n.vy;
    VG_POS.set(n.id,{x:n.x,y:n.y});
  });
  VG.alpha*=0.985;
}
function vgKick(){
  if(!VG||VG.raf) return;
  const loop=()=>{
    if(!VG||!VG.cv.isConnected){ if(VG) VG.raf=0; return; }
    if(VG.alpha>0.02||VG.drag){ vgStep(); }
    const panning=VG.focus?!vgCenterOn(VG.focus):false;
    vgDraw();
    if(VG.alpha>0.02||VG.drag||panning){ VG.raf=requestAnimationFrame(loop); } else VG.raf=0;
  };
  VG.raf=requestAnimationFrame(loop);
}
/* glide the view until the focused node sits in the middle; true once there */
function vgCenterOn(id){
  const n=VG.by.get(id); if(!n){ VG.focus=null; return true; }
  const tx=-n.x*VG.view.k, ty=-n.y*VG.view.k;
  VG.view.x+=(tx-VG.view.x)*0.18; VG.view.y+=(ty-VG.view.y)*0.18;
  if(Math.hypot(tx-VG.view.x,ty-VG.view.y)<1){ VG.view.x=tx; VG.view.y=ty; VG.focus=null; return true; }
  return false;
}
const vgToScreen=(x,y)=>[x*VG.view.k+VG.w/2+VG.view.x, y*VG.view.k+VG.h/2+VG.view.y];
const vgToWorld=(sx,sy)=>[(sx-VG.w/2-VG.view.x)/VG.view.k, (sy-VG.h/2-VG.view.y)/VG.view.k];
function vgFit(quiet){
  if(!VG||!VG.nodes.length){ return; }
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  VG.nodes.forEach(n=>{ x0=Math.min(x0,n.x-n.r-30); y0=Math.min(y0,n.y-n.r); x1=Math.max(x1,n.x+n.r+30); y1=Math.max(y1,n.y+n.r+18); });
  const pad=70, k=Math.max(0.12,Math.min(1.8,Math.min((VG.w-pad)/(x1-x0||1),(VG.h-pad)/(y1-y0||1))));
  VG.view={k,x:-(x0+x1)/2*k,y:-(y0+y1)/2*k};
  if(!quiet) vgDraw();
}
function vgZoom(f,sx,sy){
  if(!VG) return;
  sx=sx??VG.w/2; sy=sy??VG.h/2;
  const [wx,wy]=vgToWorld(sx,sy);
  VG.view.k=Math.max(0.1,Math.min(4,VG.view.k*f));
  VG.view.x=sx-VG.w/2-wx*VG.view.k; VG.view.y=sy-VG.h/2-wy*VG.view.k;
  vgDraw();
}
function vgWheel(ev){ ev.preventDefault(); const r=VG.cv.getBoundingClientRect();
  vgZoom(Math.exp(-ev.deltaY*0.0015),ev.clientX-r.left,ev.clientY-r.top); }
function vgHit(sx,sy){
  const [wx,wy]=vgToWorld(sx,sy); let best=null, bd=Infinity;
  VG.nodes.forEach(n=>{ const d=Math.hypot(n.x-wx,n.y-wy); const lim=n.r+6/VG.view.k;
    if(d<lim&&d<bd){ bd=d; best=n; } });
  return best;
}
function vgPt(ev){ const r=VG.cv.getBoundingClientRect(); return [ev.clientX-r.left,ev.clientY-r.top]; }
function vgDown(ev){
  VG.cv.setPointerCapture(ev.pointerId);
  const [sx,sy]=vgPt(ev);
  VG.ptrs.set(ev.pointerId,[sx,sy]);
  if(VG.ptrs.size===2){ const [a,b]=[...VG.ptrs.values()]; VG.pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1])}; VG.drag=null; return; }
  const n=vgHit(sx,sy);
  VG.drag={node:n,sx,sy,vx:VG.view.x,vy:VG.view.y,moved:false};
  VG.cv.style.cursor='grabbing';
}
function vgMove(ev){
  if(!VG) return;
  const [sx,sy]=vgPt(ev);
  if(VG.ptrs.has(ev.pointerId)) VG.ptrs.set(ev.pointerId,[sx,sy]);
  if(VG.pinch&&VG.ptrs.size===2){
    const [a,b]=[...VG.ptrs.values()], d=Math.hypot(a[0]-b[0],a[1]-b[1]);
    vgZoom(d/VG.pinch.d,(a[0]+b[0])/2,(a[1]+b[1])/2); VG.pinch.d=d; return;
  }
  const D=VG.drag;
  if(D){
    if(Math.hypot(sx-D.sx,sy-D.sy)>4) D.moved=true;
    if(D.node){ if(!D.moved) return;
      const [wx,wy]=vgToWorld(sx,sy); D.node.x=wx; D.node.y=wy; VG_POS.set(D.node.id,{x:wx,y:wy});
      VG.alpha=Math.max(VG.alpha,0.15); vgKick(); }
    else { VG.view.x=D.vx+(sx-D.sx); VG.view.y=D.vy+(sy-D.sy); vgDraw(); }
    return;
  }
  const h=vgHit(sx,sy);
  if(h!==VG.hover){ VG.hover=h; VG.cv.style.cursor=h?'pointer':'grab'; vgDraw(); }
}
function vgUp(ev){
  if(!VG) return;
  VG.ptrs.delete(ev.pointerId);
  if(VG.ptrs.size<2) VG.pinch=null;
  const D=VG.drag; VG.drag=null;
  VG.cv.style.cursor=VG.hover?'pointer':'grab';
  if(!D||D.moved||ev.type==='pointercancel') return;
  const n=D.node;
  if(!n) return;
  if(n.kind==='topic') vaultPick(n.ref);
  else vaultOpenEntry(n.ref);
}
/* The map is drawn on the water: topics are lily pads (a disc with the
   notch cut out), entries are small koi in their mood's colour, and
   entry-to-entry connections are dashed. Same force layout as before. */
const vgAng=id=>{ let x=7; for(const c of String(id)) x=(x*31+c.charCodeAt(0))>>>0; return (x%628)/100; };
function vgKoi(ctx,col){
  ctx.fillStyle=col;
  ctx.globalAlpha*=.85; ctx.beginPath(); ctx.moveTo(-17,0); ctx.lineTo(-30,-8); ctx.quadraticCurveTo(-26,0,-30,8); ctx.closePath(); ctx.fill(); ctx.globalAlpha/=.85;
  const a0=ctx.globalAlpha; ctx.globalAlpha=a0*.7;
  ctx.beginPath(); ctx.ellipse(4,-7,5,2.2,-0.52,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(4,7,5,2.2,0.52,0,Math.PI*2); ctx.fill();
  ctx.globalAlpha=a0;
  ctx.beginPath(); ctx.ellipse(-2,0,17,7,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(9,0,10,6.5,0,0,Math.PI*2); ctx.fill();
  ctx.shadowColor='transparent';
  ctx.fillStyle='#fbf8f2';
  ctx.beginPath(); ctx.ellipse(-3,-1,6,3.5,0,0,Math.PI*2); ctx.fill();
}
function vgDraw(){
  if(!VG||!VG.cv.isConnected) return;
  const {ctx,dpr,w,h}=VG;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  const q=vNorm(vaultQ);
  const focusNode=VG.hover||(vaultSel?VG.by.get('t:'+vaultSel):null);
  const near=focusNode?VG.nb.get(focusNode.id):null;
  const lit=n=>{
    if(q){ return n.kind==='topic'?vaultMatchTopic(n.t,q):vaultMatchEntry(n.e,q); }
    if(!focusNode) return true;
    return n===focusNode||near.has(n.id);
  };
  const k=VG.view.k, zs=Math.min(1.6,Math.max(0.55,k));
  ctx.lineCap='round';
  VG.edges.forEach(ed=>{
    const on=focusNode&&(ed.s===focusNode||ed.d===focusNode);
    const [x1,y1]=vgToScreen(ed.s.x,ed.s.y), [x2,y2]=vgToScreen(ed.d.x,ed.d.y);
    ctx.beginPath(); ctx.moveTo(x1,y1);
    if(ed.link){
      ctx.globalAlpha=(focusNode||q)?(on?.95:.25):.85;
      ctx.strokeStyle='#f7c7a6'; ctx.lineWidth=1.6; ctx.setLineDash([5,6]);
      const mx=(x1+x2)/2, my=(y1+y2)/2, dx=x2-x1, dy=y2-y1, L=Math.hypot(dx,dy)||1;
      ctx.quadraticCurveTo(mx-dy/L*28,my+dx/L*28,x2,y2);
    } else {
      ctx.globalAlpha=on?.6:(focusNode||q)?.08:(ed.w?.3:.18);
      ctx.strokeStyle=on?'#fbf8f2':'#cfe9e3'; ctx.setLineDash([]);
      ctx.lineWidth=ed.w?Math.min(4,0.8+ed.w*0.6):on?1.6:1;
      ctx.lineTo(x2,y2);
    }
    ctx.stroke();
  });
  ctx.setLineDash([]);
  const topics=VG.nodes.filter(n=>n.kind==='topic'), entries=VG.nodes.filter(n=>n.kind==='entry');
  topics.forEach(n=>{
    const [x,y]=vgToScreen(n.x,n.y), r=n.r*zs, on=n.ref===vaultSel||n===VG.hover, rot=vgAng(n.id);
    ctx.save();
    ctx.globalAlpha=lit(n)?1:.3;
    if(on){ ctx.shadowColor=n.hex; ctx.shadowBlur=16; }
    else { ctx.shadowColor='rgba(5,25,28,.45)'; ctx.shadowBlur=12; ctx.shadowOffsetY=8; }
    ctx.fillStyle=on?'#86b58f':'#5f9470';
    ctx.beginPath(); ctx.moveTo(x,y); ctx.arc(x,y,r,rot+0.49,rot+Math.PI*2); ctx.closePath(); ctx.fill();
    ctx.shadowColor='transparent'; ctx.shadowBlur=0; ctx.shadowOffsetY=0;
    ctx.strokeStyle='rgba(255,255,255,.14)'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.arc(x,y,r*.8,0,Math.PI*2); ctx.stroke();
    const cr=Math.max(5,9*zs), g=ctx.createRadialGradient(x,y,0,x,y,cr);
    g.addColorStop(0,'#fbf8f2'); g.addColorStop(.25,'#fbf8f2'); g.addColorStop(.3,n.hex); g.addColorStop(1,n.hex);
    ctx.shadowColor=n.hex; ctx.shadowBlur=14;
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,cr,0,Math.PI*2); ctx.fill();
    ctx.restore();
  });
  entries.forEach(n=>{
    const [x,y]=vgToScreen(n.x,n.y), s=.64*zs*(n===VG.hover?1.2:1);
    ctx.save();
    ctx.globalAlpha=lit(n)?1:.25;
    ctx.translate(x,y); ctx.rotate(n.ang); ctx.scale(s,s); ctx.translate(5,0);
    ctx.shadowColor='rgba(5,25,28,.45)'; ctx.shadowBlur=5; ctx.shadowOffsetY=4;
    vgKoi(ctx,n.hex);
    ctx.restore();
  });
  /* labels */
  ctx.textAlign='center'; ctx.textBaseline='top';
  topics.forEach(n=>{
    if(!(k>0.3||lit(n)&&(focusNode||q))) return;
    const [x,y]=vgToScreen(n.x,n.y), r=n.r*zs;
    ctx.globalAlpha=lit(n)?1:.35;
    const fs=Math.round(17*Math.min(1.15,Math.max(.8,k)));
    ctx.font=`400 ${fs}px 'Young Serif', Georgia, serif`;
    const label=n.label.length>28?n.label.slice(0,27)+'…':n.label;
    ctx.shadowColor='#0a2a2f'; ctx.shadowBlur=8;
    ctx.fillStyle='#fbf8f2'; ctx.fillText(label,x,y+r+8);
    ctx.shadowBlur=0; ctx.shadowColor='transparent';
    ctx.font=`400 12px Outfit, sans-serif`; ctx.fillStyle='#9fc2bb';
    ctx.fillText(n.count+(n.count===1?' entry':' entries'),x,y+r+11+fs);
  });
  ctx.textAlign='left'; ctx.textBaseline='middle';
  entries.forEach(n=>{
    const show=n===VG.hover||(focusNode&&near.has(n.id))||(q&&lit(n))||k>1.5;
    if(!show) return;
    const [x,y]=vgToScreen(n.x,n.y);
    ctx.globalAlpha=lit(n)?1:.4;
    ctx.font=`400 12px Outfit, sans-serif`;
    const t=n.e.title||'Untitled', label=dShort(n.e.date).replace(/(st|nd|rd|th)$/,'')+' · '+(t.length>24?t.slice(0,23)+'…':t);
    const tw=ctx.measureText(label).width, bx=x+14*zs+4, by=y-10;
    ctx.fillStyle='rgba(15,59,65,.82)';
    ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(bx,by,tw+14,20,7); else ctx.rect(bx,by,tw+14,20); ctx.fill();
    ctx.fillStyle='#cfe2dd'; ctx.fillText(label,bx+7,by+10.5);
  });
  ctx.globalAlpha=1;
}

/* ── Hermes' suggestions, arriving through inbox.json ──
   {"vault":{"topics":[{name,summary,aliases}],
             "tags":[{entry,topics:[…],why}],
             "links":[{from,to,why}]}}
   Entries are referenced by id (agent-context.md prints them). Anything that
   names an entry we don't have is dropped, never guessed at. */
function vaultEntryRef(ref){
  if(!ref) return null;
  const s=String(ref).trim();
  const e=diaryById(s); if(e) return e;
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)){ const es=(db.diary||[]).filter(x=>x.date===s); if(es.length===1) return es[0]; }
  return null;
}
function vaultInboxParse(v){
  const out={topics:[],updates:[],tags:[],links:[],skipped:0};
  if(!v||typeof v!=='object') return out;
  const fresh=new Map();
  const str=x=>String(x==null?'':x).trim();
  (Array.isArray(v.topics)?v.topics:[]).forEach(t=>{
    const name=str(typeof t==='string'?t:t&&t.name).slice(0,80); if(!name) return;
    const summary=str(t&&t.summary), aliases=(Array.isArray(t&&t.aliases)?t.aliases:[]).map(str).filter(Boolean);
    const ex=vTopicByName(name);
    if(ex){
      const addAl=aliases.filter(a=>!ex.aliases.some(b=>vNorm(b)===vNorm(a))&&vNorm(a)!==vNorm(ex.name));
      if((summary&&summary!==ex.summary)||addAl.length) out.updates.push({on:true,topic:ex,summary:summary&&summary!==ex.summary?summary:'',aliases:addAl});
    } else if(!fresh.has(vNorm(name))){
      const p={on:true,name,summary,aliases}; fresh.set(vNorm(name),p); out.topics.push(p);
    }
  });
  const topicFor=name=>{
    const n=str(name).slice(0,80); if(!n) return null;
    const t=vTopicByName(n)||fresh.get(vNorm(n)); if(t) return t;
    const p={on:true,name:n,summary:'',aliases:[]}; fresh.set(vNorm(n),p); out.topics.push(p); return p;
  };
  (Array.isArray(v.tags)?v.tags:[]).forEach(g=>{
    if(!g) return;
    const e=vaultEntryRef(g.entry||g.entryId||g.id);
    const names=[].concat(g.topics||g.topic||[]).filter(Boolean);
    if(!e){ out.skipped+=names.length||1; return; }
    names.forEach(nm=>{
      const t=topicFor(nm); if(!t) return;
      if(t.id&&vTags().some(x=>x.entryId===e.id&&x.topicId===t.id)) return;   // already there, or you removed it
      if(out.tags.some(x=>x.entry===e&&x.topic===t)) return;
      out.tags.push({on:true,entry:e,topic:t,why:str(g.why).slice(0,300)});
    });
  });
  (Array.isArray(v.links)?v.links:[]).forEach(l=>{
    if(!l) return;
    const a=vaultEntryRef(l.from||l.a), b=vaultEntryRef(l.to||l.b);
    if(!a||!b||a===b){ out.skipped++; return; }
    const same=x=>(x.a===a.id&&x.b===b.id)||(x.a===b.id&&x.b===a.id);
    if(vLinks().some(same)) return;
    if(out.links.some(x=>(x.a===a&&x.b===b)||(x.a===b&&x.b===a))) return;
    out.links.push({on:true,a,b,why:str(l.why).slice(0,300)});
  });
  return out;
}
const vaultInboxCount=p=>p.topics.length+p.updates.length+p.tags.length+p.links.length;
let vInbox=null;
function vaultInboxModal(p){
  vInbox=p;
  const row=(sec,i,on,html)=>`<label class="ck vrow"><input type="checkbox" ${on?'checked':''}
    onchange="vInbox.${sec}[${i}].on=this.checked;vaultInboxCountBtn()"><div style="flex:1;min-width:0">${html}</div></label>`;
  const ent=e=>`<b>${esc(e.title||'Untitled')}</b> <span class="faint">· ${dShort(e.date)}</span>`;
  const tchip=t=>`<span class="vchip" style="color:${t.hex||'var(--accent)'};border-color:${t.hex||'#715c95'}66">${esc(t.name)}</span>`;
  modal(`<h2>Hermes has vault suggestions</h2>
    <p class="dim" style="font-size:13px;margin:5px 0 4px">Untick anything you don't want. Your entries' text is never changed —
      this only adds topics and connections around them.</p>
    ${p.skipped?`<p class="faint" style="font-size:12px;margin:0">${p.skipped} suggestion${p.skipped===1?'':'s'} pointed at entries that don't exist and ${p.skipped===1?'was':'were'} left out.</p>`:''}
    <div class="vinbox">
    ${p.topics.length?`<span class="lbl" style="margin-top:14px">New topics · ${p.topics.length}</span>
      ${p.topics.map((t,i)=>row('topics',i,t.on,`${tchip(t)}${t.summary?`<div class="dim" style="font-size:12.5px;margin-top:3px">${esc(t.summary)}</div>`:''}`)).join('')}`:''}
    ${p.updates.length?`<span class="lbl" style="margin-top:14px">Updated topics · ${p.updates.length}</span>
      ${p.updates.map((u,i)=>row('updates',i,u.on,`${tchip(u.topic)}${u.summary?`<div class="dim" style="font-size:12.5px;margin-top:3px">${esc(u.summary)}</div>`:''}${
        u.aliases.length?`<div class="faint" style="font-size:12px">also called: ${esc(u.aliases.join(', '))}</div>`:''}`)).join('')}`:''}
    ${p.tags.length?`<span class="lbl" style="margin-top:14px">Tags · ${p.tags.length}</span>
      ${p.tags.map((g,i)=>row('tags',i,g.on,`${ent(g.entry)} → ${tchip(g.topic)}${g.why?`<div class="dim" style="font-size:12.5px;margin-top:2px">${esc(g.why)}</div>`:''}`)).join('')}`:''}
    ${p.links.length?`<span class="lbl" style="margin-top:14px">Connections · ${p.links.length}</span>
      ${p.links.map((l,i)=>row('links',i,l.on,`${ent(l.a)} ↔ ${ent(l.b)}${l.why?`<div class="dim" style="font-size:12.5px;margin-top:2px">${esc(l.why)}</div>`:''}`)).join('')}`:''}
    </div>
    <div class="row wrapf" style="gap:9px;margin-top:18px">
      <button class="primary" id="vin-go" onclick="vaultInboxCommit(true)">Add to vault</button>
      <button class="ghost" onclick="vaultInboxCommit(false)">Discard all</button>
    </div>`,true);
  vaultInboxCountBtn();
}
function vaultInboxCountBtn(){
  const p=vInbox, b=$('vin-go'); if(!p||!b) return;
  const n=['topics','updates','tags','links'].reduce((s,k)=>s+p[k].filter(x=>x.on).length,0);
  b.textContent=n?`Add ${n} to vault`:'Add to vault'; b.disabled=!n;
}
async function vaultInboxCommit(accept){
  const p=vInbox; if(!p) return;
  let added=0;
  if(accept){
    p.topics.forEach(t=>{ if(t.on){ t.made=vaultMakeTopic(t.name,{by:'hermes',summary:t.summary,aliases:t.aliases}); added++; } });
    p.updates.forEach(u=>{ if(!u.on) return; if(u.summary) u.topic.summary=u.summary;
      u.topic.aliases=u.topic.aliases.concat(u.aliases); u.topic.updated=Date.now(); added++; });
  }
  const real=t=>t.id?t:t.made||null;
  p.tags.forEach(g=>{
    const t=real(g.topic); if(!t) return;
    const rec=vaultTagEntry(g.entry.id,t.id,'hermes',g.why);
    if(accept&&g.on) added++; else rec.off=true;           // declined: remembered so it isn't suggested again
  });
  p.links.forEach(l=>{
    const rec=vaultLinkEntries(l.a.id,l.b.id,'hermes',l.why);
    if(accept&&l.on) added++; else rec.off=true;
  });
  vInbox=null;
  save(); closeModal();
  await vaultInboxClear();
  toast(accept?`Added ${added} to your vault.`:'Suggestions discarded.');
  if(cur==='dia') paintDiary();
  setTimeout(()=>checkInbox(true),400);                     // any assignments that came in the same file
}
/* take the vault part out of inbox.json, leave any assignments for their own preview */
async function vaultInboxClear(){
  const txt=await rFile('inbox.json'); let o=null;
  try{ o=JSON.parse(txt); }catch(e){}
  if(o&&typeof o==='object'&&!Array.isArray(o)){ delete o.vault; if(!Object.keys(o).length) o.assignments=[]; }
  else o={assignments:[]};
  await wFile('inbox.json',JSON.stringify(o,null,2));
}
