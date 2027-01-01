"""Windows integration test. Builds isolated clients with a disposable key and loopback feed."""
import json, os, queue, secrets, shutil, subprocess as sp, tempfile, threading, time, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

app=Path(__file__).resolve().parent
probe=app.parent/'probe'
probe.mkdir(exist_ok=True)
old=(app/'Cargo.toml').read_text().split('version = "')[1].split('"')[0]
major,minor,patch=old.split('.')
new=f'{major}.{minor}.{int(patch)+1}'
name=f'gobro-{new}-win64.zip'
hits=[]
finish_download=threading.Event()
class Server(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        hits.append(self.path)
        if self.path.startswith('/tab') and 'gobro_test=ok' in self.headers.get('Cookie',''):
            hits.append('cookie')
        if self.path=='/releases':
            body=json.dumps([dict(draft=False,prerelease=True,tag_name='v'+new,assets=[
                dict(name=n,size=len(data),state='uploaded',browser_download_url=f'{url}/v{new}/{n}')
                for n,data in files.items()])]).encode()
        elif self.path.startswith('/v'):
            body=files[self.path.split('/')[-1]]
        elif self.path=='/slow.txt':
            body=b'x'*16384
        else:
            body=b'<input id="edit">'
        self.send_response(200)
        if self.path=='/slow.txt':self.send_header('Content-Disposition','attachment; filename="slow.txt"')
        self.send_header('Content-Type','text/html' if self.path.startswith('/tab') else 'application/octet-stream')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        if self.path=='/slow.txt':
            self.wfile.write(body[:16])
            finish_download.wait(60)
            return
        if self.path.endswith('.zip'):
            if mode=='cut':body=body[:len(body)//3]
            if mode=='corrupt':body=b'X'+body[1:]
        self.wfile.write(body)

def wait(f,timeout=15):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        if f():return
        time.sleep(.12)
    raise AssertionError((mode,hits[-10:],list(folder.iterdir()),list(profile.glob('*'))))

def replace(path,a,b):
    s=path.read_text(encoding='utf8')
    assert a in s,a
    path.write_text(s.replace(a,b),encoding='utf8')

def build(dest):
    sp.run(['cargo','build','--locked','--bin','gobro-update-qa','--target-dir',probe/'target'],cwd=src,check=True)
    dest.mkdir()
    (probe/'target/debug/gobro-update-qa.exe').rename(dest/'gobro.exe')

def run(folder,case):
    global mode,profile
    qa=secrets.token_hex(16)
    profile=Path(os.environ['LOCALAPPDATA'])/('local.gobro.qa-'+qa)
    env=dict(os.environ,GOBRO_QA_ID=qa)
    if case=='rollback':env['GOBRO_TEST_FAIL']='1'
    mode='cut' if case=='portable' else 'normal'
    exe=folder/'gobro.exe'
    proc=sp.Popen([exe,'--test'],stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.STDOUT,env=env)
    lines=queue.Queue()
    def reader():
        for line in proc.stdout:
            s=line.decode('utf8','replace').strip()
            if s.startswith('JS '):lines.put(json.loads(s[3:]))
            else:print(s,flush=True)
    threading.Thread(target=reader,daemon=True).start()
    def js(code,view='panel'):
        proc.stdin.write((view+' '+code+'\n').encode())
        proc.stdin.flush()
        return lines.get(timeout=10)
    try:
        wait(lambda:(profile/'library.sqlite').exists())
        wait(lambda:js("!!document.querySelector('.tab.active')"))
        js("run(()=>navigate('"+url+"/tab?q=ok#position'));true")
        wait(lambda:'/tab?q=ok' in hits)
        wait(lambda:js("!!document.querySelector('input')",'site1'))
        js("document.cookie='gobro_test=ok; Max-Age=120';true",'site1')
        js("document.querySelector('input').dispatchEvent(new Event('input',{bubbles:true}));true",'site1')
        if case=='portable':
            js("run(async()=>{await create();await navigate('"+url+"/tab-two')});true")
            wait(lambda:'/tab-two' in hits)
        if case=='installed':
            private=sp.Popen([exe,'--private'],env=env)
            wait(lambda:(profile/'private.lock').exists())
            js("document.body.insertAdjacentHTML('beforeend','<a download href=/slow.txt>file</a>');document.querySelector('a').click();true",'site1')
            wait(lambda:js("!!asking&&sheet.open"))
            js("$('directory').value="+json.dumps(str(folder))+";$('confirmSave').click();true")
            wait(lambda:js("jobs.size===1&&!$('downloads').hidden"))
            js("run(()=>dismiss());true")
            wait(lambda:js("!sheet.open"))
        js("lastCheck=0; checkUpdate();true")
        wait(lambda:js("!banner.hidden"))
        print(case,js("$('updateTitle').textContent"),flush=True)
        for failure in (['cut','corrupt'] if case=='portable' else []):
            mode=failure
            js("getUpdate.click();true")
            wait(lambda:js("!getUpdate.hidden"))
            title=js("$('updateTitle').textContent")
            print(failure,title,flush=True)
            assert ('загрузить' if failure=='cut' else 'подпись') in title
            assert exe.read_bytes()==original and proc.poll() is None
        mode='normal'
        if case=='portable':
            js("localStorage.setItem('updateAfter."+new+"',Date.now()-1);offerUpdate({version:'"+new+"',size:1});later.click();true")
            wait(lambda:js("!!preparedVersion&&!getUpdate.hidden"))
            assert js("!sheet.open&&getUpdate.textContent==='Перезапустить'")
            assert (profile/'update.signed').is_file() and exe.read_bytes()==original
            print('PASS deferred signed download without installation',flush=True)
        js("getUpdate.click();true")
        wait(lambda:js("sheet.open||!getUpdate.hidden"))
        title,risks=js("[$('updateTitle').textContent,$('restartRisks').textContent]")
        print(title,risks,flush=True)
        assert js("sheet.open&&!$('restartPrompt').hidden")
        assert 'несохранённый' in risks
        if case=='installed':
            assert 'приватное' in risks and 'загрузки' in risks
            private.terminate()
            private.wait()
            js("call('cancelDownload',[...jobs.keys()][0]);true")
            finish_download.set()
        js("$('restartLater').click();true")
        wait(lambda:js("!sheet.open"))
        assert exe.read_bytes()==original
        js("getUpdate.click();true")
        wait(lambda:js("sheet.open"))
        hits.clear()
        js("$('restartNow').click();true")
        wait(lambda:proc.poll() is not None,80)
        assert proc.returncode==0
        wait(lambda:'/tab?q=ok' in hits and 'cookie' in hits and not list(profile.glob('resume-*')))
        if case=='portable':wait(lambda:'/tab-two' in hits)
        assert exe.read_bytes()==(original if case=='rollback' else candidate)
        assert not list(folder.glob('*.new'))
        print('PASS',case,'restored tab, cookie, restart and executable',flush=True)
    finally:
        if proc.poll() is None:proc.kill()
        proc.wait()
        sp.run(['powershell','-NoProfile','-Command',
            'Get-Process -Name gobro -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:QA_EXE } | Stop-Process -Force'],
            env=dict(os.environ,QA_EXE=str(exe)))
        time.sleep(1)
        shutil.rmtree(profile,ignore_errors=True)

with tempfile.TemporaryDirectory(dir=probe) as tmp, ThreadingHTTPServer(('127.0.0.1',0),Server) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url='http://127.0.0.1:'+str(server.server_port)
    root=Path(tmp)
    src=root/'app'
    shutil.copytree(app,src,ignore=shutil.ignore_patterns('gen','target','__pycache__'))
    (src/'update.pub').write_text('')
    with (src/'Cargo.toml').open('a',encoding='utf8') as manifest:
        manifest.write('\n[[bin]]\nname = "gobro-update-qa"\npath = "src/main.rs"\n')
    update=src/'src/update.rs'
    replace(update,'https://api.github.com/repos/haupq-g/gobro/releases?per_page=10',url+'/releases')
    replace(update,'https://github.com/haupq-g/gobro/releases/download',url)
    replace(update,'https_only(true)','https_only(false)')
    key=root/'qa.pem'
    sign=['node',src/'sign-update.cjs']
    signing=dict(os.environ,GOBRO_SIGN_PASSWORD=secrets.token_hex(32))
    sp.run(sign+['init',key],env=signing,check=True)
    # Test the options used before 0.1.50 as well as an ordinary upgrade.
    if os.environ.get('GOBRO_TEST_LEGACY'):
        replace(update,'let Some((id,false))=resume_id() else{return false};','let Some((id,false))=resume_id() else{return true};')
        for file in ['Cargo.toml','Cargo.lock','setup.iss']:
            replace(src/file,old,'0.1.48')
        old='0.1.48'
    build(root/'old')
    original=(root/'old/gobro.exe').read_bytes()
    if os.environ.get('GOBRO_TEST_LEGACY'):
        replace(update,'let Some((id,false))=resume_id() else{return true};','let Some((id,false))=resume_id() else{return false};')
    replace(src/'Cargo.toml','version = "'+old+'"','version = "'+new+'"')
    replace(src/'Cargo.lock','name = "gobro"\nversion = "'+old+'"','name = "gobro"\nversion = "'+new+'"')
    replace(src/'src/main.rs','fn main(){','fn main(){if std::env::var_os("GOBRO_TEST_FAIL").is_some(){std::process::exit(42)}')
    build(root/'new')
    candidate=(root/'new/gobro.exe').read_bytes()
    with zipfile.ZipFile(root/name,'w',zipfile.ZIP_DEFLATED) as z:z.writestr('gobro.exe',candidate)
    sp.run(sign+['sign',key,root/name],env=signing,check=True)
    files={n:(root/n).read_bytes() for n in (name,name+'.sig')}
    for case in ['portable','rollback','installed']:
        hits.clear()
        folder=root/case
        if case=='installed':
            iss=src/'setup.iss'
            # Keep the temporary installer out of the user's Windows browser registrations.
            replace(iss,'Filename: "{app}\\gobro.exe"; Parameters: "--register-browser"; Flags: waituntilterminated','; Registration skipped in QA')
            replace(iss,'AppName=Gobro','AppName=GobroQA\nAppId=GobroQA'+secrets.token_hex(16)+'\nCreateUninstallRegKey=no\nAllowNoIcons=yes\nCloseApplications=no')
            sp.run([os.environ.get('ISCC','iscc'),'/Q','/DBundle='+str(root/'old'),iss],check=True)
            sp.run([root/f'Gobro-Setup-{old}.exe','/VERYSILENT','/NOICONS','/TASKS=','/NORESTART','/DIR='+str(folder)],check=True)
            assert (folder/'unins000.exe').exists()
        else:shutil.copytree(root/'old',folder)
        run(folder,case)
    server.shutdown()
