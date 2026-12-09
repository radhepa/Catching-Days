/* Catching Days · a Daily journal's letter from the pond.
   Reads the selected day's records, never changes journal text or saves data.
   Uses the same fish, bug and Hasu artwork as the rest of the app.

   On a Sunday (from 5 PM on the day itself, any time after), a second letter
   comes with it: Tabi's postcard for the week, Monday to Sunday. Focus time,
   fish released, the longest lotus path and how the moods went, told in
   Tabi's voice (toad-lines.js). Moods are counted the way Journal → Insights
   counts them (JournalInsights.dayMoods), from dates and moods only.

   The week's pure parts (weekOf, longestPath, moodTrend, weekLines) also load
   under node, for test/daily-letter.test.js. */
(function(){
'use strict';
let serial=0;
const openingTimers=new WeakMap();
const plural=(n,word)=>`${n} ${word}${n===1||word==='species'||word==='fish'?'':'s'}`;
const lotus='<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M20 26C5 25 4 15 4 15s12-1 16 11Zm0 0c15-1 16-11 16-11s-12-1-16 11Z" fill="currentColor" opacity=".65"/><path d="M20 26C8 17 13 5 13 5s9 5 7 21Zm0 0C32 17 27 5 27 5s-9 5-7 21Z" fill="currentColor" opacity=".8"/><path d="M20 27C10 16 20 1 20 1s10 15 0 26Z" fill="currentColor"/></svg>';

function collect(date){
  const stats=dayStats(date);
  const completed=(db.assignments||[]).filter(a=>a.done&&!a.ann&&a.habitOutcome!=='skipped'&&a.doneAt&&dayKey(a.doneAt)===date);
  const tasks=completed.filter(a=>!a.habitId), habits=completed.filter(a=>a.habitId);
  const pond=db.pond||{}, since=pond.collectionStartedAt||Infinity;
  const fish=new Map();
  completed.filter(a=>a.doneAt>since).forEach(a=>{
    const key=pondRoll(a), species=PondArt.SP[key]; if(!species) return;
    if(!fish.has(key)) fish.set(key,{key,name:species.name,count:0,fresh:false});
    fish.get(key).count++;
  });
  Object.entries(pond.seen||{}).forEach(([key,at])=>{
    if(!(at>since)||dayKey(at)!==date||!PondArt.SP[key]) return;
    if(!fish.has(key)) fish.set(key,{key,name:PondArt.SP[key].name,count:0,fresh:false});
    fish.get(key).fresh=true;
  });
  // Legacy bug records retain first/last, but no dates for intermediate visits.
  // Only include known dates; all catches from this version keep a visits list.
  const bugs=Object.entries(pond.bugs||{}).filter(([,r])=>r.first===date||r.last===date||(r.visits||[]).includes(date))
    .map(([key,r])=>({key,bug:bugByKey(key),fresh:r.first===date})).filter(b=>b.bug);
  return {date,net:stats.net,cycles:stats.cycles,exams:stats.exams,tasks,habits,fish:[...fish.values()],bugs,
    released:[...fish.values()].reduce((n,f)=>n+f.count,0)};
}

function messages(mood){
  if(mood==='bad'||mood==='rough') return [
    'Hm. A heavy day still deserves a soft landing. You don’t have to make it sound prettier than it was.',
    'Leave a little of the weight on this page. I can sit beside it for a while.',
    'You made it here. Let that be enough for this moment. The pond can wait until tomorrow.'
  ];
  return [
    'Small is not the same as nothing. Look at the little things your day held. I noticed.',
    'You don’t have to earn a quiet evening. Even an old toad knows when to put her feet up.',
    'Some days make ripples. Some days are still water. There’s room for both in this pond.'
  ];
}

function creatureRows(data){
  const fish=data.fish.length?data.fish.map(f=>`<li><span class="dl-creature" aria-hidden="true">${PondArt.fish(f.key,.65,0,'flat')}</span><span><b>${esc(f.name)}</b><small>${f.count?plural(f.count,'fish')+' released':''}${f.count&&f.fresh?' · ':''}${f.fresh?'new to your pond':''}</small></span></li>`).join(''):
    '<li class="dl-empty">No fish recorded this day. The water had a quiet moment.</li>';
  const bugs=data.bugs.length?data.bugs.map(b=>`<li><span class="dl-creature" aria-hidden="true">${bugStill(b.bug,bugArtScale(b.bug)*.65)}</span><span><b>${esc(bugName(b.bug))}</b><small>${b.fresh?'A first hello in the reeds':'A familiar visitor, caught again'}</small></span></li>`).join(''):
    '<li class="dl-empty">No bug visits recorded this day.</li>';
  return `<details class="dl-details"><summary><span>By the water</span><span>${plural(data.fish.length,'species')} · ${plural(data.bugs.length,'bug')} <i>⌄</i></span></summary><div class="dl-fieldguide"><div><h4>In the pond</h4><ul>${fish}</ul></div><div><h4>In the reeds</h4><ul>${bugs}</ul></div></div></details>`;
}

function render(date,options={}){
  return letter(date,options)+(weekDue(date)?weekly(date,options):'');
}
function letter(date,options={}){
  const d=collect(date), id='dl-'+(++serial), mood=options.mood||'', open=!!options.open;
  const minutes=Math.round(d.net/MIN), hours=Math.floor(minutes/60), rest=minutes%60;
  const focus=hours?`${hours}h${rest?' '+rest+'m':''}`:`${minutes}m`;
  const dateLabel=new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
  const future=date>today(), quiet=!d.net&&!d.tasks.length&&!d.habits.length&&!d.fish.length&&!d.bugs.length&&!d.exams;
  const intro=future?'A little space for the day ahead. Your recorded moments will find their way here as the day unfolds.':
    quiet?'The pond was quiet on this page. A day is still worth keeping, even when there are no numbers to show for it.':
    'Before the day slips away, here are a few small things to keep. A little work, a little water, and the moments that made ripples.';
  const taskRows=[...d.tasks,...d.habits].map(a=>`<li><span class="dl-tick" aria-hidden="true">✓</span><span>${esc(a.title)}${a.habitId?'<small>A journey stone kept</small>':''}</span></li>`).join('');
  if(window.ToadArt) ToadArt.injectCSS();
  const art=window.ToadArt?ToadArt.svg('hasu',{size:86,perch:'ground'}):lotus;
  return `<section class="daily-letter${pondMotionOn()?' dl-motion td-mv':''}${open?' dl-open dl-settled':''}" data-date="${esc(date)}" data-mood="${esc(mood)}" data-message="0" aria-label="A letter from the pond">
    <button type="button" class="dl-envelope" aria-expanded="${open}" aria-controls="${id}" onclick="DailyLetter.open(this)"${open?' hidden':''}>
      <span class="dl-envelope-face" aria-hidden="true"><span class="dl-flap"></span><span class="dl-seal">${lotus}</span></span>
      <span class="dl-envelope-copy"><span class="dl-eyebrow">Pond post · ${esc(bugDate(date))}</span><strong>A little letter for your day</strong><span>From Hasu, with a soft place to land</span><span class="dl-open-hint">Break the seal <span aria-hidden="true">↗</span></span></span>
    </button>
    <article class="dl-paper" id="${id}"${open?'':' hidden'}>
      <header class="dl-letterhead"><span class="dl-eyebrow">Catching Days · Pond post</span><button type="button" class="dl-fold" onclick="DailyLetter.fold(this)" aria-label="Fold the letter">Fold ↙</button></header>
      <div class="dl-heading"><span class="dl-postmark" aria-hidden="true">${lotus}<span>THE LOTUS POND</span></span><div><p class="dl-date">${esc(dateLabel)}</p><h3>A day worth keeping.</h3></div></div>
      <p class="dl-dear">Dear you,</p><p class="dl-intro">${intro}</p>
      <div class="dl-tallies" aria-label="Recorded activity for this day">
        <div><b>${focus}</b><span>of recorded focus</span></div><div><b>${d.tasks.length}</b><span>task${d.tasks.length===1?'':'s'} completed</span></div>
        <div><b>${d.released}</b><span>fish released</span></div><div><b>${d.bugs.length}</b><span>bug${d.bugs.length===1?'':'s'} found</span></div>
      </div>
      ${d.cycles||d.habits.length||d.exams?`<p class="dl-little">${[d.cycles?plural(d.cycles,'focus cycle'):null,d.habits.length?plural(d.habits.length,'journey stone')+' kept':null,d.exams?plural(d.exams,'exam')+' taken':null].filter(Boolean).join(' · ')}</p>`:''}
      ${creatureRows(d)}
      ${taskRows?`<details class="dl-details"><summary><span>The things you finished</span><span>${d.tasks.length+d.habits.length} <i>⌄</i></span></summary><ul class="dl-tasks">${taskRows}</ul></details>`:''}
      <div class="dl-companion"><button type="button" class="dl-stamp" onclick="DailyLetter.word(this)" aria-label="Another encouraging word from Hasu"><span class="dl-stamp-art" aria-hidden="true">${art}</span><span>HASU · POND POST</span></button><div class="dl-bubble"><span class="dl-eyebrow">Hasu · Keeper of the Lotus</span><p class="dl-message" aria-live="polite">${esc(messages(mood)[0])}</p><button type="button" onclick="DailyLetter.word(this)">One more little thought ↻</button></div></div>
      <p class="dl-signoff">With a little pond-side kindness,<br><span>Hasu</span></p>
      ${options.reader?'<footer class="dl-footer">A few ripples from this day, kept beside your words.</footer>':`<footer class="dl-footer"><span>Leave a little of yourself on the page.</span><div class="dl-prompts">${['A small moment','Something to let go','For tomorrow'].map((p,i)=>`<button type="button" onclick="DailyLetter.prompt(this,${i})">${p} <span aria-hidden="true">↗</span></button>`).join('')}</div></footer>`}
    </article>
  </section>`;
}

/* ════════════════════ the week, from Tabi ════════════════════ */
const MINUTE=60000, DAY=86400000;
const WEEK_FROM_HOUR=17;
function shift(dk,n){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dk), d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3])+n*DAY);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}
const isSunday=dk=>/^\d{4}-\d{2}-\d{2}$/.test(dk||'')&&new Date(dk+'T12:00:00Z').getUTCDay()===0;
/* the seven days a Sunday closes, Monday first */
function weekOf(sunday){ const mon=shift(sunday,-6); return [0,1,2,3,4,5,6].map(i=>shift(mon,i)); }
/* The longest lotus path walked this week, counted in full: a path that began
   last Thursday and ran to Wednesday is seven days long. hit: day → goal met. */
