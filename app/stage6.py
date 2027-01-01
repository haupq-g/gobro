"""Debug-only integration checks. Run with a free, unlocked desktop."""
import check as c
from check import js, wait, base, visit, ctrl
from pathlib import Path
import tempfile, os, time, sys, json, sqlite3, contextlib

if not __debug__ or b'gobro-demo-test' not in Path('../probe/target/debug/gobro.exe').read_bytes():
    raise RuntimeError('Use debug build and Python without -O')

windows={}
def select(name):
    c.p,c.q,c.hwnd=windows[name]

def boot(name='A',private=False):
    folder=root/name[0]
    folder.mkdir(exist_ok=True)
    os.environ['TMP']=os.environ['TEMP']=str(folder)
    c.start(*(['--private'] if private else []))
    windows[name]=c.p,c.q,c.hwnd
    wait('recordSession')
    assert js('privateMode')==private

def close(name='A',crash=False):
    select(name)
    if crash:
        c.p.kill()
        c.p.wait()
    else:c.stop()
    del windows[name]

def site(expr,id=1):
    return js(expr,'site'+str(id))

def probe(method,id=1,**params):
    return site('probe:'+method+' '+json.dumps(params),id)

def hit(selector,id=1):
    c.front()
    time.sleep(.35)
    scale=js('devicePixelRatio')
    x,y=site(f"(()=>{{let r=document.querySelector('{selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()",id)
    c.click(x*scale,(y+88)*scale)

def request(id=1):
    site("document.querySelector('input').onclick=()=>Notification.requestPermission().then(x=>window.choice=x);true",id)
    hit('input',id)
    wait('!!pending')

def answer(allow,id=1):
    js("$('allow').click()" if allow else "$('deny').click()")
    wait("window.choice==='granted'" if allow else "window.choice==='denied'",'site'+str(id))
    wait('!sheet.open')

handler=c.Local.do_GET
hits=[]
def serve(self):
    if self.path=='/frame':
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.end_headers()
        self.wfile.write(b"""<script>document.cookie='part=test;Secure;SameSite=None;Partitioned;Path=/';parent.postMessage(document.cookie,'*')</script>""")
        return
    if self.path not in ('/cache','/file'):return handler(self)
    data=self.headers.get('Cookie','').encode()
    self.send_response(200)
    if self.path=='/cache':
        hits.append(data)
        self.send_header('Cache-Control','private, max-age=3600')
    else:
        self.send_header('Content-Disposition','attachment; filename="saved.txt"')
        self.send_header('Content-Type','application/octet-stream')
    self.send_header('Content-Length',str(len(data)))
    self.end_headers()
    self.wfile.write(data)
c.Local.do_GET=serve

def mark(value):
    site(f"document.cookie='key={value}; Max-Age=600; Path=/';localStorage.tag='{value}'")
    site("fetch('/cache').then(r=>r.text()).then(t=>window.cached=t);true")
    wait(f"window.cached==='key={value}'",'site1')

def private():
    values='[document.cookie,localStorage.tag]'
    boot()
    visit('/ordinary')
    mark('regular')
    for crash in (False,True):
        boot('A1',True)
        visit('/secretmarker')
        assert site(values)==['',None],site(values)
        assert js('!closed.length&&!recoverable&&!jobs.size')
        mark('secretmarker')
        request()
        answer(True)
        boot('A2',True)
        visit('/second')
        assert site(values)==['key=secretmarker','secretmarker'],site(values)
        request()
        answer(False)
        close('A1',crash)
        select('A2')
        assert site(values)==['key=secretmarker','secretmarker']
        if not crash:
            site("document.querySelector('a').removeAttribute('target');document.querySelector('a').href='/file'")
            hit('a')
            wait("asking&&sheet.open")
            js("$('directory').value="+json.dumps(str(root))+";$('saveFile').requestSubmit()")
            wait("[...jobs.values()][0]?.status==='Сохранено'")
        close('A2',crash)
        time.sleep(1)
        select('A')
        assert site(values)==['key=regular','regular']
        print('PASS private shared pair', 'crash' if crash else 'normal')
    boot('A1',True)
    visit('/new')
    assert site(values)==['',None]
    close('A1')
    close()
    assert hits==[b'key=regular',b'key=secretmarker',b'key=secretmarker'],hits
    assert (root/'saved.txt').read_text()=='key=secretmarker'
    profile=root/'A/gobro-demo-test'
    time.sleep(1)
    with contextlib.closing(sqlite3.connect(profile/'library.sqlite')) as db:
        assert list(db.execute('select url from visits'))==[(base+'/ordinary',)]
        assert 'secretmarker' not in str(list(db.execute('select * from state')))
    traces=[]
    for f in profile.rglob('*'):
        if f.is_file() and f.stat().st_size<16000000:
            if b'secretmarker' in f.read_bytes():traces.append(f.name)
    print('PASS private restart, cache, history, session and download. Plaintext hits',traces)
    assert not traces

