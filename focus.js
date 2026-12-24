/* focus.js · Catching Days · Focus
   Setting up a session (the tasks, the rhythm), the session itself (the
   water, the ring, the timer, the tasks you're on, the cycles so far, rain),
   and the windows that rate a cycle and save a finished session.

   Moved out of catching-days.html unchanged. It shares the app's globals (db,
   A, tick, save, modal, esc, …), so the page loads it before its main script,
   and it only calls into the app at run time. The two lines that start rain's
   click-away and its timer stay in the page, so they still run where they did. */

/* ═══════════════ Focus · set up a session ═══════════════ */
let pickSel=new Set();
const RHYTHMS=[['gentle','Gentle',15,3],['classic','Classic',25,5],['deep','Deep',50,10],['custom','Custom',null,null]];
let setupF=null, setupB=null, setupPreset=null, setupAll=false;
/* a class's adopted species, drawn small — null for unfiled work */
function clsFish(classId,s,w){ const k=classId&&db.pond.adopt[classId]; return k?PondArt.fish(k,s,w||0,'flat'):null; }
const spArticle=n=>(/^[aeiou]/i.test(n)?'an ':'a ')+n.toLowerCase();
function showSetup(){
  if(setupF==null){ setupF=db.settings.focus; setupB=db.settings.brk;
    setupPreset=(RHYTHMS.find(r=>r[2]===setupF&&r[3]===setupB)||['custom'])[0]; }
  $('v-setup').classList.remove('hide'); $('v-run').classList.add('hide');
  paintSetup();
}
function setupRhythm(k){ const r=RHYTHMS.find(x=>x[0]===k); setupPreset=k; if(r&&r[2]){ setupF=r[2]; setupB=r[3]; } paintSetup(); }
function setupStep(which,d){
  if(which==='f') setupF=Math.max(5,Math.min(180,setupF+d)); else setupB=Math.max(1,Math.min(90,setupB+d));
  setupPreset='custom'; paintSetup();
}
function setupToggle(id){ pickSel.has(id)?pickSel.delete(id):pickSel.add(id); paintSetup(); }
function paintSetup(){
  const el=$('setup-body'); if(!el) return;
  const nameVal=$('in-name')?$('in-name').value:'';
  const open=db.assignments.filter(a=>!a.done&&!a.ann&&!inArchivedCls(a)&&journeyAssignmentIsActive(a))
    .sort((x,y)=>(pickSel.has(y.id)-pickSel.has(x.id))||(doScore(y)||0)-(doScore(x)||0));
  const shown=setupAll?open:open.slice(0,6);
  const picked=db.assignments.filter(a=>pickSel.has(a.id));
  const P=PondArt; P.PF.motion=pondMotionOn();
  /* who is waiting at the edge: one fish per picked task, in its class's species */
  const kinds=picked.map(a=>db.pond.adopt[a.classId]||'koi');
  const names=[...new Set(kinds.map(k=>spArticle(P.SP[k].name)))];
  const line=!names.length?'Pick a task and its species will wait here.'
    :names.length===1?names[0][0].toUpperCase()+names[0].slice(1)+' is ready to swim.'
    :(names.slice(0,-1).join(', ')).replace(/^./,c=>c.toUpperCase())+' and '+names[names.length-1]+' are ready to swim.';
  P.reseed(13);
  const pond=[P.deep('koi',P.loop(220,230,150,120,6,.4),50,false,1.5),P.caustics(440,420,.22),P.ripple(300,300,150,0),P.ripple(130,170,110,3)];
  kinds.slice(0,8).forEach((k,i)=>pond.push(`<div style="position:absolute;inset:0;z-index:4;animation:pf-in 1s ease">${
    P.swimmer(P.loop(220,240,90+i*22,60+i*12,5,.5),18+i*4,i%2===1,P.fish(k,1.05,.5),4)}</div>`));
  pond.push(P.pad(396,316,42,40,'#5f9470','great'),P.pad(36,250,26,200,'#6f9e7a',null),P.glints(440,420,7),P.petals(420,2));
  const goal=+db.settings.goal||0, nowMin=Math.round(todayNetFocusMs()/MIN), after=nowMin+setupF*2;
  const afterPct=goal?Math.min(100,Math.round(after/goal*100)):100;
  const rest=Math.round(setupB/setupF*60);
  const step=(w,v)=>`<div class="st-step"><span class="l">${w==='f'?'Focus':'Break'}</span><div>
      <button onclick="setupStep('${w}',${w==='f'?-5:-1})">−</button><b>${v}</b><button onclick="setupStep('${w}',${w==='f'?5:1})">+</button><em>min</em></div></div>`;
  el.innerHTML=`<div class="scr">
    ${pHead('New session','Each pomodoro is a cycle. Cycles add up to a session.',`<button class="pbtn" onclick="tab('stats')">Past sessions</button>`)}
    <div class="st-grid">
      <div class="pcard st-form">
        <div class="fld"><span class="eyebrow">Session name · optional</span>
          <input id="in-name" class="pinput" placeholder="e.g. Thermo problem set grind" value="${esc(nameVal)}" autocomplete="off"></div>
        <div class="fld">
          <div class="pcard-h"><span class="eyebrow">Bring tasks into this session</span><span style="font:500 13px/1 'Outfit',sans-serif;color:var(--focus)">${pickSel.size} picked</span></div>
          <div style="display:flex;flex-direction:column;gap:6px">
            ${shown.length?shown.map(a=>{ const on=pickSel.has(a.id), d=a.due?dDelta(a.due):null;
              const due=[a.due?(d<0?dRel(a.due).toLowerCase():d===0?'due today':'due '+dRel(a.due).toLowerCase()):'no date',a.est?'est '+a.est+'m':''].filter(Boolean).join(' · ');
              return `<div class="pk${on?' on':''}" onclick="setupToggle('${a.id}')">
                <div class="pk-f">${clsFish(a.classId,.52)||PondArt.creature('koi','#b9ae98','#e6dfd1',.52,0,'flat')}</div>
                <div class="pk-b"><span class="t">${esc(a.title)}</span>
                  <span class="m"><b style="color:${a.classId?clsCol(a.classId):'var(--faint)'}">${a.classId?esc(clsShort(a.classId)):'Unfiled'}</b> · ${due}</span></div>
                <span class="pk-ck">${on?'✓':''}</span></div>`; }).join('')
              :`<p class="td-empty" style="padding:6px 2px">Nothing open. You can quick-add tasks once the session starts.</p>`}
            ${open.length>6?`<button class="rd-more" style="padding:6px 4px" onclick="setupAll=!setupAll;paintSetup()">${setupAll?'Show fewer':`Show all ${open.length} open tasks`}</button>`:''}
          </div>
        </div>
        <div class="fld" style="gap:12px"><span class="eyebrow">Rhythm</span>
          <div class="st-pre">${RHYTHMS.map(([k,n,f,b])=>`<button class="${setupPreset===k?'on':''}" onclick="setupRhythm('${k}')"><b>${n}</b><span>${f?f+' · '+b:'your own'}</span></button>`).join('')}</div>
          <div class="st-steps">${step('f',setupF)}${step('b',setupB)}</div>
          <span style="font:400 13px/1.4 'Outfit',sans-serif;color:var(--dim)">Each focus minute earns ${rest}s of rest. Breaks you don’t use stay banked for the session.</span>
        </div>
        <button class="lotus-go" style="padding:18px;font-size:16px" onclick="startSession()">Begin session</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="water st-pond">
          <div class="amb">${pond.join('')}</div>
          <div style="position:absolute;left:24px;right:24px;top:22px;z-index:8;display:flex;flex-direction:column;gap:6px">
            <span class="eyebrow" style="color:#9fc2bb;letter-spacing:.14em">Waiting at the edge</span>
            <span style="font:400 24px/1.2 var(--serif);color:#fbf8f2">${line}</span></div>
          <div style="position:absolute;left:24px;bottom:20px;z-index:8;font:400 13px/1.4 'Outfit',sans-serif;color:#cfe2dd;max-width:340px">Each task you finish during the session releases a fish into the pond.</div>
        </div>
        <div class="pcard" style="padding:20px 22px;display:flex;flex-direction:column;gap:12px">
          <span style="font:400 20px/1 var(--serif);color:var(--tx)">Today’s lotus</span>
          <div style="display:flex;align-items:center;gap:12px">
            <div class="pbar" style="flex:1;height:8px;background:#ebe4d6"><i style="width:${afterPct}%;background:linear-gradient(90deg,#f7c7a6,#ec7a45);transition:width .4s"></i></div>
            <span style="font:500 13px/1 'Outfit',sans-serif;color:var(--label)">${Math.min(after,goal||after)} / ${goal||'—'} min</span></div>
          <span style="font:400 13px/1.4 'Outfit',sans-serif;color:var(--dim)">${!goal?'Set a daily goal in Settings to grow the lotus.':after>=goal?'Two cycles would bring the lotus to full bloom today.':`Two cycles would open the lotus to ${after} of ${goal} minutes.`}</span>
          ${goal?(ps=>`<span style="font:500 12.5px/1.4 'Outfit',sans-serif;color:var(--label)">Lotus path · ${ps.cur} day${ps.cur===1?'':'s'}${ps.met?' · today’s pad is open':ps.cur?` · ${ps.left} min today keeps it going`:' · reach your goal today to lay the first pad'}</span>`)(pathState()):''}
        </div>
      </div>
    </div></div>`;
}
function startSession(){
  const f=setupF||db.settings.focus, b=setupB||db.settings.brk;
  A={ id:uid(), started:Date.now(), ended:null,
      name:($('in-name')?$('in-name').value.trim():'')||'', logo:'', logoImg:null,
      focusMin:f, brkMin:b, ratio:b/f,
      assignmentIds:[...pickSel], cycles:[], segments:[], journal:'',
      phase:'focus', phaseStart:Date.now(), target:f*MIN,
      paused:false, pausedAt:null, pausedMs:0, earned:0, pending:null,
      working:[...pickSel][0]||null, segStart:null };
  openSeg();
  db.active=A; save(); pickSel=new Set(); setupAll=false;
  if(db.settings.notify && window.Notification && Notification.permission==='default') Notification.requestPermission();
  run();
}

