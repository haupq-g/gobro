import stage6 as s,sys,time
def search():
 s.boot()
 s.wait("!!active")
 for raw,want in [('ghbdtn','привет'),('gjujlf','погода'),('rfr ltkf','как дела'),('.ne,','ютуб'),('google','google'),('https://github.com','https://github.com'),('hello world','hello world')]:
  assert s.js(f"correctLayout('{raw}')")==want,raw
 s.js("$('query').value='gjujlf';$('query').oninput();true")
 s.wait("$('suggestions').firstChild?.value==='погода'")
 s.click('custom')
 s.wait("sheet.open")
 s.click('webHints')
 s.js("$('query').value='пог';$('query').oninput();true")
 s.wait("Array.from($('suggestions').children).some(o=>o.value==='погода')")
 s.click('hints')
 s.click('applyHero')
 s.wait('!sheet.open')
 s.close()
 s.boot()
 s.wait('!!active')
 s.js("$('query').value='пог';$('query').oninput();true")
 time.sleep(.5)
 assert s.js("!$('suggestions').childElementCount&&localStorage.getItem('hints')==='off'")
 print('PASS layout, hints and restart')
 s.close()
 time.sleep(5)
s.search=search
sys.argv=['stage6','search']
s.main()