def main():
    global root
    for test in sys.argv[1:]:
        with tempfile.TemporaryDirectory(prefix='gobro6-',delete=False) as tmp:
            root=Path(tmp)
            hits.clear()
            try:
                globals()[test]()
            finally:
                for name in list(windows):close(name)
                # WebView2 can hold BrowserMetrics open after the window exits.
                import shutil
                for attempt in range(31):
                    try:
                        shutil.rmtree(root)
                        break
                    except PermissionError:
                        if attempt==30:raise
                        time.sleep(.5)

def goto(url,id=1):
    js(f"run(()=>navigate('{url}'));true")
    wait(f"active.url==='{url}'&&!active.busy&&!active.error")
    wait("document.readyState==='complete'",'site'+str(id))

other=base.replace('127.0.0.1','localhost')
def cookies():
    for name in 'AB':
        boot(name)
        for i,url in enumerate([base,other]):
            goto(url+'/data')
            mark(name+str(i))
            site("indexedDB.open('sample',1).onsuccess=e=>{e.target.result.close();window.dbReady=true};caches.open('cache1').then(()=>window.cacheReady=true);true")
            wait("window.dbReady&&window.cacheReady",'site1')
            assert probe('Network.getCookies',urls=[url])['cookies'][0]['value']==name+str(i)
            site("document.cookie='third=yes; Secure; SameSite=None; Path=/';document.cookie='session=transient; Path=/'")
        for blocked in (True,False):
            assert probe('Network.setCookieControls',enableThirdPartyCookieRestriction=blocked,disableThirdPartyCookieMetadata=True,disableThirdPartyCookieHeuristics=True)=={}
            for top,child in [(base,other),(other,base)]:
                goto(top+'/policy'+str(blocked))
                site(f"window.onmessage=e=>window.result=e.data;document.body.innerHTML='<iframe src={child}/frame></iframe>'")
                wait("typeof result==='string'",'site1')
                print(name,blocked,top,site('result'))
        goto(other.replace('localhost','sub.localhost')+'/sub')
        site("localStorage.tag='sub';document.cookie='sub=yes;Max-Age=600;Path=/'")
        goto(base+'/data')
    select('A')
    click('info')
    wait("sheet.open")
    click('clearSite')
    wait("!$('clearConfirm').hidden")
    click('keepData')
    wait('!sheet.open')
    assert site('localStorage.tag')=='A0'
    click('info')
    wait('sheet.open')
    click('clearSite')
    wait("!$('clearConfirm').hidden")
    click('clearHttp')
    click('erase')
    wait("$('message').textContent.includes('Данные удалены')")
    for name in 'AB':
        close(name)
        boot(name)
        for i,url in enumerate([base,other]):
            goto(url+'/data')
            values=site('[document.cookie,localStorage.tag]')
            site("Promise.all([indexedDB.databases(),caches.keys()]).then(([db,cache])=>window.storage=[db.length,cache.length]);true")
            wait('!!window.storage','site1')
            counts=site('window.storage')
            print(name,i,values,'databases and caches',counts)
            assert counts==([0,0] if name=='A' and i==0 else [1,1])
            assert values==(['',None] if name=='A' and i==0 else ['key='+name+str(i),name+str(i)])
        goto(other.replace('localhost','sub.localhost')+'/sub')
        assert site('localStorage.tag')=='sub'
        goto(base+'/cacheCheck')
        site("fetch('/cache').then(r=>r.text()).then(t=>window.cacheCheck=t);true")
        wait("typeof window.cacheCheck==='string'",'site1')
        assert site('window.cacheCheck')==('' if name=='A' else 'key=B0')
        print('PASS HTTP cache after restart',name)
        close(name)

def click(id):
    js(f"$('{id}').click();true")

def rights():
    boot()
    visit('/one')
    request()
    answer(True)
    ctrl(84)
    wait('active.id===2')
    goto(other+'/two',2)
    request(2)
    answer(True,2)
    ctrl(9)
    wait('active.id===1')
    click('info')
    wait("!$('revoke').hidden&&$('grants').textContent.includes('уведомления')")
    click('revoke')
    wait("window.choice===undefined&&document.readyState==='complete'",'site1')
    assert site('window.choice',2)=='granted'
    request()
    answer(False)
    boot('B')
    visit('/one')
    request()
    answer(False)
    close('B')
    close()
    boot()
    visit('/one')
    request()
    answer(False)
    print('PASS two origins, revoke, deny, neighbour and restart')
    close()