/* ── time attribution segments ── */
function openSeg(){ if(A.phase==='focus'&&!A.paused&&A.working) A.segStart=Date.now(); else A.segStart=null; }
function closeSeg(){
  if(A.segStart&&A.working){
    const ms=Date.now()-A.segStart;
    if(ms>2000) A.segments.push({a:A.working,start:A.segStart,end:Date.now(),ms});
  }
  A.segStart=null;
}
function setWorking(id){ closeSeg(); A.working=id; openSeg(); save(); paint(); }

/* ═══════════════ Focus · a session in progress ═══════════════
   The page is built once (buildRun) and then paint() — four times a second —
   only moves the koi, the ring and the numbers. Rebuilding would restart
   every fish in the water. */
let _runSig='', _runTaskSig='', _runCycSig='', _paintMemo={};
function run(){
  $('v-setup').classList.add('hide'); $('v-run').classList.remove('hide');
  buildRun();
  clearInterval(tick); tick=setInterval(paint,250); paint(); beatOn();
  rainPaint(); if(window.Rain) Rain.attach($('run-hero')); rainSync();
}
/* ── rain during a session (rain.js draws it and makes the sound) ──
   On/off, how hard and how loud are kept in settings, so the next session
   starts the way you left it. The sound carries on while you're on another
   tab or window; the drawing only runs while the Focus screen is showing. */
