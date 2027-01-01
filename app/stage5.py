import check as c
from check import js,wait,visit,ctrl,u,base,start,stop
import time,subprocess

def shift_ctrl(code):
    c.front()
    u.keybd_event(17,29,0,0)
    u.keybd_event(16,42,0,0)
    try:
        time.sleep(.1)
        flags=int(code in (33,34))
        scan=u.MapVirtualKeyW(code,0)
        u.keybd_event(code,scan,flags,0)
        u.keybd_event(code,scan,flags|2,0)
        time.sleep(.2)
    finally:
        u.keybd_event(16,42,2,0)
        u.keybd_event(17,29,2,0)

def run(expr):
    js("run(async()=>{"+expr+"});true")

def order():
    start()
    try:
        run("await key('restore')")
        wait("!$('message').hidden&&tabs.length===1")
        visit('/one')
        for path in ['/two','/three']:
            ctrl(84)
            wait('!active.url')
            visit(path)
        ctrl(76)
        shift_ctrl(33)
        wait("tabs.map(x=>x.id).join()==='1,3,2'&&active.id===3")
        shift_ctrl(34)
        wait("tabs.map(x=>x.id).join()==='1,2,3'")
        x,y,end=js("(()=>{const a=tabs[2].node.getBoundingClientRect(),b=tabs[1].node.getBoundingClientRect();return [a.x+42,a.y+16,b.x+45].map(n=>Math.round(n*devicePixelRatio))})()")
        pt=c.wt.POINT(x,y)
        u.ClientToScreen(c.hwnd,c.ctypes.byref(pt))
        c.front()
        u.SetCursorPos(pt.x,pt.y)
        u.mouse_event(2,0,0,0,0)
        try:
            for i in range(1,13):
                u.SetCursorPos(pt.x+(end-x)*i//12,pt.y)
                time.sleep(.035)
        finally:u.mouse_event(4,0,0,0,0)
        wait("tabs.map(x=>x.id).join()==='1,3,2'&&active.id===3")
        ctrl(87)
        wait("active.id===2")
        ctrl(87)
        wait("active.id===1")
        shift_ctrl(84)
        wait("active.title==='test/two'")
        shift_ctrl(84)
        wait("active.title==='test/three'&&tabs[2].title==='test/two'&&closed.length===0")
        run("await create();while(tabs.length>1)await closeTab(tabs[0])")
        wait("tabs.length===1&&!active.url&&closed.length===3")
        print('PASS 41')
    finally:stop()

import os,tempfile,sqlite3
from pathlib import Path
temp=tempfile.TemporaryDirectory(prefix="gobro-stage5-",ignore_cleanup_errors=True)
root=Path(temp.name)
os.environ["TMP"]=os.environ["TEMP"]=str(root)
profile=root/'gobro-demo-test'
def sql(query):
    db=sqlite3.connect(profile/'library.sqlite')
    try:return db.execute(query).fetchall()
    finally:db.close()

def check_history_and_hints():
    run("window.matchesAlpha=await call('history',0,{query:'alpha'});omnibox().value='alpha';suggest()")
    wait("window.matchesAlpha&&$('suggestions').childElementCount>0")
    assert js("matchesAlpha.map(v=>v.url)")==[base+'/alpha']
    assert js("[...$('suggestions').children].every(b=>b.dataset.kind==='search'&&b.value.startsWith('alpha'))")

def library():
    start()
    try:
        assert js("closed.length===0")
        second=subprocess.Popen(c.p.args,stdin=-1,stdout=-1,stderr=-1)
        assert second.wait(timeout=6)!=0
        run("await navigate('"+base+"/unicode')")
        wait("active.title==='Московский Ёж'&&!active.busy")
        run("await library('history','МОСКОВСКИЙ ёж')")
        wait("$('entries').innerText.includes('Московский Ёж')")
        run("await dismiss()")
        wait("!sheet.open")
        visit('/alpha')
        run(f"await navigate('{base}/redirect')")
        wait("active.title==='test/a'&&!active.busy")
        visit('/alpha2')
        wait("!active.busy")
        assert not sql("select url from visits where url like '%/redirect' or url like 'about:%' or url like '%tauri.localhost%'")
        assert sql('select url from visits order by id desc limit 3')==[(base+x,) for x in ('/alpha2','/a','/alpha')]
        run("await library('history','alpha')")
        wait("document.querySelectorAll('.entry').length===2")
        js("document.querySelector('.entry button:last-child').click()")
        wait("!$('confirmDelete').hidden")
        js("$('confirmNo').click()")
        wait("!$('library').hidden&&document.querySelectorAll('.entry').length===2")
        js("document.querySelector('.entry button:last-child').click()")
        wait("!$('confirmDelete').hidden")
        js("$('confirmYes').click()")
        wait("!$('library').hidden&&document.querySelectorAll('.entry').length===1")
        run("await dismiss()")
        check_history_and_hints()
        run("""await library('book')
        const put=(kind,title,parent=null,url=active.url,id=0)=>call('put',id,{kind,title,parent,url})
        await put('folder','Раздел')
        await put('folder','Вложенная',1)
        await put('book','Метка',2)
        await put('book','Дубль')
        await put('book','Новая метка',1,active.url,3)
        await put('read','Статья')
        await call('toggle',5)
        for(const args of [['folder','Цикл',2,'',1],['book','Ошибка',null,'file:///x']]){
          let refused=false
          try{await put(...args)}catch{refused=true}
          if(!refused)throw Error('invalid accepted')
        }
        await library('book','МЕТКА')""".replace('\n',';'))
        wait("document.querySelector('.entry')?.innerText.includes('Новая метка')")
        js("document.querySelector('.entry button:last-child').click()")
        wait("!$('confirmDelete').hidden")
        js("$('confirmNo').click()")
        wait("!$('library').hidden")
        run("await call('delete',4);await dismiss()")
        wait("!sheet.open")
    finally:stop()
    start()
    try:
        seen=len(c.Local.seen)
        check_history_and_hints()
        assert len(c.Local.seen)==seen
        run("await library('read','СТАТЬЯ')")
        wait("$('entries').innerText.includes('Прочитано')")
        run("await call('delete',5);await library('book','метка')")
        wait("$('entries').innerText.includes('Раздел')")
        js("document.querySelector('.entry button').click()")
        wait("active.title==='test/alpha2'&&!active.busy")
        assert sql("select count(*) from items where kind='book'")==[(1,)]
        assert sql("select count(*) from items where kind='read'")==[(0,)]
        assert sql("select count(*) from visits where url like '%alpha2'")==[(1,)]
        run("await navigate('"+base+"/missing')")
        wait("active.title==='404'&&!active.busy")
        assert not sql("select url from visits where url like '%/missing'")
        time.sleep(.3)
        ctrl(72)
        wait("sheet.open&&!$('library').hidden&&section==='history'")
        ctrl(74)
        wait("sheet.open&&!$('downloads').hidden")
        ctrl(68)
        wait("sheet.open&&!$('item').hidden&&document.activeElement===$('itemName')")
        js("$('itemName').value='С клавиатуры';$('item').requestSubmit()")
        wait("!$('library').hidden&&$('entries').innerText.includes('С клавиатуры')")
        print('PASS 42-46')
    finally:stop()

if __name__=='__main__':
    order()
    library()

def boot():
    start()
    wait('recordSession||!$("message").hidden')

def sessions():
    boot()
    try:
        assert js("!active.url")
        run(f"await call('options',0,{{mode:'pages',pages:{{tabs:['{base}/first','{base}/second'],active:0}}}});window.saved=true")
        wait("window.saved")
    finally:stop()
    boot()
    try:
        wait("tabs.length===2&&tabs[1].lazy&&tabs[1].url.endsWith('/second')&&active.title==='test/first'")
        run("await call('options',0,{mode:'last'});await choose(tabs[1])")
        wait("lastSnapshot?.includes('active\\\":1')")
    finally:stop()
    boot()
    wait("tabs.length===2&&active.title==='test/second'&&!active.busy")
    # Interrupt a writer with uncommitted changes to all three tables.
    import sys
    writer=subprocess.Popen([sys.executable,'-c',"import sqlite3,sys,time;d=sqlite3.connect(sys.argv[1]);d.executescript('BEGIN IMMEDIATE;DELETE FROM items;DELETE FROM visits;DELETE FROM state;');print('ready',flush=True);time.sleep(30)",str(profile/'library.sqlite')],stdout=-1)
    assert writer.stdout.readline().strip()==b'ready'
    writer.kill();writer.wait()
    assert sql('pragma integrity_check')==[('ok',)]
    assert sql('select count(*) from visits')[0][0]>0
    assert sql('select count(*) from items')[0][0]>0
    for recover in [True,False]:
        c.p.kill();c.p.wait()
        boot()
        wait("sheet.open&&!$('recovery').hidden&&tabs.length===1&&!active.url")
        if recover:
            js("$('recover').click()")
            wait("tabs.length===2&&active.title==='test/second'&&!active.busy")
        else:
            js("$('skip').click()")
            wait("!sheet.open&&lastSnapshot&&tabs.length===1&&!active.url")
    stop()
    boot()
    wait("lastSnapshot&&!active.url&&!sheet.open")
    stop()
    db=sqlite3.connect(profile/'library.sqlite')
    db.execute("update state set value='invalid' where name='session'")
    db.commit();db.close()
    boot()
    wait("!$('message').hidden&&!active.url&&recordSession")
    run("await call('options',0,{mode:'new'});await call('session',0,{tabs:[''],active:0});window.fixed=true")
    wait("window.fixed")
    stop()
    print('PASS 48-49')

def renderer():
    boot()
    try:
        visit('/renderer')
        js("window.signals=[];const receiveOld=window.receive;window.receive=(i,e)=>{if('processFailed'in e)signals.push(e.processFailed);return receiveOld(i,e)};true")
        path=str(profile/'Sites')
        cmd="""$r=@(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object {$_.CommandLine.Contains('%s') -and $_.CommandLine.Contains('--type=renderer')}); if($r.Count -ne 1){throw $r.Count};Stop-Process -Id $r[0].ProcessId -Force"""%path.replace("'","''")
        subprocess.run(['powershell','-NoProfile','-Command',cmd],check=True,creationflags=subprocess.CREATE_NO_WINDOW)
        wait('signals.length')
        wait('active.error?.includes("Процесс")')
        js("$('retry').click()")
        wait("active.title==='test/renderer'&&!active.error&&!active.busy")
        print('PASS renderer retry',js('signals'))
    finally:stop()

if __name__=='__main__':
    sessions()
    renderer()

def files():
    import json
    chunks=b'x'*32768
    original=c.Local.do_GET
    def serve(self):
        if not self.path.startswith('/dl/'):return original(self)
        name=self.path.split('/')[-1]
        self.send_response(200)
        self.send_header('Content-Type','application/octet-stream')
        self.send_header('Content-Disposition',f'attachment; filename="{name}"')
        if name!='unknown.txt':self.send_header('Content-Length',str(64*len(chunks)))
        self.end_headers()
        try:
            for i in range(64):
                self.wfile.write(chunks)
                time.sleep(.04 if name in ['stop.txt','close.txt'] else .008)
                if name=='broken.txt' and i==40:return
        except OSError:pass
    c.Local.do_GET=serve
    def request(name):
        run("if(sheet.open)await dismiss()")
        wait("!sheet.open")
        js("document.body.innerHTML='<a href=/dl/"+name+">download</a>';true",'site1')
        c.front()
        time.sleep(.2)
        scale=js('devicePixelRatio')
        x,y=js("(()=>{const r=document.querySelector('a').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()",'site1')
        c.click(x*scale,(y+88)*scale)
        wait("asking&&sheet.open&&!$('saveFile').hidden")
        js("$('directory').value="+json.dumps(str(root))+";true")
    def save():
        js("$('saveFile').requestSubmit()")
    boot()
    try:
        visit('/download')
        request('ok.txt')
        js("$('browse').click()")
        for _ in range(60):
            dialog=u.GetForegroundWindow()
            pid=c.wt.DWORD()
            u.GetWindowThreadProcessId(dialog,c.ctypes.byref(pid))
            if dialog!=c.hwnd and pid.value==c.p.pid:break
            time.sleep(.1)
        assert dialog!=c.hwnd and pid.value==c.p.pid
        u.PostMessageW(dialog,16,0,0)
        wait("asking&&$('directory').value==="+json.dumps(str(root)))
        js("$('cancelSave').click()")
        wait("!asking&&!sheet.open")
        assert not (root/'ok.txt').exists()
        request('ok.txt')
        js("$('filename').value='../bad.txt';true")
        save()
        wait("$('problem').textContent.includes('имя')")
        js("$('filename').value='ok.txt';$('directory').value+='\\\\missing';$('problem').textContent=''")
        save()
        wait("!!$('problem').textContent")
        js("$('directory').value="+json.dumps(str(root))+";true")
        save()
        wait("[...jobs.values()].at(-1)?.status==='Сохранено'")
        assert (root/'ok.txt').read_bytes()==chunks*64
        js("$('jobs').querySelector('button').click()")
        cmd="""$shell=New-Object -ComObject Shell.Application;for($i=0;$i -lt 35;$i++){foreach($w in $shell.Windows()){if($w.Document.Folder.Self.Path -eq '%s'){$w.Quit();exit 0}};Start-Sleep -Milliseconds 200};exit 1"""%str(root).replace("'","''")
        subprocess.run(['powershell','-NoProfile','-Command',cmd],check=True,creationflags=subprocess.CREATE_NO_WINDOW)
        assert 'ZoneId=3' in Path(str(root/'ok.txt')+':Zone.Identifier').read_text()
        request('ok.txt')
        save()
        wait("$('problem').textContent.includes('существует')")
        assert (root/'ok.txt').read_bytes()==chunks*64
        js("$('cancelSave').click()")
        request('unknown.txt')
        save()
        wait("[...jobs.values()].at(-1)?.name==='unknown.txt'&&[...jobs.values()].at(-1)?.status==='Сохранено'")
        assert (root/'unknown.txt').read_bytes()==chunks*64
        request('stop.txt')
        save()
        wait("[...jobs.values()].at(-1)?.name==='stop.txt'&&[...jobs.values()].at(-1).bytes>0")
        js("$('jobs').querySelector('button').click()")
        wait("[...jobs.values()].at(-1)?.status==='Отменено'")
        assert not (root/'stop.txt').exists()
        request('broken.txt')
        save()
        for _ in range(10):
            if js("[...jobs.values()].at(-1)?.status?.includes('прервана')"):break
            time.sleep(.5)
        wait("[...jobs.values()].at(-1)?.status?.includes('прервана')")
        assert not (root/'broken.txt').exists()
        request('close.txt')
        save()
        wait("[...jobs.values()].at(-1)?.name==='close.txt'&&[...jobs.values()].at(-1).bytes>0")
        run("const closing=active;await create();await closeTab(closing)")
        wait("!active.url&&[...jobs.values()].at(-1)?.status==='Сохранено'")
        assert (root/'close.txt').read_bytes()==chunks*64
        print('PASS 50-51',js('[...jobs.values()]'))
        assert not list(root.glob('.gobro*'))
    finally:
        stop()
        c.Local.do_GET=original

if __name__=='__main__':
    files()
    time.sleep(2)
    temp.cleanup()
