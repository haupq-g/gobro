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
    c.wait("!$('unlocked').hidden")

def vault(root):
    open_tools()
    source=root/'synthetic.csv'
    source.write_text('url,username,password\nhttps://example.org,synthetic,example-secret\n',encoding='utf-8')
    c.js(f"call('vaultImport',0,{json.dumps(str(source))}).then(updateLogins);true")
    c.wait("!!document.querySelector('#logins button')")
    assert 'example-secret' not in c.js("sheet.innerText")
    c.js("$('lockVault').click()")
    c.wait("!sheet.open&&!$('logins').textContent")
    open_tools()
    result=invoke('vaultOpen')
    assert result['items']==[{'url':'https://example.org','username':'synthetic'}]
    invoke('vaultDelete',result['items'][0])
    c.js("document.querySelector('[data-pane=addons]').click()")
    c.wait("$('addonList').textContent.length>0")
    assert not invoke('addonList')

def addons(root):
    addon=root/'addon'
    addon.mkdir()
    manifest={'manifest_version':3,'name':'Gobro QA','version':'1.0','permissions':['storage'],
              'action':{'default_popup':'popup.html'},'options_ui':{'page':'options.html'},
              'background':{'service_worker':'worker.js'},
              'content_scripts':[{'matches':['http://127.0.0.1/*'],'js':['test.js']}]}
    (addon/'manifest.json').write_text(json.dumps(manifest),encoding='utf-8')
    (addon/'test.js').write_text("document.body.dataset.extension='qa'",encoding='utf-8')
    for page in ['popup','options']:
        (addon/(page+'.html')).write_text('<title>Gobro extension QA</title><body><script src="page.js"></script>',encoding='utf-8')
    (addon/'worker.js').write_text("chrome.runtime.onMessage.addListener((m,s,reply)=>reply('worker-ok'))",encoding='utf-8')
    (addon/'page.js').write_text("chrome.storage.local.set({qa:'storage-ok'}).then(()=>chrome.runtime.sendMessage('ping')).then(reply=>document.body.textContent=reply)",encoding='utf-8')
    assert invoke('addonInspect',{'folder':str(addon)})==manifest
    invoke('addonInstall',{'folder':str(addon),'manifest':manifest})
    item,=invoke('addonList')
    assert item['enabled'] and item['popup'] and item['options']
    c.js('loadAddons()')
    c.wait("[...$('addonList').querySelectorAll('button')].some(b=>b.textContent==='Открыть')")
    for page,label in [('popup','Открыть'),('options','Настройки')]:
        c.js(f"[...$('addonList').querySelectorAll('button')].find(b=>b.textContent==='{label}').click()")
        c.wait("!$('addonSurface').hidden && $('addonSurface').getBoundingClientRect().bottom<=innerHeight")
        c.js("window.readyAddon=false;queue.then(()=>readyAddon=true);true")
        c.wait("window.readyAddon")
        popup='addon-'+item['id']+'-'+page+'-main'
        c.wait("document.body.textContent==='worker-ok'",popup)
        width,height=c.js("[$('addonSurface').clientWidth,$('addonSurface').clientHeight]")
        c.wait(f"Math.abs(innerWidth-{width})<=1 && Math.abs(innerHeight-{height})<=1",popup)
        c.js("window.denied=null;window.__TAURI_INTERNALS__.invoke('control',{action:'load',id:0,value:null}).then(()=>denied=false,()=>denied=true);true",popup)
        c.wait('window.denied===true',popup)
        c.js("$('addonBack').click()")
        c.wait("$('addonSurface').hidden && !!$('addonList').querySelector('button')")
    invoke('addonOpen',{'id':item['id'],'page':'https://example.org/'},denied=True)
    invoke('addonOpen',{'id':'a'*32,'page':'popup'},denied=True)
    c.js("$('dismiss').click()")
    c.wait("!sheet.open")
    c.visit('/addon')
    view='site'+str(c.js('active.id'))
    c.wait("document.body.dataset.extension==='qa'",view)
    invoke('addonOpen',{'id':item['id'],'page':'popup'})
    c.wait("document.body.textContent==='worker-ok'",'addon-'+item['id']+'-popup-main')
    c.js("chrome.storage.local.get('qa').then(v=>document.body.dataset.saved=v.qa);true",'addon-'+item['id']+'-popup-main')
    c.wait("document.body.dataset.saved==='storage-ok'",'addon-'+item['id']+'-popup-main')
    assert not c.js("document.body.dataset.extension")
    invoke('addonDisable',item['id'])
    assert not invoke('addonList')[0]['enabled']
    invoke('addonOpen',{'id':item['id'],'page':'popup'},denied=True)
    invoke('addonEnable',item['id'])
    invoke('addonOpen',{'id':item['id'],'page':'popup'})
    c.stop()
    c.start()
    invoke('extensionProfile')
    restored,=invoke('addonList')
    assert restored['popup'] and restored['options'],restored
    invoke('addonOpen',{'id':item['id'],'page':'popup'})
    c.wait("document.body.textContent==='worker-ok'",'addon-'+item['id']+'-popup-main')
    invoke('addonRemove',item['id'])
    assert not invoke('addonList')
    manifest['action']={'default_title':'Open'}
    (addon/'manifest.json').write_text(json.dumps(manifest),encoding='utf-8')
    (addon/'popup.html').rename(addon/'index.html')
    invoke('addonInstall',{'folder':str(addon),'manifest':manifest})
    item,=invoke('addonList')
    assert item['popup']
    invoke('addonOpen',{'id':item['id'],'page':'popup'})
    c.wait("location.pathname==='/index.html' && document.body.textContent==='worker-ok'",'addon-'+item['id']+'-popup-main')
    invoke('addonRemove',item['id'])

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
        for action in ['vaultStatus','addonList','extensionProfile','addonCreate','addonStore','addonOpen']:
            invoke(action,denied=True)
        c.visit('/private')
        print('PASS private')
    finally:
        if c.p.poll() is None:c.stop()
