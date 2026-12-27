"""Release checks on loopback only. Requires a free Windows desktop."""
import check, tempfile, json, os, shutil, sqlite3, threading, time, uuid, subprocess
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from contextlib import ExitStack, closing
from release_bench import gobro, trial, version
from release_pages import Local, ThreadingHTTPServer, controls, events

class Site(Local):
    def do_GET(self):
        path=urlsplit(self.path)
        if path.path=='/private':
            self.send_response(200)
            self.send_header('Content-Type','text/html')
            self.end_headers()
            self.wfile.write(b'''<script>
            const empty=!localStorage.tag&&!document.cookie
            localStorage.tag='private';document.cookie='qa=private;max-age=300'
            fetch('/ready/'+(empty?'isolated':'leak'))</script>''')
        elif path.path=='/download':
            self.send_response(200)
            self.send_header('Content-Type','application/octet-stream')
            self.send_header('Content-Disposition','attachment; filename="local-test.txt"')
            self.send_header('Content-Length','10')
            self.end_headers()
            self.wfile.write(b'gobro-test')
        elif path.path=='/movie':
            data=Path('gen/sample.webm').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type','video/webm')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        elif path.path=='/search':
            if parse_qs(path.query).get('q')!=['Ёж 42 & плюс']:return self.send_error(400)
            self.send_response(200)
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Type','text/html')
            self.end_headers()
            self.wfile.write(b"""<title>QA-SECRET</title><body style="margin:0">
            <button style="width:100%;height:150px" onclick="Notification.requestPermission().then(report)">Test</button>
            <a href="/download" style="display:block;height:80px">Download</a>
            <video muted autoplay src="/movie"></video><script>
            function report(s){fetch('/ready/'+s)}
            report((localStorage.tag||'empty')+'-'+(document.cookie||'none'))
            const tag=localStorage.tag||'normal'
            localStorage.tag=tag;document.cookie='qa='+tag+';max-age=300'
            document.querySelector('video').ontimeupdate=e=>{if(e.target.currentTime>.3)report('video')}
            </script>""")
        else:super().do_GET()

def browse(name,hwnd,pid):
    key,go,wait=controls(name,hwnd,server)
    go(1,expected=expected,batch=True,text='Ёж 42 & плюс')
    wait('video',time.perf_counter())
    print('PASS Unicode search, video and storage',expected)
    check.click(130,150)
    time.sleep(.8)
    key(13)
    wait('denied',time.perf_counter())
    print('PASS permission denied')
    key(121)
    time.sleep(.6)
    ps="""Add-Type -AssemblyName UIAutomationClient
    $root=[Windows.Automation.AutomationElement]::FromHandle([intptr]%d)
    function Get-TestNames {
      $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition) | ForEach-Object {$_.Current.Name}
    }
    $button=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty,'about'))
    if(!$button){throw 'Menu missing'}
    $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    Start-Sleep -Milliseconds 500
    $root=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty,'sheet'))
    if(!$root){throw 'About dialog missing'}
    $names=Get-TestNames
    if($names -match 'QA-SECRET|127[.]0[.]0[.]1|[?]q='){throw 'Unexpected data in diagnostics'}
    if(!($names -match '%s') -or !($names -match 'WebView2')){throw 'Diagnostics missing'}
    """%(hwnd,version.replace(".", "[.]"))
    subprocess.run(['powershell.exe','-NoProfile','-Command',ps],check=True,creationflags=subprocess.CREATE_NO_WINDOW)
    print('PASS F10, about, version and WebView2')
    key(27)
    time.sleep(.5)
    if expected=='empty-none':downloads(hwnd,key)

def downloads(hwnd,key):
    with tempfile.TemporaryDirectory(prefix='gobro-files-') as tmp:
        target=Path(tmp)/'local-test.txt'
        for mode in ('cancel','missing','save','conflict'):
            check.click(130,270)
            time.sleep(.2)
            directory=Path(tmp)/'missing' if mode=='missing' else Path(tmp)
            script="""$ErrorActionPreference='Stop'
            Add-Type -AssemblyName UIAutomationClient
            $root=[Windows.Automation.AutomationElement]::FromHandle([intptr]%d)
            function Get-TestElement($id) {
                $root.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty,$id))
            }
            $v=[Windows.Automation.ValuePattern]::Pattern
            for($i=0;$i -lt 40;$i++){
                $field=Get-TestElement 'filename'
                if($field){break}
                Start-Sleep -Milliseconds 100
            }
            if(!$field){throw 'Missing download dialog'}
            $file=$field.GetCurrentPattern($v)
            if($file.Current.Value -ne 'local-test.txt'){throw 'File mismatch'}
            $dir=(Get-TestElement 'directory')
            $dir.GetCurrentPattern($v).SetValue($env:GOBRO_LOCAL_TEST_DIR)
            $dir.SetFocus()
            if($dir.GetCurrentPattern($v).Current.Value -ne $env:GOBRO_LOCAL_TEST_DIR){throw 'Directory mismatch'}
            if($env:GOBRO_LOCAL_MODE -eq 'cancel'){
                $submit=Get-TestElement 'cancelSave'
            }else{
                $submit=$root.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,'Сохранить'))
            }
            $submit.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
            """%hwnd
            subprocess.run(['powershell.exe','-NoProfile','-Command',script],check=True,stdout=1,stderr=1,
                creationflags=subprocess.CREATE_NO_WINDOW,env=dict(os.environ,GOBRO_LOCAL_TEST_DIR=str(directory),GOBRO_LOCAL_MODE=mode))
            if mode=='save':
                for _ in range(50):
                    if target.is_file():break
                    time.sleep(.1)
            time.sleep(.9)
            if mode!='cancel':key(27)
            time.sleep(.8)
            if mode=='save':
                assert target.read_bytes()==b'gobro-test'
                assert 'ZoneId=3' in Path(str(target)+':Zone.Identifier').read_text()
                target.write_bytes(b'keep')
            elif mode=='conflict':assert target.read_bytes()==b'keep'
            else:assert not target.exists() and not (directory/target.name).exists()
            print('PASS download',mode)

if __name__=='__main__':
    assert b'GOBRO_QA_ID' in gobro.read_bytes()
    qa=uuid.uuid4().hex
    profile=Path(os.environ['LOCALAPPDATA'])/('local.gobro.qa-'+qa)
    profile.mkdir()
    try:
        with ThreadingHTTPServer(('127.0.0.1',0),Site) as server, ExitStack() as cleanup:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            cleanup.callback(server.shutdown)
            search=f'http://127.0.0.1:{server.server_port}/search?q={{q}}'
            (profile/'settings.json').write_text(json.dumps(dict(search=search,hidden=[],links=[])))
            for expected in ('empty-none','normal-qa=normal'):
                trial('gobro',profile,browse,qa=qa,private=False)
            def private(name,hwnd,pid):
                _,go,_=controls(name,hwnd,server)
                go(1,expected='isolated',batch=True,text=f'127.0.0.1:{server.server_port}/private')
            for _ in range(2):trial('gobro',profile,private,qa=qa)
            with closing(sqlite3.connect(profile/'library.sqlite')) as db:
                assert db.execute("select count(*) from visits where url like '%/private%'").fetchone()[0]==0
                print('PASS private isolation, restart and history')
                assert db.execute("select count(*) from visits where url like '%/search?%'").fetchone()[0]>=2
            print('PASS persistent regular history')
    finally:
        time.sleep(2)
        shutil.rmtree(profile)
