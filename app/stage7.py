"""Run with the debug executable. All sites and profiles are local test fixtures."""
import base64, json, tempfile, time
from pathlib import Path
import stage6 as s
from check import js, wait, ctrl, visit, base, Local
from stage6 import boot, close, goto, site

def run(code):
    js("window.finished=false;run(async()=>{"+code+";window.finished=true});true")
    wait('window.finished')

def tools():
    js("active.node.dispatchEvent(new MouseEvent('contextmenu'));true")
    wait("sheet.open&&!$('tabTools').hidden")

def group(name):
    tools()
    js(f"$('groupName').value={json.dumps(name)};$('groupForm').requestSubmit();true")
    wait('!sheet.open')

def capture(width):
    js('probe:Emulation.setDeviceMetricsOverride '+json.dumps(dict(width=width,height=740 if width>600 else 430,deviceScaleFactor=1,mobile=False)))
    wait(f"innerWidth==={width}")
    time.sleep(.35)
    assert js("document.documentElement.scrollWidth<=innerWidth&&$('bar').clientWidth>120")
    assert js("$('wordmark').clientWidth===(innerHeight>690?158:112)&&$('closeWindow').getBoundingClientRect().right<=innerWidth&&$('closeWindow').getBoundingClientRect().bottom===active.node.getBoundingClientRect().bottom")
    assert js("['bar','field','shortcuts','custom','homeBooks'].every(id=>getComputedStyle($(id)).borderRadius==='6px')")
    assert js("$('field').offsetWidth===$('shortcuts').offsetWidth")
    assert js("getComputedStyle($('shortcuts')).gridTemplateColumns.split(' ').length") == (6 if width==1140 else 3)
    png=js('probe:Page.captureScreenshot {"format":"png"}')
    Path(f'../probe/target/81-{width}.png').write_bytes(base64.b64decode(png['data']))

def tabs():
    boot()
    visit('/one')
    assert js("getComputedStyle(active.icon).backgroundImage==='none'&&!!active.icon.querySelector('svg')")
    site("document.querySelector('input').value='keep'")
    run('await create()')
    visit('/two')
    tools()
    js("$('pin').click()")
    wait("!sheet.open&&tabs[0]===active&&active.pinned")
    run('moveTab(active,1)')
    assert js('tabs[0].id===2')
    group('Проект')
    ctrl(77)
    wait('active.muted')
    run('await choose(tabs[1])')
    assert not js('!!active.muted')
    assert site("document.querySelector('input').value")=='keep'
    group('Проект')
    run('await create()')
    js("$('query').focus()")
    for w in [1140,540]:capture(w)
    s.c.u.keybd_event(16,42,0,0)
    try:ctrl(65)
    finally:s.c.u.keybd_event(16,42,2,0)
    wait("sheet.open&&document.activeElement===$('tabQuery')")
    js("$('tabQuery').value='ПРОЕКТ';$('tabQuery').oninput();true")
    assert js("$('tabResults').childElementCount===2")
    js("$('tabQuery').value='/two';$('tabQuery').oninput();$('tabPicker').requestSubmit();true")
    wait('!sheet.open&&active.id===2')
    ctrl(77)
    wait('!active.muted')
    run("await key('close');await key('restore')")
    wait("tabs[0]===active&&active.pinned&&active.group==='Проект'&&!active.busy")
    run("await call('options',0,{mode:'last'})")
    wait("lastSnapshot.includes('Проект')")
    close()
    boot()
    wait("active===tabs[0]&&active.pinned&&tabs.length===3&&tabs[1].group==='Проект'")
    close(crash=True)
    time.sleep(.6)
    boot()
    wait("sheet.open&&!$('recovery').hidden")
    js("$('recover').click()")
    wait("active===tabs[0]&&active.pinned&&tabs.length===3&&tabs[1].group==='Проект'")
    tools()
    js("$('dissolve').click()")
    wait("!sheet.open&&tabs.every(t=>!t.group)")
    tools()
    js("$('pin').click()")
    wait('!sheet.open&&!active.pinned')
    print('PASS pins, groups, mute, keyboard tab search, preserved field, reopen, clean and crash recovery')
    run('await choose(tabs[2]);await appearance()')
    assert js("!$('showFrequent')")
    run("await save({frequent:true,links:[]});await display()")
    assert js("!document.querySelector('#shortcuts [data-tile]')")
    assert js("$('shortcuts').querySelectorAll('.emptySlot').length===5")
    assert js("getComputedStyle($('shortcuts')).gridTemplateColumns.split(' ').length===6")
    assert js("getComputedStyle($('shortcuts')).gridTemplateRows.split(' ').length===1")
    assert js("getComputedStyle($('field')).boxShadow==='none'&&getComputedStyle(active.node,'::before').borderRadius==='6px'")
    run("for(const r of await call('history',0,{query:''}))await call('forget',r.id);await display()")
    assert js("!document.querySelector('#shortcuts [data-tile]')")
    print('PASS history excluded from shortcuts')
    close()

