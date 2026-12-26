/* Hasu · model coordinates in leaf units, +Y up, +Z toward the viewer.
   A little depth-buffer renderer keeps the transparent desktop pet working
   even when Electron runs with hardware acceleration disabled. */
(function(root){
'use strict';
const {sin,cos,PI,abs,min,max,sqrt}=Math, TAU=2*PI;
const ivory=0xffedcd, cream=0xfff6de, orange=0xec642e,ink=0x281923,jade=0x44ac81;
// Each rig uses Hasu's eye and throat pivots. Body scaling happens after posing.
const cast={
 // skin, shadow, belly, markings, lids, iris, width, height, resting lids
 hasu:[ivory,0xe7bb81,cream,0xd39759,0xf3cf93,0xffb830,1,1,1],
 ame:[0x87acb5,0x527780,0xb5d3ce,0x486873,0x759aa5,0xe4863d,1.04,.86,1.12],
 sumi:[0xb6a591,0x796958,0xe1d1b7,0x393434,0x968775,0xe69832,1.04,1,1.13],
 tabi:[0xeeb055,0xbf7736,0xffda90,0x98542e,0xf2c46d,0xacb63d,.91,.98,.94],
 hotaru:[0x859952,0x526138,0xc4cc8b,0x556537,0xa5b75f,0xdced58,.76,.8,1.28],
 neri:[0xd5907c,0xa96055,0xf3c4a0,0x9e5349,0xe6aa90,0xabb54e,.94,.94,1.1],
 oto:[0xad99b9,0x74617f,0xd9c6d6,0x664e6d,0xb9a5bd,0xf6b052,.85,.91,.88],
 kuri:[0xd39d70,0xb27654,0xefbd88,0x965d39,0xeac392,0x7aab69,1.05,1.01,1.09],
 mame:[0x9ccac6,0x69999d,0xe0eee1,0x558686,0xbde2d9,0xffb445,.68,.73,.69]
};
const companionFaces={
 content:{label:'Content',depth:5,lids:[1.2,1.2],fx:['blush']},
 delighted:{label:'Delighted',depth:6,mouth:'open',pose:'chuckle',lids:['closed','closed']},
 curious:{label:'Curious',round:true,lids:[.38,.38],pose:'tilt',gaze:[1,-.6]},
 nodding:{label:'Nodding',depth:3,lids:['closed','closed'],pose:'nod'},
 thoughtful:{label:'Thoughtful',depth:0,mw:.65,gaze:[-1.3,-1],lids:[1.3,.82]}
};
const faces=name=>root.ToadExpressions?.catalog?.[name]||companionFaces;
const companionReaction={done:'content',allDone:'delighted',bell:'curious',breakOver:'curious',focusStart:'nodding',sessionEnd:'delighted',peek:'curious',undone:'thoughtful'};
function sculpt(boat,face={},name='hasu'){
 const [skin,shadow,belly,spot,lids,iris]=cast[name];
 const parts={};
 let group='body';
 function grid(n,m,col,fn,normal){
  const vertices=[],indices=[],normals=[];
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
   vertices.push(...fn(i/n,j/m));
   if(normal)normals.push(...normal(i/n,j/m));
   if(i&&j){const a=j*(n+1)+i;indices.push(a-n-2,a-n-1,a,a-n-2,a,a-1)}
  }
  (parts[group]??=[]).push({normals:normal?new Float32Array(normals):null,vertices:new Float32Array(vertices),indices:new Uint16Array(indices),col,screen:new Float32Array(vertices.length)});
 }
 function oval(x,y,z,w,h,d,c,tilt=0,steps=14){
  grid(steps,Math.max(6,steps>>1),c,(u,v)=>{
   const a=u*TAU,b=(v-.5)*PI,X=w*cos(a)*cos(b),Y=h*sin(b);
   return [x+X*cos(tilt)-Y*sin(tilt),y+Y*cos(tilt)+X*sin(tilt),z+d*sin(a)*cos(b)]
  },(u,v)=>{
   const a=u*TAU,b=(v-.5)*PI,X=cos(a)*cos(b)/w,Y=sin(b)/h,Z=sin(a)*cos(b)/d,L=Math.hypot(X,Y,Z);
   return [(X*cos(tilt)-Y*sin(tilt))/L,(Y*cos(tilt)+X*sin(tilt))/L,Z/L]
  });
 }
 // A swept circular section along a chain of control points.
 function tube(p,r,col){
  grid(8,p.length-1,col,(u,v)=>{
   const j=Math.round(v*(p.length-1)),a=p[Math.max(0,j-1)],b=p[Math.min(p.length-1,j+1)],t=p[j];
   const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],h=Math.hypot(x,y)||.001,l=Math.hypot(h,z);
   const R=Array.isArray(r)?r[j]:r,s=R*sin(u*TAU),c=R*cos(u*TAU);
   return [t[0]-c*y/h-s*z*x/(l*h),t[1]+c*x/h-s*z*y/(l*h),t[2]+s*h/l]
  });
 }
 const path=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n));
 group='perch';
 if(!boat){
  if(name==='hotaru'){
   tube([[-59,-6,0],[60,-6,0]],10,0x704126);
   for(const k of [-1,1]){
    oval(60*k,-6,0,1.3,9.8,10,0xd49a5b);
    for(const r of [3,6.4])tube(path(22,t=>[61*k,-6+r*cos(t*TAU),r*sin(t*TAU)]),.6,0x845237);
   }
   for(let i=0;i<7;i++)oval(i*12-41,2,2,9,3,6,0x759141);
  }else if(['ame','sumi','tabi','neri','oto'].includes(name)){
   const stone={ame:0x536968,sumi:0x333843,tabi:0x727e65,neri:0x986752,oto:0xbd9961}[name];
   for(const y of [-7,-4])oval(0,y,0,61,6,42,stone,0,30);
   if(name==='ame')for(let i=0;i<6;i++)oval(18*i-48,0,17,11,3.4,7,0x709159);
   if(name==='sumi')oval(36,-.6,25,14,1.7,7,0x1c1722);
   if(name==='oto')for(let i=-8;i<9;i++)tube([[i*6,-3,-24],[i*6,-3,26]],2.8,0xe2c487);
  }else{
  grid(44,5,0x66af70,(u,v)=>{const a=.15+u*(TAU-.32);return [60*v*cos(a),-3+v*v*(2+1.5*cos(5*a)-9*sin(a)),50*v*sin(a)]});
  for(let i=1;i<12;i++){const a=TAU*i/12;tube(path(6,t=>[60*t*cos(a),-2.7+t*t*(2+1.5*cos(5*a)-9*sin(a)),50*t*sin(a)]),.48,0xc1de81)}
  oval(37,-3,30,2.9,2.8,3,0xa9eee3);
  oval(-26,-4,41,1.9,1.8,2,0x96e7ef);
  }
 }else{
  // Upturned skiff, cedar planks, lacquered rail and brass fasteners.
  const hull=(a,t)=>[79*cos(a)*(.7+.3*t),-22+t*26+11*cos(a)**6,40*sin(a)*(.68+.32*t)];
  [0x733a2c,0xb85a27,0xe98835,0xffca62].forEach((c,i)=>grid(38,1,c,(u,v)=>hull(u*TAU,(i+v)/4)));
  tube(path(48,t=>hull(t*TAU,1)),2.7,0x773e26);
  tube(path(48,t=>hull(t*TAU,.91)),1.3,0xffdd74);
  oval(0,-6,0,68,4,37,0x703420);
  for(let i=0;i<11;i++)oval(...hull(.25+i*.26,.64),1.25,1.25,1.25,0xffe09a,8);
  tube([[49,7,-7],[49,101,-7]],2.1,0xa05b30);
  oval(49,103,-7,3,3,3,0xf5bc47);
  // Brass-framed lotus badge on the prow.
  oval(0,-7,36,8.4,8.4,2.4,0x693327);
  oval(0,-7,37,7.3,7.3,2.4,0xffca60);
  oval(0,-7,38,6.1,6.1,2.1,0x28605b);
  for(const side of [-1,0,1])oval(2.25*side,-7,40,1.35,side?3:4,1,0xffe087,-side*.78);

  for(let i=0;i<3;i++)grid(14,7,[0xfff1c9,0xf46732,0xfff1c9][i],(u,v)=>{
   const t=(i+v)/3;return [51+u*30*(1-t),18+76*t+5*u, -7+10*sin(PI*u)*(1-t)+5*sin(t*PI)]
  });
  group='flag';
  grid(8,4,0xf36533,(u,v)=>[49-26*u,101-11*v+5*u+3*u*v,-7+4*sin(5*u)]);
 }
 group='body';
 for(const k of [-1,1]){
  oval(k*34,12,-7,19,15,21,shadow,k*.39);
  oval(k*44,3,2,10,4,12,skin);
  for(let i=0;i<3;i++)oval(k*(44+i*4),2,11-i*2,3.1,2.5,5,belly,-k*.25,10);
 }
 oval(0,25,-2,38,29,28,skin,0,26);
 oval(0,39,2,42,25,26,skin,0,28);
 oval(0,19,8,32,19,20,belly,0,22);
 if(name==='hasu')oval(0,56.8,18,7.8,7.5,3.3,orange);
 for(const k of [-1,1]){
  oval(k*37,48,0,9.6,10,12,lids,k*.2);
  for(let i=0;i<5;i++)oval(k*(38+3*sin(i*2)),46+5*cos(i*2),11,1.35,1.3,1.7,spot,0,8);
  oval(k*32,20,12,10.4,20,10,skin,k*.34);
  oval(k*38,11,18,7,11,9,skin,-k*.13);
  if(k===1&&name==='hasu')oval(32,27,19,8,7,4,orange,.4);
  for(const [x,y,z,r] of [[41,14,26,1.4],[36,10,27,1],[31,39,20,1.3],[33,42,19,1.1],[36,40,17,1.2],[26,42,23,1],[39,9,27,1]])oval(k*x,y,z,r,r,r,spot,0,8);
  oval(k*37,4,22,8,4.3,7,skin);
  for(let i=0;i<4;i++)oval(k*(30+i*4.6),2.1+abs(i-1)*.3,27-abs(i-1),2.4,2.2,5,belly,k*(i-1)*.25,10);
  oval(k*5.2,45,27.5,1.25,.82,1.1,0x684232);
  // Eye socket, ivory sclera, amber iris, two glints and a mobile lid.
  const x=k*21;
  oval(x,56,11,15.5,15.4,14.5,skin,0,20);
  oval(x,56,19,12.8,12.6,10,ink,0,22);
  oval(x,56,20,12.15,11.95,10,0xfffef2,0,22);
  if(name==='kuri'&&k<0){
   oval(x,56,28,9,9,4,0xe3eddb);
   oval(x-3,57,32,2,2,.8,0xffffff);
  }else{
  group='gaze';
  oval(x-k,56,28.2,7.6,8.6,2.9,0xaa5522,0,18);
  oval(x-k,55,29.1,6.8,7.4,2.5,iris);
  oval(x-k,56.1,30.3,5.1,6,2.1,ink);
  oval(x-k-2,56,32.3,2.05,2.1,.8,0xffffff);
  oval(x-k+2,53.5,32.3,.85,.85,.5,0xfffff5,0,8);
  }
  group=k<0?'lidL':'lidR';
  // Rotates down around the horizontal axis through the eyeball.
  const lid=(a,b)=>[x+13.7*sin(a),56+13.7*cos(a)*sin(b),20+13.7*cos(a)*cos(b)];
  grid(32,16,lids,(u,v)=>lid((u-.5)*PI,v*PI));
  tube(path(22,t=>lid((t-.5)*PI,0)),1.12,ink);
  group='body';
  if(face.lids?.[k<0?0:1]==='closed'){
   tube(path(18,t=>{
    const u=t*2-1;
    return [x+9*u,55+2.5*u*u,20+sqrt(13.8**2-81*u*u)];
   }),1.12,ink);
  }
  if(face.fx?.includes('blush'))oval(k*26,42,23,5,2,1,0xff9581);
 }
 if(face.fx?.includes('tear')||face.fx?.includes('glisten'))oval(23,46,28,2.5,face.fx.includes('tear')?4:1.3,1.8,0xa2e4f3);
 if(face.fx?.includes('huff')){oval(41,35,23,3,2,2,0xfffbee);oval(47,38,22,4,3,3,cream)}
 const depth=face.depth??2;
 if(face.round)oval(0,38,28,4,4.8,1,ink);
 else{
  const smile=path(26,t=>{const u=2*t-1,x=u*34*(face.mw||1);return [x,37+depth*u*u+(face.corners?.[0]||0)*u,2.8+26*sqrt(1-(x/42)**2)]});
  tube(smile,1.12,ink);
  if(face.mouth==='open'){oval(0,36,28,14,5,2,ink);oval(0,34,29.3,8,2,1.4,0xf48077)}
 }
 group='throat';oval(0,27,25,16,7.8,5.4,name==='hasu'?0xfff5d8:belly,0,20);
 group='body';
 if(name!=='hasu'){
  accessories();
  return parts;
 }
 for(let i=-6;i<=6;i++){
  const u=i/6;oval(4.25*i,14+9*u*u,30-7*u*u,i?2.35:3.75,i?2.35:3.75,i?2.4:3.8,i?(i%2?0xba6831:0x895029):jade);
 }
 for(let i=-1;i<=1;i++)tube([[0,11,30],[i*2,4,31]],1,orange);

 group='parasol';
 const stem=path(24,t=>[-40+29*t**3-4*sin(PI*t),4+92*t,24-30*t]);
 tube(stem,2.15,0x438354);
 for(let i=3;i<19;i+=2){let [x,y,z]=stem[i];tube([[x,y,z],[x-3.8,y+2,z]],[1.3,.15],0x52804c)}
 const leaf=(a,t)=>[-11+51*t*cos(a),104-17*t*t+6*t*cos(a)+1.25*cos(10*a)*t**3,36*t*sin(a)-1];
 grid(60,9,0x78b44c,(u,v)=>leaf(TAU*u,v));
 tube(path(60,t=>leaf(TAU*t,1)),1.2,0x396c42);
 for(let i=0;i<10;i++)tube(path(10,t=>leaf(i*TAU/10,t)),.69,0xb7db73);
 oval(-11,104,0,5,1.5,4,0xc5df74);
 oval(10,101.5,18,3.4,3.5,3.5,0x79cfc9);
 group='glint';oval(9,103,21,1.4,1.45,1,0xffffff);
 group='grip';oval(-40,5,25,7,5,5,ivory);
 for(let i=0;i<3;i++)oval(-44+i*4,5,28,2.3,4,3,cream,-.16,10);
 return parts;
 function accessories(){
  const gold=0xffc454, wood=0x995328, straw=0xe3b357, teal=0x176663;
  function band(y,r,c,h=3,z=0){
   tube(path(40,t=>[38*r*sin(TAU*t),y+5*(1-cos(TAU*t)),z+31*r*cos(TAU*t)]),h,c)
  }
  function hand(x,y,z){
   oval(x,y,z,6,5.4,5,skin);
   for(let i=-1;i<=1;i++)oval(x+i*3,y,z+3,2,4,2.4,belly,-.16,10);
  }
  function box(x,y,z,w,h,d,c){
   for(let i=0;i<4;i++){
    const a=i*PI/2;
    grid(1,1,c,(u,v)=>[x+w*(cos(a)+(2*u-1)*sin(a)),y+h*(2*v-1),z+d*(sin(a)-(2*u-1)*cos(a))]);
   }
   for(const k of [-1,1])grid(1,1,c,(u,v)=>[x+w*(2*u-1),y+k*h,z+d*(2*v-1)]);
  }
  if(name==='ame'){
   // Ribbed straw cape with a scalloped hem and an overlapping kasa.
   for(const k of [-1,1]){
    for(let i=0;i<8;i++){
     const x=30+i*2.65;
     tube([[k*29,37,0],[k*x,28,11],[k*(x+5),9+2*cos(i*3),14]],[1.5,2.7,2.2],i%2?0xc6974b:straw)
    }
    oval(k*41,32,10,11,4,9,0x658c91,-k*.43);
   }
   band(22,.92,wood,1);
   oval(0,22,30,2,3,2,wood);
   const hat=(a,t)=>[59*t*cos(a),101-30*t+3*t*t-4*t*sin(a),44*t*sin(a)];
   grid(56,6,straw,(u,v)=>hat(TAU*u,v));
   for(const v of [.43,.74,1])tube(path(48,t=>hat(TAU*t,v)),v===1?1.6:.58,0x956333);
   for(let i=0;i<24;i++)tube(path(6,t=>hat(i*TAU/24,t)),.61,0xbd8840);
   oval(0,102,0,3.6,3,3.6,wood);
   group='float';
   for(const a of [.27,2.63,2.97]){const [x,y,z]=hat(a,1);oval(x,y-3,z,1.7,3.2,1.7,0xb7eff2)}
  }else if(name==='sumi'){
   for(const k of [-1,1]){
    oval(k*21,70,23,13,2.5,4,0x4e4039,k*.085);
    for(let i=0;i<2;i++)oval(k*(36+i*5),33-i*8,20-i*3,3,9,3,0x27242a,k*.38);
   }
   band(17,1.03,cream,3.1);
   for(let i=-6;i<=6;i++)tube([[6*i-1,14,34-0.027*(6*i)**2],[6*i+2,20,34-0.027*(6*i)**2]],.7,0xb49669);
   box(1,10,35,5.4,6.7,1.1,ivory);box(1,10,36,3.8,4.4,.6,0xcd422d);
   tube([[-1,12,37],[3,12,37],[0,9,37],[2,8,37]],.65,cream);
   for(let i=0;i<2;i++)tube([[14,18,35],[17,14,36],[14,11,36],[18,7,36]].map(([x,y,z])=>[x+i*5,y,z]),1.8,cream);
   group='swing';
   tube([[-29,3,34],[-55,53,24]],2.35,straw);
   tube([[-52,47,25],[-56,54,24]],2.75,ink);
   tube([[-56,54,24],[-60,62,23],[-64,70,23]],[2.8,4,.15],0x443c3c);
   tube([[-57,60,25],[-61,67,24],[-64,70,23]],[2.3,1.7,.1],cream);
   hand(-35,15,34);
  }else if(name==='tabi'){
   for(let i=0;i<6;i++)box(0,35+10*i,-25,27,4.7,10,i%2?0xaf703c:wood);
   for(const k of [-1,1]){
    box(k*29,58,-25,2,36,12,0x743c28);
    for(const [x,y,z] of [[34,27,22],[23,15,25],[40,40,11]]){
     oval(k*x,y,z,4.4,4.4,2,spot);oval(k*x,y,z+1,2.7,2.7,2,straw)
    }
   }
   tube([[-35,92,-25],[35,92,-25]],7,0xf3cb7c);
   for(const k of [-1,1]){
    oval(k*35,92,-25,1,7,7,straw);
    tube([[k*17,92,-25],[k*20,92,-25]],7.6,wood)
   }
   tube([[29,82,-18],[44,75,-9],[44,67,-5]],1.2,wood);
   oval(44,62,-5,7,8,7,gold);oval(44,71,-6,4,4,4,0xd1682f);
   band(22,.98,teal,4.1);
   for(let i=-4;i<=4;i++)oval(i*6,22,34-.027*(i*6)**2,.95,.95,1,cream);
   tube([[28,25,25],[36,12,28],[39,9,29]],[4,3,2],teal);
   group='rock';
   oval(0,69,6,14,3.4,6,0xddaa68);
   oval(-4,76,7,8,8,7,0xf2bb79);
   tube(path(34,t=>[-4+6*t*cos(11*t),76+6*t*sin(11*t),14-2*t*t]),.95,wood);
   oval(9,73,9,4.6,5,4,0xeab969);
   for(const k of [-1,1]){
    tube([[9+k*2,75,10],[9+k*3,82,9]],.76,wood);
    oval(9+k*3,82,9,1.4,1.4,1.5,ink)
   }
  }else if(name==='hotaru'){
   // Open cage of aqua glass ribs keeps the fireflies visible through the jar.
   tube([[32,18,13],[46,26,17],[54,42,15]],[9,7,5],skin);
   hand(53,42,16);
   const ring=(y,r,c)=>tube(path(26,t=>[60+r*cos(t*TAU),y,12+r*sin(t*TAU)]),1.6,c);
   ring(42,10,0x9fdac0);ring(69,9,straw);
   for(const k of [-1,1])tube([[60+9*k,42,12],[60+12*k,47,12],[60+12*k,61,12],[60+9*k,69,12]],1.5,0xb1e3ce);
   oval(60,70,12,11,3.5,11,0xd7a054);
   tube([[50,68,13],[69,68,14],[75,63,15]],1.8,0xc44532);
   group='float';
   for(const [x,y,z] of [[56,60,13],[64,55,15],[57,48,15],[44,75,8],[-48,63,13]]){
    oval(x,y,z,2.85,2.85,2.85,0xffcd26);oval(x,y,z+2,1.9,1.9,1.8,0xffffbe)
   }
  }else if(name==='neri'){
   box(0,14,24,23,11,5,0x334b5b);
   band(23,.95,0x335460,2);
   hand(-25,15,32);
   group='rock';
   const bowl=(a,t)=>[(13+11*sin(t*1.42))*cos(a),5+t*14,34+(9+7*sin(t*1.42))*sin(a)];
   grid(36,7,0xc38760,(u,v)=>bowl(TAU*u,v));
   oval(0,18,34,23,1,15,0x83513d);
   tube(path(36,t=>bowl(t*TAU,1)),1.6,0xffddb2);
   tube([[2,5,43],[8,10,49],[5,15,50],[11,19,49]],1.35,gold);
   tube([[6,14,50],[1,16,51],[-1,19,51]],.9,gold);
   group='rock';
   tube([[29,5,30],[45,44,24]],1.6,straw);
   oval(46,46,24,3.4,7,2,0xe2b16a,-.42);
   hand(36,19,30);
  }else if(name==='oto'){
   band(26,1,0xe4cb9f,5);
   tube([[-34,30,21],[0,23,33],[35,30,21]],1.1,cream);
   group='rock';
   const flute=x=>[x,20+x*.16,36];
   tube([flute(-62),flute(62)],3.65,straw);
   for(let x=-48;x<=48;x+=16)tube([flute(x),flute(x+1.3)],3.98,wood);
   for(const x of [-16,-6,4,14])oval(x,21+x*.16,39,1.5,1.5,1.5,ink);
   for(const x of [-29,29])hand(...flute(x));
   tube([flute(49),flute(52)],4.1,0xc34532);
   tube([flute(51),[52,20,37],[59,18,38]],1,0xd55036);
  }else if(name==='kuri'){
   oval(0,60,9,15,8,11,0x985432);
   oval(0,66,7,9,4,7,0x663b2f);
   group='rock';
   tube([[0,67,8],[-2,77,8],[2,86,7]],[1.9,1.55,.6],0x588142);
   oval(-8,78,7,9,3.7,4,0x78ae4d,-.41);
   oval(7,84,8,9,4,4,0xa0c850,.52)
  }else if(name==='mame'){
   oval(0,52,20,8,13,6,cream);
   oval(32,38,18,6,4,4,gold,.35);
   group='rock';
   tube([[-25,7,42],[0,3,42],[24,9,42]],[.7,6,.5],0x729643);
   tube([[0,4,42],[0,23,42]],1.1,wood);
   grid(5,4,0xe0ec84,(u,v)=>[16*u*(1-v),10+13*v,42+3*sin(PI*u)]);
  }
 }

}

