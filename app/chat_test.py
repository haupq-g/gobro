"""Check in-browser chat without sending a question."""
import os, tempfile, time
import check as c

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp:
    os.environ['TMP']=os.environ['TEMP']=temp
    try:
        c.start()
        c.js("$('openAddons').click()")
        c.wait("sheet.open&&!$('addons').hidden")
        c.js("$('dismiss').click()")
        c.wait("!sheet.open")
        c.js("$('openChat').click()")
        c.wait("active.url.startsWith('https://search.brave.com/ask')")
        for _ in range(60):
            if c.js("!active.busy"):break
            time.sleep(.2)
        print(c.js('[active.title,active.url,active.error]'))
        print(c.js("document.title", 'site'+str(c.js('active.id'))))
        c.js("$('openChat').click()")
        c.js('queue.then(()=>window.chatReady=true);true')
        c.wait("window.chatReady&&!sheet.open")
        assert c.js("tabs.length===1")
    finally:
        if c.p.poll() is None:c.stop()