def home():
    boot('C')
    wait("!!$('links').lastChild")
    js("$('menu').click();true")
    wait("sheet.open&&!$('actions').hidden")
    menuColor=js("getComputedStyle(sheet).backgroundColor")
    assert js("[...document.querySelectorAll('#actions>button')].every(b=>b.querySelector('svg.glyph path')?.getAttribute('d')?.startsWith('M'))")
    run('await dismiss()')
    assert js("getComputedStyle($('links').lastChild,'::after').borderStyle==='dashed'")
    colors=[]
    for accent in js("Array.from($('palette').options,o=>o.value)"):
        js(f"applyPalette('{accent}');true")
        time.sleep(.25)
        colors.append(js("['header','.top','#shortcuts','#custom','#homeBooks'].map(s=>getComputedStyle(document.querySelector(s)).backgroundColor)"))
    assert all(len(set(values))==len(colors) for values in zip(*colors))
    js("applyPalette('');true")
    assert js("quick.value==='Brave'&&settings.search==='https://search.brave.com/search?q={q}'")
    run("window.results=await Promise.all(['Brave','Google','Яндекс','DuckDuckGo','Startpage'].map(engine=>call('quickSearch',0,{engine,input:'a & b'})))")
    assert js("results")==['https://search.brave.com/search?q=a+%26+b','https://www.google.com/search?q=a+%26+b',
        'https://yandex.ru/search/?text=a+%26+b','https://duckduckgo.com/?q=a+%26+b','https://www.startpage.com/sp/search?query=a+%26+b']
    assert js("siteInfo('https://app.tuta.com').key===siteInfo('https://tuta.com').key")
    assert js("siteButton('https://www.youtube.com','www.youtube.com').title==='YouTube'")
    before=js("getComputedStyle($('shortcuts')).backgroundColor")
    js("quick.value='Google';quick.onchange();$('custom').click();true")
    wait("sheet.open")
    assert js("getComputedStyle(sheet).backgroundColor")==menuColor
    assert js("getComputedStyle(sheet).animationName===(motion.matches?'none':'settings-in')")
    js("$('palette').value='#bf98ff';$('hero').value='';$('hero').onchange();true")
    wait("!$('applyHero').disabled")
    js("$('appearance').requestSubmit();true")
    wait("!sheet.open&&localStorage.getItem('accent')==='#bf98ff'")
    assert js("getComputedStyle($('shortcuts')).backgroundColor")!=before
    close('C')
    boot('C')
    assert js("quick.value==='Google'&&settings.search.includes('search.brave.com')&&document.documentElement.style.getPropertyValue('--accent')==='#bf98ff'")
    js("active.node.querySelector('.closeTab').click();true")
    assert s.c.p.wait(timeout=6)==0
    del s.windows['C']
    print('PASS search, tile labels, accent, last tab')

def filtering():
    boot('B')
    goto(s.other+'/origin')
    def rules(enabled,exception=''):
        run("await dialog('rules','Фильтрация')")
        js(f"$('enabled').checked={json.dumps(enabled)};$('hosts').value='127.0.0.1';$('exceptions').value='{exception}';$('rules').requestSubmit();true")
        wait("!sheet.open")
    def fetch(expected):
        before=Local.seen.count('/ad')
        site(f"window.done=false;fetch('{base}/ad',{{mode:'no-cors',cache:'no-store'}}).finally(()=>window.done=true);true")
        wait('window.done','site1')
        assert Local.seen.count('/ad')==before+expected
    fetch(1)
    rules(True)
    fetch(0)
    wait('active.filtered===1')
    rules(True,s.other)
    fetch(1)
    rules(True)
    fetch(0)
    original=Local.do_GET
    def redirect(handler):
        if handler.path!='/jump':return original(handler)
        handler.send_response(302)
        handler.send_header('Location',base+'/landing')
        handler.end_headers()
    Local.do_GET=redirect
    try:
        before=Local.seen.count('/landing')
        run(f"await navigate('{s.other}/jump')")
        wait('!active.busy&&active.filtered>=1')
        assert Local.seen.count('/landing')==before
    finally:Local.do_GET=original
    before=Local.seen.count('/blocked')
    run(f"await navigate('{base}/blocked')")
    wait("!active.busy&&active.filtered>=1")
    assert Local.seen.count('/blocked')==before
    rules(False)
    goto(base+'/allowed')
    print('PASS WebView2 request, exception and revoke, redirect, blocked document, disabled filter')
    close('B')
    boot('B1',True)
    assert not js("settings.rules.enabled||settings.frequent")
    assert js("tabs.length===1&&!tabs[0].url&&$('shortcuts').hidden")
    run("await call('privateRules',0,{enabled:true,hosts:['127.0.0.1'],exceptions:[]});window.privateSites=await call('frequent')")
    assert js("privateSites.length===0")
    close('B1')
    boot('B')
    assert not js("settings.rules.enabled")
    print('PASS private isolation and rule persistence')
    close('B')

if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='gobro7-',ignore_cleanup_errors=True) as tmp:
        s.root=Path(tmp)
        try:
            home()
            tabs()
            filtering()
        finally:
            for name in list(s.windows):close(name)
            time.sleep(1)
