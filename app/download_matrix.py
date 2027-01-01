"""Loopback download checks for the Gobro debug build. No desktop input."""
import json, os, sys, time
from urllib.parse import quote
import stage6 as s
from check import Local, js, visit, wait

block = bytes(range(256)) * 128
original = Local.do_GET

def serve(self):
    if not self.path.startswith('/files/'):
        return original(self)
    case = self.path.split('/')[-1]
    if case == 'redirect':
        self.send_response(302)
        self.send_header('Location', '/files/final')
        self.end_headers()
        return
    name = 'Отчёт за июнь.txt' if case == 'unicode' else case + '.txt'
    count = 0 if case == 'empty' else 512 if case == 'large' else 64
    if case == 'installer':
        name, count = 'installer.exe', 9632
    self.send_response(200)
    self.send_header('Content-Type', 'application/octet-stream')
    self.send_header('Content-Disposition', "attachment; filename*=UTF-8''" + quote(name))
    if case != 'unknown':
        self.send_header('Content-Length', str(count * len(block)))
    self.end_headers()
    try:
        for i in range(count):
            self.wfile.write(block)
            if case in ('stop', 'slow', 'close', 'repeat', 'race'):
                time.sleep(.07)
            if case == 'broken' and i == 30:
                return
    except ConnectionError:
        pass

def post(self):
    if (self.path != '/files/post' or self.headers.get('Cookie') != 'matrix=ok'
            or self.headers.get('Content-Length') != '11' or self.rfile.read(11) != b'kind=report'):
        return self.send_error(403)
    serve(self)

def click_link():
    wait("['A','BUTTON'].includes(document.elementFromPoint(30,30)?.tagName)",'site1')
    time.sleep(.15)
    for event in ('mousePressed', 'mouseReleased'):
        s.probe('Input.dispatchMouseEvent', type=event, x=30, y=30, button='left', clickCount=1)

def request(case):
    js("if(sheet.open)run(()=>dismiss());true")
    wait('!sheet.open')
    if case == 'post':
        s.site("""document.cookie='matrix=ok; Path=/';document.body.innerHTML='<form method="post" action="/files/post"><button style="width:100px;height:80px" name="kind" value="report">Download</button></form>';true""")
    else:
        s.site(f"""document.body.innerHTML='<a href="/files/{case}" style="display:block;height:80px">Download</a>';true""")
    click_link()
    wait("asking&&sheet.open&&!$('saveFile').hidden")
    assert js("!$('fileCaution').hidden&&document.activeElement===$('cancelSave')")
    js("$('directory').value=" + json.dumps(str(s.root)))
    return js('asking')

def save(job):
    js("$('saveFile').requestSubmit()")
    wait(f"jobs.has({job})&&!asking")

def finish(job, name, size=64):
    wait(f"!!jobs.get({job})?.status")
    state = js(f"jobs.get({job})")
    assert state['status'] == 'Сохранено' and state['name'] == name, state
    target = s.root / name
    with target.open('rb') as f:
        for _ in range(size):
            assert f.read(len(block)) == block
        assert not f.read(1)
    assert 'ZoneId=3' in (s.root / (name + ':Zone.Identifier')).read_text()
    print('PASS', name, state['bytes'], state['total'])

