"""Integration checks with a temporary profile, generated pages and loopback downloads."""
import json, sys, time
import stage6 as s
import download_matrix as d
from check import js,wait,visit,Local

def extras():
    s.boot()
    visit('/article')
    s.site("document.body.innerHTML='<article style=\"height:1800px\"><p>Text</p></article>';true")
    js("$('pageKit').click();true")
    wait("sheet.open&&!$('pageKitView').hidden")
    js("$('nightMode').click();$('readingMode').click();$('scratch').value='QA';$('scratch').oninput();true")
    wait("!!document.querySelector('[data-gobro-article]')",'site1')
    js("$('makeQr').click();true")
    wait("sheet.open&&!$('imageView').hidden&&shot.width>100")
    js("$('fullShot').click();true")
    wait("sheet.open&&!$('imageView').hidden&&shot.height>=1800")
    js("call('savePicture',0,{dir:"+json.dumps(str(s.root))+",data:shot.toDataURL().split(',')[1]}).then(name=>window.png=name);true")
    wait('!!window.png')
    assert (s.root/js('window.png')).read_bytes().startswith(b'\x89PNG')
    js("$('cropShot').click();true")
    wait("sheet.open&&!$('imageView').hidden&&shot.height>100&&shot.height<1800")
    js("$('controlCenter').click();true")
    wait("sheet.open&&!$('controlView').hidden&&$('meters').textContent.includes('CPU')")
    js("$('verticalMode').click();$('gameList').value='test.exe';$('saveGames').click();true")
    wait("gameNames[0]==='test.exe'")
    js("$('dismiss').click();true")
    wait("!sheet.open&&vertical&&!$('verticalTabs').hidden")
    assert abs(js('innerWidth')-s.site('innerWidth')-185)<8
    print('PASS QR, full screenshot, PNG, viewport, reader, vertical tabs, monitor and games')
    js("$('generatePass').click();true")
    wait("$('loginPass').value.length===24")
    js("window.sample=importRows('<a href=\"https://example.org/\">Bookmark</a>');call('importPages',0,sample).then(n=>window.added=n);true")
    wait('window.added===1')
    js("call('importPages',0,sample).then(n=>window.added=n);true")
    wait('window.added===0')
    js("call('importPages',0,{history:true,rows:[{url:'https://example.org/?secret',stamp:123456}]}).then(n=>window.visited=n);true")
    wait('window.visited===1')
    print('PASS password generator, bookmark import, duplicates, history')
    js("$('verticalMode').click();$('parallelLimit').value='1';$('readingMode').click();true")
    wait("!document.querySelector('[data-gobro-article]')",'site1')
    visit('/matrix')
    first=d.request('slow')
    d.save(first)
    second=d.request('final')
    d.save(second)
    wait(f"jobs.get({second}).queued")
    d.finish(first,'slow.txt')
    d.finish(second,'final.txt')
    s.close()
    s.boot()
    wait("$('scratch').value==='QA'&&jobs.size===2")
    print('PASS download queue, history, notes')
    js("run(async()=>{await call('options',0,{mode:'pages',pages:{active:79,tabs:Array.from({length:100},(_,i)=>'"+s.base+"/load'+i)}});window.saved=true});true")
    wait('window.saved')
    s.close()
    Local.seen.clear()
    s.boot()
    wait("active.title==='test/load79'&&!active.busy")
    assert js("tabs.length===100&&tabs.filter(t=>t.lazy).length===99")
    assert [path for path in Local.seen if path.startswith('/load')]==['/load79']
    print('PASS 100 tabs')

Local.do_GET=d.serve
s.extras=extras
sys.argv=['stage6','extras']
s.main()