function longestPath(hit,from,to){
  let best=0, end=null;
  for(let d=from;d<=to;d=shift(d,1)){
    if(!hit[d]||(d<to&&hit[shift(d,1)])) continue;          // only where a run ends inside the week
    let n=0; for(let x=d;hit[x];x=shift(x,-1)) n++;
    if(n>best){ best=n; end=d; }
  }
  return {best,end};
}
/* this week's average mood against last week's */
function moodTrend(avg,prev){
  if(avg==null) return 'none';
  if(prev==null) return 'new';
  return avg-prev>=0.3?'up':avg-prev<=-0.3?'down':'steady';
}
const hm=ms=>{ const m=Math.round(Math.max(0,ms)/MINUTE), h=Math.floor(m/60), r=m%60; return h?`${h}h${r?' '+r+'m':''}`:`${m}m`; };
/* What Tabi says about the week. Voice (toad-lines.js): warm, practical, folksy;
   roads, steps, stones, "road rules", and Dango the snail. Never a lecture. */
function weekLines(w){
  const out=[], F=hm(w.net);
  if(!w.net) out.push('Quiet week on the water, by the look of it. That happens. Flat stretches are where you catch your breath.');
  else if(w.prevNet>0&&w.net>w.prevNet*1.15) out.push(`${F} of focus this week. That’s further than last week, too. Dango noticed. She notices everything, eventually.`);
  else if(w.prevNet>0&&w.net<w.prevNet*0.85) out.push(`${F} of focus this week, a little shorter than last. Short legs still cover ground. Ask Dango.`);
  else out.push(`${F} of focus this week. A good steady stretch of road, that.`);
  if(w.goal>0){
    const b=w.path.best;
    out.push(b>=7?`Your longest lotus path ran ${b} days. Road rule: a path is just days holding hands. Yours held on tight.`
      :b>=2?`Your longest lotus path ran ${b} days. Road rule: a path is just days holding hands.`
      :b===1?'One lotus opened this week. One stone is how every road I know got started.'
      :'No lotus path this week. The stones are still there under the water. They’re patient like that.');
  }
  out.push(w.released?`${plural(w.released,'fish')} let go into the pond${w.freshFish?`, and ${w.freshFish===1?'one':w.freshFish} you’d never met before`:''}. Dango waved at every one. Slowly.`
    :'No fish let go this week. The pond isn’t keeping score, and neither am I.');
  out.push(w.trend==='none'?'No moods on the calendar this week. That’s alright. Sumi keeps the diary. I just keep the road.'
    :w.trend==='up'?'Your days came out lighter than last week. I’d call that good weather for walking.'
    :w.trend==='down'?'The week sat a bit heavier than the one before. Pack light for the next one, and rest your feet tonight.'
    :w.trend==='steady'?'Your moods held about level with last week. Steady’s underrated. Ask any snail.'
    :`Your days averaged ${(Math.round(w.mood*10)/10).toFixed(1)} this week. First week I’ve had to go on, so I’ll call it a start.`);
  out.push('Next week’s road starts tomorrow. Road rule: the first step’s the cheap one.');
  return out;
}

