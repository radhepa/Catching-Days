// Node build step only. No Chromium or JS geometry in the native drawing process.
// File layout: JSON line (poses, mesh ranges), then packed xyz, normals and u16 indices.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const api=require('../plugins/3d-toads/hasu.js');
const {Hasu3D:{cast,sculpt,faces,renderer}}=api;
const art=path.resolve(process.argv[2]||path.join(__dirname,'../..'),'toad-expressions.js');
const context={window:{}};
require('node:vm').runInNewContext(fs.readFileSync(art,'utf8'),context,{timeout:2000});
api.ToadExpressions=context.window.ToadExpressions;
fs.writeFileSync(path.join(__dirname,'../plugins/3d-toads/catalog.js'),
 '// Generated from toad-expressions.js by native/build-models.cjs.\nwindow.ToadExpressions={catalog:'+JSON.stringify(api.ToadExpressions.catalog)+'};\n');
const dest=path.join(__dirname,'models');
fs.mkdirSync(dest,{recursive:true});
const buf=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
for(const [name,params] of Object.entries(cast)){
 const chunks=[],unique=new Map(),meshes=[],poses={};
 function add(group,m){
  const {vertices:v,indices:i,normals:n,col}=m;
  if(!v.every(Number.isFinite)||n&&!n.every(Number.isFinite))throw Error('Invalid '+name+' '+group);
  const data=Buffer.concat(n?[buf(v),buf(n),buf(i)]:[buf(v),buf(i)]);
  const key=group+':'+col+':'+createHash('sha256').update(data).digest('hex');
  if(!unique.has(key)){
   unique.set(key,meshes.length);
   meshes.push([group,col,v.length/3,i.length,!!n]);
   chunks.push(data);
  }
  return unique.get(key);
 }
 let shore,boat;
 for(const [key,f] of Object.entries({neutral:{},...faces(name)})){
  const groups=sculpt(false,f,name);
  shore??=groups.perch.map(m=>add('perch',m));
  delete groups.perch;
  const parts=Object.entries(groups).flatMap(([g,ms])=>ms.map(m=>add(g,m)));
  poses[key]={parts,lids:f.lids||[params[8],params[8]],gaze:f.gaze,pose:f.pose,puff:f.puff?.[1]};
 }
 const sailing=sculpt(true,{},name);
 boat=[...sailing.perch.map(m=>add('perch',m)),...sailing.flag.map(m=>add('flag',m))];
 const meta={version:1,name,scale:params.slice(6,8),meshes,shore,boat,poses};
 fs.writeFileSync(path.join(dest,name+'.mesh'),Buffer.concat([Buffer.from(JSON.stringify(meta)+'\n'),...chunks]));
 // Small BGRA portrait for the tray. No hidden page required on first launch.
 const ctx={createImageData:()=>({data:new Uint8Array(48*48*4)}),putImageData({data}){
  for(let i=0;i<data.length;i+=4)[data[i],data[i+2]]=[data[i+2],data[i]];
  fs.writeFileSync(path.join(dest,name+'.bgra'),data);
 }};
 renderer({width:48,getContext:()=>ctx})(0,{name,portrait:true});
 console.log(name,meshes.length,'meshes,',Object.keys(poses).length,'poses');
}
