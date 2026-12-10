#!/usr/bin/env node
/* Draw every app and desktop icon from icons/toad-icon.svg.

       npm run icons          (needs Playwright with its Chromium: npm i -g playwright)

   One drawing, three framings:
     full    the whole square, edge to edge: the PWA icons (any + maskable)
             and the iOS home-screen icon (iOS rounds the corners itself)
     small   the same art cropped in on the toad's face, for 32 px and under,
             where the lily pad and ripples would only be mush
     tile    a rounded tile with see-through corners, for places that show
             the icon as-is: the Windows .ico, the Mac .icns (inset on Apple's
             grid, with a soft shadow) and the Linux app-menu .png
   .ico and .icns are written here directly; both just hold PNGs. */
const fs=require('fs'), path=require('path');
const {chromium}=require('playwright');

const ROOT=path.join(__dirname,'..');
const SVG=fs.readFileSync(path.join(ROOT,'icons','toad-icon.svg'),'utf8');
const SMALL_VIEW='84 96 344 344';     // the face, and the day it's eyeing

function art(view){
  return SVG.replace(/viewBox="[^"]*" width="512" height="512"/,
    `viewBox="${view||'0 0 512 512'}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"`);
}
/* frame: 'full' | 'small' | 'tile' | 'tile-small' | 'mac' | 'tray' */
function page(frame,px){
  const small=frame==='small'||frame==='tile-small'||frame==='tray';
  const a=art(small?SMALL_VIEW:null);
  let box=`position:absolute;inset:0;overflow:hidden`;
  if(frame==='tile') box=`position:absolute;inset:${px*.03}px;border-radius:${px*.21}px;overflow:hidden`;
  if(frame==='tile-small') box=`position:absolute;inset:0;border-radius:${px*.2}px;overflow:hidden`;
  if(frame==='tray') box=`position:absolute;inset:0;border-radius:50%;overflow:hidden`;
  if(frame==='mac') box=`position:absolute;left:${px*.0977}px;top:${px*.0879}px;width:${px*.8047}px;height:${px*.8047}px;border-radius:${px*.18}px;overflow:hidden;box-shadow:0 ${px*.01}px ${px*.025}px rgba(0,0,0,.3)`;
  return `<!doctype html><html><body style="margin:0;background:transparent"><div style="position:relative;width:${px}px;height:${px}px"><div style="${box}">${a}</div></div></body></html>`;
}

async function main(){
  const browser=await chromium.launch();
  const ctx=await browser.newContext({deviceScaleFactor:1});
  const pg=await ctx.newPage();
  async function png(frame,px){
    /* draw at 4x (at least 1024) and let Chromium scale it down: cleaner edges at small sizes */
    const k=Math.max(1,Math.ceil(1024/px));
    await pg.setViewportSize({width:px*k,height:px*k});
    await pg.setContent(page(frame,px*k));
    const big=await pg.screenshot({omitBackground:true,clip:{x:0,y:0,width:px*k,height:px*k}});
    if(k===1) return big;
    await pg.setViewportSize({width:px,height:px});
    await pg.setContent(`<html><body style="margin:0;background:transparent"><img src="data:image/png;base64,${big.toString('base64')}" width="${px}" height="${px}" style="display:block"></body></html>`);
    return pg.screenshot({omitBackground:true,clip:{x:0,y:0,width:px,height:px}});
  }
  const out=(rel,buf)=>{ const f=path.join(ROOT,rel); fs.mkdirSync(path.dirname(f),{recursive:true}); fs.writeFileSync(f,buf); console.log('wrote',rel,buf.length,'bytes'); };

  /* the app (PWA, browser tab, iOS) */
  out('icons/icon-512.png',await png('full',512));
  out('icons/icon-192.png',await png('full',192));
  out('icons/apple-touch-icon.png',await png('full',180));
  out('icons/favicon-32.png',await png('small',32));

  /* Windows: the app's .ico, which the toad's Start-menu shortcut uses too */
  const icoSizes=[16,20,24,32,40,48,64,96,128,256];
  const icoPngs=[];
  for(const s of icoSizes) icoPngs.push([s,await png(s<=40?'tile-small':'tile',s)]);
  const ico=icoFile(icoPngs);
  out('catching-days.ico',ico);

  /* Mac: Apple's grid (an 824 px tile on a 1024 canvas) */
  const icns=[];
  for(const [type,s] of [['icp4',16],['icp5',32],['icp6',64],['ic07',128],['ic08',256],['ic09',512],['ic11',32],['ic12',64],['ic13',256]])
    icns.push([type,await png(s<=32?'tile-small':'mac',s)]);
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