def matrix():
    s.boot()
    for fields, expected in [('bytes:9','Нет данных'), ('bytes:10','Файл получен'), ('bytes:10,saving:true','Сохранение на диск')]:
        assert js(f'progressLabel({{total:10,changed:Date.now()-31000,{fields}}})').startswith(expected)
    for scheme, url in [('blob', "URL.createObjectURL(new Blob(['hello']))"),
                        ('data', "'data:text/plain,hello'")]:
        visit('/' + scheme)
        s.site(f"""document.body.innerHTML='<a download="{scheme}.txt" style="display:block;height:80px">Download</a>';document.querySelector('a').href={url};true""")
        click_link()
        wait("asking&&sheet.open&&!$('saveFile').hidden")
        assert js("!$('fileCaution').hidden&&document.activeElement===$('cancelSave')")
        js("$('directory').value=" + json.dumps(str(s.root)))
        job = js('asking')
        save(job)
        wait(f"jobs.get({job}).status==='Сохранено'")
        assert (s.root / (scheme + '.txt')).read_bytes() == b'hello'
        assert 'ZoneId=3' in (s.root / (scheme + '.txt:Zone.Identifier')).read_text()
        print('PASS', scheme)
        js("run(()=>dismiss());true")
        wait("!sheet.open")
    visit('/matrix')
    assert js("translatable('https://example.org/a?token=secret#hash')==='https://example.org/a'&&!translatable('http://127.0.0.1/')")
    js("$('preferences').click();true")
    wait("sheet.open&&!$('preferencesView').hidden")
    js("$('prefSearch').value='реклам';showPreferences();$('prefList').querySelector('button').click();true")
    wait("!$('rules').hidden")
    js("$('blockAds').checked=true;$('rules').requestSubmit();true")
    wait("settings.rules.ads&&!sheet.open")
    js("$('info').click();true")
    wait("!$('details').hidden")
    js("$('denySite').click();true")
    assert js("denied(new URL(active.url).origin)")
    js("$('denySite').click();$('dismiss').click();true")
    wait("!sheet.open")
    print('PASS preferences, ad filter, permission denial and translation URL')
    for case, name, count in [('unicode','Отчёт за июнь.txt',64), ('empty','empty.txt',0),
                              ('unknown','unknown.txt',64), ('redirect','final.txt',64),
                              ('post','post.txt',64), ('installer','installer.exe',9632), ('large','large.txt',512)]:
        job = request(case)
        save(job)
        finish(job, name, count)
    request('large')
    for name in ('large.txt', 'wrong.zip', '../wrong.txt', 'NUL.txt'):
        js("$('problem').textContent='';$('filename').value=" + json.dumps(name) + ";$('saveFile').requestSubmit()")
        wait("asking&&!!$('problem').textContent")
    js("$('cancelSave').click()")
    wait('!asking')
    assert (s.root/'large.txt').read_bytes() == block * 512
    print('PASS duplicate, extension, invalid and reserved names')
    job = request('slow')
    save(job)
    wait(f"jobs.get({job}).bytes>0")
    js(f"run(()=>call('pauseDownload',{job}));true")
    wait(f"jobs.get({job}).paused")
    assert js(f"progressLabel(jobs.get({job})).startsWith('На паузе')")
    js(f"run(()=>call('resumeDownload',{job}));true")
    wait(f"!jobs.get({job}).paused")
    print('PASS pause and resume')
    other = request('parallel')
    save(other)
    finish(other, 'parallel.txt')
    finish(job, 'slow.txt')
    for case in ('race', 'stop', 'broken', 'repeat', 'close'):
        job = request(case)
        save(job)
        target = s.root / (case + '.txt')
        if case == 'race':
            target.write_bytes(b'keep')
        if case in ('stop', 'close', 'repeat'):
            wait(f"jobs.get({job}).bytes>0")
            if case == 'repeat':
                js("run(()=>dismiss());true")
                wait('!sheet.open')
                click_link()
            elif case == 'stop':
                js(f"run(()=>call('cancelDownload',{job}));true")
            else:
                js("run(async()=>{await dismiss();const old=active;await create();await closeTab(old)});true")
        for _ in range(150):
            status = js(f"jobs.get({job}).status")
            if status: break
            time.sleep(.1)
        assert status, case
        if case in ('repeat','close'):
            finish(job, target.name)
            assert not js('active.error')
            continue
        elif case == 'stop':
            assert status == 'Отменено', status
        elif case == 'broken':
            assert 'прервана' in status, status
        if case == 'race': assert target.read_bytes() == b'keep'
        else: assert not target.exists()
        print('PASS', case, status)
    time.sleep(.6)
    assert not list(s.root.glob('.gobro-*')), 'Staging directory left behind'

if __name__ == '__main__':
    os.environ.pop('GOBRO_QA_ID', None)
    os.environ.pop('WEBVIEW2_USER_DATA_FOLDER', None)
    os.environ['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = '--proxy-server=127.0.0.1:1'
    Local.do_GET = serve
    Local.do_POST = post
    s.matrix = matrix
    sys.argv = ['stage6', 'matrix']
    s.main()
