// the check-up's reading of what you said (checkin.js) and the nine voices (checkin-lines/), with plain node
const test=require('node:test'), assert=require('node:assert/strict');
const {read,reply,questions,topicOf,fitsName}=require('../checkin');
const LINES=require('../checkin-lines');
const check=require('./voice-shape');

const TOADS=['hasu','ame','sumi','tabi','hotaru','neri','oto','kuri','mame'];
const first=a=>a[0], last=a=>a[a.length-1];
/* every line a toad has, topics included */
const all=V=>Object.values(V).flatMap(v=>Array.isArray(v)?v:Object.values(v).flatMap(o=>[...o.yes,...o.no]));

test('a good thing instead of a bad one is praised, not scolded', ()=>{
  for(const s of ['instead of doom scrolling, I hit the gym','I hit the gym instead of doom scrolling',
    'went to the gym rather than doomscrolling','chose studying over tiktok','practicing guitar instead of tiktok']){
    const r=read(s);
    assert.equal(r.kind,'switched',s);
  }
  const r=read('instead of doom scrolling, I hit the gym');
  assert.match(r.did,/gym/); assert.match(r.avoided,/doom/);
});

test('kinds read from context, not keywords', ()=>{
  const cases={
    'I should be studying but I am on TikTok':'driftAware',
    'I put my phone away':'resisted',
    'scrolled reddit for a bit but now back to studying':'turnaround',
    'studied for an hour then ended up on youtube':'slipping',
    'just finished my calc homework':'finished',
    'was going to study but I napped':'missedOk',
    'I dont want to study':'reluctant',
    'about to start my essay':'plan',
    'eating dinner':'eating',
    'I feel overwhelmed':'struggle',
    'watching netflix':'unwinding',
    'watching netflix to unwind':'rest',
    'asdf qwer':'unknown',
  };
  for(const [s,k] of Object.entries(cases)) assert.equal(read(s).kind,k,s);
});

test('every toad has the full set of lines, in shape', ()=>{
  assert.deepEqual(Object.keys(LINES).sort(),[...TOADS].sort());
  for(const t of TOADS) assert.deepEqual(check(LINES[t]),[],t);
});

test('no two toads share a line', ()=>{
  const owner=new Map();
  for(const t of TOADS) for(const s of all(LINES[t])){
    assert.ok(!owner.has(s)||owner.get(s)===t,`${t} and ${owner.get(s)} both say: ${s}`);
    owner.set(s,t);
  }
});

test('each toad answers in its own voice, with names filled in', ()=>{
  const r=read('instead of doom scrolling, I hit the gym');
  const seen=new Set();
  for(const t of TOADS){
    const out=reply(r,{toad:t,topicOdds:0},first);
    assert.doesNotMatch(out,/\{|\}/,t); assert.match(out,/gym/i,t);
    seen.add(out);
  }
  assert.equal(seen.size,TOADS.length,'nine different replies');
});

test('kinds without a name never leave a hole, for any toad or kind', ()=>{
  const samples=['instead of doom scrolling, I hit the gym','I put my phone away','just finished my calc homework','studying',
    'scrolled reddit for a bit but now back to studying','studied for an hour then ended up on youtube',
    'I should be studying but I am on TikTok','scrolling tiktok','watching netflix to unwind','skipped the gym',
    'was going to study but I napped','I dont want to study','about to start my essay','eating dinner',
    'I feel overwhelmed','feeling great','asdf qwer','trying to do my homework but it is so hard'];
  for(const choose of [first,last]) for(const t of [undefined,...TOADS]) for(const s of samples) for(const hr of [10,23]) for(const prev of [null,'drift']) for(const topicOdds of [0,1]){
    const out=reply(read(s),{toad:t,hr,prev,topicOdds},choose);
    assert.ok(out&&!/[{}]|undefined/.test(out),`${t} · ${s} → ${out}`);
  }
});

