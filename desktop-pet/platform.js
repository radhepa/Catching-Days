/* platform.js · the desktop toad on Windows, macOS and Linux
   ─────────────────────────────────────────────────────────────────────────
   Starting at login, a menu shortcut, and starting the app's server are the
   only things that differ between systems. main.js does the file writing;
   this file only works out what to write, so node tests can check it.

     Windows  Start menu .lnk, app.setLoginItemSettings, Start Catching Days.bat
     Linux    ~/.local/share/applications/*.desktop, ~/.config/autostart/*.desktop
     macOS    ~/Applications/Catching Days Toad.app (a tiny launcher bundle),
              ~/Library/LaunchAgents/*.plist (setLoginItemSettings would
              register a bare Electron.app without the toad's folder) */
'use strict';
const path=require('path');

const ID='days.catching.desktop-toad';
const NAME='Catching Days Toad';
const COMMENT='A toad from Catching Days, on your desktop';

function loginLabel(platform){
  return platform==='win32'?'Start with Windows':platform==='darwin'?'Open at login':'Start when I log in';
}

/* the flags worth keeping when the toad starts itself again (at login, from the menu) */
const KEEP=/^--(profile|app-dir|page|ozone-platform|gpu$|no-sandbox$)/;
function keepArgs(argv){ return (argv||[]).filter(a=>KEEP.test(a)); }

/* ── Linux: a freedesktop .desktop entry (the menu, and ~/.config/autostart) ──
   Exec quoting follows the Desktop Entry spec: an argument with a space or a
   reserved character goes in double quotes, with " ` $ \ escaped, and a literal
   % is written %%. */
function execArg(a){
  a=String(a).replace(/%/g,'%%');
  if(!/[\s"'\\><~|&;$*?#()`=]/.test(a)) return a;
  return '"'+a.replace(/(["`$\\])/g,'\\$1')+'"';
}
function desktopEntry(o){
  const lines=['[Desktop Entry]','Type=Application','Version=1.0',
    'Name='+NAME,'Comment='+COMMENT,
    'Exec='+[o.exec].concat(o.args||[]).map(execArg).join(' '),
    'Path='+o.cwd,'Terminal=false','Categories=Utility;Education;','StartupNotify=false'];
  if(o.icon) lines.push('Icon='+o.icon);
  if(o.autostart) lines.push('X-GNOME-Autostart-enabled=true','X-GNOME-Autostart-Delay=5');
  return lines.join('\n')+'\n';
}
const linuxPaths=home=>({
  menu:path.posix.join(home,'.local','share','applications',ID+'.desktop'),
  autostart:path.posix.join(home,'.config','autostart',ID+'.desktop')});

/* ── macOS: a LaunchAgent for login, and a small .app that starts the toad ── */
const xml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function launchAgent(o){
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
 <key>Label</key><string>${ID}</string>
 <key>ProgramArguments</key>
 <array>
${[o.exec].concat(o.args||[]).map(a=>`  <string>${xml(a)}</string>`).join('\n')}
 </array>
 <key>WorkingDirectory</key><string>${xml(o.cwd)}</string>
 <key>RunAtLoad</key><true/>
 <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
`;
}
const sh=a=>"'"+String(a).replace(/'/g,"'\\''")+"'";
function macLauncher(o){
  return {
    plist:`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
 <key>CFBundleName</key><string>${NAME}</string>
 <key>CFBundleDisplayName</key><string>${NAME}</string>
 <key>CFBundleIdentifier</key><string>${ID}.launcher</string>
 <key>CFBundleExecutable</key><string>launch</string>
 <key>CFBundlePackageType</key><string>APPL</string>
 <key>CFBundleVersion</key><string>1</string>
 <key>LSUIElement</key><true/>${o.icon?`
 <key>CFBundleIconFile</key><string>${xml(o.icon)}</string>`:''}
</dict>
</plist>
`,
    script:`#!/bin/sh
# Starts the Catching Days desktop toad (made by the toad itself; safe to delete).
cd ${sh(o.cwd)} || exit 1
exec ${[o.exec].concat(o.args||[]).map(sh).join(' ')} >/dev/null 2>&1
`};
}
const macPaths=home=>({
  agent:path.posix.join(home,'Library','LaunchAgents',ID+'.plist'),
  app:path.posix.join(home,'Applications',NAME+'.app')});

/* ── the app's own server, when "Open Catching Days" finds it isn't running ──
   Windows has its launcher. Elsewhere the toad runs server.js itself with its
   own Electron as plain Node (ELECTRON_RUN_AS_NODE), so nothing else needs to
   be installed. */
function serverCommand(o){
  if(o.platform==='win32'&&o.bat) return {cmd:'cmd.exe',args:['/c','start','""','/d',o.appDir,path.win32.join(o.appDir,o.bat)],env:null};
  if(!o.hasServerJs) return null;
  return {cmd:o.execPath,args:[(o.platform==='win32'?path.win32:path.posix).join(o.appDir,'server.js'),String(o.port||8765)],env:{ELECTRON_RUN_AS_NODE:'1'}};
}

/* Wayland doesn't let a window place itself, so the toad asks for X11
   (XWayland) unless you've chosen a platform yourself */
function wantsX11(platform,env,argv){
  if(platform!=='linux') return false;
  if((argv||[]).some(a=>/^--ozone-platform(-hint)?=/.test(a))) return false;
  return (env.XDG_SESSION_TYPE||'').toLowerCase()==='wayland'||!!env.WAYLAND_DISPLAY;
}

module.exports={ID,NAME,loginLabel,keepArgs,execArg,desktopEntry,linuxPaths,launchAgent,macLauncher,macPaths,serverCommand,wantsX11};
