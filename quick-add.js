/* quick-add.js · Catching Days · one line in, one task out
   The "Add a task…" boxes on Today and Tasks take a line the way you'd say it:

     Read ch. 7 friday ~45m #chem !!

   and pull out what they recognize: a day at the end of the line (or after
   "due", "by", "on"), a length, one of your classes after #, and ! to !!! for
   importance. Anything they don't recognize stays in the title. A line under
   the box shows what was understood while you type (quickHint). */
const QA_DAYS={sun:0,sunday:0,mon:1,monday:1,tue:2,tues:2,tuesday:2,wed:3,weds:3,wednesday:3,
  thu:4,thur:4,thurs:4,thursday:4,fri:5,friday:5,sat:6,saturday:6};
const QA_NUM={a:1,an:1,one:1,two:2,three:3};
const QA_WD='(?:'+Object.keys(QA_DAYS).sort((a,b)=>b.length-a.length).join('|')+')';
const QA_MON='(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const QA_DATE='(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|'+QA_MON+'\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+'+QA_MON+'(?:,?\\s*\\d{4})?)';
const QA_DAY='(?:today|tonight|tomorrow|tmrw?|tmw|in\\s+\\w+\\s+(?:days?|weeks?)|next\\s+week|(?:next\\s+|this\\s+)?'+QA_WD+'|'+QA_DATE+')';

/* a spoken day → 'YYYY-MM-DD', or '' if it isn't one */
function quickDay(v){
  const w=v.trim().toLowerCase(), t=today();
  if(/^(today|tonight)$/.test(w)) return t;
  if(/^(tomorrow|tmrw?|tmw)$/.test(w)) return addDays(t,1);
  let m=/^in\s+(\w+)\s+(day|week)s?$/.exec(w);
  if(m){ const n=QA_NUM[m[1]]||+m[1]; return n>0&&n<=365?addDays(t,n*(m[2]==='week'?7:1)):''; }
  if(w==='next week') return addDays(mondayOf(t),7);
  m=/^(next\s+|this\s+)?([a-z]+)$/.exec(w);
  if(m){ const i=QA_DAYS[m[2]]; if(i==null) return '';
    if(/^next/.test(m[1]||'')) return addDays(mondayOf(t),7+(i+6)%7);      // that day of next week
    return addDays(t,(i-weekdayOf(t)+7)%7||(m[1]?0:7)); }                   // the next one to come
  return normDue(w);
}

function quickClass(tag){
  const n=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''), k=n(tag); if(!k) return null;
  const list=activeClasses(), hit=f=>list.find(c=>f(n(c.name))||f(n(clsShort(c.id))));
  /* the subject said in full where the class only has its code: #chem for CHM 11510, #physics for PHYS 172, #math for MA 161 */
  const code=x=>(/^[a-z]+/.exec(x)||[''])[0], bare=k.replace(/[aeiou]/g,'');
  return hit(x=>x===k)||hit(x=>x.startsWith(k))||hit(x=>x.includes(k))
    ||hit(x=>{ const c=code(x); return c.length>2&&(k.startsWith(c)||bare===c)||k==='math'&&c==='ma'; })||null;
}

/* → {title, due, est, classId, imp}; only what the line says is set */
function quickTask(line){
  const out={title:'',due:'',est:0,classId:null,imp:0};
  let t=' '+line.trim().replace(/\s+/g,' ')+' ', m;
  const cut=x=>{ t=t.replace(x,' '); };
  if(m=/\s#([\w&+-]{1,30})(?=\s)/.exec(t)){ const c=quickClass(m[1]); if(c){ out.classId=c.id; cut(m[0]); } }
  if(m=/\s!([1-5])(?=\s)/.exec(t)){ out.imp=+m[1]; cut(m[0]); }
  else if(m=/\s(!{1,3})(?=\s)/.exec(t)){ out.imp=m[1].length+2; cut(m[0]); }
  if(m=/\s(?:~\s?|for\s+|est\.?\s+)?(\d{1,3}(?:\.\d+)?)(h|m|\s?hrs?|\s?hours?|\s?mins?|\s?minutes?)(?=\s)/i.exec(t)){
    const est=Math.round(m[1]*(/h/i.test(m[2])?60:1)); if(est>0&&est<=1440){ out.est=est; cut(m[0]); } }
  /* the day: after due/by/on anywhere, or bare at the very end (a #tag that is no class of yours may follow) */
  if((m=new RegExp('\\s(?:due\\s+(?:on\\s+|by\\s+)?|by\\s+|on\\s+)('+QA_DAY+')[,;]?(?=\\s)','i').exec(t))&&quickDay(m[1])
   ||(m=new RegExp('\\s('+QA_DAY+')[.,;]?(?=(?:\\s#\\S+)*\\s*$)','i').exec(t))&&quickDay(m[1])){ out.due=quickDay(m[1]); cut(m[0]); }
  out.title=t.replace(/\s+/g,' ').replace(/[\s,;–-]+$/,'').trim();
  /* nothing but recognized words ("Friday 2h"): then it was a title after all */
  if(!out.title) return {title:line.trim(),due:'',est:0,classId:null,imp:0};
  return out;
}

/* what the line under the box says while you type; '' when it's a plain title */
function quickHint(line){
  const q=quickTask(line), bits=[q.due&&'due '+dMini(q.due),q.est&&'about '+durP(q.est*MIN),q.classId&&clsShort(q.classId),q.imp&&IMP[q.imp].t].filter(Boolean);
  return bits.length?`“${q.title}” · ${bits.join(' · ')}`:'';
}
/* the box itself; def: what a line that doesn't say otherwise gets */
function quickAddHtml(id,def){
  return `<label class="td-add"><span>+</span><input id="${id}" placeholder="Add a task…${matchMedia('(max-width:760px)').matches?'':' try “Read ch. 7 friday 45m”'}" autocomplete="off"
    aria-describedby="${id}-h" oninput="$('${id}-h').textContent=quickHint(this.value)"
    onkeydown="if(event.key==='Enter'){event.preventDefault();quickAddGo(this,${esc(JSON.stringify(def||{}))})}"><kbd>Enter</kbd></label>
    <p class="td-hint" id="${id}-h" aria-live="polite"></p>`;
}
function quickAddGo(el,def){
  if(!el.value.trim()) return;
  const q=quickTask(el.value), id=el.id, due=def.due==='today'?today():'';
  db.assignments.push(newAsg({title:q.title,due:q.due||due,est:q.est,classId:q.classId||def.classId||null,imp:q.imp}));
  el.value=''; $(id+'-h').textContent=''; save(); repaint();
  /* added from Today for another day: say where it went */
  if(due&&q.due&&q.due!==due) toast(`Added for ${dMini(q.due)}. It's in Tasks.`);
  $(id)?.focus();           // keep going if you're adding several
}
