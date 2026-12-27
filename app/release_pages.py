"""Only on a free desktop. Stops if the test window loses focus."""
import sys, json, tempfile, time, threading, subprocess, ctypes
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from release_bench import root, trial, u

events={}
class Local(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path.startswith('/ready/'):
            events[self.path[7:]]=time.perf_counter()
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        if self.path[1:].isdigit():
            self.wfile.write(b"""<!doctype html><title>Local test</title><h1>Local page</h1>
<script>function visible(){if(!document.hidden)requestAnimationFrame(()=>fetch('/ready'+location.pathname))}
document.onvisibilitychange=visible;visible()</script>""")

def controls(name,hwnd,server):
    def key(code,mod=None,shift=False):
        if u.GetForegroundWindow()!=hwnd:raise RuntimeError('Test window lost focus')
        if shift:u.keybd_event(16,0,0,0)
        if mod:u.keybd_event(mod,0,0,0)
        try:
            u.keybd_event(code,0,0,0)
            u.keybd_event(code,0,2,0)
        finally:
            if mod:u.keybd_event(mod,0,2,0)
            if shift:u.keybd_event(16,0,2,0)
    def type_text(text):
        class Input(ctypes.Structure):
            _fields_=[('kind',ctypes.c_ulong),('pad',ctypes.c_ulong),('vk',ctypes.c_ushort),('scan',ctypes.c_ushort),('flags',ctypes.c_ulong),('rest',ctypes.c_byte*24)]
        if u.GetForegroundWindow()!=hwnd:raise RuntimeError('Test window lost focus')
        batch=(Input*(2*len(text)))(*(Input(1,0,0,ord(c),flag) for c in text for flag in (4,6)))
        assert u.SendInput(len(batch),batch,ctypes.sizeof(Input))==len(batch)
    def until(page,start):
        while str(page) not in events:
            if time.perf_counter()-start>6:raise RuntimeError((name,page,events))
            time.sleep(.01)
        return round((events[str(page)]-start)*1000)
    def navigate(n,expected=None,early=False,batch=False,text=None):
        if n>1 and not early:
            key(84,17)
            time.sleep(.45)
            check.front()
        key(76,17)
        time.sleep(.05 if early else .15)
        first=time.perf_counter()
        address=text or f'127.0.0.1:{server.server_port}/{n}'
        if batch:type_text(address)
        else:
            for char in address:
                type_text(char)
                if not early:time.sleep(.014)
        events.clear()
        start=time.perf_counter()
        key(13)
        if early:return first
        return until(expected or n,start)
    import check
    check.hwnd=hwnd
    check.front()
    return key,navigate,until

def measure(name,hwnd,pid):
    key,navigate,until=controls(name,hwnd,server)
    def movement():
        costs=[]
        for i in list(range(20))+list(reversed(range(20))):
            start=time.perf_counter()
            assert u.SetWindowPos(hwnd,0,30+4*i,30,1140-i*4,740-i*3,20)
            ctypes.windll.dwmapi.DwmFlush()
            costs.append(round(1000*(time.perf_counter()-start),2))
        return costs
    import check
    time.sleep(.3)
    loads=[]
    for n in range(1,21):
        check.front()
        loads.append(navigate(n))
        if n not in (1,5,20):continue
        time.sleep(.8)
        row=dict(name=name,tabs=n,dpi=u.GetDpiForWindow(hwnd),loads=loads.copy(),samples=[])
        for i in range(2):
            sample=subprocess.check_output(['powershell.exe','-NoProfile','-File',str(root/'lab/metrics.ps1'),str(pid)])
            row['samples'].append(json.loads(sample))
        row['move']=movement()
        if n==20:
            check.front()
            row['switch']=[]
            for page in range(1,6):
                events.clear()
                start=time.perf_counter()
                key(9,17)
                row['switch'].append(until(page,start))
                time.sleep(.25)
        print(name,n,row['samples'],flush=True)
        with log.open('a') as f:print(json.dumps(row),file=f)

if __name__=='__main__':
    log=root/'probe/target/98-release.jsonl'
    with ThreadingHTTPServer(('127.0.0.1',0),Local) as server, tempfile.TemporaryDirectory(prefix='gobro-pages-') as tmp:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            measure.url=f'http://127.0.0.1:{server.server_port}/0'
            for name in sys.argv[1:] or ('gobro','brave'):
                trial(name,Path(tmp),measure)
        finally:server.shutdown()
        time.sleep(1)
