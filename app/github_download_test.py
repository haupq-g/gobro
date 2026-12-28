"""Check GitHub release downloads in a fresh debug profile. Never execute files."""
import hashlib, json, sys, time
from pathlib import Path
import stage6 as s
from check import js

def until(expr):
    for _ in range(400):
        if js(expr): return
        time.sleep(.1)
    raise AssertionError((expr,js("[active.error,$('problem').textContent,[...jobs.values()].map(j=>j.status)]")))

def downloads():
    s.boot()
    for name in ['gobro-0.1.21-win64.zip','Gobro-Setup-0.1.21.exe']:
        target=s.root/name
        url='https://github.com/haupq-g/gobro/releases/download/v0.1.21/'+name
        js(f"run(()=>navigate('{url}'));true")
        until("asking&&sheet.open&&!$('saveFile').hidden")
        assert js("$('filename').value")==name
        assert js("!$('fileCaution').hidden&&document.activeElement===$('cancelSave')")
        assert not target.exists()
        js("$('directory').value="+json.dumps(str(s.root))+";$('confirmSave').click();true")
        until(f"[...jobs.values()].some(j=>j.name==='{name}'&&j.status==='Сохранено')")
        assert not js('active.error')
        assert hashlib.sha256(target.read_bytes()).hexdigest()==sums[name]
        assert 'ZoneId=3' in Path(str(target)+':Zone.Identifier').read_text()
        print('PASS',name,flush=True)
        s.click('dismiss')
        until('!sheet.open')
    s.close()
    time.sleep(2)

sums={'gobro-0.1.21-win64.zip':'401691e491307eb0b55e01c15e949bf20664a5358c65d60af220dd3deae4bcef',
      'Gobro-Setup-0.1.21.exe':'6704d9feabea01a68d213a5ae71ccf402e0a3db20d38a89bca3fdd5ac9259ac8'}
s.downloads=downloads
sys.argv=['stage6','downloads']
s.main()
