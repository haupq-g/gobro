'use strict'
let pair=null, dock=0, gaming=false, powerTimer, napSites=[],shortcuts=[]
Object.assign(icons,{
  padlock:'M5 10H19V21H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14V17',
  Steam:'M3 9a9 9 0 1 1 0 6l3 1a4 4 0 0 0 8-1l4-3a4 4 0 1 0-6-4l-3 4ZM12 15a2 2 0 1 0-4 0a2 2 0 1 0 4 0M18 9a2 2 0 1 0-4 0a2 2 0 1 0 4 0',
  Discord:'M5 5L9 4L10 6H14L15 4L19 5L22 12V17L17 20L15 17H9L7 20L2 17V12ZM7 10V14H10V10ZM14 10V14H17V10Z',
  Twitch:'M3 2H22V15L16 21H12L9 24H6V21H2V6ZM6 4V17H10V20L13 17H16L20 13V4ZM10 7H12V13H10ZM15 7H17V13H15Z',
  split:'M3 4H21V20H3ZM12 4V20',
  rail:'M3 4H21V20H3ZM9 4V20M6 8V9M6 12V13',
  pulse:'M2 12H7L10 4L14 20L17 12H22',
  tasks:'M3 4H21V18H3ZM8 21H16M7 14V11M12 14V8M17 14V10'
})
Object.assign(glyphs,{toggleRail:'rail',powerOptions:'pulse',powerPanel:'pulse',
  taskManager:'tasks',splitPicker:'split',preferences:'edit',preferencesView:'edit',
  savedSets:'tabs',sessionPanel:'tabs',railPanel:'rail',mediaOptions:'playing',mediaPanel:'playing'})

function duplicates(){
  const seen=new Set(tabs.filter(t=>t===active||t.pinned||t.locked).map(t=>t.url))
  return otherTabs(false).filter(t=>{
    if(!t.url||t.error||t.busy||t.playing||t.grants||t.napping||t.asleep)return false
    if(seen.has(t.url))return true
    seen.add(t.url)
    return false
  })
}
let hoverTimer,hoverTab,peekVisible=false
const thumbnails=new WeakMap()
async function thumbnail(t){
  if(!t?.url||t.lazy||t.error||t.asleep||t.napping)return
  const url=t.url
  try{
    const bytes=await window.__TAURI_INTERNALS__.invoke('menu_preview',{id:t.id})
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
    const canvas=document.createElement('canvas')
    canvas.width=480
    canvas.height=250
    canvas.getContext('2d').drawImage(bitmap,0,0,480,250)
    bitmap.close()
    if(url===t.url)thumbnails.set(t,canvas.toDataURL('image/jpeg',.8))
  }catch{ /* A background renderer may have no frame yet. */ }
}
function hidePeek(){
  clearTimeout(hoverTimer)
  hoverTab=null
  if(peekVisible)call('peek').catch(()=>{})
  peekVisible=false
}
window.addEventListener('blur',hidePeek)
function peek(t){
  hidePeek()
  hoverTab=t
  hoverTimer=setTimeout(async()=>{
    if(t===active||pair?.includes(t))await thumbnail(t)
    const image=thumbnails.get(t)
    if(hoverTab!==t||!tabs.includes(t)||sheet.open||video)return
    peekVisible=true
    const x=Math.max(0,Math.min(innerWidth-252,t.node.getBoundingClientRect().left))
    const detail=[t.lazy?'Загрузится при выборе':t.asleep?'Спит':'',t.url&&new URL(t.url).host].filter(Boolean).join(' · ')
    await call('peek',t.id,{x,title:t.title||t.url||'Новая вкладка',detail,image,tint:getComputedStyle(sheet).backgroundColor}).catch(()=>{})
  },450)
}

