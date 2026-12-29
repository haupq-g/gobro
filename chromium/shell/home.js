'use strict'
async function initChromium(){
  await create(undefined,false)
  const tab=await chrome.tabs.getCurrent()
  const nativePage=url=>async()=>{await dismiss(false);await chrome.tabs.create({url})}
  const extensions=nativePage('chrome://extensions/')
  click('create',async()=>{await dismiss(false);await chrome.tabs.create({})})
  click('restore',async()=>{await dismiss(false);await chrome.sessions.restore()})
  click('remove',()=>chrome.tabs.remove(tab.id))
  click('transfers',nativePage('chrome://downloads/'))
  click('launch',nativePage('chrome://settings/onStartup'))
  click('engine',nativePage('chrome://settings/search'))
  click('pickAddon',extensions)
  click('installAddon',extensions)
  click('addonStore',nativePage('https://chromewebstore.google.com/category/extensions'))
  click('openChat',async()=>{
    const [existing]=await chrome.tabs.query({currentWindow:true,url:'https://search.brave.com/ask*'})
    if(existing)return chrome.tabs.update(existing.id,{active:true})
    await chrome.tabs.update(tab.id,{url:'https://search.brave.com/ask'})
  })
  $('pickAddon').textContent='Управление'
  $('addons').querySelector('p').textContent='Устанавливайте расширения из Chrome Web Store. Для своих проектов откройте «Управление», включите режим разработчика и нажмите «Загрузить распакованное расширение».'
  $('installAddon').textContent='Открыть управление'
  $('storeForm').hidden=true
  $('blockedCount').hidden=true
  $('manageTab').hidden=$('listTabs').hidden=true
  sheet.oncancel=e=>{e.preventDefault();run(()=>dismiss())}
  const [op,sourceId]=location.hash.slice(1).split('-')
  if(op==='menu')await menu()
  if(op==='addons')await openPane('addons')
  if(['book','read'].includes(op)){
    const source=await chrome.tabs.get(Number(sourceId))
    if(!source.incognito&&/^https?:/.test(source.url)){
      section=op
      items=await call('items')
      await editItem(op)
      $('itemName').value=source.title
      $('itemUrl').value=source.url
    }
  }
  if(!privateMode){
    const rules=await chrome.declarativeNetRequest.getDynamicRules()
    if(!rules.length)await setRules(settings.rules)
  }
  await refreshPlayer()
  chrome.tabs.onUpdated.addListener((id,changes)=>{
    if('audible' in changes||'mutedInfo' in changes||'title' in changes)refreshPlayer()
  })
  chrome.tabs.onRemoved.addListener(()=>refreshPlayer())
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'){
      refreshPlayer()
      if(!sheet.open)run(async()=>{settings=await call('load');paint()})
    }
  })
  document.documentElement.dataset.ready='true'
  if(!privateMode)checkChromiumRelease().catch(()=>{})
}
async function checkChromiumRelease(){
  const day=Math.floor(Date.now()/86400000)
  if(localStorage.releaseDay!==String(day)){
    const response=await fetch('https://api.github.com/repos/haupq-g/gobro/releases?per_page=30',
      {credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok)return
    const releases=await response.json()
    localStorage.removeItem('chromiumRelease')
    for(const release of releases){
      const match=/^chromium-v(\d+\.\d+\.\d+)$/.exec(release.tag_name)
      if(!match||release.draft||!release.assets.some(a=>a.name==='Gobro-Chromium-Setup-'+match[1]+'.exe'))continue
      localStorage.chromiumRelease=match[1]
      break
    }
    localStorage.releaseDay=day
  }
  const version=localStorage.chromiumRelease
  if(!/^\d+\.\d+\.\d+$/.test(version)||localStorage.skippedDay===String(day))return
  const current=chrome.runtime.getManifest().version.split('.').map(Number)
  if(!(version.split('.').map((n,i)=>Number(n)-current[i]).find(n=>n!==0)>0))return
  updateResult('Gobro Chromium '+version)
  getUpdate.hidden=false
  getUpdate.textContent='Открыть выпуск'
  getUpdate.onclick=()=>chrome.tabs.create({url:'https://github.com/haupq-g/gobro/releases/tag/chromium-v'+version})
  later.onclick=()=>{localStorage.skippedDay=day;banner.hidden=true}
}
let audioTab
async function refreshPlayer(){
  const pages=await chrome.tabs.query({currentWindow:true})
  const sites=pages.filter(t=>/^https?:/.test(t.url)&&!t.mutedInfo?.muted)
  audioTab=sites.find(t=>t.audible)||sites.find(t=>t.id===audioTab?.id)
  $('player').hidden=!audioTab
  if(!audioTab)return
  const {name,host}=siteInfo(audioTab.url)
  $('musicSource').lastElementChild.textContent=audioTab.title||name
  $('musicSource').title=audioTab.title||name
  icon($('musicSource').firstElementChild,host.endsWith('soundcloud.com')?'SoundCloud':'playing')
  icon($('toggleTrack'),audioTab.audible?'pause':'play')
  $('toggleTrack').title=audioTab.audible?'Пауза':'Воспроизвести'
  $('previousTrack').hidden=$('nextTrack').hidden=!/(^|\.)(soundcloud|youtube)\.com$/.test(host)
  $('musicSource').onclick=()=>chrome.tabs.update(audioTab.id,{active:true})
  for(const [id,action] of [['previousTrack','previous'],['nextTrack','next'],['toggleTrack','toggle']]){
    $(id).onclick=()=>run(()=>chrome.scripting.executeScript({target:{tabId:audioTab.id},func:mediaControl,args:[action]}))
  }
}
