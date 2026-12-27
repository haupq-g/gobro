"""Local maintenance checks using disposable debug profiles."""
import sqlite3, tempfile, time
from pathlib import Path
import stage6 as s
from stage7 import run
from check import js, wait

def reset(category, cancel=False):
    js("$('cleanup').click();true")
    wait("sheet.open&&!$('resetForm').hidden")
    assert js("$('applyReset').disabled")
    js(f"$('category').value='{category}';$('category').onchange();true")
    assert js("$('scope').textContent.length>20")
    js("$('%s').click();true" % ('cancelReset' if cancel else 'applyReset'))
    wait('!sheet.open')

def check():
    s.boot()
    assert js("getComputedStyle($('bar')).borderRadius===getComputedStyle(active.node,'::before').borderRadius")
    assert js("address.focus();getComputedStyle($('bar'),'::before').borderRadius")== '4px'
    js("address.blur();true")
    assert js("getComputedStyle($('bar'),'::before').borderRadius")=='5px'
    db=sqlite3.connect(s.root/'A/gobro-demo-test/library.sqlite')
    db.execute("INSERT INTO visits(url,title) VALUES('https://sample.test/?token=SECRET','PRIVATE')")
    db.commit()
    db.close()
    run("await save({frequent:true,hidden:['clock'],rules:{enabled:true,hosts:['ads.test'],exceptions:['https://sample.test']}});await display();await caches.open('keep-test')")
    wait("!document.querySelector('#shortcuts [data-tile]')")
    js("$('about').click();true")
    wait("sheet.open&&!$('diagnostics').hidden")
    info=js("$('diagnostics').innerText")
    assert 'gobro' in info and 'SECRET' not in info and 'PRIVATE' not in info
    print(info)
    run("await dismiss()")
    reset('history',True)
    with sqlite3.connect(s.root/'A/gobro-demo-test/library.sqlite') as db:
        assert db.execute('select count(*) from visits').fetchone()==(1,)
    db.close()
    wait("!document.querySelector('#shortcuts [data-tile]')")
    run("await create()")
    time.sleep(.6)
    time.sleep(.4)
    run("await call('detach',active.id)")
    wait("active&&tabs.length===1",'panel1')
    wait("!document.querySelector('#shortcuts [data-tile]')",'panel1')
    reset('history')
    for view in ('panel','panel1'):
        wait("!document.querySelector('#shortcuts [data-tile]')",view)
    db=sqlite3.connect(s.root/'A/gobro-demo-test/library.sqlite')
    assert db.execute('SELECT count(*) FROM visits').fetchone()==(0,)
    db.close()
    reset('hosts')
    wait("!settings.rules.enabled&&!settings.rules.hosts.length&&settings.rules.exceptions.length===1",'panel1')
    reset('exceptions')
    wait("!settings.rules.exceptions.length&&settings.hidden.length===1")
    reset('appearance')
    wait("!settings.frequent&&!settings.hidden.length")
    run("window.kept=await caches.has('keep-test')")
    assert js('window.kept')
    js("run(()=>closeTab(active));true",'panel1')
    time.sleep(.5)
    s.close()
    s.boot()
    assert js("!settings.frequent&&!settings.hidden.length&&!settings.rules.hosts.length&&!settings.rules.exceptions.length")
    run("window.kept=await caches.has('keep-test')")
    assert js('window.kept')
    settings=s.root/'A/gobro-demo-test/settings.json'
    original=settings.read_bytes()
    settings.write_bytes(b'{SECRET')
    run("window.failure=await call('reset',0,'hosts').catch(String)")
    assert js("failure.includes('Не удалось')&&!failure.includes('SECRET')") and settings.read_bytes()==b'{SECRET'
    settings.write_bytes(original)
    s.close()
    s.boot('B')
    run("await save({hidden:['clock']})")
    s.close('B')
    s.boot()
    assert js('!settings.hidden.length')
    s.close()
    s.boot('C',True)
    assert js("$('cleanup').hidden")
    run("window.denied=await call('reset',0,'history').then(()=>false,()=>true)")
    assert js('window.denied')
    js("$('about').click();true")
    wait("sheet.open&&!$('diagnostics').hidden")
    assert js("$('dbInfo').textContent.includes('Приватное')")
    s.close('C')
    print('Maintenance checks passed')

with tempfile.TemporaryDirectory(prefix='gobro8-') as tmp:
    s.root=Path(tmp)
    try:check()
    finally:
        for name in list(s.windows):s.close(name,crash=True)
        time.sleep(1)