def search():
    boot()
    visit('/search')
    site("document.body.innerHTML='<input>Ёж ёж Ёж';document.querySelector('input').focus()")
    ctrl(70)
    wait("document.activeElement===$('term')")
    def term(s):
        js(f"$('term').value='{s}';$('term').oninput();true")
        time.sleep(.5)
        print('find',js("[$('matches').textContent,$('message').textContent]"))
    term('Ёж')
    wait("$('matches').textContent.endsWith('из 3')")
    first=js("$('matches').textContent")
    c.key(13)
    time.sleep(.3)
    print('next',js("$('matches').textContent"))
    assert js("$('matches').textContent")!=first
    click('prior')
    wait(f"$('matches').textContent==='{first}'")
    term('пусто')
    wait("$('matches').textContent==='Не найдено'")
    c.key(27)
    wait("$('finder').hidden")
    scale=js('devicePixelRatio')
    original=site('devicePixelRatio')
    ctrl(187)
    assert site('devicePixelRatio')>original and js('devicePixelRatio')==scale
    ctrl(84)
    wait('active.id===2')
    goto(other+'/zoom',2)
    assert site('devicePixelRatio',2)==original
    js("run(async()=>{for(let i=0;i<18;i++)await key('larger')});true")
    wait("$('resetZoom').textContent==='200%'")
    js("run(async()=>{for(let i=0;i<18;i++)await key('smaller')});true")
    wait("$('resetZoom').textContent==='50%'")
    ctrl(48)
    wait(f'devicePixelRatio==={original}','site2')
    ctrl(9)
    wait('active.id===1')
    ctrl(48)
    wait(f'devicePixelRatio==={original}','site1')
    print('PASS search, previous, next, escape, zoom, reset, two tabs')
    close()

def output():
    import base64, io
    from pypdf import PdfReader
    from PIL import ImageGrab
    boot()
    visit('/printing')
    site("""document.body.innerHTML='<h1>Gobro Print</h1><canvas width=90 height=60></canvas><iframe srcdoc="Nested Frame"></iframe>';let canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,90,60);let img=new Image();img.src=canvas.toDataURL();canvas.replaceWith(img);true""")
    time.sleep(.5)
    pdf=base64.b64decode(probe('Page.printToPDF',printBackground=True)['data'])
    reader=PdfReader(io.BytesIO(pdf))
    text=''.join(p.extract_text() for p in reader.pages)
    print('PDF',text,len(reader.pages[0].images))
    assert 'Gobro Print' in text and 'Nested Frame' in text and len(reader.pages[0].images)
    def dialog():
        click('menu')
        wait("sheet.open&&!$('actions').hidden")
        click('pdf')
        wait("sheet.open&&!$('saveFile').hidden")
    def save(path):
        js("$('filename').value='out.pdf';$('directory').value="+json.dumps(str(path))+";$('problem').textContent='';$('saveFile').requestSubmit()")
    dialog()
    c.key(27)
    wait('!sheet.open')
    assert not (root/'out.pdf').exists()
    dialog()
    save(root/'missing')
    wait("!!$('problem').textContent")
    save(root)
    wait("!sheet.open&&$('message').textContent==='PDF сохранён'")
    saved=(root/'out.pdf').read_bytes()
    check=PdfReader(io.BytesIO(saved))
    assert 'Nested Frame' in check.pages[0].extract_text() and len(check.pages[0].images)
    dialog()
    save(root)
    wait("$('problem').textContent.includes('существует')")
    c.key(27)
    wait('!sheet.open')
    assert (root/'out.pdf').read_bytes()==saved and not (root/'missing/out.pdf').exists()
    print('PASS native PDF, cancel, conflict and missing directory')
    archive=probe('Page.captureSnapshot',format='mhtml')['data']
    assert 'Gobro Print' in archive and 'Nested Frame' in archive
    print('PASS MHTML',len(archive))
    c.front()
    ctrl(80)
    time.sleep(2)
    rect=c.wt.RECT()
    c.u.GetWindowRect(c.hwnd,c.ctypes.byref(rect))
    ImageGrab.grab((rect.left+10,rect.top+36,rect.right-10,rect.bottom-10)).resize((680,450)).save('gen/preview.png')
    c.key(27)
    time.sleep(.5)
    assert not list(root.glob('*.pdf'))[1:]
    close()

