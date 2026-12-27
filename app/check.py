import ctypes, json, queue, subprocess, threading, time, os
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.chdir(Path(__file__).parent)
from ctypes import wintypes as wt
u=ctypes.windll.user32
u.SetProcessDPIAware()

def front():
    if u.GetForegroundWindow()!=hwnd:
        u.SetForegroundWindow(hwnd)
        time.sleep(.2)
        if u.GetForegroundWindow()!=hwnd:
            u.SetWindowPos(hwnd,-1,0,0,0,0,3)
            time.sleep(.2)
            pt=wt.POINT(32,16)
            u.ClientToScreen(hwnd,ctypes.byref(pt))
            assert u.GetAncestor(u.WindowFromPoint(pt),2)==hwnd
            u.SetCursorPos(pt.x,pt.y)
            u.mouse_event(2,0,0,0,0)
            u.mouse_event(4,0,0,0,0)
            u.SetWindowPos(hwnd,-2,0,0,0,0,3)
            time.sleep(.2)
    assert u.GetForegroundWindow()==hwnd, 'Focus lost'

def click(x,y):
    front()
    pt=wt.POINT(int(x),int(y))
    u.ClientToScreen(hwnd,ctypes.byref(pt))
    assert u.GetAncestor(u.WindowFromPoint(pt),2)==hwnd
    u.SetCursorPos(pt.x,pt.y)
    u.mouse_event(2,0,0,0,0)
    u.mouse_event(4,0,0,0,0)
    time.sleep(.2)

def key(code):
    front()
    u.keybd_event(code,0,0,0)
    u.keybd_event(code,0,2,0)
    time.sleep(.2)
class Local(BaseHTTPRequestHandler):
    seen=[]
    def log_message(self,*args): pass
    def do_GET(self):
        self.seen.append(self.path)
        if self.path=='/missing':
            self.send_response(404)
            self.send_header('Content-Type','text/html')
            self.end_headers()
            self.wfile.write(b'<title>404</title>')
            return
        if self.path=='/unicode':
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write('<title>Московский Ёж</title>'.encode())
            return
        if self.path=='/redirect':
            self.send_response(302)
            self.send_header('Location','/a')
            self.end_headers()
            return
        if self.path=='/sample.webm':
            self.send_response(200)
            self.send_header('Content-Type','video/webm')
            self.end_headers()
            self.wfile.write(Path('gen/sample.webm').read_bytes())
            return
        if self.path=='/slow': time.sleep(3)
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.end_headers()
        try:self.wfile.write(f'<title>test{self.path}</title><input><a target="_blank" href="/child">open</a>'.encode())
        except ConnectionError:pass

def ctrl(code):
    front()
    u.keybd_event(17,0,0,0)
    try:key(code)
    finally:u.keybd_event(17,0,2,0)

def hit(selector):
    x,y=js(f"(()=>{{let r=document.querySelector('{selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()",'site3')
    scale=js('devicePixelRatio')
    click(x*scale,(y+88)*scale)

def server():
    s=ThreadingHTTPServer(('127.0.0.1',0),Local)
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return 'http://127.0.0.1:'+str(s.server_port)

base=server()
def js(expr,view='panel'):
    p.stdin.write(view+' '+expr+'\n')
    p.stdin.flush()
    line=q.get(timeout=6)
    assert line.startswith('JS '),line
    return json.loads(line[3:])

def wait(expr,view='panel'):
    for _ in range(90):
        if js(expr,view):return
        time.sleep(.05)
    raise AssertionError((expr,js('document.body.innerText.slice(0,400)'),js('[active?.url,active?.title,active?.busy,active?.error]')))

def start(*args):
    global p,q,hwnd
    q=queue.Queue()
    p=subprocess.Popen(['../probe/target/debug/gobro.exe','--test',*args],stdin=-1,stdout=-1,text=True,encoding='utf8')
    threading.Thread(target=lambda stream,out:[out.put(line) for line in stream],args=(p.stdout,q),daemon=True).start()
    hwnd=int(q.get(timeout=12).split()[1])
    wait('window.receive&&active&&tabs.length>=1')

def stop():
    u.PostMessageW(hwnd,16,0,0)
    assert p.wait(timeout=6)==0

def visit(path):
    time.sleep(.15);js(f"address.value='{base}{path}';$('bar').requestSubmit()")
    time.sleep(.2)
    wait(f"active.title==='test{path}'&&!active.busy")

