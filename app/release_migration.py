"""Synthetic migration and loopback proxy. Never forward a request."""
from contextlib import closing, ExitStack
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import os, sqlite3, shutil, threading, time, uuid
from pathlib import Path
from release_bench import trial,gobro

hosts=set()
class Reject(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_CONNECT(self):
        hosts.add(self.headers.get('Host','unknown').split(':')[0])
        self.send_error(502)
    do_GET=do_POST=do_HEAD=do_CONNECT

def verify(path,version):
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
        assert db.execute('pragma user_version').fetchone()==(version,)
        assert db.execute('pragma integrity_check').fetchone()==('ok',)
        assert db.execute('select title from visits').fetchall()==[('before',)]

assert b'GOBRO_QA_ID' in gobro.read_bytes()
qa=uuid.uuid4().hex
profile=Path(os.environ['LOCALAPPDATA'])/('local.gobro.qa-'+qa)
profile.mkdir()
path=profile/'library.sqlite'
try:
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""CREATE TABLE visits(id INTEGER PRIMARY KEY AUTOINCREMENT,url TEXT NOT NULL,title TEXT NOT NULL,stamp INTEGER NOT NULL DEFAULT(unixepoch()));
        PRAGMA user_version=1; INSERT INTO visits(url,title) VALUES('https://example.test/','before');""")
    with ThreadingHTTPServer(('127.0.0.1',0),Reject) as proxy, ExitStack() as stack:
        threading.Thread(target=proxy.serve_forever,daemon=True).start()
        stack.callback(proxy.shutdown)
        for private in (False,True):
            hosts.clear()
            trial('gobro',profile,lambda *_:time.sleep(5),qa=qa,private=private,proxy_port=proxy.server_port)
            print('proxy private=',private,'requested hosts',sorted(hosts))
    backup,=profile.glob('library-v1-*.bak')
    verify(backup,1)
    verify(path,2)
    print('PASS migration and backup')
    with closing(sqlite3.connect(path)) as db:
        db.execute('BEGIN IMMEDIATE')
        trial('gobro',profile,qa=qa,private=False)
        db.rollback()
    verify(path,2)
    print('PASS writer contention: original visit intact')
    shutil.copyfile(backup,path)
    verify(path,1)
    trial('gobro',profile,qa=qa,private=False)
    verify(path,2)
    print('PASS restored v1 backup, repeated migration')
finally:
    time.sleep(2)
    shutil.rmtree(profile)
