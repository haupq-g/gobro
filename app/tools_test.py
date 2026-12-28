"""Exercise the debug WebView2 bridge using an isolated TEMP and synthetic logins."""
import json, os, tempfile
from pathlib import Path
import check as c

def invoke(action, value=None, denied=False):
    c.js(f"window.answer=null;call('{action}',0,{json.dumps(value)}).then(v=>answer={{v}},e=>answer={{e}});true")
    c.wait("!!answer")
    result=c.js("answer")
    assert ('e' in result)==denied,(action,result.get('e'))
    return result.get('v')

def open_tools():
    c.js("$('menu').click()")
    c.wait("sheet.open&&!$('actions').hidden")
    c.js("$('openTools').click()")
    c.wait("!$('unlock').hidden")

def vault(root):
    open_tools()
    assert not invoke('vaultStatus')
    master='Synthetic only 162'
    c.js(f"$('master').value=$('repeatMaster').value='{master}';$('unlock').requestSubmit()")
    c.wait("!$('unlocked').hidden")
    source=root/'synthetic.csv'
    source.write_text('url,username,password\nhttps://example.org,synthetic,example-secret\n',encoding='utf-8')
    c.js(f"call('vaultImport',0,{json.dumps(str(source))}).then(updateLogins);true")
    c.wait("!!document.querySelector('#logins button')")
    assert 'example-secret' not in c.js("sheet.innerText")
    c.js("document.querySelector('#logins button').click()")
    c.wait("$('logins').textContent.includes('example-secret')")
    invoke('vaultExport',{'master':'wrong','folder':str(root)},True)
    assert not (root/'gobro-passwords.csv').exists()
    invoke('vaultExport',{'master':master,'folder':str(root)})
    assert 'example-secret' in (root/'gobro-passwords.csv').read_text(encoding='utf-8')
    c.js("$('lockVault').click()")
    c.wait("!$('unlock').hidden")
    assert not c.js("$('logins').textContent")
    invoke('vaultShow',{'url':'https://example.org','username':'synthetic'},True)
    invoke('vaultOpen',{'master':'wrong'},True)
    result=invoke('vaultOpen',{'master':master})
    assert result['items']==[{'url':'https://example.org','username':'synthetic'}]
    invoke('vaultDelete',result['items'][0])
    c.js("document.querySelector('[data-pane=addons]').click()")
    c.wait("$('addonList').textContent.length>0")
    assert not invoke('addonList')

def addons(root):
    addon=root/'addon'
    addon.mkdir()
    manifest={'manifest_version':3,'name':'Gobro QA','version':'1.0',
              'content_scripts':[{'matches':['http://127.0.0.1/*'],'js':['test.js']}]}
    (addon/'manifest.json').write_text(json.dumps(manifest),encoding='utf-8')
    (addon/'test.js').write_text("document.body.dataset.extension='qa'",encoding='utf-8')
    assert invoke('addonInspect',{'folder':str(addon)})==manifest
    invoke('addonInstall',{'folder':str(addon),'manifest':manifest})
    item,=invoke('addonList')
    assert item['enabled']
    c.js("$('dismiss').click()")
    c.wait("!sheet.open")
    c.visit('/addon')
    view='site'+str(c.js('active.id'))
    c.wait("document.body.dataset.extension==='qa'",view)
    assert not c.js("document.body.dataset.extension")
    invoke('addonDisable',item['id'])
    assert not invoke('addonList')[0]['enabled']
    invoke('addonEnable',item['id'])
    invoke('addonRemove',item['id'])
    assert not invoke('addonList')

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp:
    os.environ['TMP']=os.environ['TEMP']=temp
    try:
        c.start()
        vault(Path(temp))
        print('PASS vault',flush=True)
        addons(Path(temp))
        print('PASS extensions',flush=True)
    finally:
        if c.p.poll() is None:
            print(c.js("$('problem').textContent"))
            c.stop()
    try:
        c.start('--private')
        c.wait("privateMode&&$('openTools').hidden")
        assert c.js("$('openChat').hidden && $('openAddons').hidden")
        for action in ['vaultStatus','addonList','extensionProfile','addonCreate','addonStore']:
            invoke(action,denied=True)
        c.visit('/private')
        print('PASS private')
    finally:
        if c.p.poll() is None:c.stop()
