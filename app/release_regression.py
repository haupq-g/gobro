"""Run on a free desktop. Never opens a normal user profile."""
import json, os, shutil, sqlite3, threading, time, uuid
from pathlib import Path
from contextlib import closing, ExitStack
from release_bench import trial, gobro, u
from release_pages import Local, ThreadingHTTPServer, controls, events

class Pages(Local):
    def do_GET(self):
        if self.path=='/2':
            self.send_response(302)
            self.send_header('Location','/22')
            self.end_headers()
        else:
            super().do_GET()

def snapshot():
    with closing(sqlite3.connect((profile/'library.sqlite').as_uri()+'?mode=ro',uri=True)) as db:
        assert db.execute('pragma integrity_check').fetchone()==('ok',)
        return ([r[0] for r in db.execute('select url from visits order by id')],
                {k:json.loads(v) for k,v in db.execute('select name,value from state')})

def tabs(name,hwnd,pid):
    key,go,wait=controls(name,hwnd,server)
    if private:
        go(3,batch=True)
        return
    go(1,batch=True)
    go(2,22,batch=True)
    for code,shift,page in [(87,False,1),(84,True,22)]:
        events.clear()
        key(code,17,shift)
        wait(page,time.perf_counter())
        time.sleep(.5)
    print('PASS redirect, close and restore')
    if crash:return
    key(87,17)
    time.sleep(.6)
    key(87,17)
    time.sleep(.8)
    assert not u.IsWindow(hwnd)
    print('PASS last tab')

if __name__=='__main__':
    assert b'GOBRO_QA_ID' in gobro.read_bytes()
    qa=uuid.uuid4().hex
    profile=Path(os.environ['LOCALAPPDATA'])/('local.gobro.qa-'+qa)
    profile.mkdir()
    try:
        with ThreadingHTTPServer(('127.0.0.1',0),Pages) as server, ExitStack() as cleanup:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            cleanup.callback(server.shutdown)
            private=crash=False
            trial('gobro',profile,tabs,qa=qa,private=False)
            before=snapshot()
            assert any(url.endswith('/22') for url in before[0]) and before[1]['dirty'] is False
            private=True
            trial('gobro',profile,tabs,qa=qa)
            assert snapshot()==before
            print('PASS private visit left history and session unchanged')
            private=False
            crash=True
            trial('gobro',profile,tabs,qa=qa,private=False,crash=True)
            after=snapshot()
            assert after[1]['dirty'] is True and '/22' in str(after[1]['session'])
            assert after[0][:len(before[0])]==before[0]
            print('PASS crash marker, session and database integrity')
            def recover(name,hwnd,pid):
                key,_,wait=controls(name,hwnd,server)
                events.clear()
                key(9)
                time.sleep(.2)
                key(13)
                wait(22,time.perf_counter())
                time.sleep(.5)
            trial('gobro',profile,recover,qa=qa,private=False)
            assert snapshot()[1]['dirty'] is False
            print('PASS restart, restored page and clean exit')
            settings=profile/'settings.json'
            settings.write_bytes(b'{broken')
            trial('gobro',profile,qa=qa,private=False)
            assert settings.read_bytes()==b'{broken'
            assert snapshot()[0][:len(before[0])]==before[0]
            print('PASS damaged settings preserved, history intact')
    finally:
        time.sleep(2)
        shutil.rmtree(profile)