const RAIN_ICON=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15.5a4.5 4.5 0 1 1 1.1-8.86A5.5 5.5 0 0 1 18.5 9a3.25 3.25 0 0 1-.5 6.5H7z"/><path d="M8.5 18.5l-1 2M12.5 18.5l-1 2M16.5 18.5l-1 2"/></svg>`;
let _rainOpen=false;
const rainOn=()=>db.settings.rain===true;
const rainLevel=()=>(window.Rain&&Rain.LEVELS[db.settings.rainLevel])?db.settings.rainLevel:'rain';
const rainVol=()=>db.settings.rainVol==null?60:+db.settings.rainVol;
function rainSync(){
  if(!window.Rain) return;
  const v=$('v-run'), shown=cur==='run'&&!!A&&!!v&&!v.classList.contains('hide')&&!helloOpen();
  Rain.set({ on:rainOn()&&!!A, level:rainLevel(), vol:rainVol(), motion:pondMotionOn(), visible:shown });
}
function rainPaint(){
  const el=$('rn-rain'); if(!el||!window.Rain) return;
  const on=rainOn(), lv=rainLevel();
  el.className='rain-ui'+(on?' on':'')+(on&&_rainOpen?' open':'');
  el.innerHTML=`<button class="rr-tog" onclick="rainToggle()" title="${on?'Stop the rain':'Let it rain'}" aria-pressed="${on}">${RAIN_ICON}<span>Rain</span><i class="rr-sw"></i></button>
    <button class="rr-more" onclick="rainMenu(event)" aria-expanded="${_rainOpen}" title="How hard, how loud">${Rain.LEVELS[lv].name}<svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
    <div class="rr-pop" onclick="event.stopPropagation()">
      <div class="rr-lv">${Rain.ORDER.map(k=>`<button class="${k===lv?'on':''}" onclick="rainSetLevel('${k}')">${Rain.LEVELS[k].name}</button>`).join('')}</div>
      <label class="rr-vol"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>
        <input type="range" min="0" max="100" step="1" value="${rainVol()}" oninput="rainSetVol(this.value)" onchange="save()" aria-label="Rain volume"></label>
      <span class="rr-hint">Tap the water to splash it, or press and drag to trail a wake.${lv==='storm'?' Storms bring soft lightning and far-off thunder.':''}</span>
    </div>`;
}
function rainToggle(){
  db.settings.rain=!rainOn(); if(!db.settings.rain) _rainOpen=false;
  save(); rainPaint(); rainSync();
}
function rainMenu(e){ if(e) e.stopPropagation(); _rainOpen=!_rainOpen; rainPaint(); }
function rainSetLevel(k){ db.settings.rainLevel=k; save(); rainPaint(); rainSync(); }
function rainSetVol(v){ db.settings.rainVol=+v; if(window.Rain) Rain.set({vol:+v}); }
/* the water behind a session, laid out for the hero's width. Kept apart
   from buildRun so a resize or zoom can redraw just the water, in place. */
