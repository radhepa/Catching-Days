// Development-only parity check against the previous app's pure logic.
const {readFileSync,writeFileSync,mkdtempSync}=require('node:fs'),{join}=require('node:path');
const old=require('../core'),assert=require('node:assert/strict');
const src=readFileSync(join(__dirname,'../test/core.test.js'),'utf8');
const sample=new Function(src.slice(src.indexOf('const TZ='),src.indexOf("test('today:"))+';return sample;')();
const cases=[],now=Date.UTC(2026,9,10,16,30);
for(const tz of ['America/New_York','Asia/Kolkata','Australia/Sydney','Europe/Paris']){
 const db=sample();db.settings.tz=tz;
 for(const t of [now,Date.UTC(2026,2,8,6,23),Date.UTC(2026,10,1,7,52)]){
 const ops=[];
 for(const x of [null,{k:'add',title:'Study',aid:'t1',plan:'2026-10-10'},{k:'task',aid:'a2',on:true},{k:'focus',act:'start',sid:'x',f:25,b:5},{k:'focus',act:'pause',sid:'x'},{k:'focus',act:'resume',sid:'x'},{k:'focus',act:'rate',sid:'x',n:1,r:4},{k:'focus',act:'break-end',sid:'x'},{k:'focus',act:'finish',sid:'x'}]){
 if(x)ops.push({...x,t:t-4000000+ops.length*120000});
 cases.push({db,ops:ops.slice(),now:t})
 }
 }}
const dir=mkdtempSync(join(require('os').tmpdir(),'toad-logic-'));
const path=join(dir,'cases.json');writeFileSync(path,JSON.stringify(cases));
const result=JSON.parse(require('child_process').execFileSync(join(__dirname,'target/release/catching-days-toad.exe'),['--fixture='+path,'--profile='+dir],{maxBuffer:20e6,windowsHide:true}));
for(const [i,c] of cases.entries()){
 const expected=JSON.parse(JSON.stringify(old.buildView(c.db,c.ops,c.now)));
 assert.deepStrictEqual(result[i],expected);
}
console.log('PASS',cases.length,'matching full views');
