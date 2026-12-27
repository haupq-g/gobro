"""Visible-window timing only. Does not send keys to the desktop."""


import ctypes, json, os, statistics, subprocess, tempfile, time, tomllib
from pathlib import Path
from ctypes import wintypes as w

u=ctypes.windll.user32
u.SetProcessDPIAware()
root=Path(__file__).resolve().parents[1]
version=tomllib.loads((root/'app/Cargo.toml').read_text(encoding="utf-8"))["package"]["version"]
gobro=root/'probe/target/package/gobro.exe'
brave=Path(os.environ['ProgramFiles'])/'BraveSoftware/Brave-Browser/Application/brave.exe'
def trial(name,folder,measure=None,*,qa=None,private=True,crash=False,proxy_port=1):
    env=os.environ.copy()
    if name=='gobro':
        env['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']=f'--proxy-server=127.0.0.1:{proxy_port} --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"'
        if qa:
            env['GOBRO_QA_ID']=qa
            env.pop('WEBVIEW2_USER_DATA_FOLDER',None)
        else:
            assert private
            env['WEBVIEW2_USER_DATA_FOLDER']=str(folder/'webview')
        args=[gobro]+(['--private'] if private else [])
    else:
        args=[brave,'--user-data-dir='+str(folder/'brave'),'--no-first-run','--no-default-browser-check','--lang=ru','--disable-background-networking','--disable-component-update','--proxy-server=127.0.0.1:1','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--window-size=1140,740','--incognito',getattr(measure,'url','about:blank')]
    windows=[]
    @ctypes.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
    def inspect(hwnd,_):
        pid=w.DWORD()
        u.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
        if pid.value==p.pid and u.IsWindowVisible(hwnd):
            rect=w.RECT()
            u.GetClientRect(hwnd,ctypes.byref(rect))
            if rect.right>480 and rect.bottom>300:
                windows.append(hwnd)
                return False
        return True
    start=time.perf_counter()
    p=subprocess.Popen(args,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        while not windows:
            assert p.poll() is None and time.perf_counter()-start<15
            u.EnumWindows(inspect,0)
            if not windows:time.sleep(.01)
        ms=round((time.perf_counter()-start)*1000)
        if getattr(measure,"early",False):
            measure.start=start
        else:time.sleep(1.5)
        assert u.IsWindowVisible(windows[0])
        if measure:measure(name,windows[0],p.pid)
        if crash:
            assert qa and p.poll() is None
            p.kill()
            assert p.wait(timeout=5)!=0
        else:
            if p.poll() is None:u.PostMessageW(windows[0],16,0,0)
            assert p.wait(timeout=25)==0
        time.sleep(.6)
        return ms
    finally:
        if p.poll() is None:
            if windows:u.PostMessageW(windows[0],16,0,0)
            try:p.wait(timeout=4)
            except subprocess.TimeoutExpired:p.kill()
            p.wait()
            time.sleep(1)

if __name__=='__main__':
    samples={'gobro':[],'brave':[]}
    with tempfile.TemporaryDirectory(prefix='gobro-release-') as tmp:
        for i in range(6):
            for name in (list(samples) if i%2==0 else list(reversed(samples))):
                ms=trial(name,Path(tmp))
                print(name,i,ms,flush=True)
                if i:samples[name].append(ms)
        time.sleep(1)
    for name,values in samples.items():
        print(name,statistics.median(values),min(values),max(values))
    (root/'probe/target/97-visible.json').write_text(json.dumps(samples,indent=2))
