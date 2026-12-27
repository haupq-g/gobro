"""Keyboard, history and UI Automation on the packaged Windows binary."""
import json, os, shutil, subprocess, threading, time, uuid
from contextlib import ExitStack
from pathlib import Path
from release_bench import gobro, trial, u
from release_pages import Local, ThreadingHTTPServer, controls, events

def route(name,hwnd,pid):
    key,go,wait=controls(name,hwnd,server)
    for i in range(1,4):go(i,batch=True)
    go(1,expected=4,batch=True,text=f'127.0.0.1:{server.server_port}/4')
    events.clear()
    key(37,18)
    wait(3,time.perf_counter())
    print('PASS three tabs, address and back')
    for width,height in [(1140,740),(540,430)]:
        assert u.SetWindowPos(hwnd,0,20,20,width,height,20)
        time.sleep(.5)
        result=subprocess.run(['powershell.exe','-NoProfile','-File','release_menus.ps1',str(hwnd),str(width)],
            stdout=subprocess.PIPE,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
        print(result.stdout.decode("cp866",errors="replace"))
        result.check_returncode()
        print('PASS menu',width)

assert b'GOBRO_QA_ID' in gobro.read_bytes()
qa=uuid.uuid4().hex
profile=Path(os.environ['LOCALAPPDATA'])/('local.gobro.qa-'+qa)
profile.mkdir()
try:
    with ThreadingHTTPServer(('127.0.0.1',0),Local) as server, ExitStack() as cleanup:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        cleanup.callback(server.shutdown)
        trial('gobro',profile,route,qa=qa,private=False)
        trial('gobro',profile,qa=qa,private=False)
        assert 'clock' in json.loads((profile/'settings.json').read_text(encoding='utf8'))['hidden']
        print('PASS appearance after restart')
finally:
    time.sleep(2)
    shutil.rmtree(profile)