test('topics: the toad says something about the thing itself', ()=>{
  const want=[['studying calc','P','math'],['studying physics','P','science'],['studying spanish','P','language'],
    ['studying history','P','humanities'],['studying','P','study'],['guitar','P','music'],['singing','P','music'],
    ['drawing','P','art'],['crochet','P','art'],['exam prep','P','study'],['the lab','P','homework'],['writing','P','essay'],
    ['email','P','work'],['the gym','X','gym'],['a run','X','run'],['swimming','X','sport'],['laundry','C','cleaning'],
    ['a shower','H','selfcare'],['dinner','E','food'],['mom','S','people'],['a nap','R','sleep'],['TikTok','D','scrolling'],
    ['your phone','D','scrolling'],['bed rotting','D','bedrot'],['gaming','W','gaming'],['Netflix','W','watching'],
    ['procrastinating','I','idle']];
  for(const [name,cat,k] of want) assert.equal(topicOf(name,cat),k,name);
  /* a line naming one subject or craft only answers that one */
  assert.ok(!fitsName('guitar')('Piano keys never lie.')); assert.ok(fitsName('piano')('Piano keys never lie.'));
  assert.ok(!fitsName('drawing')('Clay remembers your hands.')); assert.ok(fitsName('pottery')('Clay remembers your hands.'));
  assert.ok(fitsName('studying calc')('Calc again. Good.')); assert.ok(fitsName('guitar')('The hard bit gets easier.'));
  for(const t of TOADS){
    const pool=reply(read('just finished practicing guitar'),{toad:t,topicOdds:1},a=>a.find(s=>/piano/i.test(s))||a[0]);
    assert.doesNotMatch(pool,/piano/i,t);
  }
  const sw=read('instead of doom scrolling, I hit the gym');
  for(const t of TOADS){
    const T=LINES[t].topics;
    /* switched: the gym that happened, or the scrolling that didn't */
    assert.ok(reply(sw,{toad:t,topicOdds:1},first).endsWith(' '+T.gym.yes[0]),t);
    assert.ok(reply(read('skipped the gym'),{toad:t,topicOdds:1},first).endsWith(' '+T.gym.no[0]),t);
    assert.ok(reply(read('scrolling tiktok'),{toad:t,topicOdds:1},first).endsWith(' '+T.scrolling.yes[0]),t);
    assert.ok(!reply(sw,{toad:t,topicOdds:0},first).includes(T.gym.yes[0]),t);
  }
});

test('two good answers in a row get noticed, a slip after a good one does not', ()=>{
  const fin=read('just finished my calc homework'), drift=read('scrolling tiktok');
  for(const t of TOADS){
    const V=LINES[t];
    assert.ok(reply(fin,{toad:t,prev:'finished',streakOdds:1,topicOdds:0},first).startsWith(V.streak[0]),t);
    assert.ok(!reply(fin,{toad:t,prev:'drift',streakOdds:1,topicOdds:0},first).startsWith(V.streak[0]),t);
    assert.ok(!reply(drift,{toad:t,prev:'finished',streakOdds:1,topicOdds:0},first).startsWith(V.streak[0]),t);
  }
});

test('questions: one voice per toad, by time of day, and about last time', ()=>{
  for(const t of TOADS){
    const V=LINES[t];
    assert.deepEqual(questions({toad:t,hr:14}),[...V.ask,...V.askAfternoon]);
    assert.deepEqual(questions({toad:t,hr:8}),[...V.ask,...V.askMorning]);
    assert.deepEqual(questions({toad:t,hr:20}),[...V.ask,...V.askEvening]);
    assert.deepEqual(questions({toad:t,hr:1}),V.askLate);
    assert.deepEqual(questions({toad:t,hr:14,away:true}),V.askBack);
    assert.deepEqual(questions({toad:t,hr:14,onBreak:true}),V.askBreak);
    assert.deepEqual(questions({toad:t,hr:14,first:true}),V.askFirst);
    assert.deepEqual(questions({toad:t,hr:14,weekend:true}),[...V.ask,...V.askWeekend,...V.askAfternoon]);
    const good=questions({toad:t,hr:14,prev:'switched',prevDid:'the gym'}), bad=questions({toad:t,hr:14,prev:'drift',prevDid:'TikTok'});
    assert.equal(good.length,V.ask.length+V.askAfternoon.length+V.askPrevGood.length,t);
    assert.equal(bad.length,V.ask.length+V.askAfternoon.length+V.askPrevDrift.length,t);
    for(const q of [...good.slice(-V.askPrevGood.length),...bad.slice(-V.askPrevDrift.length)]){
      assert.doesNotMatch(q,/[{}]/,q); assert.match(q,/gym|TikTok/i,q);
    }
  }
  assert.ok(questions({hr:14}).length>=8);
});


