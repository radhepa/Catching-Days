"""Test a disposable pond. No access to the user's save, settings, shortcuts or hotkeys."""
from pathlib import Path
import json, subprocess, time, sys, tempfile, shutil, urllib.request
import psutil
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
root=Path(__file__).resolve().parents[1]
art=Path(sys.argv[1]).resolve()
exe=root/('Catching Days Toad.exe' if '--installed' in sys.argv else 'desktop/target/release/catching-days-toad.exe')
mode=sys.argv[2] if len(sys.argv)>2 else "all"
scratch=root/'desktop'/'target'/'panel-tests'
scratch.mkdir(parents=True,exist_ok=True)
d=Path(tempfile.mkdtemp(prefix='pond-',dir=scratch))
print(d,flush=True)
(d/'.toad-fixture').touch()
(d/'focus-data.json').write_text('{"assignments":[],"settings":{"sound":false}}')
p=d/'profile'
proc=subprocess.Popen([str(exe),'--test-ui='+mode,'--profile='+str(p),'--app-dir='+str(d),'--root='+str(root)],creationflags=subprocess.CREATE_NO_WINDOW)
t=time.time()
def info():
 s=psutil.Process(proc.pid)
 try:children=[s]+s.children(recursive=True)
 except psutil.NoSuchProcess:return []
 stats=[]
 for c in children:
  try:stats.append((c.name(),round(c.memory_info().private/1048576,2),sum(c.cpu_times()[:2])))
  except psutil.NoSuchProcess:pass
 return stats
def report():
 if (p/'desktop.log').exists(): print((p/'desktop.log').read_text(encoding='utf8'),flush=True)
try:
 for i in range(140):
  if (d/'desktop-pet-inbox.json').exists() or proc.poll()!=None:break
  time.sleep(.1)
 assert proc.poll()==None,proc.returncode
 port=json.loads((d/'desktop-pet-inbox.json').read_text())['port']
 with urllib.request.urlopen('http://127.0.0.1:%d/ping'%port,timeout=4) as r: print('Link',r.read(),flush=True)
 if mode=='idle':
  time.sleep(11)
  a=info();start=time.time()
  time.sleep(15);b=info()
  print('idle',b,'private MiB',sum(x[1] for x in b),'core percent',100*(sum(x[2] for x in b)-sum(x[2] for x in a))/(time.time()-start),flush=True)
  assert len(b)==2 and all('electron' not in c[0] for c in b)
 else:
  for i in range(29):
   time.sleep(2)
   if proc.poll()!=None:break
   stats=info()
   assert not any('webview' in n.lower() or 'electron' in n.lower() for n,m,t in stats)
   print('sample',i*2+2,round(sum(m for _,m,_ in stats),2),[(n,m) for n,m,_ in stats],flush=True)
 assert proc.wait(timeout=160)==0
 ops=json.loads((d/'desktop-pet-inbox.json').read_text())
 print([(o["k"],o.get("act")) for o in ops["ops"]],flush=True)
 assert not ops["running"]
 if mode!='idle':
  assert any(x['k']=='note' for x in ops['ops']) and any(x['k']=='add' for x in ops['ops'])
  log=(p/'desktop.log').read_text(encoding='utf8')
  assert "timed out" not in log and "unexpectedly" not in log
  probes={q['action']:q for line in log.splitlines() if ' probe ' in line for q in [json.loads(line.split(' ',3)[-1])]}
  assert 'fallback' not in log and 'panicked' not in log
  assert all(probes[k]['ok'] for k in ['task','tabs','note','focus','pause','resume','rate','return','finish','checkin','notes'])
  assert [x['act'] for x in ops['ops'] if x['k']=='focus']==['start','pause','resume','rate','break-end','rate','finish']
  assert any(x['k']=='checkin' for x in ops['ops'])
  if (root/'studymon/dex.json').is_file():
   assert probes['study']['ok'] and probes['adopt']['ok']
   assert json.loads((p/'studymon.json').read_text())['party'][0]['id']==1
finally:report()