click('mediaOptions',async()=>{
  const [volume,rate,pip]=await call('levels',active.id)||[active.levels?.volume??1,active.levels?.rate??1,false]
  $('volume').value=Math.round(volume*100)
  $('level').value=$('volume').value+'%'
  $('rate').value=rate
  $('pip').textContent=pip?'Вернуть видео на страницу':'Видео поверх окон'
  await dialog('mediaPanel','Видео и звук')
})
for(const key of ['volume','rate']){
  $(key).oninput=()=>{
    $('level').value=$('volume').value+'%'
    const n=Number($(key).value)/(key==='volume'?100:1)
    active.levels={...active.levels,[key]:n}
    call('adjust',active.id,{key,n}).catch(say)
  }
}
click('pip',async()=>{
  await dismiss()
  if(!await call('pip',active.id))say('Запустите видео на сайте с поддержкой плавающего окна')
})
click('deduplicate',async()=>{
  await dismiss()
  for(const t of duplicates().reverse()){
    if(!t.lazy&&!await call('canDiscard',t.id).catch(()=>false))continue
    await closeTab(t)
  }
})
click('lockTab',async()=>{
  active.locked=!active.locked
  draw(active)
  await dismiss()
})
function listSets(items){
  $('setList').replaceChildren()
  for(const {name,session} of items){
    const row=document.createElement('div')
    row.className='entry'
    const windows=[session,...session.extra||[]]
    const open=button(name,'Открыть в новых окнах',async()=>{
      for(const win of windows)await call('restoreWindow',0,win)
      await dismiss()
    })
    const count=document.createElement('small')
    count.textContent='Окон — '+windows.length+' · вкладок — '+windows.reduce((n,w)=>n+w.tabs.length,0)
    open.append(count)
    const remove=button('×','Удалить набор «'+name+'»',async()=>{
      if(!remove.dataset.confirm){
        remove.dataset.confirm='yes'
        remove.textContent='Удалить?'
        return
      }
      listSets(await call('removeSet',0,{name}))
    })
    row.append(open,remove)
    $('setList').append(row)
  }
}
click('savedSets',async()=>{
  listSets(await call('listSets'))
  await dialog('sessionPanel','Сохранённые сессии')
})
submit('newSet',async()=>{
  listSets(await call('saveSet',0,{name:$('setName').value,session:currentSession()}))
  $('setName').value=''
})

function paintPanes(){
  $('panes').hidden=!pair||video
  $('dockSize').hidden=!dock
  document.body.classList.toggle('dockedHome',!!dock&&!active.url)
  document.body.style.setProperty('--dock',dock+'px')
  $('panes').style.gridTemplateColumns=dock?'min('+dock+'px, calc(100% - 204px)) 1fr':''
  if(dock){
    $('dockSize').value=dock
    $('dockSize').style.left=($('paneLeft').offsetLeft+8)+'px'
  }
  if(!pair)return
  pair.forEach((tab,i)=>{
    const el=$(i?'paneRight':'paneLeft')
    el.textContent=tab.url?new URL(tab.url).origin:'Новая вкладка'
    el.title=tab.url
    el.setAttribute('aria-pressed',String(tab===active))
  })
}
async function endSplit(){
  pair=null
  if(sheet.open)await dismiss(false)
  await display()
}
click('exitSplit',endSplit)
click('paneLeft',()=>choose(pair[0]))
click('paneRight',()=>choose(pair[1]))
click('splitPages',async()=>{
  if(pair)return endSplit()
  const list=$('splitList')
  list.replaceChildren()
  for(const tab of tabs){
    if(tab===active||!tab.url||tab.error)continue
    const row=button(tab.title||tab.url,tab.url,async()=>{
      if(!tabs.includes(tab)||tab.error||!tab.url)throw 'Страница уже недоступна'
      pair=[active,tab]
      await dismiss()
    })
    const origin=document.createElement('small')
    origin.textContent=new URL(tab.url).origin
    row.append(origin)
    list.append(row)
  }
  if(!list.children.length)list.textContent='Откройте ещё один сайт в другой вкладке.'
  await dialog('splitPicker','Разделить экран')
})