def context():
    boot()
    visit('/targets')
    js('run(async()=>{await create();await choose(tabs[0])});true')
    wait('tabs.length===2&&active.id===1')
    site("""document.body.innerHTML='<p>Текст</p><a href="/abc">Ссылка</a><img width=32 height=32 alt="Рисунок" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><input value="demo">';document.oncontextmenu=e=>window.target=e.target.tagName;true""")
    before=c.u.GetClipboardSequenceNumber()
    for tag in ('p','a','img','input','body'):
        xy=site(f"(()=>{{const r=document.querySelector('{tag}').getBoundingClientRect();return [r.x+3,r.y+3]}})()")
        if tag=='body':xy=[340,200]
        if tag=='p':site("getSelection().selectAllChildren(document.querySelector('p'));true")
        c.front()
        scale=js('devicePixelRatio')
        edge=0 if js("document.body.classList.contains('expanded')") else 5
        pt=c.wt.POINT(int((xy[0]+edge)*scale),int((xy[1]+88)*scale))
        c.u.ClientToScreen(c.hwnd,c.ctypes.byref(pt))
        assert c.u.GetAncestor(c.u.WindowFromPoint(pt),2)==c.hwnd
        c.u.SetCursorPos(pt.x,pt.y)
        time.sleep(.15)
        c.u.mouse_event(8,0,0,0,0)
        c.u.mouse_event(16,0,0,0,0)
        time.sleep(.2)
        menu=c.u.WindowFromPoint(c.wt.POINT(pt.x+18,pt.y+18))
        name=c.ctypes.create_unicode_buffer(128)
        c.u.GetClassNameW(menu,name,128)
        assert name.value.startswith('Chrome_WidgetWin_') and c.u.GetAncestor(menu,2)!=c.hwnd,tag
        c.u.keybd_event(27,0,0,0)
        c.u.keybd_event(27,0,2,0)
        time.sleep(.2)
        wait(f"window.target==='{tag.upper()}'",'site1')
        assert site('document.hasFocus()')
    assert c.u.GetClipboardSequenceNumber()==before
    site("window.denials=0;for(const action of ['page','newPrivate','browse'])window.__TAURI_INTERNALS__.invoke('control',{action,id:1,value:{cmd:'print'}}).catch(()=>denials++);true")
    wait('denials===3','site1')
    ctrl(87)
    wait('active.id!==1')
    js("call('page',1,{cmd:'print'}).catch(()=>window.rejected=true);true")
    wait('window.rejected')
    print('PASS five context targets, focus, clipboard unchanged, IPC rejected and stale tab')
    close()

def access():
    boot()
    for width,height in [(1140,740),(540,430)]:
        c.u.SetWindowPos(c.hwnd,0,20,20,width,height,4)
        time.sleep(.4)
        js("document.documentElement.style.fontSize='18px';true")
        ax=js('probe:Accessibility.getFullAXTree {}')
        names=[n['name']['value'] for n in ax['nodes'] if n['role']['value'] in ('button','combobox','textbox','tab')]
        print('AX',width,names)
        assert all(n in names for n in ('Меню','Адрес','Обновить','Назад','Закрыть вкладку'))
        assert js("document.documentElement.scrollWidth<=innerWidth&&$('bar').clientWidth>100")
        print('text',js("[innerWidth,innerHeight,getComputedStyle(address).fontSize,document.documentElement.lang,matchMedia('(prefers-reduced-motion: reduce)').matches,address.spellcheck]"))
        c.key(121)
        wait("sheet.open&&document.activeElement===$('newPrivate')")
        assert js("sheet.scrollWidth<=sheet.clientWidth")
        c.key(27)
        wait('!sheet.open')
        ctrl(76)
        wait("document.activeElement===address")
        ctrl(84)
        wait('tabs.length===2')
        ctrl(9)
        wait('active===tabs[0]')
        ctrl(87)
        wait('tabs.length===1')
        c.u.keybd_event(16,42,0,0)
        try:ctrl(84)
        finally:c.u.keybd_event(16,42,2,0)
        wait('tabs.length===2')
        ctrl(87)
        wait('tabs.length===1')
    visit('/keyboard')
    view=js('active.id')
    site("document.body.innerHTML='<button autofocus>Право</button>';document.querySelector('button').onclick=()=>Notification.requestPermission().then(x=>window.choice=x);document.querySelector('button').focus();true",view)
    time.sleep(.5)
    print('focus',site('[document.activeElement.tagName,document.hasFocus()]',view))
    c.key(13)
    wait("pending&&document.activeElement===$('deny')")
    c.key(13)
    wait("window.choice==='denied'&&document.hasFocus()",'site'+str(view))
    ctrl(70)
    wait("document.activeElement===$('term')")
    c.key(27)
    wait("document.hasFocus()",'site'+str(view))
    for code in (72,74,68,121):
        if code==121:c.key(code)
        else:ctrl(code)
        wait('sheet.open')
        c.key(27)
        wait('!sheet.open')
        wait("document.hasFocus()",'site'+str(view))
    for button,panel in [('pdf','saveFile'),('books','library'),('reading','library'),('look','appearance'),('launch','launchForm'),('engine','provider')]:
        c.key(121)
        wait("sheet.open&&document.activeElement===$('newPrivate')")
        for _ in range(24):
            if js('document.activeElement.id')==button:break
            c.front()
            c.u.keybd_event(9,15,0,0)
            c.u.keybd_event(9,15,2,0)
            time.sleep(.07)
        assert js('document.activeElement.id')==button,button
        c.key(13)
        wait(f"sheet.open&&!$('{panel}').hidden")
        c.key(27)
        wait('!sheet.open')
        wait("document.hasFocus()",'site'+str(view))
    print('PASS keyboard menu, tabs, restore, address, deny, search, focus, PDF, books, reading, appearance, startup and provider')
    close()