test('expanded replies work in the browser without Node or network APIs',()=>{
  const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
  const browser={window:{}};
  for(const t of TOADS) vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../checkin-lines',t+'.js'),'utf8'),browser);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../checkin.js'),'utf8'),browser);
  const samples=['instead of doom scrolling, I hit the gym','put my phone away','finished my homework',
    'studying','started my homework','trying to do my homework','scrolled reddit but now studying',
    'studied then watched youtube','should be studying but on tiktok','doom scrolling for hours',
    'watching netflix','skipped the gym','was going to study but I napped','dont want to study',
    'about to start homework','taking a shower','feeling overwhelmed','feeling great','unrecognized activity',
    'finished working on a project, now going to bed','heading to bed','walking to work',
    'working on homework then taking a break','tired but studying','stuck on calculus'];
  for(const t of TOADS){
    assert.equal(JSON.stringify(browser.window.CHECKIN_LINES[t]),JSON.stringify(LINES[t]),t);
    for(const text of samples){
      const ctx={toad:t,hr:14,topicOdds:0,streakOdds:0};
      const local=reply(read(text),ctx,last);
      const web=browser.window.CHECKIN.reply(browser.window.CHECKIN.read(text),ctx,last);
      assert.equal(web,local,t+' · '+text);
      assert.ok(web&&!/[{}]|undefined/.test(web),t+' · '+text);
    }
  }
});

test('expanded topic replies are selectable for every activity and toad',()=>{
  const topics=[['studying','P'],['homework','P'],['the essay','P'],['reading','P'],['coding','P'],
    ['class','P'],['work','P'],['the gym','X'],['a run','X'],['a walk','X'],['swimming','X'],
    ['laundry','C'],['cooking','C'],['a shower','H'],['dinner','E'],['friends','S'],['sleep','R'],
    ['a break','R'],['TikTok','D'],['bed rotting','D'],['gaming','W'],['Netflix','W'],
    ['procrastinating','I'],['studying calc','P'],['studying chemistry','P'],['studying spanish','P'],
    ['studying history','P'],['guitar','P'],['drawing','P'],['the project','P'],['your commute','C']];
  assert.equal(new Set(topics.map(([name,cat])=>topicOf(name,cat))).size,check.TOPICS.length);
  for(const t of TOADS) for(const [name,cat]of topics) for(const side of ['yes','no']){
    const kind=side==='yes'?'good':'missed';
    const r={kind,did:side==='yes'?name:'',avoided:side==='no'?name:'',want:'',hits:[{name,cat}]};
    const out=reply(r,{toad:t,hr:14,topicOdds:1},last);
    const ending=last(LINES[t].topics[topicOf(name,cat)][side]);
    assert.ok(out.endsWith(' '+ending),t+' · '+name+' · '+side);
    assert.doesNotMatch(out,/[{}]|undefined/,t+' · '+name);
  }
});

test('bedtime recognizes common phrases without inventing completed work',()=>{
  for(const text of ['going to bed','heading to bed','off to bed','getting ready for bed','off to sleep',
    'calling it a night','hitting the hay','time for bed','bedtime','turning in','going to sleep']){
    const r=read(text);
    assert.equal(r.mode,'bedtime',text);
    assert.equal(r.kind,'plan',text);
    assert.equal(r.did,'',text);
    assert.equal(r.want,'sleep',text);
    assert.ok(r.hits.some(h=>h.name==='sleep'&&h.state==='intent'),text);
  }
  for(const text of ["I'm not going to bed","I can't sleep","I can't fall asleep",'I was going to bed',
    'turning in my homework','making the bed',"I'm not sleepy"]){
    assert.notEqual(read(text).mode,'bedtime',text);
  }
  assert.equal(read("I can't sleep").kind,'struggle');
  assert.equal(read("I can't fall asleep").kind,'struggle');
});

