"""First successful local address entry, sampled in discrete attempts."""
import json, tempfile, threading, time
from pathlib import Path
from release_bench import root, trial
from release_pages import Local, ThreadingHTTPServer, controls, events

def ready(name,hwnd,pid):
    _,go,_=controls(name,hwnd,server)
    attempts={}
    events.clear()
    for i in range(1,12):
        attempts[str(i)]=round((go(i,early=True)-ready.start)*1000)
        time.sleep(.24)
        for page in attempts:
            if page in events:
                ready.ms=attempts[page]
                return
    raise RuntimeError((name,attempts,events))

ready.early=True
samples={'gobro':[],'brave':[]}
with ThreadingHTTPServer(('127.0.0.1',0),Local) as server,tempfile.TemporaryDirectory() as tmp:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        ready.url=f'http://127.0.0.1:{server.server_port}/0'
        for i in range(6):
            for name in (list(samples) if i%2==0 else list(reversed(samples))):
                for attempt in range(3):
                    try:
                        trial(name,Path(tmp),ready)
                        break
                    except RuntimeError as err:
                        if str(err)!='Test window lost focus' or attempt==2:raise
                        print(name,'discarded: focus lost',flush=True)
                print(name,i,ready.ms,flush=True)
                if i:samples[name].append(ready.ms)
    finally:server.shutdown()
(root/'probe/target/97-input.json').write_text(json.dumps(samples,indent=2))