def contrast(backgrounds=False):
    import re
    def luminance(rgb):
        if rgb.startswith('color(srgb'):
            channels=list(map(float,rgb[11:-1].split()))
        else:channels=[int(n)/255 for n in re.findall(r'\d+',rgb)[:3]]
        return sum(w*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)
                   for w,v in zip((.2126,.7152,.0722),channels))
    boot()
    sizes=[(1140,740,1),(760,520,1.25),(500,390,1.5)]
    for hero,(width,height,scale) in zip(('juggernaut','axe','crystal_maiden'),sizes):
        if backgrounds:
            js(f"localStorage.setItem('portrait','{hero}');run(loadPortrait);true")
            wait(f"currentHero==='{hero}'&&clip.readyState>=2&&!clip.paused&&hasVideoFrame")
            time.sleep(.5)
            print('active background',hero)
        def emulate(method,**args):
            assert js('probe:Emulation.'+method+' '+json.dumps(args))=={}
        emulate('setDeviceMetricsOverride',width=width,height=height,deviceScaleFactor=scale,mobile=False)
        wait(f'innerWidth==={width}&&devicePixelRatio==={scale}')
        js("document.documentElement.style.fontSize='18px';true")
        ctrl(76)
        wait('document.activeElement===address')
        assert js("getComputedStyle($('bar')).boxShadow!=='none'")
        c.key(121)
        wait("document.activeElement===$('newPrivate')")
        assert js("getComputedStyle(document.activeElement).outlineStyle==='solid'")
        assert js("sheet.scrollWidth<=sheet.clientWidth&&[...$('actions').querySelectorAll('button')].every(b=>b.scrollHeight<=b.clientHeight+1)")
        ratios=[]
        for fg,bg in [('address',"$('bar')"),("$('newPrivate')",'sheet'),("document.querySelector('kbd')",'sheet'),("$('query')","$('field')")]:
            layer=",'::before'" if fg in ('address',"$('query')") else ''
            a,b=js(f"[getComputedStyle({fg}).color,getComputedStyle({bg}{layer}).backgroundColor]")
            x,y=sorted([luminance(a),luminance(b)])
            ratios.append(round((y+.05)/(x+.05),2))
        assert min(ratios)>=4.5,ratios
        c.key(27)
        wait('!sheet.open')
        emulate('setEmulatedMedia',features=[{'name':'forced-colors','value':'active'},{'name':'prefers-reduced-motion','value':'reduce'}])
        ctrl(76)
        wait("matchMedia('(forced-colors: active)').matches&&document.activeElement===address")
        assert js("getComputedStyle($('bar')).outlineStyle==='solid'")
        assert js("(()=>{active.icon.classList.add('busy');const name=getComputedStyle(active.icon).animationName;active.icon.classList.remove('busy');return name==='none'})()")
        print('PASS emulated',width,height,scale,'focus, forced colors, reduced motion, contrast',ratios)
        emulate('setEmulatedMedia',features=[])
    close()

def rows():
    boot()
    visit('/history-only')
    ctrl(84)
    wait('!active.url')
    js("run(()=>save({frequent:true,links:[]}));true")
    wait("settings.frequent")
    count="document.querySelectorAll('#shortcuts [data-tile]').length"
    assert js(count)==0
    height=js("inventory.offsetHeight")
    for i in range(25):
        js("$('links').lastChild.click();true")
        wait("sheet.open&&!$('shortcut').hidden")
        js(f"$('name').value='Site {i}';$('link').value='{base}/{i}';$('shortcut').requestSubmit();true")
        wait(f"!sheet.open&&{count}==={i+1}")
        if i==4:assert js("inventory.offsetHeight")==height
        if i==5:assert js("inventory.offsetHeight")>height
    assert js("$('links').lastChild.getBoundingClientRect().bottom<=inventory.getBoundingClientRect().bottom")
    close()
    boot()
    wait(count+"===25")
    assert js("settings.links.every(([name],i)=>name==='Site '+i)&&!!document.querySelector('#links button.link')")
    close()
    print('PASS 25 manual links, growth, restart and history exclusion')

