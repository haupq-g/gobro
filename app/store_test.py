"""Exercise the editor and an actual store download in a throwaway profile."""
import os,tempfile,time,json
import check as c
from pathlib import Path

def wait(expr):
    for _ in range(500):
        if c.js(expr):return
        error=c.js("$('problem').textContent")
        assert not error,error
        time.sleep(.1)
    raise AssertionError(expr)

def install(name):
    wait("!$('inspectAddon').hidden")
    assert name in c.js("$('addonName').textContent")
    c.js("$('installAddon').click()")
    wait(f"$('addonList').textContent.includes('{name}')")
    c.js("$('dismiss').click()")
    wait("!sheet.open")

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp:
    os.environ['TMP']=os.environ['TEMP']=temp
    try:
        c.start()
        c.js("$('openAddons').click()")
        wait("sheet.open&&!$('addons').hidden")
        c.js("$('newAddon').click()")
        wait("!$('addonEditor').hidden")
        data=dict(folder=temp,name='Demo',site=c.base,js="document.body.dataset.extension='hello'",css="body{color:rgb(1,2,3)}")
        c.js("call('addonCreate',0,"+json.dumps(data)+").then(previewAddon,say);true")
        install('Demo')
        c.visit('/demo')
        view='site'+str(c.js('active.id'))
        c.wait("document.body.dataset.extension==='hello'&&getComputedStyle(document.body).color==='rgb(1, 2, 3)'",view)
        print('PASS authoring')
        c.js("$('openAddons').click()")
        wait("sheet.open&&!$('addons').hidden")
        c.js("$('addonStore').click()")
        wait("active.url.startsWith('https://chromewebstore.google.com/')")
        c.js("$('openAddons').click()")
        wait("sheet.open&&!$('addons').hidden")
        c.js("$('storeUrl').value='https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh';$('storeInstall').click()")
        wait("!$('inspectAddon').hidden")
        assert 'Dark Reader' in c.js("$('addonName').textContent")
        c.js("$('installAddon').click()")
        for _ in range(100):
            if 'HTTP(S)' in c.js("$('problem').textContent"):break
            time.sleep(.1)
        else:raise AssertionError("Expected broad access to be rejected")
        c.js("$('problem').textContent='';window.addons=null;call('addonList').then(v=>addons=v,say);true")
        wait("!!window.addons")
        assert all(item['id']!='eimadpbcbfnmbkopoojfekhnkhdbieeh' for item in c.js('window.addons'))
        print('PASS signed store preview and broad permission rejection')
    finally:
        if c.p.poll() is None:c.stop()
