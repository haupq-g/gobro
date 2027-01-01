'use strict'
let pair=null, gaming=false, powerTimer
Object.assign(icons,{
  Steam:'M3 9a9 9 0 1 1 0 6l3 1a4 4 0 0 0 8-1l4-3a4 4 0 1 0-6-4l-3 4ZM12 15a2 2 0 1 0-4 0a2 2 0 1 0 4 0M18 9a2 2 0 1 0-4 0a2 2 0 1 0 4 0',
  Discord:'M5 5L9 4L10 6H14L15 4L19 5L22 12V17L17 20L15 17H9L7 20L2 17V12ZM7 10V14H10V10ZM14 10V14H17V10Z',
  Twitch:'M3 2H22V15L16 21H12L9 24H6V21H2V6ZM6 4V17H10V20L13 17H16L20 13V4ZM10 7H12V13H10ZM15 7H17V13H15Z',
  split:'M3 4H21V20H3ZM12 4V20',
  rail:'M3 4H21V20H3ZM9 4V20M6 8V9M6 12V13',
  pulse:'M2 12H7L10 4L14 20L17 12H22',
  tasks:'M3 4H21V18H3ZM8 21H16M7 14V11M12 14V8M17 14V10'
})
Object.assign(glyphs,{toggleRail:'rail',powerOptions:'pulse',powerPanel:'pulse',browserThemes:'palette',
  browserColors:'palette',taskManager:'tasks',splitPicker:'split',preferences:'edit',preferencesView:'edit'})

function paintPanes(){
  $('panes').hidden=!pair||video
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
  if(!$('rail').hidden)$('rail').style.top=document.querySelector('header').offsetHeight+'px'
}
new ResizeObserver(placeRail).observe(document.querySelector('header'))
function showRail(on){
  $('rail').hidden=!on
  $('toggleRail').setAttribute('aria-pressed',String(on))
  document.body.classList.toggle('hasRail',on)
  placeRail()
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
    const item=railItem(title,title,async()=>{
      const open=tabs.find(t=>t.url&&new URL(t.url).origin===new URL(url).origin)
      if(open)return choose(open)
      await create()
      await navigate(url)
    })
    item.className='railSite'
  }
  railItem('Производительность','pulse',()=> $('powerOptions').click()).id='railPower'
  railItem('Скрыть панель','rail',()=> $('toggleRail').click())
}

const browserSkins={classic:['Графит','#bbbcc2'],hero:['Герой','#ebb575'],glacier:['Лёд','#74c9fc'],
  groves:['Изумруд','#55e1ad'],orchid:['Аметист','#c29aff'],lava:['Лава','#ff8a69']}
function applySkin(key){
  if(!Object.hasOwn(browserSkins,key))key='classic'
  document.body.dataset.skin=key
  const hero=$('home').style.getPropertyValue('--hero-accent')
  document.body.style.setProperty('--skin',key==='hero'&&hero||browserSkins[key][1])
  for(const b of $('swatches').children)b.setAttribute('aria-pressed',String(b.dataset.skin===key))
}
for(const [key,[title,color]] of Object.entries(browserSkins)){
  const swatch=button(title,title,()=>{
    applySkin(key)
    if(!privateMode)localStorage.setItem('browserSkin',key)
  })
  swatch.dataset.skin=key
  swatch.style.setProperty('--sample',color)
  $('swatches').append(swatch)
}
click('browserThemes',()=>dialog('browserColors','Темы браузера'))
async function showTasks(){
  if(sheet.open)await dismiss()
  await call('taskManager',active?.url&&!active.error?active.id:tabs.find(t=>t.url)?.id||0)
}
click('taskManager',showTasks)
click('showTasks',showTasks)
function napStats(){
  $('napStats').textContent=(gaming?'Игровой режим включён · ':'')+'Спят '+tabs.filter(t=>t.asleep).length+' из '+tabs.length
}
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
    if(!t.url||t===active||pair?.includes(t)||t.busy||t.pinned||t.error||t.playing||t.grants||t.napping||t.asleep)continue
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
  const detected=$('detectGames').checked&&await call('gameRunning')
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
function loadWorkspace(){
  buildRail()
  if(!privateMode){
    $('gameOn').checked=localStorage.getItem('gameOn')==='on'
    $('detectGames').checked=localStorage.getItem('detectGames')==='on'
    const minutes=localStorage.getItem('napDelay')
    if([...$('napDelay').options].some(o=>o.value===minutes))$('napDelay').value=minutes
  }
  showRail(!privateMode&&localStorage.getItem('rail')==='on')
  applySkin(privateMode?'classic':localStorage.getItem('browserSkin'))
  if(!powerTimer)powerTimer=setInterval(()=>{if(active)run(updatePower)},15000)
  run(updatePower)
}
window.addEventListener('storage',e=>{
  if(privateMode||!active)return
  if(e.key==='browserSkin')applySkin(e.newValue)
  if(e.key==='rail')run(async()=>{showRail(e.newValue==='on');if(!sheet.open)await display(false)})
  if(['gameOn','detectGames','napDelay'].includes(e.key)){
    if(e.key==='napDelay')$('napDelay').value=e.newValue
    else $(e.key).checked=e.newValue==='on'
    run(async()=>{if(e.key==='napDelay'&&e.newValue==='0'&&!gaming)await wakeAll();await updatePower()})
  }
})