function placeRail(){
  if(vertical)$('verticalTabs').style.top=document.querySelector('header').offsetHeight+'px'
  if(!$('rail').hidden)$('rail').style.top=document.querySelector('header').offsetHeight+'px'
}
new ResizeObserver(placeRail).observe(document.querySelector('header'))
function showRail(on){
  $('rail').hidden=!on
  $('toggleRail').setAttribute('aria-pressed',String(on))
  document.body.classList.toggle('hasRail',on)
  placeRail()
  if(!on&&dock){pair=null;dock=0}
}
click('toggleRail',async()=>{
  showRail($('rail').hidden)
  if(!privateMode)localStorage.setItem('rail',$('rail').hidden?'off':'on')
  if(sheet.open)await dismiss()
  else await display()
})
function railItem(title,glyph,fn){
  const item=button('',title,fn,glyph)
  item.setAttribute('aria-label',title)
  $('rail').append(item)
  return item
}
async function openSide(url){
  const main=dock?pair[1]:active
  if(dock&&(pair[0].shortcut===url||pair[0].url===url))return endSplit()
  let side=tabs.find(t=>t!==main&&!t.error&&(t.shortcut===url||t.url===url))
  if(!side)side=await create({url,lazy:true},false,tabs.length,true)
  side.shortcut=url
  if(main.error)return choose(side)
  pair=[side,main]
  dock=Number(!privateMode&&localStorage.getItem('dockWidth'))||320
  await choose(main,false)
}
$('dockSize').oninput=()=>{
  if(!dock||!pair)return
  dock=Number($('dockSize').value)
  if(!privateMode)localStorage.setItem('dockWidth',dock)
  paintPanes()
  call('dockWidth',dock).catch(say)
}
$('dockSize').onchange=()=>run(checkpoint)
function shortcutList(){
  $('shortcutList').replaceChildren()
  shortcuts.forEach(([url,mark],i)=>{
    const row=document.createElement('div')
    row.className='entry'
    const label=document.createElement('span')
    label.textContent=mark+' · '+new URL(url).hostname
    row.append(label,button('×','Удалить '+url,()=>{shortcuts.splice(i,1);saveShortcuts()}))
    $('shortcutList').append(row)
  })
}
function saveShortcuts(){
  if(!privateMode)localStorage.setItem('sideSites',JSON.stringify(shortcuts))
  buildRail()
  shortcutList()
}
submit('newShortcut',async()=>{
  const url=await call('link',0,$('shortcutUrl').value)
  const mark=$('shortcutMark').value.trim()
  if(!mark||Array.from(mark).length>3)throw 'Введите от одного до трёх символов'
  if(shortcuts.some(([site])=>site===url))throw 'Сайт уже добавлен'
  shortcuts.push([url,mark])
  saveShortcuts()
  $('newShortcut').reset()
})
function buildRail(){
  $('rail').replaceChildren()
  for(const [id,title,glyph] of [['listTabs','Вкладки','tabs'],['books','Закладки','book'],
      ['visits','История','history'],['transfers','Загрузки','download'],['splitPages','Разделить экран','split']]){
    if(privateMode&&['books','visits'].includes(id))continue
    railItem(title,glyph,()=>{
      if(id==='splitPages'&&(!active.url||active.error))return say('Сначала откройте сайт')
      $(id).click()
    })
  }
  for(const [title,url] of [['Steam','https://store.steampowered.com/'],['Discord','https://discord.com/app'],
      ['Twitch','https://www.twitch.tv/'],['YouTube','https://www.youtube.com/']]){
    const item=railItem(title,title,()=>openSide(url))
    item.className='railSite'
  }
  for(const [url,mark] of shortcuts){
    const item=railItem(url,null,()=>openSide(url))
    item.textContent=mark
    item.className='railSite'
  }
  railItem('Свои сайты','plus',()=>{
    $('shortcutUrl').value=active.url?new URL(active.url).origin:''
    shortcutList()
    return dialog('railPanel','Свои сайты')
  }).id='addSide'
  railItem('Производительность','pulse',()=> $('powerOptions').click()).id='railPower'
  railItem('Скрыть панель','rail',()=> $('toggleRail').click())
}

