"""Simulate an unavailable runtime without changing the installed WebView2."""
import ctypes, sys, os, subprocess, tempfile, time
from pathlib import Path
from ctypes import wintypes as w

u=ctypes.windll.user32
with tempfile.TemporaryDirectory() as tmp:
    env=dict(os.environ,TEMP=tmp,TMP=tmp,WEBVIEW2_BROWSER_EXECUTABLE_FOLDER=tmp)
    release='--release' in sys.argv
    exe=Path('../probe/target')/('package' if release else 'debug')/'gobro.exe'
    assert (b'gobro-demo-test' in exe.read_bytes())!=release
    p=subprocess.Popen([exe,'--private' if release else '--test'],env=env,stdin=subprocess.PIPE)
    found=[]
    @ctypes.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
    def inspect(hwnd,_):
        pid=w.DWORD()
        u.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
        if pid.value==p.pid:
            text=ctypes.create_unicode_buffer(1024)
            u.GetDlgItemTextW(hwnd,65535,text,len(text))
            if 'Evergreen' in text.value:
                found.append(text.value)
                u.PostMessageW(hwnd,16,0,0)
        return True
    try:
        for i in range(50):
            u.EnumWindows(inspect,0)
            if found:break
            time.sleep(.1)
        assert found and p.wait(timeout=4)==1 and not (Path(tmp)/'gobro-demo-test').exists()
        print(found[0])
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
            time.sleep(1)
