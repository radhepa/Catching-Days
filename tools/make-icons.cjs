#!/usr/bin/env node
/* Draw every app and desktop icon from Hasu, Keeper of the Lotus, exactly as
   toad-art.js draws her (on her lily pad, holding her lotus-leaf parasol), on
   the app's own cream paper.

       npm run icons          (needs Playwright with its Chromium: npm i -g playwright)

   Framings:
     full      Hasu on a cream square, edge to edge: the PWA icon and the iOS
               home-screen icon (iOS rounds the corners itself)
     maskable  the same, with Hasu inside the centre circle Android may crop to
     face      just her face (the crop the desktop toad's tray uses), for 32 px
               and under, where the whole of her would be too small to read
     tile      a rounded cream tile with see-through corners, for places that
               show the icon as-is: the Windows .ico, the Mac .icns (inset on
               Apple's grid, with a soft shadow) and the Linux app-menu .png
     tray      her face in the teal circle the desktop toad's tray uses
   The Journal app (journal/) gets the same full, maskable and face framings
   on ink blue instead of cream, so the two sit apart on a home screen.
   .ico and .icns are written here directly; both just hold PNGs. */
const fs=require('fs'), path=require('path');
const {chromium}=require('playwright');

const ROOT=path.join(__dirname,'..');
const TOAD_ART=fs.readFileSync(path.join(ROOT,'toad-art.js'),'utf8');
const PAPER='#f4f0e7';              // the app's background (manifest background_color)
const TEAL='#1a5c60';               // the tray's circle, as in desktop-pet/pet.js
const INK='#1d2f45';                // the Journal app's icons
const FACE='-38 -88 76 76';         // Hasu's face, as in desktop-pet/pet.js

/* runs in the page (added beside toad-art.js): Hasu's svg at a share of the box, or just her face */
function hasu(px,share,face){
  let s=window.ToadArt.svg('hasu',{size:Math.round(px*share),perch:'pad',water:false});
  if(face) s=s.replace(/viewBox="[^"]*"/,`viewBox="${face}"`);
  return s;
}
function frame(kind,px){
  if(kind.startsWith('journal-')) return Object.assign(frame(kind.slice(8),px),{bg:INK});
  const face=kind==='face'||kind==='tile-face'||kind==='tray';
  const share={full:.86,maskable:.62,tile:.84,mac:.84}[kind]||1;
  let box=`position:absolute;inset:0`, bg=PAPER, inner=px;
  if(kind==='tile') { box=`position:absolute;inset:${px*.03}px;border-radius:${px*.21}px`; inner=px*.94; }
  if(kind==='tile-face') box=`position:absolute;inset:0;border-radius:${px*.2}px`;
  if(kind==='tray') { box=`position:absolute;inset:0;border-radius:50%`; bg=TEAL; }
  if(kind==='mac') { inner=px*.8047; box=`position:absolute;left:${px*.0977}px;top:${px*.0879}px;width:${inner}px;height:${inner}px;border-radius:${px*.18}px;box-shadow:0 ${px*.01}px ${px*.025}px rgba(0,0,0,.3)`; }
  return {box,bg,inner,share,face};
}