def reorder():
    boot()
    js("run(()=>save({links:['A','B','C'].map((n,i)=>[n,'http://127.0.0.1:1/'+i])}));true")
    wait("document.querySelectorAll('#links .more').length===3")
    order="[...document.querySelectorAll('#links div.link')].sort((a,b)=>a.offsetLeft-b.offsetLeft).map(t=>t.firstChild.title).join('')"
    c.front()
    scale=js('devicePixelRatio')
    a,b=js("[0,2].map(i=>{let r=document.querySelectorAll('#links div.link')[i].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})")
    pt=c.wt.POINT()
    c.u.ClientToScreen(c.hwnd,c.ctypes.byref(pt))
    def move(n):
        c.u.SetCursorPos(pt.x+round((a[0]+(b[0]-a[0])*n)*scale),pt.y+round(a[1]*scale))
        time.sleep(.04)
    move(0)
    assert c.u.GetForegroundWindow()==c.hwnd
    c.u.mouse_event(2,0,0,0,0)
    try:
        for i in range(1,17):move(i/16)
    finally:c.u.mouse_event(4,0,0,0,0)
    time.sleep(.4)
    print('order',js(order),js('tileOrder()'))
    assert js(order)=='CBA' and js('!active.url')
    close()
    boot()
    wait("document.querySelectorAll('#links .more').length===3")
    assert js(order)=='CBA'
    js("document.querySelectorAll('#links .more')[1].click();true")
    click('delete')
    wait('settings.links.length===2')
    assert js(order)=='CA'
    close()
    print('PASS drag swap, restart and delete')

def inventory():
    boot()
    js("run(()=>save({links:[['Example','http://127.0.0.1:1/']]}));true")
    wait("!!document.querySelector('#links .more')")
    def menu():
        js("document.querySelector('#links .more').click();true")
        wait("linkActions.matches(':popover-open')")
        assert js("linkActions.getBoundingClientRect().right<=innerWidth")
    menu()
    click('renameLink')
    wait("sheet.open&&$('name').value==='Example'")
    js("$('name').value='New';$('shortcut').requestSubmit();true")
    wait("!sheet.open&&settings.links[0][0]==='New'")
    click('custom')
    wait("sheet.open&&!$('appearance').hidden")
    assert js("$('homeGlow').checked&&!$('blackRight').checked")
    js("$('homeGlow').click();$('blackRight').click();true")
    wait("sheet.open&&portraitTone==='#000'&&getComputedStyle($('home')).backgroundImage==='none'")
    dark="getComputedStyle(document.querySelector('header')).backgroundColor==='rgb(9, 9, 10)'"
    assert js("(()=>{const t=$('headerTint'),ctx=t.getContext('2d');return t.width===canvas.width&&t.clientWidth===canvas.clientWidth&&ctx.getImageData(0,0,1,1).data[3]===255&&ctx.getImageData(t.width-1,0,1,1).data[3]===0})()")
    surfaces="[getComputedStyle($('field'),'::before').backgroundColor,getComputedStyle($('shortcuts')).backgroundColor,getComputedStyle(document.querySelector('#links .link'),'::before').backgroundColor]"
    neutral=['rgb(16, 16, 17)','rgb(37, 37, 39)','rgb(17, 17, 18)']
    assert js(dark) and js(surfaces)==neutral,js(surfaces)
    js("$('blackRight').click();true")
    assert not js(dark) and all(a!=b for a,b in zip(js(surfaces),neutral))
    js("$('blackRight').click();true")
    click('pixelHeader')
    wait("!strip.clientWidth&&!clip.paused")
    click('dismiss')
    wait('!sheet.open')
    close()
    boot()
    wait("hasVideoFrame")
    assert js("!strip.clientWidth")
    click('custom')
    wait("sheet.open&&!$('pixelHeader').checked")
    click('pixelHeader')
    wait("strip.clientWidth&&strip.height")
    click('dismiss')
    wait('!sheet.open')
    js("window.beforeTint=strip.toDataURL();true")
    wait("strip.toDataURL()!==beforeTint")
    assert js('''(()=>{
      const draw=CanvasRenderingContext2D.prototype.drawImage,rows=[];
      try{
        CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
          if(src===clip)rows.push([this.getTransform().d,...args]);
          return draw.call(this,src,...args)
        };
        drawPortrait()
      }finally{CanvasRenderingContext2D.prototype.drawImage=draw}
      const [body,top]=rows;
      return body[0]===1&&top[0]===1&&body[1]===top[1]&&body[2]+strip.height===top[2]&&body[3]===top[3]&&body[4]===top[4]&&top[4]>=shade.height+strip.height
    })()'''.replace('\n',' '))
    print('PASS toggle, persistence, animated header and continuous unmirrored crop')
    assert js("getComputedStyle($('home')).backgroundImage==='none'&&getComputedStyle($('home')).backgroundColor==='rgb(0, 0, 0)'")
    assert js("pixels.getImageData(canvas.width-1,0,1,canvas.height).data.every((v,i)=>v===(i%4===3?255:0))")
    assert js(surfaces)==neutral
    assert js("settings.links[0][0]==='New'")
    menu()
    click('delete')
    wait("!settings.links.length&&!document.querySelector('#links .more')")
    print('PASS menu, rename, restart, flat black background, seam and delete')
    close()