function renderer(canvas){
 const ctx=canvas.getContext('2d'),n=canvas.width,depth=new Float32Array(n*n),image=ctx.createImageData(n,n),pixels=new Uint32Array(image.data.buffer);
 let model,key,face,lookX=0,lookY=0;
 // Warm sun, plum shadows and an ivory rim. Quantizing the diffuse term
 // keeps small forms legible when the pet is only 96 pixels tall.
 const cache=new Map();
 function palette(color){
  if(cache.has(color))return cache.get(color);
  const colors=new Uint32Array(256);
  for(let i=0;i<256;i++){
   const x=i/255,h=x<.26?.56:x<.45?.74:x<.66?.89:x<.91?.98:1.06;
   const v=h*.84+x*.26,shine=x>.94?(x-.94)*660:0;
   const r=min(255,(color>>16)*v+shine+9*(1-x));
   const g=min(255,((color>>8)&255)*v+shine*.98);
   const b=min(255,(color&255)*v+shine*.8+16*(1-x));
   colors[i]=0xff000000|(b<<16)|(g<<8)|r;
  }
  cache.set(color,colors);return colors;
 }
 const L=new Float32Array(6000);
 function tri(p,i,j,k,colors,smooth){
  const x=p[i],y=p[i+1],z=p[i+2],a=p[j]-x,b=p[j+1]-y,c=p[j+2]-z,d=p[k]-x,e=p[k+1]-y,f=p[k+2]-z;
  const det=a*e-b*d;
  if(abs(det)<.002||(smooth&&det<0))return;
  let light;
  if(!smooth){
   const nx=(b*f-c*e)/det,ny=(c*d-a*f)/det;
   light=(-.44*nx-.72*ny+.54)/sqrt(nx*nx+ny*ny+1);
  }
  const v0=smooth?L[i]:max(0,min(255,110+136*light)),v1=smooth?L[j]-v0:0,v2=smooth?L[k]-v0:0;
  const x0=max(0,Math.ceil(min(x,x+a,x+d))),x1=min(n-1,max(x,x+a,x+d)),y0=max(0,Math.ceil(min(y,y+b,y+e))),y1=min(n-1,max(y,y+b,y+e));
  const du=e/det,dv=-b/det;
  for(let Y=y0;Y<=y1;Y++){
   let u=((x0-x)*e-(Y-y)*d)/det,w=((Y-y)*a-(x0-x)*b)/det;
   for(let X=x0,idx=n*Y+x0;X<=x1;X++,idx++,u+=du,w+=dv){
    if(u<-.0001||w<-.0001||u+w>1.0001)continue;
    const Z=z+c*u+f*w;
    if(Z>depth[idx]){depth[idx]=Z;pixels[idx]=colors[(v0+u*v1+w*v2)|0]}
   }
  }
 }
 return function render(t,o={}){
  const {boat=false,expression='neutral',paused=false,hover=false,talk=false,yaw=-.14,hop=0,progress=0,portrait=false}=o;
  const name=o.name||'hasu',id=name+expression+boat;
  const [,,,,,,sx,syBody,rest]=cast[name];
  if(id!==key){face=faces(name)[expression]||{};model=sculpt(boat,face,name);key=id}
  depth.fill(-1e5);pixels.fill(0);
  const wave=boat&&!paused?sin(t*2.6):0,breathe=sin(t*1.52),s=portrait?n/84:n/(boat?178:144);
  const follow=hover&&!paused&&o.motion!==false;
  lookX+=((follow?o.lookX||0:0)-lookX)*.35;
  lookY+=((follow?o.lookY||0:0)-lookY)*.35;
  const turn=yaw+.065*sin(t*.81)+(follow?.12:0)+lookX*.19,cy=cos(turn),sy=sin(turn);
  const glanceX=face.gaze?.[0]??(follow?lookX*2.4:1.45*sin(.83*t));
  const glanceY=face.gaze?.[1]??(follow?lookY*1.6:.45*cos(t));
  const tilt=(face.pose==='tilt'?.1:0)+wave*.035,ct=cos(tilt),st=sin(tilt);
  const lift=hop>0&&hop<1?max(0,sin((hop-.12)*PI*1.55))*10:0;
  const squeeze=hop>0&&hop<1?-.1*Math.exp(-((hop-.1)**2)*300)-.08*Math.exp(-((hop-.775)**2)*250):0;
  const blink=max(0,1-abs((t%5.22)-4.8)*6);
  for(const [group,objects] of Object.entries(model)){
   const lid=group==='lidL'||group==='lidR',moving=group!=='perch'&&group!=='flag';
   const lidVal=face.lids?.[group==='lidL'?0:1]??rest;
   const angle=lid?(lidVal==='closed'?-1.54:max(-1.54,.16+(1-lidVal)*1.16+(hover?.36:0)-1.64*blink)):
     group==='parasol'||group==='glint'?.032*sin(t*1.15):0;
   const ca=cos(angle),sa=sin(angle);
   for(const mesh of objects){
    const {vertices:p,screen:q,indices,col,normals}=mesh;
    const colors=palette(col);
    for(let i=0;i<p.length;i+=3){
     let x=p[i],y=p[i+1],z=p[i+2];
     if(normals){
      const X=normals[i]*cy+normals[i+2]*sy,Y=normals[i+1],Z=normals[i+2]*cy-normals[i]*sy;
      const lambert=-.42*X+.76*Y+.48*Z;
      const rim=Z<.24&&Y>-.38&&X<.28?50:0;
      // Contact shadows under the chin, the parasol and along the waterline.
      let occlusion=0;
      if(group==='body'){
       if(y<8)occlusion=25*(1-y/8);
       else if(y<32&&abs(x)<26&&z<28)occlusion=max(0,21-abs(y-23)*2);
       else if(y>48&&z<22)occlusion=max(0,15-abs(x+9)*.36);
      }
      L[i]=max(0,min(255,109+140*lambert+rim-occlusion));
     }
     if(lid){const Y=y-56,Z=z-20;y=56+Y*ca+Z*sa;z=20+Z*ca-Y*sa}
     if(group==='gaze'){x+=glanceX;y-=glanceY}
     if(group==='throat'){const puff=(talk?.22*sin(t*18):.06*sin(t*3))+lift*.025;y=27+(y-27)*(1+puff)*(face.puff?.[1]||1);z+=puff*6}
     if(group==='parasol'||group==='glint'){const X=x+40,Y=y-5;x=-40+X*ca-Y*sa;y=5+Y*ca+X*sa;if(group==='glint')z+=sin(t*3)*.9}
     if(group==='swing'){const a=.055*sin(t*2.8),X=x+34,Y=y-12;x+=-a*Y;y+=a*X}
     if(group==='float'){y+=1.8*sin(t*3+x);x+=sin(t*2+y)}
     if(group==='rock'){y+=sin(t*2)*x*.065}
     if(moving){x*=sx;y*=syBody;y=y*(1+squeeze+.012*breathe)+lift;x*=1-squeeze*.5;if(face.pose==='slump')y*=.94;if(face.pose==='nod')y*=1+.02*sin(t*4);if(face.pose==='chuckle')y+=abs(2*sin(t*9))}
     if(group==='flag')z+=sin(t*5+x*.2)*2;
     const X=x*cy+z*sy,Z=z*cy-x*sy,Y=y-(portrait?46:boat?39:47);
     q[i]=n*.5+s*(X*ct-Y*st+(boat?-3:0));q[i+1]=n*.5-s*((Y*ct+X*st)*.99-Z*.14+wave*1.55);q[i+2]=s*(Z*.99+Y*.14)
    }
    for(let i=0;i<indices.length;i+=3)tri(q,indices[i]*3,indices[i+1]*3,indices[i+2]*3,colors,!!normals)
   }
  }
  const edge=max(1,Math.round(s*1.62)),row=edge*n;
  for(let i=row+edge;i<pixels.length-row-edge;i++){
   const z=depth[i],near=max(depth[i-edge],depth[i+edge],depth[i-row],depth[i+row]);
   if(z< -1e4?near> -1e4:near-z>10*s)pixels[i]=0xff19141c;
   else if(z>-1e4&&near-z>8*s)pixels[i]=0xff382539;
  }
  ctx.putImageData(image,0,0);
  if(boat&&!portrait){
   ctx.lineCap='round';
   for(let i=0;i<4;i++){
    const a=paused?0:(t*.63+i*.25)%1;
    ctx.strokeStyle='rgba(190,247,236,'+(paused?.32:.78*(1-a))+')';ctx.lineWidth=n*.011;
    ctx.beginPath();ctx.ellipse(.49*n,(.858+.02*i)*n,(.30+.14*a)*n,(.028+.024*a)*n,0,0,PI);ctx.stroke()
   }
   ctx.lineWidth=n*.018;ctx.strokeStyle='#18484d';ctx.beginPath();ctx.moveTo(n*.22,n*.935);ctx.lineTo(n*.78,n*.935);ctx.stroke();
   ctx.strokeStyle='#ffcf77';ctx.beginPath();ctx.moveTo(n*.22,n*.935);ctx.lineTo(n*(.22+.56*min(1,max(0,progress))),n*.935);ctx.stroke()
  }
 };
}
function mount(host,state,options={}){
 const c=document.createElement('canvas');c.width=c.height=options.size||240;c.setAttribute('aria-hidden','true');
 c.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
 const draw=renderer(c),reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let timer,visible=true,wasHop=false,started=-2,last='',lastT=performance.now(),time=0;
 const io=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting});
 function dispose(){clearTimeout(timer);io.disconnect();c.remove()}
 function update(){
  if(!c.isConnected){dispose();return}
  const now=performance.now(),o=state(),moving=!reduced.matches&&o.motion!==false&&!o.paused;
  if(!document.hidden&&visible){
   if(moving)time+=min(.2,(now-lastT)/1000);
   if(o.hopping&&!wasHop)started=time;
   wasHop=o.hopping;
   const sig=[o.name,o.expression,o.boat,o.hover,o.paused,Math.floor((o.progress||0)*100),o.yaw,moving].join('/');
   if(moving||last!==sig){draw(time,{...o,motion:moving,hop:moving?(time-started)/.86:0});last=sig}
  }
  lastT=now;
  timer=setTimeout(update,!visible||document.hidden?350:!moving?160:o.hopping||o.hover||o.talk?40:o.boat?83:130)
 }
 host.append(c);io.observe(c);update();return dispose
}
root.Hasu3D={mount,renderer,sculpt,cast,faces,companionReaction};
})(typeof window==='undefined'?module.exports:window);
