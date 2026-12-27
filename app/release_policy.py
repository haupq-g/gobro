"""Loopback checks, with no change to trusted certificates."""
import json, os, shutil, ssl, subprocess, threading, time, uuid
from contextlib import ExitStack
from pathlib import Path
from release_bench import trial, gobro
from release_pages import Local, ThreadingHTTPServer, controls, events

class Handler(Local):
    def do_GET(self):
        if self.path=='/pixel':events['pixel']=time.perf_counter()
        if self.path!='/1':return super().do_GET()
        self.send_response(200)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Type','text/html')
        self.end_headers()
        self.wfile.write(f"""<video muted autoplay></video><canvas></canvas><script>
        const report=s=>fetch('/ready/'+s)
        const c=document.querySelector('canvas'),v=document.querySelector('video')
        v.srcObject=c.captureStream(25)
        setInterval(()=>c.getContext('2d').fillRect(0,0,20,20),40)
        v.requestVideoFrameCallback(()=>report('frame'))
        fetch('https://127.0.0.1:{tls.server_port}/cert',{{mode:'no-cors'}}).then(()=>report('accepted'),()=>report('rejected'))
        fetch('http://localhost:{server.server_port}/pixel',{{mode:'no-cors'}}).then(()=>report('done'),()=>report('done'))
        report(1)
        </script>""".encode())

def check(name,hwnd,pid):
    _,go,wait=controls(name,hwnd,server)
    go(1)
    for signal in ('done','rejected','frame'):wait(signal,time.perf_counter())
    assert 'accepted' not in events
    assert ('pixel' in events)==allowed,events

assert b'GOBRO_QA_ID' in gobro.read_bytes()
qa=uuid.uuid4().hex
profile=Path(os.environ['LOCALAPPDATA'])/('local.gobro.qa-'+qa)
profile.mkdir()
try:
    cert=profile/'cert.pem'
    key=profile/'key.pem'
    subprocess.run([shutil.which('openssl') or Path.home()/'.local/PortableGit/usr/bin/openssl.exe','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',key,'-out',cert],check=True,stderr=subprocess.DEVNULL)
    with ExitStack() as stack:
        server,tls=[stack.enter_context(ThreadingHTTPServer(('127.0.0.1',0),Handler)) for _ in range(2)]
        ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert,key)
        tls.socket=ctx.wrap_socket(tls.socket,server_side=True)
        for instance in (server,tls):
            threading.Thread(target=instance.serve_forever,daemon=True).start()
            stack.callback(instance.shutdown)
        for allowed in (False,True,False):
            rules=dict(enabled=True,hosts=['localhost'],exceptions=[f'http://127.0.0.1:{server.server_port}'] if allowed else [])
            (profile/'settings.json').write_text(json.dumps(dict(rules=rules,search='',hidden=[],links=[])))
            trial('gobro',profile,check,qa=qa,private=False)
            print('PASS video frame, untrusted TLS rejected, localhost allowed:',allowed)
finally:
    time.sleep(2)
    shutil.rmtree(profile)
