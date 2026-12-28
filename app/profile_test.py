"""Run after a debug build, with the Windows desktop unlocked."""
import json, os, sqlite3, subprocess, tempfile, time
from pathlib import Path
import check as c
from check import js, wait

if not __debug__ or b'gobro-demo-test' not in Path('../probe/target/debug/gobro.exe').read_bytes():
    raise RuntimeError('Use a debug build and Python without -O')
original = c.Local.do_GET
hits = []

def serve(self):
    if self.path in ('/A','/B'):
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.end_headers()
        self.wfile.write(f"""<title>test{self.path}</title><input><a target="_blank" href="/child">open</a><script>
        Notification.requestPermission().then(x=>window.withoutClick=x)
        </script>""".encode())
        return
    if self.path not in ('/cache', '/file'):
        return original(self)
    marker = self.headers.get('Cookie', '')
    self.send_response(200)
    if self.path == '/cache':
        hits.append(marker)
        self.send_header('Cache-Control', 'private, max-age=3600')
    else:
        self.send_header('Content-Disposition', 'attachment; filename="sample.txt"')
        self.send_header('Content-Type', 'application/octet-stream')
    self.send_header('Content-Length', str(len(marker)))
    self.end_headers()
    self.wfile.write(marker.encode())

c.Local.do_GET = serve
windows = {}

def select(name):
    c.p, c.q, c.hwnd = windows[name]

def site(expr):
    return js(expr, 'site1')

def click(selector):
    c.front()
    time.sleep(.35)
    scale = js('devicePixelRatio')
    x,y = site(f"(()=>{{let r=document.querySelector('{selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()")
    c.click(x*scale,(y+88)*scale)

def engines():
    command = f"""Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" |
        Where-Object {{$_.CommandLine -like '*{root.name}*'}} |
        ForEach-Object {{ "$($_.ProcessId) " + ($_.CommandLine -split '{root.name}')[1].Substring(1,1) }}"""
    return dict(line.split() for line in subprocess.check_output(
        ['powershell','-NoProfile','-Command',command],text=True).splitlines())

def probe(name, restart):
    folder = root/name
    folder.mkdir(exist_ok=True)
    os.environ['TMP'] = os.environ['TEMP'] = str(folder)
    c.start()
    windows[name] = c.p,c.q,c.hwnd
    profile = folder/'gobro-demo-test'
    assert (profile/'profile.lock').exists()
    wait('recordSession')
    assert js('jobs.size') == 0
    if restart:
        wait(f"active.title==='test/{name}'&&!active.busy")
        assert js('settings.hidden') == [hidden[name]]
    else:
        assert js('!active.url && settings.hidden.length===0')
        c.visit('/'+name)
        js(f"run(async()=>{{await save({{hidden:['{hidden[name]}']}});await call('options',0,{{mode:'last'}});window.saved=true}});true")
        wait(f"window.saved && lastSnapshot?.includes('/{name}')")
    marker = 'probe='+name
    values = '[document.cookie,localStorage.probe]'
    if not restart:
        assert site(values) == ['',None]
        site(f"document.cookie='{marker}; Max-Age=600; Path=/';localStorage.probe='{name}'")
    assert site(values) == [marker,name]
    site("fetch('/cache').then(r=>r.text()).then(t=>window.cached=t);true")
    wait(f"window.cached==='{marker}'",'site1')
    wait("window.withoutClick==='denied'",'site1')
    assert not js('!!pending')
    site("document.querySelector('input').onclick=()=>Notification.requestPermission().then(x=>window.choice=x);true")
    click('input')
    wait('!!pending')
    allow = name=='A' and not restart
    js("$('allow').click()" if allow else "$('deny').click()")
    wait("window.choice==='granted'" if allow else "window.choice==='denied'",'site1')
    if not restart:
        site("document.querySelector('a').removeAttribute('target');document.querySelector('a').href='/file'")
        click('a')
        wait("asking&&sheet.open&&!$('saveFile').hidden")
        js("$('directory').value="+json.dumps(str(folder))+";$('saveFile').requestSubmit()")
        wait("jobs.size===1&&[...jobs.values()][0].status==='Сохранено'")
        js("run(dismiss);true")
        wait('!sheet.open')
    assert (folder/'sample.txt').read_text()==marker
    db = sqlite3.connect(profile/'library.sqlite')
    try:
        assert set(db.execute('select url from visits')) == {(c.base+'/'+name,)}
    finally:
        db.close()
    print(name, 'restart' if restart else 'fresh', 'PASS', marker, 'allow' if allow else 'deny', 'cache requests', hits,flush=True)

hidden = {'A':'clock','B':'links'}
with tempfile.TemporaryDirectory(prefix='gobro52-') as tmp:
    root = Path(tmp)
    try:
        for restart in (False,True):
            for name in 'AB':
                probe(name,restart)
            assert hits == ['probe=A','probe=B'], hits
            with subprocess.Popen(c.p.args,stdin=-1,stdout=-1,stderr=-1) as duplicate:
                try:
                    _,err = duplicate.communicate(timeout=8)
                except subprocess.TimeoutExpired:
                    duplicate.kill()
                    raise
                print('duplicate B', duplicate.returncode, 'lock acquisition failed' if b'lock acquisition failed' in err else err)
                assert duplicate.returncode and b'lock acquisition failed' in err,err
            running = engines()
            print('WebView2 counts', {n:list(running.values()).count(n) for n in windows},flush=True)
            assert set(running.values())=={'A','B'}
            for name in 'AB':
                select(name)
                assert site('document.cookie')=='probe='+name
                assert js('jobs.size')==int(not restart)
                c.stop()
                del windows[name]
                for _ in range(10):
                    left = engines()
                    if name not in left.values():break
                    time.sleep(.3)
                assert set(left.values())==set(windows),left
                print('closed',name,'remaining engines',len(left),flush=True)
    finally:
        for name in windows:
            select(name)
            c.stop()
        time.sleep(1)