def backgrounds():
    contrast(True)

def portrait():
    import base64
    boot()
    for w,h in [(1140,740),(540,430)]:
        c.u.SetWindowPos(c.hwnd,0,20,20,w,h,4)
        time.sleep(.5)
        assert js("$('home').scrollWidth===$('home').clientWidth")
        assert js("$('portrait').getBoundingClientRect().right<$('field').getBoundingClientRect().left")
        assert js("$('clock').getBoundingClientRect().bottom<$('wordmark').getBoundingClientRect().top&&$('wordmark').getBoundingClientRect().bottom<$('field').getBoundingClientRect().top&&$('field').getBoundingClientRect().bottom<$('shortcuts').getBoundingClientRect().top")
        data=js('probe:Page.captureScreenshot {"format":"png"}')
        Path(f'gen/home-{w}.png').write_bytes(base64.b64decode(data['data']))
        click('homeBooks')
        wait("sheet.open&&section==='book'")
        c.key(27)
        wait('!sheet.open')
    js("run(()=>save({hidden:['background','links','clock']}));true")
    wait("$('shortcuts').hidden&&$('clock').hidden&&!$('home').className")
    close()
    print('PASS portrait, layouts, bookmarks, hidden blocks')

def private_start():
    folder=root/'startup'
    folder.mkdir()
    os.environ['TMP']=os.environ['TEMP']=str(folder)
    for url in ('file:///blocked','https://ipc.localhost/', 'https://127.0.0.1:1/'):
        c.start('--private',url)
        try:
            wait('recordSession')
            if url.startswith('https://127.'):
                wait("active.url.startsWith('https://127.0.0.1:1/')")
            else:assert js('!active.url')
            assert js("privateMode&&$('shortcuts').hidden&&!$('incognito').hidden")
        finally:c.stop()
        time.sleep(.6)
    print('PASS private startup, denied file and internal URL')