function runWater(W){
  const P=PondArt; P.PF.motion=pondMotionOn();
  const f=W/1104, X=x=>+(x*f).toFixed(1);
  P.reseed(21);
  const k=[P.caustics(W,560,.2),P.ripple(X(200),420,200,0,7),P.ripple(X(920),150,160,3,7)];
  /* the same rule as Today: only fish you've released today swim here, and
     one you finish mid-session joins them (pondReleased redraws this) */
  const st=pondState(), cast=[...new Set(st.today.map(a=>st.rel.get(a.id)).filter(Boolean))];
  cast.slice(0,6).forEach((sk,i)=>{ const cx=X([200,900,560][i%3]), cy=i%2?380:170;
    k.push(P.swimmer(P.loop(cx,cy,(130+(i>>1)*40)*f,80+(i>>1)*20,5,.5),26+i*5,i%2===1,P.fish(sk,P.SP[sk].s*.9,.7))); });
  /* on a phone the two corners at the top hold text */
  k.push(P.pad(X(60),520,W<600?40:56,150,'#5a8d69','good'));
  if(W>=600) k.push(P.pad(X(1060),60,62,20,'#5f9470','great'),P.pad(X(1000),150,30,250,'#6f9e7a',null),P.pad(X(150),70,34,80,'#6f9e7a',null));
  k.push(P.glints(W,560,14),P.petals(560,4),P.season(W,560,{bird:.4}));
  return k.join('');
}
function buildRun(){
  const el=$('run-body'); if(!el||!A) return;
  const P=PondArt, hero=$('run-hero');
  const W=Math.round((hero&&hero.clientWidth)||el.clientWidth||1100);
  const water=runWater(W);
  const R=170, C=2*Math.PI*R;
  el.innerHTML=`<div class="scr" style="gap:22px">
    <div class="water rn-hero" id="run-hero">
      <div class="amb" id="run-water">${water}</div>
      <div class="amb" id="run-fry"></div>
      <div class="rn-tl">
        <span class="eyebrow" style="color:#9fc2bb;letter-spacing:.16em" id="rn-name"></span>
        <span style="font:400 15px/1 'Outfit',sans-serif;color:#d7e8e3" id="rn-cyc"></span></div>
      <div class="rn-tr">
        <span class="eyebrow" style="color:#9fc2bb;letter-spacing:.16em" id="rn-bank-l">Rest banked</span>
        <span style="font:400 26px/1 var(--serif);color:#fbf8f2" id="rn-bank"></span></div>
      <div class="rain-ui" id="rn-rain"></div>
      <div class="rn-ring">
        <div class="glow" id="rn-glow"></div>
        <svg width="380" height="380" style="position:absolute;inset:0;transform:rotate(-90deg)">
          <circle cx="190" cy="190" r="${R}" fill="none" stroke="#ffffff1f" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>
          <circle id="rn-arc" cx="190" cy="190" r="${R}" fill="none" stroke="#f7c7a6" stroke-width="5" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}" style="transition:stroke-dashoffset .25s linear"/>
        </svg>
        <div id="rn-koi" style="position:absolute;left:190px;top:190px;width:0;height:0;transition:transform .25s linear">
          <div style="position:absolute;left:${R-26}px;top:-13px;transform:rotate(90deg)">${P.creature('koi','#ec7a45','#fbf8f2',.82,.45)}</div></div>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px">
          <span id="rn-ph" style="font:600 13px/1 'Outfit',sans-serif;letter-spacing:.2em;text-transform:uppercase"></span>
          <span id="rn-clk" style="font:400 84px/1 var(--serif);color:#fbf8f2;font-variant-numeric:tabular-nums"></span>
          <span id="rn-sub" style="font:400 14px/1 'Outfit',sans-serif;color:#cfe2dd"></span></div>
      </div>
      <div class="rn-bs">
        <button class="rn-b1" id="rn-play" onclick="togglePause()"></button>
        <button class="rn-b2" id="rn-switch"></button>
        <button class="rn-b3" onclick="askEnd()">End session</button>
      </div>
    </div>
    <div class="rn-grid">
      <div class="pcard" style="padding:22px 24px;display:flex;flex-direction:column;gap:6px">
        <div class="pcard-h" style="margin-bottom:8px"><span class="pcard-t">This session</span><span class="pcard-s">tap a task to work on it · check it to release</span></div>
        <div id="run-tasks" style="display:flex;flex-direction:column;gap:6px"></div>
        <label class="td-add" style="margin-top:6px;padding:4px 14px"><span>+</span>
          <input id="in-task2" placeholder="Quick-add a task to this session…" autocomplete="off" onkeydown="runQuickAdd(event)">
          <button class="rn-plan" onclick="attachExisting()">From Plan</button></label>
      </div>
      <div class="pcard" style="padding:22px 24px;display:flex;flex-direction:column;gap:12px">
        <span class="pcard-t">Cycles</span>
        <div id="run-cycles" style="display:flex;flex-direction:column;gap:12px"></div>
        <div style="font:400 12.5px/1.45 'Outfit',sans-serif;color:var(--faint);padding-top:6px;border-top:1px solid #ebe4d6">Rated 4 or 5, a cycle leaves a gold ring on today’s lily pad in the Journal.</div>
      </div>
    </div></div>`;
  _runSig=W+'|'+A.id; _runTaskSig=''; _runCycSig=''; _paintMemo={};
}
function runQuickAdd(e){
  const v=e.target.value.trim(); if(e.key!=='Enter'||!v) return;
  const a=newAsg({title:v}); db.assignments.push(a); A.assignmentIds.push(a.id);
  if(!A.working){ A.working=a.id; openSeg(); }
  e.target.value=''; save(); paint();
}
const pebbles=(n,of)=>Array.from({length:of||5},(_,i)=>`<i style="background:${i<n?'#2f7a74':'#e0d8c8'}"></i>`).join('');
function paint(){
  if(!A||!$('rn-clk')) return;
  const e=elapsed(), rem=A.target-e;
  beat();
  const focus=A.phase!=='break', col=focus?'#f7c7a6':'#9fd8b8', over=rem<0;
  const prog=Math.max(0,Math.min(1,e/Math.max(1,A.target)));
  const n=A.cycles.length+(focus?1:0);
  /* Four times a second, but only what actually changed is written: every
     write (even of the same text) makes the browser re-lay-out the page. */
  const put=(id,v)=>{ const el=$(id); if(el&&el.textContent!==v) el.textContent=v; };
  const set=(el,k,v)=>{ if(_paintMemo[el.id+k]!==v){ _paintMemo[el.id+k]=v; el.style[k]=v; } };
  put('rn-name',(A.name||defaultName(A)).replace(/ · .*$/,'')+' · '+fDate(A.started));
  put('rn-cyc',`Cycle ${Math.max(1,n)} · started ${fTime(A.started)}`);
  put('rn-bank',focus?dur(e*A.ratio):dur(Math.max(0,rem)));
  put('rn-bank-l',focus?'Rest banked':'Rest left');
  put('rn-ph',focus?(over?'Overtime':'Focus'):'Break'); set($('rn-ph'),'color',col);
  put('rn-clk',clock(rem));
  put('rn-sub',A.paused?(e<1000?'paused · press start':'paused')
    :focus?(over?`past the bell · break now worth ${dur(e*A.ratio)}`:'the koi is swimming')
    :(over?'break overrun · counting against you':'rest · the water is still'));
  const C=2*Math.PI*170, arc=$('rn-arc'), off=+(C*(1-prog)).toFixed(1);
  if(_paintMemo.arcCol!==col){ _paintMemo.arcCol=col; arc.setAttribute('stroke',col); arc.style.filter=`drop-shadow(0 0 6px ${col})`; }
  /* The ring glides between ticks, but a long focus block moves it only a
     fraction of a pixel per tick, and gliding that means redrawing the page
     every frame for nothing the eye can see. So a step under half a screen
     pixel is set as it is (anti-aliasing carries it); anything bigger (short
     breaks, a phase change, a zoomed-in page) glides exactly as before. */
  if(_paintMemo.arcOff!==off){
    const from=_paintMemo.arcOff??+C.toFixed(1);                // a fresh ring starts empty and sweeps in, as before
    const step=Math.abs(off-from)*(window.devicePixelRatio||1);
    set(arc,'transition',step<.5?'none':'stroke-dashoffset .25s linear');
    _paintMemo.arcOff=off; arc.setAttribute('stroke-dashoffset',off);
  }
  set($('rn-koi'),'transform',`rotate(${(-90+prog*360).toFixed(2)}deg)`);
  set($('rn-glow'),'background',`radial-gradient(circle,${col}22,transparent 65%)`);
  set($('rn-glow'),'animation',pondMotionOn()?'pf-breathe 6s ease-in-out infinite':'none');
  put('rn-play',A.paused?'Start':'Pause');
  const sw=$('rn-switch');
  put('rn-switch',focus?(over?'Take your break':'Break now'):'Back to focus');
  sw.onclick=focus?endFocus:endBreak;
  paintTasks(); paintCycles();
}
/* ── the pulse of a running timer, whatever screen is showing ──
   Rings the bell on time and keeps the tab's title and the sidebar's Focus
   entry counting. It ticks from a worker because browsers slow a hidden tab's
   own timers down to once a minute, which made the bell late. */