/* ── browser only from here: the app's globals are read when a letter is drawn ── */
function weekDue(date){
  if(!isSunday(date)) return false;
  try{
    const t=today();
    if(date>t) return false;
    if(db.firstRun&&date<dayKey(db.firstRun)) return false;   // a week from before the pond existed
    return date<t||etHour(Date.now())>=WEEK_FROM_HOUR;
  }catch(e){ return false; }
}
function collectWeek(sunday){
  const dates=weekOf(sunday), mon=dates[0];
  const days=dates.map(collect);
  const net=days.reduce((n,d)=>n+d.net,0);
  let prevNet=0; for(let i=1;i<=7;i++) prevNet+=dayStats(shift(mon,-i)).net;
  const fish=new Map();
  days.forEach(d=>d.fish.forEach(f=>{
    const x=fish.get(f.key)||{key:f.key,name:f.name,count:0,fresh:false};
    x.count+=f.count; x.fresh=x.fresh||f.fresh; fish.set(f.key,x);
  }));
  const fishList=[...fish.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  const JI=window.JournalInsights;
  const md=JI?JI.dayMoods(db.diary,{from:mon,to:sunday}):[];
  const prev=JI?JI.dayMoods(db.diary,{from:shift(mon,-7),to:shift(mon,-1)}):[];
  const avgOf=a=>a.length?a.reduce((n,d)=>n+d.score,0)/a.length:null;
  const byDate=new Map(md.map(d=>[d.date,d.mood]));
  let hit={}, goal=+(db.settings&&db.settings.goal)||0;
  try{ pathState(true); hit=(db.pond&&db.pond.path&&db.pond.path.hit)||{}; }catch(e){}
  const mood=avgOf(md), prevMood=avgOf(prev);
  return {sunday, dates, net, prevNet, goal, path:longestPath(hit,mon,sunday),
    tasks:days.reduce((n,d)=>n+d.tasks.length,0), habits:days.reduce((n,d)=>n+d.habits.length,0),
    fish:fishList, released:fishList.reduce((n,f)=>n+f.count,0), freshFish:fishList.filter(f=>f.fresh).length,
    moods:dates.map(dk=>byDate.get(dk)||null), moodDays:md.length, mood, prevMood, trend:moodTrend(mood,prevMood)};
}
const stones='<svg viewBox="0 0 40 32" aria-hidden="true"><ellipse cx="11" cy="23" rx="8" ry="5" fill="currentColor" opacity=".7"/><ellipse cx="22" cy="15" rx="7" ry="4.5" fill="currentColor" opacity=".85"/><ellipse cx="31" cy="7" rx="6" ry="4" fill="currentColor"/></svg>';
function weekly(date,options={}){
  const w=collectWeek(date), id='dl-'+(++serial), open=!!options.open, lines=weekLines(w);
  const short=dk=>new Date(dk+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const long=dk=>new Date(dk+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
  const mon=w.dates[0], span=`${short(mon)} – ${short(date)}`;
  const quiet=!w.net&&!w.released&&!w.moodDays&&!w.tasks&&!w.habits;
  const intro=quiet?'A quiet week, by the look of the road. Here’s what it held, all the same. Quiet weeks count too.'
    :'I sat down on a warm stone at the end of the week to tell you how your road went. Dango helped. Mostly by sitting.';
  const f1=x=>x==null?'—':(Math.round(x*10)/10).toFixed(1);
  const trendText=w.trend==='none'?'No moods written this week':w.trend==='new'?`${w.moodDays} day${w.moodDays===1?'':'s'} with a mood`
    :`${w.trend==='up'?'Lighter than':w.trend==='down'?'Heavier than':'About level with'} last week (${f1(w.prevMood)} → ${f1(w.mood)})`;
  const moodRow=`<div class="dl-week-moods" aria-label="Moods, Monday to Sunday">${w.dates.map((dk,i)=>{ const m=w.moods[i];
      return `<div title="${esc(long(dk))}${m?' · '+esc(diaMoodInfo(m).label):''}"><span class="dl-week-pad${m?'':' none'}">${m?PondArt.plant(m,24,true):''}</span><small>${'MTWTFSS'[i]}</small></div>`; }).join('')}</div>`;
  const fishRows=w.fish.length?w.fish.slice(0,8).map(f=>`<li><span class="dl-creature" aria-hidden="true">${PondArt.fish(f.key,.65,0,'flat')}</span><span><b>${esc(f.name)}</b><small>${f.count?plural(f.count,'fish')+' released':''}${f.count&&f.fresh?' · ':''}${f.fresh?'new to your pond':''}</small></span></li>`).join('')
    +(w.fish.length>8?`<li class="dl-empty">and ${w.fish.length-8} more species</li>`:''):'<li class="dl-empty">No fish released this week. The water kept its own counsel.</li>';
  if(window.ToadArt) ToadArt.injectCSS();
  const art=window.ToadArt?ToadArt.svg('tabi',{size:86,perch:'ground'}):stones;
  return `<section class="daily-letter dl-week${pondMotionOn()?' dl-motion td-mv':''}${open?' dl-open dl-settled':''}" data-date="${esc(date)}" data-kind="week" data-message="0" aria-label="A postcard for your week">
    <button type="button" class="dl-envelope" aria-expanded="${open}" aria-controls="${id}" onclick="DailyLetter.open(this)"${open?' hidden':''}>
      <span class="dl-envelope-face" aria-hidden="true"><span class="dl-flap"></span><span class="dl-seal">${stones}</span></span>
      <span class="dl-envelope-copy"><span class="dl-eyebrow">Road post · ${esc(span)}</span><strong>A postcard for your week</strong><span>From Tabi, with Dango’s regards</span><span class="dl-open-hint">Break the seal <span aria-hidden="true">↗</span></span></span>
    </button>
    <article class="dl-paper" id="${id}"${open?'':' hidden'}>
      <header class="dl-letterhead"><span class="dl-eyebrow">Catching Days · Road post</span><button type="button" class="dl-fold" onclick="DailyLetter.fold(this)" aria-label="Fold the postcard">Fold ↙</button></header>
      <div class="dl-heading"><span class="dl-postmark" aria-hidden="true">${stones}<span>THE LONG ROAD</span></span><div><p class="dl-date">${esc(long(mon))} to ${esc(long(date))}</p><h3>A week worth walking.</h3></div></div>
      <p class="dl-dear">Dear you,</p><p class="dl-intro">${intro}</p>
      <div class="dl-tallies" aria-label="Your week in numbers">
        <div><b>${hm(w.net)}</b><span>of focus</span></div><div><b>${w.released}</b><span>fish released</span></div>
        <div><b>${w.goal>0?w.path.best:'—'}</b><span>${w.goal>0?`day${w.path.best===1?'':'s'}, longest lotus path`:'no daily focus goal set'}</span></div><div><b>${f1(w.mood)}</b><span>average mood</span></div>
      </div>
      <div class="dl-week-mood"><span class="dl-eyebrow">How the days felt</span>${moodRow}<p class="dl-little">${esc(trendText)}</p></div>
      <details class="dl-details"><summary><span>Fish let go this week</span><span>${plural(w.fish.length,'species')}${w.freshFish?` · ${w.freshFish} new`:''} <i>⌄</i></span></summary><ul class="dl-week-fish">${fishRows}</ul></details>
      <div class="dl-companion"><button type="button" class="dl-stamp" onclick="DailyLetter.word(this)" aria-label="Another word from Tabi"><span class="dl-stamp-art" aria-hidden="true">${art}</span><span>TABI · ROAD POST</span></button><div class="dl-bubble"><span class="dl-eyebrow">Tabi · Keeper of the Road</span><p class="dl-message" aria-live="polite">${esc(lines[0])}</p><button type="button" onclick="DailyLetter.word(this)">Another stretch of road ↻</button></div></div>
      <p class="dl-signoff">See you down the road,<br><span>Tabi</span> <small>and Dango</small></p>
      ${options.reader?'<footer class="dl-footer">Your week, kept beside Sunday’s page.</footer>':`<footer class="dl-footer"><span>Leave a little of the week on the page.</span><div class="dl-prompts">${['The best part of the week','Something to leave on the road','One step for next week'].map((p,i)=>`<button type="button" onclick="DailyLetter.prompt(this,${i},'week')">${p} <span aria-hidden="true">↗</span></button>`).join('')}</div></footer>`}
    </article>
  </section>`;
}

function open(button){
  const root=button.closest('.daily-letter'), paper=root.querySelector('.dl-paper');
  clearTimeout(openingTimers.get(root));
  root.classList.remove('dl-settled'); root.classList.add('dl-open'); paper.hidden=false;
  button.setAttribute('aria-expanded','true'); button.setAttribute('aria-hidden','true'); button.tabIndex=-1;
  paper.querySelector('.dl-fold').focus({preventScroll:true});
  // The animation owns only the envelope; the journal fields stay in place.
  const finish=()=>{ if(root.classList.contains('dl-open')){ button.hidden=true; root.classList.add('dl-settled'); } };
  if(root.classList.contains('dl-motion')) openingTimers.set(root,setTimeout(finish,760)); else finish();
}
function fold(button){
  const root=button.closest('.daily-letter'), envelope=root.querySelector('.dl-envelope');
  clearTimeout(openingTimers.get(root));
  root.classList.remove('dl-open','dl-settled'); root.querySelector('.dl-paper').hidden=true;
  envelope.hidden=false; envelope.removeAttribute('aria-hidden'); envelope.tabIndex=0; envelope.setAttribute('aria-expanded','false');
  envelope.focus({preventScroll:true});
}
function word(button){
  const root=button.closest('.daily-letter');
  const lines=root.dataset.kind==='week'?weekLines(collectWeek(root.dataset.date)):messages(root.dataset.mood);
  const index=(Number(root.dataset.message||0)+1)%lines.length; root.dataset.message=index;
  root.querySelector('.dl-message').textContent=lines[index];
  const stamp=root.querySelector('.dl-stamp'); stamp.classList.remove('td-hop');
  if(root.classList.contains('dl-motion')){ void stamp.offsetWidth; stamp.classList.add('td-hop'); setTimeout(()=>stamp.classList.remove('td-hop'),900); }
}
function mood(value){
  const root=document.querySelector('#dm-stats .daily-letter:not(.dl-week)'); if(!root) return;
  root.dataset.mood=value||''; root.dataset.message='0'; root.querySelector('.dl-message').textContent=messages(value)[0];
}
function prompt(button,index,kind){
  const input=document.getElementById('dm-text'); if(!input) return;
  const prompts=kind==='week'?['The best part of this week: ','Something I’m leaving on the road: ','One step for next week: ']
    :['One small moment I want to keep: ','Something I’m ready to set down: ','A little kindness for tomorrow: '];
  const end=input.value.length; input.focus(); input.setSelectionRange(end,end);
  input.setRangeText((input.value.trim()?'\n\n':'')+prompts[index],end,end,'end');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.scrollIntoView({block:'nearest',behavior:'auto'});
}
if(typeof window!=='undefined') window.DailyLetter={render,collect,collectWeek,weekly,open,fold,word,mood,prompt};
if(typeof module==='object'&&module.exports) module.exports={weekOf,longestPath,moodTrend,weekLines,isSunday};
})();