def pixels():
    boot()
    time.sleep(1)
    print('player',js("[currentHero,clip.readyState,clip.error?.message,clip.currentTime,canvas.width,canvas.height,getComputedStyle(address).fontFamily,document.fonts.check('500 14px Manrope','Браузер')]"))
    wait("clip.readyState>=2&&!clip.paused&&clip.currentTime>0")
    assert js("clip.loop&&clip.muted&&clip.playbackRate===1&&shade.width<canvas.clientWidth/2&&getComputedStyle(canvas).imageRendering==='pixelated'")
    assert js("document.fonts.check('500 14px Manrope','Браузер')&&getComputedStyle(address).fontFamily.startsWith('Manrope')")
    assert js("new Set(shade.getContext('2d').getImageData(0,0,shade.width,shade.height).data.filter((_,i)=>i%4===3)).size>=6")
    tone=js("backdrop")
    colors="[getComputedStyle($('shortcuts')).backgroundColor,getComputedStyle($('field')).backgroundColor,$('headerTint').toDataURL(),getComputedStyle($('wordmark')).color]"
    initial=js(colors)
    print('palette',tone,js("palette.length"))
    assert js("palette.length>0")
    assert js("shade.getContext('2d').getImageData(0,shade.height-1,Math.floor(shade.width/3),1).data.every(v=>v===0)")
    edge_matches="""(()=>{const bg=getComputedStyle($('home')).backgroundColor.match(/[0-9]+/g).map(Number);
        const edge=pixels.getImageData(canvas.width-1,0,1,canvas.height).data;
        return edge.every((v,i)=>v===(i%4===3?255:bg[i%4]))})()""".replace('\n',' ')
    assert js(edge_matches)
    first=js("clip.currentTime")
    time.sleep(.5)
    assert js('clip.currentTime')!=first and js('backdrop')==tone
    click('custom')
    wait("sheet.open&&!$('appearance').hidden")
    before=js('clip.currentTime')
    time.sleep(.45)
    assert js('!clip.paused') and js('clip.currentTime')!=before
    print('choices',js("$('hero').options.length"))
    assert js("$('hero').value==='juggernaut'")
    js("$('hero').value='axe';$('hero').onchange();true")
    wait("sheet.open&&currentHero==='axe'&&!$('fetchHero').hidden&&hasVideoFrame&&!clip.paused")
    assert js("currentHero==='axe'&&!heroPreview.src")
    assert js("(()=>{const dark=document.createElement('canvas');dark.getContext('2d').fillRect(0,0,300,150);tintPortrait(dark);return !palette.length&&backdrop===neutralTone})()")
    assert js(edge_matches)
    js("tintPortrait(clip);true")
    assert js('palette.length>0&&backdrop!==neutralTone')
    js("portraitCache().then(c=>c.keys()).then(k=>window.beforeCount=k.length);true")
    wait("window.beforeCount===0")
    click('fetchHero')
    wait("heroPreview.readyState>=2&&heroPreview.paused&&!$('applyHero').disabled")
    assert js("$('heroCard').hidden")
    assert js("currentHero==='axe'&&!clip.paused")
    js("portraitCache().then(c=>c.keys()).then(k=>window.afterCount=k.length);true")
    wait("window.afterCount===1")
    click('applyHero')
    wait("!sheet.open&&currentHero==='axe'&&clip.readyState>=2&&!clip.paused")
    print('tones',tone,js('backdrop'))
    assert js('backdrop')!=tone
    assert all(a!=b for a,b in zip(initial,js(colors)))
    assert js(edge_matches)
    visit('/test')
    wait("!clip.paused&&strip.height")
    js("window.beforeTint=strip.toDataURL();true")
    wait("strip.toDataURL()!==beforeTint")
    print('PASS moving header over site')
    site("""document.body.innerHTML='<p style="font-family:serif">Браузер</p><pre><code><span>function</span></code></pre><i class="icon" style="font-family: fantasy">X</i>';document.fonts.ready.then(()=>document.fonts.load('500 16px "Gobro Manrope"','Браузер')).then(v=>window.fontCount=v.length);true""")
    wait("window.fontCount===1",'site1')
    families=site("['p','code span','i'].map(tag=>getComputedStyle(document.querySelector(tag)).fontFamily)")
    print('site fonts',families)
    assert 'Gobro Manrope' in families[0] and 'monospace' in families[1] and families[2]=='fantasy'
    site("window.__TAURI_INTERNALS__.invoke('portrait',{hero:'axe'}).then(()=>window.denied=false,()=>window.denied=true);true")
    wait('window.denied===true','site1')
    ctrl(84)
    wait("!active.url&&!clip.paused")
    close()
    boot()
    wait("currentHero==='axe'&&clip.readyState>=2")
    click('custom')
    wait("sheet.open&&!$('appearance').hidden")
    wait("heroPreview.readyState>=2&&heroPreview.paused")
    assert js("$('heroCard').hidden")
    js("$('hero').value='';$('hero').onchange();true")
    wait("!heroPreview.src&&!$('applyHero').disabled")
    click('applyHero')
    wait("!sheet.open&&currentHero===''&&clip.paused&&!clip.src")
    print('PASS local playback, pixel grid, font, selection, restart, pause, IPC and static fallback')
    close()

def loop():
    boot()
    wait('hasVideoFrame&&!clip.paused')
    assert js('clip.loop')
    js("""(()=>{const draw=pixels.drawImage.bind(pixels);let previous,stamp=0;
        window.stats={poster:0,loops:0,max:0,seam:0,blended:0};
        pixels.drawImage=(src,...args)=>{
          draw(src,...args);
          if(src===still)stats.poster++;
          if(pixels.globalAlpha!==1)stats.blended++;
          if(src!==shade)return;
          const now=clip.currentTime;
          if(now<stamp)stats.loops++;
          const data=pixels.getImageData(0,0,canvas.width,canvas.height).data;
          if(previous){
            let diff=0;
            for(let i=0;i<data.length;i++)diff+=Math.abs(previous[i]-data[i]);
            diff/=data.length;
            stats.max=Math.max(stats.max,diff);
            if(now<stamp)stats.seam=Math.max(stats.seam,diff)
          }
          previous=data;stamp=now
        };return true})()""".replace('\n',' '))
    time.sleep(js('clip.duration')*2+.6)
    result=js('stats')
    print('loop',result)
    assert result['loops']>=2 and result['poster']==0 and result['max']>0 and result['blended']==0
    close()

if __name__=='__main__':main()