if __name__=='__main__':
    try:
        subprocess.run(['ffmpeg','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=15','-t','5','-c:v','libvpx','-deadline','realtime','gen/sample.webm'],check=True)
        start()
        js("run(()=>save({search:'',links:[],hidden:[]}))")
        wait("!settings.search&&!settings.links.length")
        time.sleep(.25)
        js("$('query').value='two words';$('field').requestSubmit()")
        wait("!$('message').hidden")
        assert not Local.seen and js('!active.url')
        js("history.replaceState(null,'','/other.html');call('load').then(()=>window.acl='bad',()=>window.acl='deny');true")
        wait("window.acl==='deny'")
        js("history.replaceState(null,'','/index.html');true")
        visit('/a')
        print('open',js('[active.url,active.back,active.forward]'))
        visit('/b')
        js("$('back').click()")
        wait("active.title==='test/a'&&active.forward")
        js("$('forward').click()")
        wait("active.title==='test/b'&&!active.busy")
        js(f"run(()=>navigate('{base}/redirect'));true")
        wait("active.url.endsWith('/a')&&!active.busy")
        js("history.pushState(null,'','/a#test');true",'site1')
        wait("address.value.endsWith('#test')")
        js("document.title='<b>'+ 'x'.repeat(500);true",'site1')
        wait("active.name.textContent.startsWith('<b>')&&!active.name.children.length&&active.title.length===256")
        js("document.title='';true",'site1')
        wait("!!active.name.textContent")
        js("address.value='draft';address.oninput()")
        for path in ['/c','/d']:
            js("$('plus').click()")
            wait('!active.url')
            visit(path)
        print('tabs',js('tabs.map(t=>t.title)'))
        js("window.result='';window.__TAURI_INTERNALS__.invoke('control',{action:'load',id:0,value:null}).then(()=>result='bad',()=>result='deny');true",'site3')
        wait("result==='deny'",'site3')
        js("let f=document.createElement('iframe');f.src='/frame';document.body.append(f);true",'site3')
        wait("frames[0]?.location.pathname==='/frame'",'site3')
        js("window.blocked=0;for(let w of [frames[0],frames[0].parent])w.__TAURI_INTERNALS__.invoke('control',{action:'load',id:0,value:null}).catch(()=>blocked++);true",'site3')
        wait('blocked===2','site3')
        js("document.querySelector('iframe').remove();location.href='gobro-test19:demo';true",'site3')
        time.sleep(.2)
        assert js("location.pathname==='/d'",'site3')
        js("location.href='http://tauri.localhost/index.html';true",'site3')
        time.sleep(.2)
        assert js("location.pathname==='/d'",'site3')
        times=[]
        edge=js('Math.round(5*devicePixelRatio)')
        for width in range(680,981,30):
            t=time.perf_counter()
            u.MoveWindow(hwnd,40,40,width,540,True)
            rect=(ctypes.c_long*4)()
            u.GetClientRect(hwnd,rect)
            for _ in range(200):
                if js('Math.round(innerWidth*devicePixelRatio)','site3')==rect[2]-2*edge:break
                time.sleep(.003)
            else: raise AssertionError('resize')
            times.append(round((time.perf_counter()-t)*1000))
        print('resize ms',times)
        ctrl(76)
        wait('document.activeElement===address')
        ctrl(84)
        wait('tabs.length===4')
        ctrl(87)
        wait('tabs.length===3&&active.id===3')
        ctrl(9)
        wait('active.id===1')
        assert js("address.value==='draft'")
        js("tabs[2].select.click()")
        wait('active.id===3')
        print('PASS keyboard')

        js("setTimeout(()=>window.open('/auto'),5500);true",'site3')
        time.sleep(5.9)
        assert js("tabs.length===3")
        hit('a')
        wait("tabs.length===4&&active.title==='test/child'")
        ctrl(87)
        wait("active.id===3")
        print('PASS popup')
        js("document.body.insertAdjacentHTML('beforeend','<video id=v muted loop src=/sample.webm></video>');v.onclick=()=>{v.play();v.requestFullscreen()};true",'site3')
        wait('v.readyState>=2','site3')
        hit('video')
        wait("video")
        wait("v.currentTime>0&&!!document.fullscreenElement",'site3')
        key(27)
        wait("!video")
        print('PASS full')
        js("document.querySelector('input').onclick=()=>Notification.requestPermission().then(x=>window.choice=x);true",'site3')
        hit('input')
        wait('!!pending')
        js("$('deny').click()")
        wait("window.choice==='denied'",'site3')
        print('PASS denied')
        hit('input')
        wait('!!pending')
        ctrl(9)
        wait('active.id===1&&!pending&&!sheet.open')
        js("tabs[2].select.click()")
        wait("active.id===3")
        visit_second=server()
        js(f"run(()=>navigate('{visit_second}/e'));true")
        wait("active.title==='test/e'")
        js("document.querySelector('input').onclick=()=>Notification.requestPermission().then(x=>window.choice=x);true",'site3')
        hit('input')
        wait("!!pending&&$('request').textContent.includes('"+visit_second+"')")
        js("$('deny').click()")
        wait("window.choice==='denied'",'site3')
        print('PASS second origin, switch')
        hit('input')
        wait("!!pending")
        js("$('allow').click()")
        wait("window.choice==='granted'",'site3')
        js("$('info').click()")
        wait("sheet.open")
        js("$('revoke').click()")
        wait("window.choice===undefined&&document.readyState==='complete'",'site3')
        js("document.querySelector('input').onclick=()=>Notification.requestPermission().then(x=>window.choice=x);true",'site3')
        hit('input')
        wait("!!pending")
        js("$('deny').click()")
        wait("window.choice==='denied'",'site3')
        print('PASS allow once, reset')
        js(f"run(()=>navigate('{base}/slow'));true")
        wait('active.busy')
        js("$('reload').click()")
        wait("!active.busy&&!active.error")
        print('PASS stop')
        js("$('menu').click()")
        wait("sheet.open")
        assert js("sheet.getBoundingClientRect().right===innerWidth-10&&$('menuPreview').naturalWidth>0")
        click(120,180)
        wait("!sheet.open&&!$('menuPreview').src")
        js("$('menu').click()")
        wait("sheet.open")
        key(9)
        key(27)
        wait("!sheet.open")
        js("run(()=>closeTab(tabs[0]))")
        wait("tabs.length===2&&active.id===3")
        js("document.body.innerHTML='<video id=v muted loop src=/sample.webm></video>';v.onclick=()=>{v.play();v.requestFullscreen()};true",'site3')
        wait('v.readyState>=2','site3')
        hit('video')
        wait('video')
        ctrl(87)
        wait('!video')
        wait('active.id===2')
        js("window.receive(3,{title:'late'});true")
        assert js("active.title!=='late'")
        js("active.node.querySelector('.closeTab').click();true")
        assert p.wait(timeout=6)==0
        start()
        wait("tabs.length===1&&!active.url")
        js("$('links').lastChild.click()")
        wait('sheet.open')
        js("$('name').value='<test>';$('link').value='"+base+"/a';$('shortcut').requestSubmit()")
        wait('settings.links.length===1&&!sheet.open')
        js("run(()=>save({hidden:['clock'],search:'"+base+"/?q={q}'}))")
        wait("$('clock').hidden")
        stop()
        start()
        wait("$('clock').hidden&&settings.links[0][0]==='<test>'&&!!settings.search")
        js("$('links').querySelector('button').click()")
        wait("active.title==='test/a'")
        ctrl(84)
        wait('!active.url')
        js("$('links').querySelector('button+button').click()")
        wait("$('linkActions').matches(':popover-open')")
        js("$('renameLink').click()")
        wait("sheet.open&&$('name').value==='<test>'")
        js("$('name').value='edited';$('shortcut').requestSubmit()")
        wait("settings.links[0][0]==='edited'&&!sheet.open")
        js("$('links').querySelector('button+button').click()")
        wait("$('linkActions').matches(':popover-open')")
        js("$('delete').click()")
        wait("!settings.links.length&&!sheet.open")
        js("$('query').value='a & b';$('field').requestSubmit()")
        wait("active.title==='test/?q=a+%26+b'")
        print('PASS restart, search, settings')
        import tempfile,ssl
        with tempfile.TemporaryDirectory(prefix='gobro-demo-') as tmp:
            folder=Path(tmp)
            openssl=Path.home()/'.local/PortableGit/usr/bin/openssl.exe'
            subprocess.run([openssl,'req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-noenc','-keyout','key.pem','-out','cert.pem','-days','1','-subj','/CN=gobro-lab','-addext','subjectAltName=IP:127.0.0.1'],cwd=tmp,check=True)
            tls=ThreadingHTTPServer(('127.0.0.1',0),Local)
            ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ctx.load_cert_chain(folder/'cert.pem',folder/'key.pem')
            tls.socket=ctx.wrap_socket(tls.socket,server_side=True)
            threading.Thread(target=tls.serve_forever,daemon=True).start()
            js(f"run(()=>navigate('https://127.0.0.1:{tls.server_port}/invalid'));true")
            wait("!!active.error")
            print('TLS',js('[active.url,active.error]'))
            assert js("address.value.endsWith('/invalid')")
            js("$('retry').click()")
            time.sleep(.6)
            wait("active.error&&address.value.endsWith('/invalid')")
            tls.shutdown()
        js("run(()=>save({search:'',hidden:[]}));true")
        wait("!settings.search&&!$('clock').hidden")
        print('PASS')
    finally:
        if p.poll() is None:stop()