let beatW=null, beatAt=0;
function beatOn(){
  if(beatW) return;
  try{ beatW=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000)'],{type:'text/javascript'}))); beatW.onmessage=beat; }
  catch(e){ const t=setInterval(beat,1000); beatW={terminate:()=>clearInterval(t)}; }
}
function beat(){
  const put=(t,n)=>{ if(document.title!==t) document.title=t; const b=$('nv-live'); if(b&&b.textContent!==n) b.textContent=n; };
  if(!A){ if(beatW){ beatW.terminate(); beatW=null; } beatAt=0; put('Catching Days',''); return; }
  if(A.phase==='rating'){ beatAt=0; put('Rate your cycle · Catching Days','★'); return; }
  const now=Date.now(), from=beatAt; beatAt=A.seen=now;       // seen is saved with the session, so a restart knows when it went quiet
  const focus=A.phase!=='break', rem=A.target-elapsed();
  if(from&&now-from>5*MIN&&!A.paused&&!$('modals').innerHTML) awayModal(from,now);
  if(rem<=0&&!beeped&&!A.paused){ beeped=true; chime(!focus);
    if(cur!=='run') toast(focus?'Focus block done. Your break is earned.':'Break over. Ready for the next block?',{label:'Open the timer',go:()=>tab('run')}); }
  if(rem>0) beeped=false;
  put((A.paused?'Paused':clock(rem))+' · '+(focus?'Focus':'Break')+' · Catching Days', A.paused?'❚❚':clock(rem));
}
/* the computer slept, or the app was closed, with the timer running: only you know whether you worked */
function awayModal(from,to){
  const focus=A.phase!=='break';
  modal(`<h2>You were away ${dur(to-from)}</h2>
    <p class="mdim">The ${focus?'focus timer':'break'} was running when the app went quiet at ${fTime(from)}. ${focus?'Were you still working?':'Count all of it as break?'}</p>
    <div class="mrow"><button class="primary" id="aw-no">No, leave it out</button>
      <button class="ghost" onclick="closeModal()">Yes, count it</button></div>`);
  $('aw-no').onclick=()=>{ if(A&&!A.paused){
      if(A.segStart&&A.segStart<from){ A.segments.push({a:A.working,start:A.segStart,end:from,ms:from-A.segStart}); }
      if(A.segStart) A.segStart=Date.now();
      A.pausedMs+=Math.min(to-from,Math.max(0,to-A.phaseStart)); beeped=A.target-elapsed()<=0; save(); if(cur==='run') paint(); }
    closeModal(); };
}
function togglePause(){
  if(A.paused){ A.pausedMs+=Date.now()-A.pausedAt; A.paused=false; A.pausedAt=null; openSeg(); }
  else { closeSeg(); A.paused=true; A.pausedAt=Date.now(); }
  save(); paint();
}
function endFocus(){
  closeSeg();
  const actual=Math.max(1000,elapsed()), planned=A.target, n=A.cycles.length+1;
  A.pending={ n, started:A.phaseStart, ended:Date.now(), planned, actual,
    over:Math.max(0,actual-planned), earned:Math.round(actual*A.ratio),
    breakActual:0, overBreak:0, rating:null,
    done:db.assignments.filter(x=>x.done&&x.doneSession===A.id&&x.doneCycle===n)
          .map(x=>({id:x.id,title:x.title,classId:x.classId,at:x.doneAt})) };
  A.phase='rating'; save(); clearInterval(tick); beat(); rateModal();
}
function afterRating(r,journal){
  A.pending.rating=r; A.pending.journal=journal||'';
  A.cycles.push(A.pending); A.earned=A.pending.earned; A.pending=null;
  A.phase='break'; A.phaseStart=Date.now(); A.target=A.earned;
  A.paused=false; A.pausedAt=null; A.pausedMs=0; beeped=false; A.segStart=null;
  save(); run();
}
function endBreak(){
  const actual=elapsed(), c=A.cycles[A.cycles.length-1];
  if(c){ c.breakActual=actual; c.overBreak=Math.max(0,actual-c.earned); }
  A.phase='focus'; A.phaseStart=Date.now(); A.target=A.focusMin*MIN;
  A.paused=false; A.pausedAt=null; A.pausedMs=0; beeped=false;
  openSeg(); save(); paint();
}
function runToggle(id){
  const a=asg(id); if(!a) return;
  const n=A.cycles.length+(A.phase==='break'?0:1);
  toggleAsg(id,!a.done,A.id,n); paint();
}
function runDetach(id){
  A.assignmentIds=A.assignmentIds.filter(x=>x!==id);
  if(A.working===id){ closeSeg(); A.working=null; }
  save(); paint();
}
function paintTasks(){
  const box=$('run-tasks'); if(!box) return;
  const live=A.assignmentIds.map(asg).filter(Boolean);
  const st=live.some(a=>a.done)?pondState():null;
  const sig=live.map(a=>a.id+a.done).join()+'|'+A.working;
  if(sig===_runTaskSig) return; _runTaskSig=sig;
  box.innerHTML=live.length?live.map(a=>{ fix(a);
    const d=a.done, w=A.working===a.id&&!d, k=d&&st?st.rel.get(a.id):null;
    const meta=[a.est?'est '+a.est+'m':'',a.logged?dur(a.logged)+' logged':'',a.due&&!d?'due '+dRel(a.due).toLowerCase():'',subProg(a)?subProg(a)+' steps':''].filter(Boolean).join(' · ');
    return `<div class="rt${w?' on':''}${d?' done':''}">
      <button class="rt-ck" onclick="runToggle('${a.id}')" title="${d?'Untick':'Finish it'}" aria-label="${d?'Untick':'Finish'} ${esc(a.title)}">${d&&k?PondArt.fish(k,.42,0,'flat'):''}</button>
      <div class="rt-b"${d?'':` role="button" tabindex="0" onclick="setWorking('${a.id}')"`}>
        <span class="t">${esc(a.title)}</span>
        <span class="m"><b style="color:${a.classId?clsCol(a.classId):'var(--faint)'}">${a.classId?esc(clsShort(a.classId)):'Unfiled'}</b>${meta?' · '+meta:''}</span></div>
      <span class="rt-tag ${d?'rel':w?'wk':''}">${d?'released':w?'working on':'queued'}</span>
      <button class="vx" title="Take out of this session" onclick="runDetach('${a.id}')">×</button>
    </div>`; }).join('')
    :`<p class="td-empty" style="padding:8px 4px">No tasks in this session yet. Quick-add one below, or bring some in from Plan.</p>`;
}
function paintCycles(){
  const box=$('run-cycles'); if(!box) return;
  const inProg=A.phase!=='break'?A.cycles.length+1:null;
  const sig=A.cycles.map(c=>c.n+'.'+c.rating+'.'+Math.round((c.breakActual||0)/MIN)).join()+'|'+inProg;
  if(sig===_runCycSig) return; _runCycSig=sig;
  box.innerHTML=A.cycles.map(c=>{
    const how=c.over>MIN?`ran ${dur(c.over)} past the bell`:c.overBreak>MIN?`break ran ${dur(c.overBreak)} over`:'finished on the bell';
    return `<div class="cy"><b>${c.n}</b><div><span class="t">${dur(c.actual)} focus · ${c.breakActual?dur(c.breakActual)+' break':'break '+(A.phase==='break'&&c===A.cycles[A.cycles.length-1]?'in progress':'—')}</span>
      <span class="m">${esc(c.journal?'“'+c.journal.slice(0,60)+(c.journal.length>60?'…':'')+'”':how)}</span></div>
      <span class="pb">${pebbles(c.rating||0)}</span></div>`; }).join('')
    +(inProg?`<div class="cy now"><b>${inProg}</b><div><span class="t">In progress</span><span class="m">You’ll rate it when the bell rings</span></div></div>`:'');
}
function attachExisting(){
  const open=db.assignments.filter(a=>!a.done&&!a.ann&&!inArchivedCls(a)&&journeyAssignmentIsActive(a)&&!A.assignmentIds.includes(a.id))
    .sort((x,y)=>(doScore(y)||0)-(doScore(x)||0));
  if(!open.length){ modal(`<h2>Nothing to bring in</h2>
    <p class="mdim">Every open task is already in this session.</p>
    <div class="mrow"><button class="primary" onclick="closeModal()">OK</button></div>`); return; }
  modal(`<h2>Bring tasks in from Plan</h2><div style="margin-top:14px;max-height:50vh;overflow:auto">
    ${open.map(a=>`<label class="ck" style="padding:8px 2px"><input type="checkbox" value="${a.id}">
      <span style="flex:1">${esc(a.title)}</span><span class="mdim" style="font-size:12.5px">${a.classId?esc(clsShort(a.classId)):'Unfiled'}</span></label>`).join('')}</div>
    <div class="mrow"><button class="primary" id="at-go">Bring in</button><button class="ghost" onclick="closeModal()">Cancel</button></div>`);
  $('at-go').onclick=()=>{
    [...document.querySelectorAll('.modal input:checked')].forEach(i=>A.assignmentIds.push(i.value));
    if(!A.working&&A.assignmentIds.length){A.working=A.assignmentIds[0];openSeg();}
    save(); closeModal(); paint();
  };
}

