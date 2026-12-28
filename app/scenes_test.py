import stage6 as s,sys,time
def scenes():
 s.boot()
 s.wait("currentHero==='@dawn'&&animateShade")
 s.js("window.localVideo=()=>{throw Error('offline')};true")
 s.click('custom')
 s.wait("sheet.open&&!$('appearance').hidden")
 assert s.js("!$('fetchHero')&&!$('heroCard')&&landscapes.size===4")
 for name in ['@polar','@plum','@dawn','@ember']:
  s.js(f"heroSelect.value='{name}';heroSelect.onchange();true")
  s.wait(f"currentHero==='{name}'&&!clip.src&&animateShade")
  s.js("window.lastScene=scenery.toDataURL();true")
  s.wait("scenery.toDataURL()!==lastScene")
  print('PASS',name)
 s.click('applyHero')
 s.wait('!sheet.open')
 s.close()
 s.boot()
 s.wait("currentHero==='@ember'&&!clip.src&&animateShade")
 print('PASS restart')
 s.close()
 time.sleep(2)
s.scenes=scenes
sys.argv=['stage6','scenes']
s.main()
