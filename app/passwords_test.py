import stage6 as s,sys,time
from check import js,wait
def passwords():
 s.boot()
 s.goto(s.c.base+'/')
 s.click('saveSiteLogin')
 wait("!$('newLogin').hidden")
 assert js("$('loginSite').value===new URL(active.url).origin")
 js("$('loginUser').value='demo';$('loginPass').value='test-only';true")
 s.click('saveLogin')
 wait("vaultItems.length===1&&$('newLogin').hidden")
 assert js("!$('logins').textContent.includes('test-only')")
 s.click('addLogin')
 wait("!$('newLogin').hidden")
 js("$('loginSite').value='example.org';$('loginPass').value='test-2';true")
 s.click('saveLogin')
 wait("vaultItems.length===2&&!$('logins').querySelector('output')")
 s.click('lockVault')
 wait("!sheet.open&&!vaultItems.length&&!$('loginPass').value")
 s.click('menu')
 wait("sheet.open&&!$('actions').hidden")
 s.click('openTools')
 wait("vaultItems.length===2&&!$('unlocked').hidden")
 print('PASS save, masking, manual entry and re-open')
 s.close()
 time.sleep(4)
s.passwords=passwords
sys.argv=['stage6','passwords']
s.main()