function cycTable(cy){
  return `<table><tr><th>#</th><th>Focus</th><th>Break</th><th>Rating</th><th>Completed</th></tr>`+
    cy.map(c=>`<tr>
      <td class="mono">${c.n}</td>
      <td class="mono">${dur(c.actual)}${c.over>1000?` <span style="color:var(--over)">+${dur(c.over)}</span>`:''}</td>
      <td class="mono">${dur(c.breakActual)}${c.overBreak>1000?` <span style="color:var(--bad)">−${dur(c.overBreak)}</span>`:''}</td>
      <td style="color:var(--gold);letter-spacing:1px">${stars(c.rating)}</td>
      <td class="dim">${(c.done||[]).length?c.done.map(d=>`${d.classId?classDot(d.classId):''} ${esc(d.title)} <span class="faint mono">${fTime(d.at)}</span>`).join('<br>'):'—'}</td>
    </tr>${c.journal?`<tr><td></td><td colspan="4" style="padding-top:0">
      <div class="note" style="margin:0 0 4px"><span class="faint" style="font-size:10.5px">Cycle ${c.n} journal</span>
      <div style="white-space:pre-wrap;font-size:13px;margin-top:2px">${esc(c.journal)}</div></div></td></tr>`:''}`).join('')+`</table>`;
}