async function showTasks(){
  if(sheet.open)await dismiss()
  await call('taskManager',active?.url&&!active.error?active.id:tabs.find(t=>t.url&&!t.lazy)?.id||0)
}
click('taskManager',showTasks)
click('showTasks',showTasks)
function napStats(){
  $('napStats').textContent=(gaming?'Игровой режим включён · ':'')+'Спят '+tabs.filter(t=>t.asleep).length+' из '+tabs.length+' · отложено '+tabs.filter(t=>t.lazy).length
}
function excluded(t){
  if(!t.url)return false
  const host=new URL(t.url).hostname.replace(/\.$/,'')
  return napSites.some(site=>host===site||host.endsWith('.'+site))
}
async function applyExceptions(sites){
  napSites=sites
  for(const t of tabs)if(excluded(t))await wakeTab(t)
  napStats()
}
submit('napForm',async()=>{
  const sites=$('napSites').value.trim().split(/\s+/).filter(Boolean).map(raw=>{
    if(!/^[\p{L}\p{N}.-]+$/u.test(raw))throw 'Укажите домен без протокола и пути'
    const host=new URL('https://'+raw).hostname.replace(/\.$/,'')
    if(!host||host.split('.').some(s=>!s))throw 'Проверьте домен'
    return host
  })
  await applyExceptions([...new Set(sites)])
  if(!privateMode)localStorage.setItem('napSites',napSites.join('\n'))
  await dismiss()
})
async function wakeTab(t){
  if(!t.asleep&&!t.napping)return
  await call('wakeTab',t.id)
  t.asleep=t.napping=false
  draw(t)
}
async function sleepIdle(immediate=false){
  const delay=Number($('napDelay').value)*60000
  if(!immediate&&!delay&&!gaming)return
  for(const t of tabs){
    if(!t.url||t.lazy||t===active||pair?.includes(t)||t.busy||t.pinned||t.error||t.playing||t.grants||t.napping||t.asleep||excluded(t))continue
    if(!gaming&&!immediate&&Date.now()-(t.lastUsed??Date.now())<delay)continue
    t.napping=await call('sleepTab',t.id)
  }
}
async function wakeAll(){
  for(const tab of tabs){
    tab.lastUsed=Date.now()
    await wakeTab(tab)
  }
  napStats()
}
async function updatePower(){
  if(!active)return
  const detected=$('detectGames').checked&&await call('gameRunning',0,gameNames)
  const on=$('gameOn').checked||detected
  if(gaming!==on){
    gaming=on
    document.body.classList.toggle('gaming',gaming)
    syncPortrait()
    if(!on)await wakeAll()
  }
  napStats()
  await sleepIdle()
}
click('powerOptions',()=>{
  $('napSites').value=napSites.join('\n')
  napStats()
  return dialog('powerPanel','Производительность')
})
click('napNow',()=>sleepIdle(true))
click('wakeAll',wakeAll)
for(const name of ['napDelay','gameOn','detectGames']){
  $(name).onchange=()=>run(async()=>{
    if(!privateMode)localStorage.setItem(name,name==='napDelay'?$(name).value:$(name).checked?'on':'off')
    if(name==='napDelay'&&$(name).value==='0'&&!gaming)await wakeAll()
    await updatePower()
  })
}
function readShortcuts(){
  try{
    const items=JSON.parse(localStorage.getItem('sideSites')||'[]')
    return items.filter(([url,mark])=>typeof mark==='string'&&/^https?:$/.test(new URL(url).protocol))
  }catch{return []}
}
function loadWorkspace(){
  if(!privateMode){
    napSites=(localStorage.getItem('napSites')||'').split('\n').filter(Boolean)
    shortcuts=readShortcuts()
  }
  buildRail()
  if(!privateMode){
    $('gameOn').checked=localStorage.getItem('gameOn')==='on'
    $('detectGames').checked=localStorage.getItem('detectGames')==='on'
    const minutes=localStorage.getItem('napDelay')
    if([...$('napDelay').options].some(o=>o.value===minutes))$('napDelay').value=minutes
  }
  showRail(!privateMode&&localStorage.getItem('rail')==='on')
  if(!privateMode)localStorage.removeItem('browserSkin')
  if(!powerTimer)powerTimer=setInterval(()=>{if(active)run(updatePower)},15000)
  run(updatePower)
}
window.addEventListener('storage',e=>{
  if(privateMode||!active)return
  if(e.key==='napSites')run(()=>applyExceptions((e.newValue||'').split('\n').filter(Boolean)))
  if(e.key==='sideSites'){shortcuts=readShortcuts();buildRail()}
  if(e.key==='rail')run(async()=>{showRail(e.newValue==='on');if(!sheet.open)await display(false)})
  if(['gameOn','detectGames','napDelay'].includes(e.key)){
    if(e.key==='napDelay')$('napDelay').value=e.newValue
    else $(e.key).checked=e.newValue==='on'
    run(async()=>{if(e.key==='napDelay'&&e.newValue==='0'&&!gaming)await wakeAll();await updatePower()})
  }
})