async function main(){
  const browser=await chromium.launch();
  const ctx=await browser.newContext({deviceScaleFactor:1});
  const pg=await ctx.newPage();
  async function png(kind,px){
    /* draw at 4x (at least 1024) and let Chromium scale it down: cleaner edges at small sizes */
    const k=Math.max(1,Math.ceil(1024/px));
    await pg.setViewportSize({width:px*k,height:px*k});
    const f=frame(kind,px*k);
    const box=f.box+`;background:${f.bg};overflow:hidden;display:flex;align-items:center;justify-content:center`;
    await pg.setContent(`<!doctype html><html><body style="margin:0;background:transparent"><div style="position:relative;width:${px*k}px;height:${px*k}px"><div id="b" style="${box}"></div></div></body></html>`);
    await pg.addScriptTag({content:TOAD_ART+'\n'+hasu});
    await pg.evaluate(([inner,share,face])=>{ document.getElementById('b').innerHTML=window.hasu(inner,share,face); },[f.inner,f.share,f.face?FACE:null]);
    const big=await pg.screenshot({omitBackground:true,clip:{x:0,y:0,width:px*k,height:px*k}});
    if(k===1) return big;
    await pg.setViewportSize({width:px,height:px});
    await pg.setContent(`<html><body style="margin:0;background:transparent"><img src="data:image/png;base64,${big.toString('base64')}" width="${px}" height="${px}" style="display:block"></body></html>`);
    return pg.screenshot({omitBackground:true,clip:{x:0,y:0,width:px,height:px}});
  }
  const out=(rel,buf)=>{ const f=path.join(ROOT,rel); fs.mkdirSync(path.dirname(f),{recursive:true}); fs.writeFileSync(f,buf); console.log('wrote',rel,buf.length,'bytes'); };

  /* the app (PWA, browser tab, iOS) */
  out('icons/icon-512.png',await png('full',512));
  out('icons/icon-maskable-512.png',await png('maskable',512));
  out('icons/icon-192.png',await png('full',192));
  out('icons/apple-touch-icon.png',await png('full',180));
  out('icons/favicon-32.png',await png('face',32));

  /* the Journal app */
  out('icons/journal-512.png',await png('journal-full',512));
  out('icons/journal-maskable-512.png',await png('journal-maskable',512));
  out('icons/journal-192.png',await png('journal-full',192));
  out('icons/journal-apple-touch-icon.png',await png('journal-full',180));
  out('icons/journal-favicon-32.png',await png('journal-face',32));

  /* Windows: the app's .ico, which the toad's Start-menu shortcut uses too */
  const icoSizes=[16,20,24,32,40,48,64,96,128,256];
  const icoPngs=[];
  for(const s of icoSizes) icoPngs.push([s,await png(s<=32?'tile-face':'tile',s)]);
  const ico=icoFile(icoPngs);
  out('catching-days.ico',ico);

  /* Mac: Apple's grid (an 824 px tile on a 1024 canvas) */
  const icns=[];
  for(const [type,s] of [['icp4',16],['icp5',32],['icp6',64],['ic07',128],['ic08',256],['ic09',512],['ic11',32],['ic12',64],['ic13',256]])
    icns.push([type,await png(s<=32?'tile-face':'mac',s)]);
  out('desktop-pet/assets/toad.icns',icnsFile(icns));

  /* Linux app menu, and the tray before the toad has drawn its own face */
  out('desktop-pet/assets/toad.png',await png('tile',256));
  out('desktop-pet/assets/tray.png',await png('tray',32));

  await browser.close();
}

/* .ico: a directory of PNG images (Windows Vista and later read PNG entries) */
function icoFile(list){
  const head=Buffer.alloc(6); head.writeUInt16LE(0,0); head.writeUInt16LE(1,2); head.writeUInt16LE(list.length,4);
  const dir=Buffer.alloc(16*list.length); let off=6+dir.length;
  list.forEach(([s,buf],i)=>{ const o=i*16;
    dir[o]=s>=256?0:s; dir[o+1]=s>=256?0:s; dir[o+2]=0; dir[o+3]=0;
    dir.writeUInt16LE(1,o+4); dir.writeUInt16LE(32,o+6); dir.writeUInt32LE(buf.length,o+8); dir.writeUInt32LE(off,o+12);
    off+=buf.length; });
  return Buffer.concat([head,dir,...list.map(x=>x[1])]);
}
/* .icns: 'icns' + length, then type + length + PNG for each size */
function icnsFile(list){
  const parts=list.map(([type,buf])=>{ const h=Buffer.alloc(8); h.write(type,0,'ascii'); h.writeUInt32BE(buf.length+8,4); return Buffer.concat([h,buf]); });
  const body=Buffer.concat(parts), h=Buffer.alloc(8); h.write('icns',0,'ascii'); h.writeUInt32BE(body.length+8,4);
  return Buffer.concat([h,body]);
}

if(require.main===module) main().catch(e=>{ console.error(e); process.exit(1); });
module.exports={icoFile,icnsFile};
