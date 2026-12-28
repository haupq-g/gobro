import stage6 as s,sys,time,base64,json
from check import js,wait
from pathlib import Path
def menus():
 s.boot()
 for w,h in [(1140,740),(540,430)]:
  s.c.u.SetWindowPos(s.c.hwnd,0,20,20,w,h,4)
  time.sleep(.3)
  s.click('openAddons')
  wait("sheet.open&&$('addonList').textContent.includes('пока нет')")
  js("window.beforePanel=scenery.toDataURL();true")
  wait("sheet.open&&animateShade&&scenery.toDataURL()!==beforePanel")
  time.sleep(.3)
  rect=js("[sheet.getBoundingClientRect().top,$('openAddons').getBoundingClientRect().bottom,sheet.getBoundingClientRect().right,innerWidth,sheet.scrollWidth-sheet.clientWidth,sheet.getBoundingClientRect().bottom,innerHeight]")
  print(rect)
  assert abs(rect[0]-rect[1]-6)<2 and rect[2]<=rect[3] and not rect[4] and rect[5]<=rect[6]
  if w==1140:
   data=js('probe:Page.captureScreenshot {"format":"png"}')
   Path('../probe/addons-ui.png').write_bytes(base64.b64decode(data['data']))
  s.click('dismiss')
  wait('!sheet.open')
 s.click('menu')
 wait("sheet.open&&!$('actions').hidden")
 s.click('openTransfer')
 wait("!$('unlock').hidden&&!$('transferGuide').hidden")
 assert js('animateShade')
 js("$('master').value=$('repeatMaster').value='example demo 12121';$('unlock').requestSubmit()")
 wait("!$('unlocked').hidden&&document.activeElement===$('importCsv')")
 csv=s.root/'sample.csv'
 csv.write_text('url,username,password\nhttps://example.org,user,sample\n',encoding='utf8')
 js("call('vaultImport',0,"+json.dumps(str(csv))+").then(updateLogins);true")
 wait("$('importResult').textContent.includes('Добавлено 1')")
 s.click('dismiss')
 wait("!sheet.open&&!$('logins').textContent")
 print('PASS menus and import')
 s.close()
 time.sleep(2)
s.menus=menus
sys.argv=['stage6','menus']
s.main()