/* ═══════════════ Focus · ending a cycle and a session ═══════════════
   The rating after each focus cycle, "end the session?", and the window that
   names, files and saves a finished session. */
function rateModal(){
  const p=A.pending;
  const late=p.over>1000?`<span style="color:var(--over)">${dur(p.over)} over</span> · `:'';
  modal(`<h2>Cycle ${p.n} done</h2>
    <p class="dim" style="font-size:13px;margin:6px 0 0">${late}${dur(p.actual)} focused →
      <strong style="color:var(--focus)">${dur(p.earned)} break earned</strong></p>
    ${p.done.length?`<div style="margin:13px 0 0">
      <span class="lbl">Finished this cycle</span>
      ${p.done.map(d=>`<div class="note" style="margin-bottom:8px">
        <div class="row" style="gap:7px"><span style="color:var(--focus)">✓</span>
          ${d.classId?classDot(d.classId):''}<span style="flex:1;font-size:13.5px">${esc(d.title)}</span>
          <span class="faint mono" style="font-size:10.5px">${fStamp(d.at)}</span></div>
        <input class="subadd tasknote" data-a="${d.id}" style="margin-top:7px;width:100%"
          placeholder="Note on this assignment (optional)"></div>`).join('')}</div>`:''}
    <p style="text-align:center;margin:20px 0 0;font-size:14px">How focused were you?</p>
    <div class="stars" id="st"></div>
    <p class="faint" id="st-lbl" style="text-align:center;font-size:12px;height:18px;margin:0"></p>
    <label class="lbl" style="margin-top:14px">Cycle journal <span class="faint" style="text-transform:none;letter-spacing:0">— optional</span></label>
    <textarea id="cj" style="min-height:72px" placeholder="What happened in these ${dur(p.actual)}? What broke your focus?"></textarea>
    <button class="primary" id="st-go" style="width:100%;margin-top:14px;padding:11px" disabled>Start break</button>
    <p class="faint" style="text-align:center;font-size:11.5px;margin:9px 0 0">1–5 keys set the rating</p>`);
  modalLocked=true;   // rating a finished cycle isn't optional — no Escape, no backdrop click
  let val=0; const words=['','Scattered','Patchy','Okay','Locked in','Flow state'], st=$('st');
  for(let i=1;i<=5;i++){ const b=document.createElement('button'); b.textContent='★';
    b.onmouseenter=()=>lite(i); b.onclick=()=>pick(i); st.appendChild(b); }
  st.onmouseleave=()=>lite(val);
  function lite(n){ [...st.children].forEach((b,i)=>b.classList.toggle('lit',i<n)); $('st-lbl').textContent=words[n]||''; }
  function pick(n){ val=n; lite(n); $('st-go').disabled=false; }
  $('st-go').onclick=()=>{
    const jr=$('cj').value.trim();
    document.querySelectorAll('.tasknote').forEach(el=>{
      if(el.value.trim()) noteAdd(el.dataset.a,el.value,A.id,p.n); });
    closeModal(); document.onkeydown=null; afterRating(val,jr);
  };
  document.onkeydown=e=>{ if(isTyping(e.target)) return;
    if(/^[1-5]$/.test(e.key)) pick(+e.key); };
}

function askEnd(){
  modal(`<h2>End this session?</h2>
    <p class="dim" style="font-size:13px">You'll name it, pick a logo, and write a journal entry.</p>
    <div class="row" style="gap:9px;margin-top:18px">
      <button class="primary" onclick="finishSession()">Yes, wrap up</button>
      <button class="ghost" onclick="closeModal()">Keep going</button></div>`);
}

const EMOJI=['📘','📗','📕','🧪','🧬','⚗️','🧮','📐','📊','🔬','💻','⌨️','🧠','⚡','🔥','🌙','☕','🎯','🏔️','🌊','🪐','🎧','✍️','📎','🗿','🧊','🌱','🛠️','🔭','🎼','🧩','🏛️','💡','🦉','🧭','⏳'];
let logoPick={emoji:'📘',img:null};

/* The session as it stands now, closed off: what the window sums up and what
   gets saved. The live one is left alone, so going back to the timer (or
   Escape) really is going back. */