test('completed work and the next activity are both kept in order',()=>{
  const cases=[
    ["I just finished up working on a project, now I'm going to bed",'finishedRest','the project','sleep'],
    ['finished homework and now taking a break','finishedRest','homework','a break'],
    ['finished the project, now eating dinner','finishedNext','the project','dinner'],
    ['finished studying then started coding','finishedNext','studying','coding'],
    ['working on homework, now taking a break','workThenRest','homework','a break'],
    ['working on a project then studying','workThenWork','the project','studying'],
  ];
  for(const [text,mode,did,next]of cases){
    const r=read(text);assert.equal(r.mode,mode,text);assert.equal(r.did,did,text);assert.equal(r.next,next,text);
  }
  const r=read(cases[0][0]);
  assert.ok(r.hits.some(h=>h.name==='sleep'&&h.state==='intent'));
  assert.equal(r.kind,'finished');
  for(const text of ['finished my project but not going to bed','finished my project; was going to sleep',
    'about to work on a project','working on a project','studying calc homework']){
    assert.equal(read(text).next,undefined,text);
  }
  const plan=read('about to work on a project');
  assert.equal(plan.kind,'plan');assert.equal(plan.did,'');
  assert.ok(plan.hits.every(h=>h.state==='intent'));
});

test('care, difficulty, projects, and commuting use the right context',()=>{
  const cases=[['going to eat dinner','carePlan'],['taking a shower','careNow'],
    ['tired but working on homework','workingTired'],['stuck on calculus','taskStruggle'],
    ["I don't understand calculus",'taskStruggle']];
  for(const [text,mode]of cases)assert.equal(read(text).mode,mode,text);
  for(const text of ['walking to work','driving to class','on my way to campus','biking to school','commuting','driving home']){
    const r=read(text);assert.equal(r.did,'your commute',text);assert.equal(r.hits.length,1,text);
    assert.equal(topicOf(r.did,r.hits[0].cat),'commute',text);
  }
  assert.equal(topicOf(read('working on a project').did,'P'),'project');
  assert.notEqual(read('going to work on a project').want,'your commute');
});

test('every new contextual pool is reachable in every toad voice',()=>{
  const samples={finishedRest:'finished my project, now going to bed',
    finishedNext:'finished homework, now eating dinner',workThenRest:'working on homework, now taking a break',
    workThenWork:'working on a project then studying',bedtime:'heading to bed',carePlan:'going to eat dinner',
    careNow:'taking a shower',workingTired:'tired but studying',taskStruggle:'stuck on calculus'};
  for(const [mode,text]of Object.entries(samples)){
    const r=read(text);assert.equal(r.mode,mode,text);
    for(const t of TOADS) for(const template of LINES[t][mode]){
      const out=reply(r,{toad:t,hr:23,prev:'drift',topicOdds:1},a=>a.includes(template)?template:a[0]);
      assert.doesNotMatch(out,/[{}]|undefined/,t+' '+mode);
      if(r.next)assert.ok(out.toLowerCase().includes(r.next.toLowerCase()),t+' '+mode+' '+out);
    }
  }
});

test('finished work and planned rest never receive a homework nudge',()=>{
  const text="I just finished up working on a project, now I'm going to bed";
  const r=read(text);
  for(const t of TOADS)for(const hr of [10,23])for(const choose of [first,last]){
    const pools=[];
    const out=reply(r,{toad:t,hr,prev:'drift',topicOdds:1},a=>{pools.push(a);return choose(a);});
    assert.equal(pools.length,1,t);
    assert.ok(pools[0].every(line=>LINES[t].finishedRest.includes(line)),t);
    assert.match(out,/project/i,t);assert.match(out,/sleep/i,t);
    assert.doesNotMatch(out,/homework|worksheet|undefined|[{}]/i,t);
  }
  for(const t of TOADS){
    const pools=[];
    reply(read('finished my project'),{toad:t,hr:14,topicOdds:1},a=>{pools.push(a);return a[0];});
    assert.equal(pools.length,1,t+' completion should not add a how-to-start tip');
  }
});
