// what the toad writes to start at login, make a menu entry, and start the app, on each system (platform.js)
const test=require('node:test'), assert=require('node:assert/strict');
const plat=require('../platform');

test('the login switch is named for the system',()=>{
  assert.equal(plat.loginLabel('win32'),'Start with Windows');
  assert.equal(plat.loginLabel('darwin'),'Open at login');
  assert.equal(plat.loginLabel('linux'),'Start when I log in');
});

test('the toad starts again with its own folders and display flags, not the one-off switches',()=>{
  const argv=['/x/electron','.','--profile=/p','--app-dir=/a b','--page=x.html','--start-at-login','--make-shortcut','--no-sandbox','--ozone-platform=x11','--gpu','--test'];
  assert.deepEqual(plat.keepArgs(argv),['--profile=/p','--app-dir=/a b','--page=x.html','--no-sandbox','--ozone-platform=x11','--gpu']);
});

test('Linux: a .desktop entry quotes its Exec line the way the spec asks',()=>{
  assert.equal(plat.execArg('/plain/path'),'/plain/path');
  assert.equal(plat.execArg('/home/me/Catching Days/desktop-pet'),'"/home/me/Catching Days/desktop-pet"');
  assert.equal(plat.execArg('--app-dir=/a "b" $c'),'"--app-dir=/a \\"b\\" \\$c"');
  assert.equal(plat.execArg('50%'),'50%%');
  const d=plat.desktopEntry({exec:'/opt/e/electron',args:['/home/me/Catching Days/desktop-pet','--no-sandbox'],cwd:'/home/me/Catching Days/desktop-pet',icon:'/i.png',autostart:true});
  const lines=d.split('\n');
  assert.equal(lines[0],'[Desktop Entry]');
  assert.ok(lines.includes('Exec=/opt/e/electron "/home/me/Catching Days/desktop-pet" --no-sandbox'));
  assert.ok(lines.includes('Path=/home/me/Catching Days/desktop-pet'));
  assert.ok(lines.includes('Icon=/i.png'));
  assert.ok(lines.includes('X-GNOME-Autostart-enabled=true'));
  assert.ok(!plat.desktopEntry({exec:'e',args:[],cwd:'/'}).includes('Autostart'));
  const p=plat.linuxPaths('/home/me');
  assert.equal(p.menu,'/home/me/.local/share/applications/days.catching.desktop-toad.desktop');
  assert.equal(p.autostart,'/home/me/.config/autostart/days.catching.desktop-toad.desktop');
});

test('macOS: the login agent and the launcher carry the toad\'s folder, escaped',()=>{
  const o={exec:'/Apps/Electron.app/Contents/MacOS/Electron',args:['/Users/me/Catching Days & co/desktop-pet',"--app-dir=/Users/me/it's here"],cwd:'/Users/me/Catching Days & co/desktop-pet'};
  const a=plat.launchAgent(o);
  assert.match(a,/<string>days\.catching\.desktop-toad<\/string>/);
  assert.match(a,/<string>\/Users\/me\/Catching Days &amp; co\/desktop-pet<\/string>/);
  assert.match(a,/<key>RunAtLoad<\/key><true\/>/);
  assert.doesNotMatch(a,/& co/);
  const m=plat.macLauncher(o);
  assert.match(m.plist,/<key>CFBundleExecutable<\/key><string>launch<\/string>/);
  assert.match(m.plist,/<key>LSUIElement<\/key><true\/>/);
  assert.match(m.script,/^#!\/bin\/sh\n/);
  assert.ok(m.script.includes("exec '/Apps/Electron.app/Contents/MacOS/Electron' '/Users/me/Catching Days & co/desktop-pet' '--app-dir=/Users/me/it'\\''s here'"));
  assert.equal(plat.macPaths('/Users/me').app,'/Users/me/Applications/Catching Days Toad.app');
  assert.ok(!m.plist.includes('CFBundleIconFile'));
  const withIcon=plat.macLauncher(Object.assign({},o,{icon:'toad.icns'})).plist;
  assert.match(withIcon,/<key>CFBundleIconFile<\/key><string>toad\.icns<\/string>\n<\/dict>/);
});

test('the launcher script really starts with those arguments',()=>{
  if(process.platform==='win32') return;
  const {execFileSync}=require('child_process'), fs=require('fs'), os=require('os'), path=require('path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'toad-sh-'));
  const m=plat.macLauncher({exec:'printf',args:['[%s]','a b',"it's","$HOME"],cwd:dir});
  const f=path.join(dir,'launch'); fs.writeFileSync(f,m.script.replace(' >/dev/null 2>&1',''),{mode:0o755});
  assert.equal(execFileSync(f,{encoding:'utf8'}),"[a b][it's][$HOME]");
});

test('opening the app: the .bat on Windows, our own Node elsewhere',()=>{
  const w=plat.serverCommand({platform:'win32',appDir:'C:\\cd',bat:'Start Catching Days.bat',hasServerJs:true,execPath:'e.exe'});
  assert.equal(w.cmd,'cmd.exe'); assert.equal(w.env,null);
  const l=plat.serverCommand({platform:'linux',appDir:'/cd',hasServerJs:true,execPath:'/e/electron',port:8766});
  assert.deepEqual(l,{cmd:'/e/electron',args:['/cd/server.js','8766'],env:{ELECTRON_RUN_AS_NODE:'1'}});
  assert.equal(plat.serverCommand({platform:'darwin',appDir:'/cd',hasServerJs:false}),null);
});

test('Linux on Wayland goes through XWayland unless you picked a platform',()=>{
  assert.equal(plat.wantsX11('linux',{XDG_SESSION_TYPE:'wayland'},[]),true);
  assert.equal(plat.wantsX11('linux',{WAYLAND_DISPLAY:'wayland-0'},[]),true);
  assert.equal(plat.wantsX11('linux',{XDG_SESSION_TYPE:'x11'},[]),false);
  assert.equal(plat.wantsX11('linux',{XDG_SESSION_TYPE:'wayland'},['--ozone-platform=wayland']),false);
  assert.equal(plat.wantsX11('darwin',{WAYLAND_DISPLAY:'x'},[]),false);
});