let _end=null;
function finishSession(){
  const now=Date.now(), e=elapsed();
  const S={...A,ended:now,cycles:A.cycles.map(c=>({...c})),segments:[...A.segments],segStart:null};
  if(A.segStart&&A.working&&now-A.segStart>2000) S.segments.push({a:A.working,start:A.segStart,end:now,ms:now-A.segStart});
  if(A.phase==='focus'&&e>30000){
    const n=A.cycles.length+1;
    S.cycles.push({n,started:A.phaseStart,ended:now,planned:A.target,actual:e,
      over:Math.max(0,e-A.target),earned:Math.round(e*A.ratio),breakActual:0,overBreak:0,rating:null,
      done:db.assignments.filter(x=>x.done&&x.doneSession===A.id&&x.doneCycle===n)
        .map(x=>({id:x.id,title:x.title,classId:x.classId,at:x.doneAt}))});
  } else if(A.phase==='break'){
    const c=S.cycles[S.cycles.length-1];
    if(c){ c.breakActual=e; c.overBreak=Math.max(0,e-c.earned); }
  }
  _end=S;
  const s=summarize(S), done=A.assignmentIds.map(asg).filter(a=>a&&a.done);
  logoPick={emoji:'📘',img:null};

  modal(`<h2>Session complete</h2>
    <p class="dim" style="font-size:13px;margin:4px 0 18px">${fDay(A.started)} · ${fTime(A.started)}–${fTime(now)} · ${dur(now-A.started)} wall clock</p>

    <div style="text-align:center;margin-bottom:18px">
      <div style="font-size:36px;color:var(--gold);letter-spacing:5px">${stars(s.avg)}</div>
      <div class="faint" style="font-size:12px">${s.avg?s.avg.toFixed(2)+' / 5 average focus':'no cycles rated'}</div>
    </div>

    <label class="lbl">Name this session</label>
    <input id="s-name" value="${esc(A.name||'')}" placeholder="${esc(defaultName(A))}" autocomplete="off">

    <label class="lbl" style="margin-top:16px">Logo</label>
    <div class="row" style="gap:10px">
      <div class="logo" id="lg-prev" style="width:44px;height:44px;font-size:24px">📘</div>
      <button class="sm" onclick="$('lg-file').click()">Upload image</button>
      <input type="file" id="lg-file" accept="image/*" class="hide" onchange="pickLogoImg(this)">
      <button class="sm ghost" onclick="logoPick.img=null;drawLogo()">Clear</button>
    </div>
    <div class="emo" id="emo">${EMOJI.map(e=>`<button onclick="logoPick.emoji='${e}';logoPick.img=null;drawLogo()">${e}</button>`).join('')}</div>

    <table style="margin:20px 0 16px">
      <tr><td class="dim">Cycles</td><td class="r mono">${s.cycles}</td></tr>
      <tr><td class="dim">Raw focus</td><td class="r mono">${dur(s.focus)}</td></tr>
      <tr><td class="dim">Focus overtime</td><td class="r mono" style="color:var(--over)">+${dur(s.over)}</td></tr>
      <tr><td class="dim">Break taken</td><td class="r mono">${dur(s.brk)} of ${dur(s.earned)} earned</td></tr>
      <tr><td class="dim">Break overrun</td><td class="r mono" style="color:var(--bad)">−${dur(s.overBreak)}</td></tr>
      <tr><td class="dim"><strong>Net focus</strong></td><td class="r mono"><strong>${dur(s.net)}</strong></td></tr>
      <tr><td class="dim">Assignments completed</td><td class="r mono">${done.length} of ${A.assignmentIds.length}</td></tr>
    </table>
    ${done.length?`<div style="font-size:13px;margin-bottom:16px">${done.map(a=>
      `<div class="row" style="gap:7px;padding:3px 0"><span style="color:var(--focus)">✓</span>
       ${a.classId?classDot(a.classId):''}<span style="flex:1">${esc(a.title)}</span>
       <span class="faint mono" style="font-size:11.5px">${fStamp(a.doneAt)}</span></div>`).join('')}</div>`:''}

    <label class="lbl">Session journal</label>
    <textarea id="jr" placeholder="What worked? What pulled you away? What's next?"></textarea>
    <div class="row" style="gap:9px;margin-top:16px">
      <button class="primary" onclick="saveSession()">Save session</button>
      <button class="ghost" onclick="closeModal()">Back to timer</button>
      <button class="danger sm" style="margin-left:auto" onclick="discardSession()">Throw away</button>
    </div>`,true);
  drawLogo();
}
function defaultName(s){
  const cs=[...new Set(s.assignmentIds.map(i=>asg(i)?.classId).filter(Boolean))];
  return (cs.length===1?clsName(cs[0]):cs.length>1?'Mixed':'Study')+' · '+fDate(s.started);
}
function drawLogo(){
  const p=$('lg-prev'); if(!p) return;
  p.innerHTML=logoPick.img?`<img src="${logoPick.img}">`:logoPick.emoji;
  [...($('emo')?.children||[])].forEach(b=>b.classList.toggle('on',!logoPick.img&&b.textContent===logoPick.emoji));
}
function pickLogoImg(inp){
  const f=inp.files[0]; if(!f) return;
  const r=new FileReader();
  r.onload=()=>{ const im=new Image(); im.onload=()=>{
      const c=document.createElement('canvas'); c.width=c.height=128;
      const x=c.getContext('2d'), s=Math.min(im.width,im.height);
      x.drawImage(im,(im.width-s)/2,(im.height-s)/2,s,s,0,0,128,128);
      // PNG, not JPEG — JPEG has no alpha channel, so a transparent source
      // would flatten to opaque black.
      logoPick.img=c.toDataURL('image/png'); drawLogo();
    }; im.src=r.result; };
  r.readAsDataURL(f); inp.value='';
}
/* started by mistake: gone, with a moment to change your mind */
function discardSession(){
  const was=A; db.active=null; A=null; _end=null; rainSync(); beat();
  save(); closeModal(); tab('run');
  toast('Session thrown away',{label:'Undo',go(){ if(A) return; A=was; db.active=A; save(); tab('run'); }});
}
function saveSession(){
  Object.assign(A,_end); _end=null;
  A.name=$('s-name').value.trim()||defaultName(A);
  A.logo=logoPick.emoji; A.logoImg=logoPick.img;
  A.journal=$('jr').value.trim();
  A.phase='done';
  // roll segment time into assignment totals
  const roll={}; A.segments.forEach(g=>roll[g.a]=(roll[g.a]||0)+g.ms);
  Object.entries(roll).forEach(([id,ms])=>{ const a=asg(id); if(a) a.logged=(a.logged||0)+ms; });
  db.sessions.unshift(A);
  const filed=diaryFromSession(A);       // session write-up also lands in the Journal
  const finalized=A;                    // a story hook never reads a live/unfinished timer
  db.active=null; A=null; rainSync();
  save(); const cached=cacheSave(), persisted=syncOut();
  closeModal(); beat();
  if(filed) toast('Session journal filed under Study Block.');
  tab('stats');
  // Only a successful normal save can schedule fiction. Story failures cannot interrupt this flow.
  Promise.resolve(persisted).then(ok=>{
    if(ok||cached) return window.PondEvents?.afterSaved(finalized);
  }).catch(e=>console.warn('Pond Moments post-save:',e));
}
