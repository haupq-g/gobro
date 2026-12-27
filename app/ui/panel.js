'use strict'
const $ = id => document.getElementById(id)
const call = (action,id=0,value=null) => window.__TAURI_INTERNALS__.invoke('control',{action,id,value})
const tabs = [], sheet = $('sheet'), address = $('address')
let settings={hidden:[],links:[],search:'',rules:{enabled:false,hosts:[],exceptions:[]}}, active, full=false, video=false
let privateMode=false
let pending, editing, notice, queue=Promise.resolve()
function say(text){
  if(sheet.open){$('problem').textContent=text;return}
  clearTimeout(notice)
  $('message').textContent=text
  $('message').hidden=false
  notice=setTimeout(()=>$('message').hidden=true,3600)
}
function run(fn){queue=queue.then(fn).then(checkpoint).catch(e=>say(String(e)));return queue}
const icons={home:"M4 10l8-7 8 7v10H4Z M10 20v-6h4v6",back:"M20 12H4m7-7-7 7 7 7",next:"M4 12h16m-7-7 7 7-7 7",close:"M6 6l12 12M6 18 18 6",plus:"M4 12h16M12 4v16",reload:"M20 10a8 8 0 1 0 0 5M20 4v6h-6",menu:"M4 6h16M4 12h16M4 18h16",search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",book:"M6 4h12v17l-6-4-6 4Z",info:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5",edit:"M4 7h3m5 0h8M7 5h5v4H7ZM4 17h8m5 0h3m-8-2h5v4h-5Z",warning:"M12 3 2 20h20Z M12 9v5m0 3v.2"}
icons.minimize='M3 12h18'
icons.maximize='M4 4h16v16H4Z'
icons.restoreWindow='M4 8h12v12H4ZM8 8V4h12v12h-4'
icons.pin='M9 3h6l-1 6 4 5H6l4-5Zm3 11v7'
icons.muted='M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5'
icons.playing='M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14'
Object.assign(icons,{
  private:'M3 11h18M6 11l2-7h8l2 7M10 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm10 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm-10 0h4',
  tabs:'M3 7h14v13H3ZM7 4h14v12',
  history:'M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v5l4 2',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  print:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6Zm11-3h1',
  file:'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4',
  folder:'M3 5h7l2 3h9v12H3Z',
  read:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  check:'M4 12l5 5L20 6',
  group:'M3 4h7v7H3Zm11 0h7v7h-7ZM3 15h7v6H3Zm11 0h7v6h-7Z',
  image:'M3 4h18v16H3ZM3 17l6-6 4 4 3-3 5 5M16 8h.1',
  palette:'M12 3a9 9 0 1 0 0 18q3 0 2-3t3-3q4 0 4-4a9 9 0 0 0-9-8ZM7 12h.5M10 8h.5M15 8h.5M17 11h.5',
  link:'M10 7l2-2a5 5 0 0 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2M9 15l6-6',
  save:'M4 3h13l4 4v14H4ZM8 3v6h8V3M8 21v-8h9v8',
  power:'M12 2v10M7 5a9 9 0 1 0 10 0',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2'
})
const glyphs={
  newPrivate:'private',create:'plus',manageTab:'tabs',listTabs:'search',restore:'history',find:'search',print:'print',pdf:'file',
  screen:'expand',visits:'history',books:'book',reading:'read',look:'palette',transfers:'download',launch:'power',filtering:'shield',
  engine:'search',cleanup:'trash',about:'info',remove:'close',retry:'reload',ungroup:'back',dissolve:'group',
  fetchHero:'download',delete:'trash',revoke:'reload',clearSite:'trash',cancelReset:'close',applyReset:'check',keepData:'back',
  erase:'trash',deny:'close',allow:'check',browse:'folder',cancelSave:'close',current:'tabs',skip:'plus',recover:'history',
  addFolder:'folder',cancelItem:'close',confirmYes:'trash',confirmNo:'back',incognito:'private',
  saveFile:'save',permission:'shield',tabTools:'tabs',tabPicker:'search',rules:'shield',details:'info',diagnostics:'info',
  resetForm:'trash',clearConfirm:'trash',shortcut:'link',appearance:'palette',provider:'search',confirmDelete:'trash',
  item:'book',recovery:'history',launchForm:'power',downloads:'download'
}
function icon(el,name,inline=false){
  if(el.dataset.icon===name&&el.firstElementChild?.matches("svg"))return
  el.dataset.icon=name
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',icons[name])
  svg.append(path)
  if(inline){
    el.querySelector(':scope > .glyph')?.remove()
    svg.classList.add('glyph')
    el.prepend(svg)
  }else el.replaceChildren(svg)
}
function button(label,title,fn,glyph){
  const b=document.createElement('button')
  b.textContent=label
  b.title=title
  if(title&&/^[×＋…↑↓←→]$/.test(label))b.setAttribute('aria-label',title)
  if(label==='×')icon(b,'close')

  if(glyph)icon(b,glyph,true)
  b.onclick=()=>run(fn)
  return b
}
function draw(t){
  const title=t.title||t.url||'Новая вкладка'
  t.name.textContent=title
  t.node.classList.toggle('pinned',!!t.pinned)
  t.badge.textContent=t.group||''
  t.badge.hidden=!t.group||!!t.pinned
  t.sound.hidden=!t.muted&&!t.playing
  if(!t.sound.hidden)icon(t.sound,t.muted?'muted':'playing')
  t.select.title=[t.pinned&&'Закреплена',t.group,title,t.muted?'Без звука':t.playing&&'Воспроизведение'].filter(Boolean).join(' · ')
  t.select.setAttribute('aria-label',t.select.title)
  const origin=t.url?new URL(t.url).origin:''
  const source=origin&&(favicons[origin]||origin+'/favicon.ico')
  t.icon.dataset.origin=origin
  if(t.icon.dataset.source!==source){
    icon(t.icon,origin?'site':'home')
    t.icon.dataset.source=source
    if(source)siteImage(t.icon,source)
  }
  t.icon.className=t.busy?'busy':''
  if(t!==active)return
  $('home').hidden=!!t.url
  syncPortrait()
  $('error').hidden=!t.error
  $('reason').textContent=t.error||''
  $('back').disabled=!t.back
  $('forward').disabled=!t.forward
  $('reload').disabled=!t.url
  icon($('reload'),t.busy?'close':'reload')
  $('reload').title=t.busy?'Остановить':'Обновить'
  $('reload').setAttribute('aria-label',$('reload').title)
  const insecure=t.url.startsWith('http:')
  icon($('info'),insecure?'warning':'info')
  $('info').setAttribute('aria-label',insecure?'Сведения о сайте, HTTP без шифрования':'Сведения о сайте')
  if(t.draft===undefined)address.value=t.url
}
async function display(){
  const t=active
  draw(t)
  await call('show',t.url&&!t.error?t.id:0)
}
async function fullscreen(windowMode,elementMode){
  full=windowMode
  video=elementMode
  await call('fullscreen',0,{full:full||video,video})
}
async function dismiss(restore=true){
  if(asking){
    await call('download',asking)
    asking=0
  }
  if(pending){
    await call('permission',pending.id,{token:pending.token,allow:false})
    pending=null
  }
  if(!$('recovery').hidden&&sheet.open)recoverable=null
  if(!$('appearance').hidden)releasePreview()
  sheet.close()
  $('menu').setAttribute('aria-expanded','false')
  const preview=$('menuPreview')
  if(preview.src){
    URL.revokeObjectURL(preview.src)
    preview.removeAttribute('src')
  }
  if(restore)await display()
}
async function choose(t){
  if(!$('finder').hidden)await stopFind()
  if(sheet.open)await dismiss(false)
  if(video&&t!==active)await fullscreen(full,false)
  ++suggestion
  $('suggestions').replaceChildren()
  active=t
  for(const tab of tabs){
    tab.node.classList.toggle('active',tab===t)
    tab.select.setAttribute('aria-selected',tab===t)
  }
  t.node.scrollIntoView({block:'nearest',inline:'nearest'})
  address.value=t.draft??t.url
  $('query').value=t.query||''
  await display()
  if(!t.url)address.focus()
}
const closed=[]
const pinCount=()=>tabs.filter(t=>t.pinned).length
new ResizeObserver(()=>active?.node.scrollIntoView({block:'nearest',inline:'nearest'})).observe($('tabs'))
function moveTab(t,index){
  const from=tabs.indexOf(t)
  if(from<0||index<0||index>=tabs.length||index===from)return
  index=t.pinned?Math.min(index,pinCount()-1):Math.max(index,pinCount())
  tabs.splice(from,1)
  tabs.splice(index,0,t)
  $('tabs').insertBefore(t.node,tabs[index+1]?.node??null)
  active.node.scrollIntoView({inline:'nearest'})
}
function dragTab(t,e){
  if(e.button!==0||!e.isPrimary||e.target.closest('.closeTab'))return
  const node=t.node
  const cancel=()=>{
    node.classList.remove('dragging')
    node.onpointermove=node.onpointerup=node.onlostpointercapture=null
    document.removeEventListener('keydown',escape)
    if(node.hasPointerCapture(e.pointerId))node.releasePointerCapture(e.pointerId)
  }
  const escape=key=>{if(key.key==='Escape')cancel()}
  document.addEventListener('keydown',escape)
  node.onlostpointercapture=cancel
  const strip=$('tabs').getBoundingClientRect()
  const outside=({clientX:x,clientY:y})=>y<strip.top-12||y>strip.bottom+12||x<0||x>innerWidth
  const detach=()=>tabs.length===1?call('dragWindow'):call('detach',t.id)
  node.onpointermove=move=>{
    if(move.pointerId!==e.pointerId||Math.hypot(move.clientX-e.clientX,move.clientY-e.clientY)<5)return
    if(outside(move)){
      cancel()
      run(detach)
      return
    }
    node.setPointerCapture(e.pointerId)
    node.classList.add('dragging')
  }
  node.onpointerup=up=>{
    const dragging=node.classList.contains('dragging')
    cancel()
    if(!dragging)return
    const x=up.clientX
    if(outside(up)){
      if(tabs.length>1)run(detach)
    }else{
      const target=document.elementFromPoint(x,strip.top+20)?.closest('.tab')
      const index=tabs.findIndex(tab=>tab.node===target)
      if(index>=0)run(()=>moveTab(t,index))
    }
  }
}
async function create(saved){
  const t={url:'',...saved,id:saved?.id??await call('nextTab'),node:document.createElement('div'),icon:document.createElement('i'),name:document.createElement('span')}
  t.node.className='tab'
  t.select=button('','',()=>choose(t))
  t.select.setAttribute('role','tab')
  icon(t.icon,'home')
  t.name.className='label'
  t.badge=document.createElement('span')
  t.badge.className='group'
  t.sound=document.createElement('i')
  t.sound.className='sound'
  t.select.append(t.icon,t.badge,t.name,t.sound)
  const close=button('×','Закрыть вкладку',()=>closeTab(t))
  close.className='closeTab'
  t.node.append(t.select,close)
  t.node.oncontextmenu=e=>{
    e.preventDefault()
    run(async()=>{if(active!==t)await choose(t);await tabTools()})
  }
  t.node.onpointerdown=e=>dragTab(t,e)
  $('tabs').append(t.node)
  tabs.push(t)
  await choose(t)
  if(tabs.length===2)call('prepare').catch(say)
}
async function closeTab(t,moved=false){
  const index=tabs.indexOf(t)
  if(index<0)return
  if(tabs.length===1)return call('closeWindow')
  if(t===active&&!$('finder').hidden)await stopFind()
  if(sheet.open)await dismiss(false)
  if(t===active&&video)await fullscreen(full,false)
  if(!moved&&!privateMode)closed.push({index,url:t.url,pinned:t.pinned,group:t.group})
  if(closed.length>30)closed.shift()
  tabs.splice(index,1)
  t.node.remove()
  if(t===active)await choose(tabs[Math.min(index,tabs.length-1)])
  if(!moved&&t.url)await call('close',t.id)
}
async function navigate(input,engine){
  const url=engine?await call('quickSearch',0,{engine,input}):await call('resolve',0,input)
  const t=active
  await call('open',t.id,url)
  Object.assign(t,{url,draft:undefined,title:'',busy:true,error:'',query:'',stopped:false})
  address.blur()
  await display()
}
async function reload(){
  if(!active.url)return
  if(active.error)return navigate(active.url)
  active.stopped=active.busy
  await call(active.busy?'stop':'reload',active.id)
}
async function dialog(id,title){
  if(!$('finder').hidden)await stopFind()
  if(sheet.open)await dismiss(false)
  await call('overlay')
  $('heading').textContent=title
  if(id!=='actions')icon($('heading'),id==='library'?section:glyphs[id],true)
  $('problem').textContent=''
  for(const el of sheet.children)if(el.id&&el.id!=='problem')el.hidden=el.id!==id
  sheet.showModal()
  syncPortrait()
  if(id==='confirmDelete')$('confirmNo').focus()
  else $(id).querySelector('button,input,select')?.focus()
}
const page=(cmd,extra={})=>call('page',active.id,{cmd,...extra})
async function stopFind(){
  $('finder').hidden=true
  $('navigation').hidden=false
  $('term').value=$('matches').textContent=''
  await page('stopFind')
}
async function countMatches(){
  if($('finder').hidden||!$('term').value)return
  const [index,count]=await page('count')
  $('matches').textContent=count?index+' из '+count:'Не найдено'
}
async function stepFind(back){
  if(!$('term').value)return
  await page(back?'previous':'next')
  await countMatches()
  $('term').focus()
}
$('term').oninput=()=>run(async()=>{
  if($('finder').hidden)return
  const term=$('term').value
  $('matches').textContent=''
  if(term)await page('find',{term})
  else await page('stopFind')
})
$('term').onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();run(()=>stepFind(e.shiftKey))}
}
submit('finder',()=>stepFind(false))
click('prior',()=>stepFind(true))
click('endFind',()=>key('escape'))
for(const id of ['find','print','larger','smaller','resetZoom'])click(id,()=>key(id))
async function key(k){
  if(k==='tabs'&&!pending&&!asking&&!video)return tabSearch()
  if(k==='mute'&&!sheet.open)return mute()
  if(k==='menu')return sheet.open?dismiss():menu()
  if(k==='find'||k==='print'){
    if(!active.url||active.error||video||pending||asking)return
    if(sheet.open)await dismiss()
    if(k==='print'){
      if(!$('finder').hidden)await stopFind()
      return page('print')
    }
    await call('focus')
    $('navigation').hidden=true
    $('finder').hidden=false
    $('term').focus()
    $('term').select()
    return
  }
  if(['larger','smaller','resetZoom'].includes(k)){
    if(active.url&&!active.error&&(!sheet.open||!$('actions').hidden))
      $('resetZoom').textContent=await page(k)+'%'
    return
  }
  if(!$('finder').hidden&&['address','escape','reload','fullscreen'].includes(k)){
    await stopFind()
    if(k==='escape')return display()
  }
  if(k==='private')return call('newPrivate')
  if(privateMode&&['history','bookmark'].includes(k))return say('В приватном окне библиотека отключена')
  if(k==='escape'){
    if(sheet.open)return dismiss()
    if(video||full)return fullscreen(false,false)
    active.draft=undefined
    return display()
  }
  if(k==='restore'){
    const entry=closed.at(-1)
    if(!entry)return say('Нет закрытых вкладок')
    await create()
    Object.assign(active,{pinned:entry.pinned,group:entry.group})
    draw(active)
    moveTab(active,Math.min(entry.index,tabs.length-1))
    if(entry.url)await navigate(entry.url)
    closed.pop()
    return
  }
  if((k==='left'||k==='right')&&sheet.open)return
  if(k==='left'||k==='right')return moveTab(active,tabs.indexOf(active)+(k==='left'?-1:1))
  if(k==='downloads')return transfers()
  if(k==='history')return library('history')
  if(k==='bookmark'){await library('book');return editItem('book')}
  if(k==='new')return create()
  if(k==='close')return closeTab(active)
  if(k==='next'||k==='prev')return choose(tabs[(tabs.indexOf(active)+(k==='next'?1:-1)+tabs.length)%tabs.length])
  if(sheet.open)await dismiss()
  if(k==='address'){
    if(video)await fullscreen(false,false)
    await call('focus')
    address.focus()
    address.select()
  }
  if(k==='reload'&&active.url)return active.error?reload():call('reload',active.id)
  if(k==='fullscreen')return fullscreen(!full,false)
}
window.receive=(id,event)=>run(async()=>{
  if(event.reset){
    if(window.spare&&!tabs.length)return
    if(event.reset==='history'){
      ++suggestion
      $('suggestions').replaceChildren()
      if(sheet.open&&section==='history'&&!$('library').hidden)await refresh()
    }else{
      settings=await call('load')
      paint()
      if(sheet.open&&!$('rules').hidden)await dismiss()
    }
    return
  }
  if(event.tab){
    if(window.spare)await loadHome()
    await create({...event.tab,id})
    return call('followTab')
  }
  if(event.destination){
    const t=tabs.find(tab=>tab.id===id)
    const {node,icon,name,select,badge,sound,...tab}=t||{}
    const move=t&&!sheet.open&&!video
    if(move&&active===t&&!$('finder').hidden)await stopFind()
    await call('transfer',id,{destination:event.destination,tab:move?tab:null})
    if(move)await closeTab(t,true)
    if(tabs.length>1)call('prepare').catch(say)
    return
  }
  if(event.job)return updateJob(event)
  if(event.download){
    if(active.id!==id||sheet.open||video)return call('download',event.download)
    if(active.previous){
      Object.assign(active,active.previous,{error:'',busy:false,download:true})
      draw(active)
    }
    asking=event.download
    $('directory').value=event.dir||''
    $('filename').value=event.name
    $('source').textContent='Источник — '+event.origin
    return dialog('saveFile','Сохранить файл')
  }
  if(event.warning)return say(event.warning)
  if(event.key)return key(event.key)
  const t=tabs.find(t=>t.id===id)
  if(!t)return
  if(event.favicon){rememberFavicon(event.origin,event.favicon);return}
  if('filtered'in event){t.filtered=event.filtered;return}
  if('muted'in event){
    t.muted=event.muted
    t.playing=event.playing
  }
  if('found'in event){
    if(t===active&&!$('finder').hidden){
      if(event.found)await countMatches()
      else $('matches').textContent='Ошибка поиска'
    }
    return
  }
  if('cleared'in event){
    say(event.cleared?'Данные удалены для '+event.origin:'Ошибка удаления данных')
    return
  }
  if(event.processFailed===1){
    if(asking&&t===active)await dismiss()
    t.busy=false
    t.error='Процесс страницы завершился. Можно загрузить её заново.'
    if(t===active&&!sheet.open)await display()
    return
  }
  if(event.popup){
    if(t!==active||sheet.open)return
    await create()
    return navigate(event.popup)
  }
  if(event.blocked&&t===active)say('Всплывающее окно заблокировано')
  if(event.permission){
    if(t!==active||sheet.open||video)return call('permission',id,{token:event.token,allow:false})
    $('request').textContent=event.origin+' запрашивает доступ — '+event.permission
    await dialog('permission','Разрешение сайта')
    pending={id,token:event.token,origin:event.origin,kind:event.permission}
    return
  }
  if('video'in event&&t===active)await fullscreen(full,event.video)
  if(event.start){
    t.filtered=0
    if(t.grants)t.grants.previous=true
    if(t===active&&!$('finder').hidden)await stopFind()
    if(asking&&t===active)await dismiss()
    if(pending?.id===id)await dismiss()
    if(!t.busy&&!t.error)t.previous={url:t.url,title:t.title}
    t.download=false
    Object.assign(t,{target:event.start,busy:true,title:'',error:''})
  }
  if(event.url&&event.url!=='about:blank'&&!t.error){
    t.url=event.url;t.back=event.back;t.forward=event.forward
  }
  if('title'in event&&!t.error)t.title=event.title==='about:blank'?'':event.title
  if('end'in event){
    if(!event.end&&t.grants?.previous)t.grants=null
    t.busy=false
    if(event.end&&!event.cancel&&!t.stopped&&!t.download){
      t.url=t.target||t.url
      t.title='Ошибка загрузки'
      t.error=(event.end<=5||event.end===9&&t.url.startsWith('https:')?'Защищённое соединение не установлено. ':'Проверьте адрес и соединение. ')+'Код WebView2 — '+event.end
    }
    if(!event.end)t.previous={url:t.url,title:t.title}
    t.stopped=false
    if(t===active&&!sheet.open&&t.error)return display()
  }
  draw(t)
})
address.oninput=()=>{
  active.draft=address.value
  suggest()
}
$('query').oninput=()=>active.query=$('query').value
function submit(id,fn){$(id).onsubmit=e=>{e.preventDefault();run(fn)}}
submit('bar',()=>navigate(address.value))
const quick=$('quickEngine')
function showEngine(){
  const engine=quick.value
  quick.parentElement.title=engine||quick.selectedOptions[0].text
  $('query').placeholder=engine?'Поиск в '+engine:'Поиск'
}
quick.onchange=()=>{
  showEngine()
  if(!privateMode)localStorage.setItem('quickEngine',quick.value)
  $('query').focus()
}
submit('field',()=>navigate($('query').value,quick.value))
function click(id,fn){$(id).onclick=()=>run(fn)}
click('plus',create)
click('minimize',()=>call('minimize'))
click('closeWindow',()=>call('closeWindow'))
async function toggleWindow(){
  if(full)return fullscreen(false,false)
  await call('maximize')
}
click('maximize',toggleWindow)
document.querySelector('.top').onmousedown=e=>{
  if(e.button!==0||e.target.closest('button,.tab'))return
  if(e.detail===2)run(toggleWindow)
  else if(!full)call('dragWindow').catch(say)
}
async function windowState(){
  const restore=full||await call('maximized')
  document.body.classList.toggle('expanded',restore||video)
  const b=$('maximize')
  icon(b,restore?'restoreWindow':'maximize')
  b.title=full?'Выйти из полного экрана':restore?'Восстановить':'Развернуть'
  b.setAttribute('aria-label',b.title)
}
window.addEventListener('resize',()=>windowState().catch(say))
for(const edge of ['North','South','West','East','NorthWest','NorthEast','SouthWest','SouthEast']){
  const grip=document.createElement('div')
  grip.className='grip '+edge
  grip.style.cursor=edge.replace(/[a-z]/g,'').toLowerCase()+'-resize'
  grip.onmousedown=e=>{
    if(e.button!==0)return
    e.preventDefault()
    call('resizeWindow',0,edge).catch(say)
  }
  document.body.append(grip)
}

async function historyStep(cmd){
  active.draft=undefined
  if(active.error){active.error='';await display()}
  await call(cmd,active.id)
}
click('back',()=>historyStep('back'))
click('forward',()=>historyStep('forward'))
click('reload',reload)
click('retry',reload)
async function tabTools(){
  $('pin').textContent=active.pinned?'Открепить вкладку':'Закрепить вкладку'
  $('mute').hidden=!active.url||!!active.error
  $('mute').textContent=active.muted?'Включить звук (Ctrl+M)':'Отключить звук (Ctrl+M)'
  $('groupName').value=active.group||''
  const groups=new Set(tabs.map(t=>t.group).filter(Boolean))
  $('groups').replaceChildren(...Array.from(groups,name=>new Option(name,name)))
  $('ungroup').hidden=$('dissolve').hidden=!active.group
  icon($('pin'),'pin',true)
  icon($('mute'),active.muted?'playing':'muted',true)
  await dialog('tabTools','Действия с вкладкой')
}
click('manageTab',tabTools)
click('pin',async()=>{
  const index=pinCount()
  active.pinned=!active.pinned
  moveTab(active,active.pinned?index:index-1)
  await dismiss()
})
async function mute(){
  if(!active.url||active.error)return say('Откройте страницу для управления звуком')
  active.muted=await page('mute')
  if(sheet.open)await dismiss()
  else draw(active)
}
click('mute',mute)
submit('groupForm',async()=>{
  active.group=$('groupName').value.trim()
  await dismiss()
})
click('ungroup',async()=>{active.group='';await dismiss()})
click('dissolve',async()=>{
  const name=active.group
  for(const t of tabs)if(t.group===name){t.group='';draw(t)}
  await dismiss()
})

function matchingTabs(){
  const q=$('tabQuery').value.trim().toLowerCase()
  return tabs.filter(t=>[t.title||t.url||'Новая вкладка',t.url,t.group||''].some(s=>s.toLowerCase().includes(q)))
}
function tabResults(){
  const box=$('tabResults')
  box.replaceChildren()
  for(const t of matchingTabs()){
    const row=document.createElement('div')
    row.className='entry'
    const open=button(t.title||t.url||'Новая вкладка',t.select.title,()=>tabs.includes(t)&&choose(t))
    icon(open,t.pinned?'pin':'tabs',true)
    open.type='button'
    const detail=document.createElement('small')
    detail.textContent=[t.pinned&&'Закреплена',t.group,t.url].filter(Boolean).join(' · ')
    open.append(detail)
    row.append(open)
    box.append(row)
  }
  if(!box.childElementCount)box.textContent='Вкладок не найдено'
}
async function tabSearch(){
  $('tabQuery').value=''
  tabResults()
  await dialog('tabPicker','Вкладки этого окна')
}
click('tabSearch',tabSearch)
click('listTabs',tabSearch)
$('tabQuery').oninput=tabResults
submit('tabPicker',()=>{
  const first=matchingTabs()[0]
  if(first)return choose(first)
})

// Local marks keep the history grid offline, including on first launch.
icons.YouTube='M3 4H21V6H23V18H21V20H3V18H1V6H3ZM9 8H11V9H13V10H15V11H17V13H15V14H13V15H11V16H9Z'
icons.Tuta='M2 4H22V8H14V20H10V8H2ZM2 10H8V16L2 12ZM16 10H22V12L16 16Z'
icons.Google='M6 2H18V4H20V6H18V8H16V6H8V8H6V16H8V18H16V16H18V14H12V10H22V18H20V20H18V22H6V20H4V18H2V6H4V4H6Z'
icons.Monkeytype='M1 5H23V19H1ZM3 7V17H21V7ZM5 9H7V11H5ZM9 9H11V11H9ZM13 9H15V11H13ZM17 9H19V11H17ZM7 13H17V15H7Z'
icons.Brave='M4 2H20V4H22V6H23V10H22V14H21V17H19V19H16V21H14V23H10V21H8V19H5V17H3V14H2V10H1V6H2V4H4ZM5 7H9V8H11V14H13V8H15V7H19V9H17V11H15V14H16V17H14V19H10V17H8V14H9V11H7V9H5Z'
icons.site='M6 2H18V4H20V6H22V18H20V20H18V22H6V20H4V18H2V6H4V4H6ZM6 6V10H9V6ZM11 4V10H13V4ZM15 6V10H18V6ZM4 12V14H9V12ZM11 12V20H13V12ZM15 12V14H20V12ZM6 16V18H9V16ZM15 16V18H18V16Z'
let favicons={}
try{
  const saved=JSON.parse(localStorage.getItem('favicons')||'{}')
  if(saved&&typeof saved==='object'&&!Array.isArray(saved))favicons=saved
}catch{}
function siteImage(mark,source){
  const image=document.createElement('img')
  image.alt=''
  image.draggable=false
  image.referrerPolicy='no-referrer'
  mark.dataset.source=source
  image.onload=()=>{if(mark.dataset.source===source)mark.replaceChildren(image)}
  image.src=source
}
function rememberFavicon(origin,source){
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(source)||source.length>90000)return
  delete favicons[origin]
  favicons[origin]=source
  if(Object.keys(favicons).length>100)delete favicons[Object.keys(favicons)[0]]
  if(!privateMode)try{localStorage.setItem('favicons',JSON.stringify(favicons))}catch{}
  for(const mark of document.querySelectorAll('#shortcuts i[data-origin],#tabs i[data-origin]')){
    if(mark.dataset.origin===origin)siteImage(mark,source)
  }
}
const brands=new Map([
  ['youtube.com',['YouTube','#fc4356']],
  ['tuta.com',['Tuta','#ff746e']],
  ['app.tuta.com',['Tuta','#ff746e']],
  ['accounts.google.com',['Google','#81adff']],
  ['google.com',['Google','#81adff']],
  ['monkeytype.com',['Monkeytype','#f4c643']],
  ['brave.com',['Brave','#ff883e']],
  ['search.brave.com',['Brave','#ff883e']]
])
function siteInfo(url){
  const host=new URL(url).hostname.replace(/^www[.]/,'')
  const brand=brands.get(host)
  const name=brand?.[0]||(/^[0-9.]+$/.test(host)?host:host[0].toUpperCase()+host.slice(1).split('.')[0])
  return {name,host,color:brand?.[1]}
}
function siteButton(url,name){
  const site=siteInfo(url)
  const open=button('',url,()=>navigate(url))
  const mark=document.createElement('i')
  if(site.color)icon(mark,site.name)
  else icon(mark,'site')
  const origin=new URL(url).origin
  mark.dataset.origin=origin
  siteImage(mark,favicons[origin]||origin+'/favicon.ico')
  mark.setAttribute('aria-hidden','true')
  if(site.color)mark.style.color=site.color
  open.title=name&&![site.host,'www.'+site.host,url].includes(name.toLowerCase())?name:site.name
  open.setAttribute('aria-label',open.title)
  open.append(mark)
  return open
}
click('filtering',()=>{
  const rules=settings.rules
  $('enabled').checked=rules.enabled
  $('hosts').value=rules.hosts.join('\n')
  $('exceptions').value=rules.exceptions.join('\n')
  $('blockedCount').textContent='Заблокировано на странице — '+(active.filtered||0)
  $('ruleHint').textContent=(privateMode?'Только до закрытия приватного окна. ':'')+'Изменения действуют на новые запросы. Для повторной загрузки обновите страницу.'
  return dialog('rules','Локальная фильтрация')
})
submit('rules',async()=>{
  const list=id=>[...new Set($(id).value.split('\n').map(s=>s.trim()).filter(Boolean))]
  const hosts=list('hosts').map(host=>{
    if(!/^[\p{L}\p{N}.-]+$/u.test(host))throw 'Введите домен без пути и порта'
    return new URL('https://'+host).hostname.replace(/\.$/,'')
  })
  const exceptions=list('exceptions').map(site=>{
    const url=new URL(site)
    if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
      throw 'Для исключения укажите только протокол, домен и при необходимости порт'
    return url.origin
  })
  const rules={enabled:$('enabled').checked,hosts,exceptions}
  if(!privateMode)return save({rules})
  await call('privateRules',0,rules)
  settings.rules=rules
  await dismiss()
})

async function menu(){
  const available=!!active.url&&!active.error
  for(const id of ['zoom','find','print','pdf'])$(id).hidden=!available
  if(available)$('resetZoom').textContent=await page('zoom')+'%'
  $('screen').querySelector('span').textContent=full?'Выйти из полного экрана ':'На весь экран '
  if(available){
    const preview=$('menuPreview')
    try{
      const data=await window.__TAURI_INTERNALS__.invoke('menu_preview',{id:active.id})
      preview.src=URL.createObjectURL(new Blob([data],{type:'image/jpeg'}))
      await preview.decode()
    }catch{ /* The menu also works before the site has painted. */ }
  }
  await dialog('actions','gobro')
  $('menu').setAttribute('aria-expanded','true')
}
click('menu',menu)
click('newPrivate',async()=>{await dismiss();await key('private')})
click('create',create)
click('restore',async()=>{await dismiss();await key('restore')})
click('remove',()=>closeTab(active))
click('screen',()=>key('fullscreen'))
click('dismiss',()=>dismiss())
sheet.oncancel=e=>e.preventDefault()
sheet.onclick=e=>{
  if(e.target!==sheet)return
  const r=sheet.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom)run(()=>dismiss())
}
click('info',()=>{
  const url=active.url&&new URL(active.url)
  $('origin').textContent=url?url.origin:'Новая вкладка gobro'
  $('protocol').textContent=!url?'Локальная страница':active.error?'Соединение не установлено':active.busy?'Подключение…':url.protocol==='https:'?'Протокол HTTPS':'HTTP без шифрования'
  const grants=new Set(url?tabs.flatMap(t=>t.grants?.origin===url.origin?[...t.grants.kinds]:[]):[])
  $('grants').textContent=!url?'':grants.size?'Вы разрешили до обновления страницы — '+[...grants].join(', ')+'. Обновятся все вкладки сайта. Несохранённые данные могут быть потеряны.':'Разовых разрешений нет'
  $('revoke').hidden=!grants.size
  $('clearSite').hidden=!url||!!active.error||active.busy
  return dialog('details','Сведения о сайте')
})
click('revoke',async()=>{
  const origin=$('origin').textContent
  await dismiss()
  for(const t of tabs)if(t.url&&new URL(t.url).origin===origin)await call('reload',t.id)
})
click('about',async()=>{
  const info=await call('diagnostics')
  const version=info.runtime
  $('buildInfo').textContent='gobro '+info.version+' · '+info.arch+(info.debug?' · debug':' · release')
  $('runtimeInfo').textContent='WebView2 · '+(version||'версия неизвестна')
  $('dbInfo').textContent=privateMode?'Приватное окно · история отключена':info.database?'База профиля открыта':'База профиля недоступна'
  await dialog('diagnostics','О браузере')
})
click('cleanup',()=>{
  $('resetForm').reset()
  $('category').onchange()
  return dialog('resetForm','Очистка и сброс')
})
$('category').onchange=()=>{
  const scope={
    history:'Удалить все посещения и подсказки из истории? Отменить удаление нельзя.',
    hosts:'Удалить все домены и выключить фильтрацию? Исключения сохранятся.',
    exceptions:'Удалить все исключения? Правила начнут действовать и для этих сайтов.',
    appearance:'Показать скрытые блоки? Быстрые ссылки сохранятся.'
  }[$('category').value]
  $('scope').textContent=scope||''
  $('applyReset').disabled=!scope
}
click('cancelReset',()=>dismiss())
submit('resetForm',async()=>{
  await call('reset',0,$('category').value)
  if($('category').value==='history'){
    for(const key of Object.keys(localStorage))if(key.startsWith('tile:'))localStorage.removeItem(key)
    localStorage.setItem('tileOrder',JSON.stringify(tileOrder().filter(id=>!id.startsWith('f:'))))
  }
  await dismiss()
  say('Изменения применены')
})
click('clearSite',()=>{
  $('clearOrigin').textContent=$('origin').textContent
  return dialog('clearConfirm','Удалить данные сайта?')
})
click('keepData',()=>dismiss())
click('erase',async()=>{
  const origin=$('clearOrigin').textContent
  await dismiss()
  await page('clear',{origin})
})
click('deny',()=>dismiss())
click('allow',async()=>{
  if(!pending)return
  await call('permission',pending.id,{token:pending.token,allow:true})
  if(!active.grants||active.grants.previous||active.grants.origin!==pending.origin)
    active.grants={origin:pending.origin,kinds:new Set()}
  active.grants.kinds.add(pending.kind)
  pending=null
  await dismiss()
})
const digits=[
  '01110 10001 10001 10001 10001 10001 01110',
  '00100 01100 00100 00100 00100 00100 01110',
  '01110 10001 00001 00010 00100 01000 11111',
  '11110 00001 00001 01110 00001 00001 11110',
  '00010 00110 01010 10010 11111 00010 00010',
  '11111 10000 10000 11110 00001 00001 11110',
  '01110 10000 10000 11110 10001 10001 01110',
  '11111 00001 00010 00100 01000 01000 01000',
  '01110 10001 10001 01110 10001 10001 01110',
  '01110 10001 10001 01111 00001 00001 01110'
]
function clock(){
  const now=new Date()
  const time=$('clock').querySelector('time')
  const value=now.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})
  if(time.dateTime===value)return
  time.dateTime=value
  time.setAttribute('aria-label',value)
  let path='M12 2h1v1h-1zM12 4h1v1h-1z'
  for(const [index,left] of [[0,0],[1,6],[3,14],[4,20]]){
    digits[value[index]].split(' ').forEach((row,y)=>{
      for(const run of row.matchAll(/1+/g))path+='M'+(left+run.index)+' '+y+'h'+run[0].length+'v1H'+(left+run.index)+'z'
    })
  }
  $('digits').setAttribute('d',path)
  $('date').textContent=now.toLocaleDateString('ru',{weekday:'long',day:'numeric',month:'long'})
}

const canvas=$('portrait'), pixels=canvas.getContext('2d',{alpha:false})
const shade=document.createElement('canvas'), still=new Image()
const motion=matchMedia('(prefers-reduced-motion: reduce)'), contrast=matchMedia('(forced-colors: active)')
const clip=document.createElement('video')
let hasVideoFrame=false
clip.loop=clip.muted=clip.playsInline=true
let currentHero, frame
const neutralTone='rgb(17,18,22)'
let backdrop=neutralTone, palette=[]
function tintPortrait(source){
  const sample=document.createElement('canvas')
  sample.width=sample.height=24
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(source,0,0,24,24)
  const data=ctx.getImageData(0,0,24,24).data
  const sum=[0,0,0]
  palette=[]
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]<128)continue
    const rgb=data.slice(i,i+3)
    const peak=Math.max(...rgb)
    if(peak<24)continue
    const weight=(peak-Math.min(...rgb)+8)**2/peak
    rgb.forEach((v,k)=>sum[k]+=v*weight)
    palette.push('rgb('+rgb.join(',')+')')
  }
  if(!palette.length&&backdrop===neutralTone)return
  const peak=Math.max(1,...sum)
  backdrop=palette.length?'rgb('+sum.map(v=>Math.round(10+21*v/peak)).join(',')+')':neutralTone
  const root=document.documentElement.style
  root.setProperty('--tone',backdrop)
  // Use the same weighted portrait sample, with a bright floor for dark heroes.
  const low=Math.min(...sum), range=peak-low
  if(palette.length&&range>peak*.08){
    const accent=sum.map(v=>Math.round(115+130*(v-low)/range))
    root.setProperty('--hero-accent','rgb('+accent.join(',')+')')
  }else root.removeProperty('--hero-accent')
  resizePortrait()
}
let portraitTone=neutralTone
const strip=$('headerTint'), tint=strip.getContext('2d')
function applyBackground(){
  $('home').toggleAttribute('data-pixel-header',localStorage.getItem('pixelHeader')!=='off')
  $('home').toggleAttribute('data-flat',localStorage.getItem('homeGlow')==='off')
  $('home').toggleAttribute('data-black',localStorage.getItem('blackRight')==='on')
  resizePortrait()
  syncPortrait()
}
function resizePortrait(){
  portraitTone=$('home').hasAttribute('data-black')?'#000':backdrop
  const width=canvas.clientWidth||strip.clientWidth
  if(!width)return
  const height=canvas.clientHeight||Math.max(1,innerHeight-88)
  const block=Math.max(4,Math.round(height/80))
  const w=canvas.width=shade.width=Math.round(width/block)
  const h=canvas.height=shade.height=Math.round(height/block)
  const mask=shade.getContext('2d')
  // Use a stable grid so the particles don't sparkle on each new frame.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const seed=Math.sin(x*12.9898+y*78.233)*43758.5453
    const noise=seed-Math.floor(seed)
    const t=Math.min(1,Math.max(0,(x/w-.34)/.61))
    const level=t*t*(3-2*t)
    mask.fillStyle=portraitTone
    mask.globalAlpha=level+(noise-.5)*level*(1-level)*1.45
    mask.fillRect(x,y,1,1)
    if(palette.length&&noise<.42*level*(1-level)){
      mask.fillStyle=palette[Math.floor(Math.abs(seed))%palette.length]
      mask.globalAlpha=1.35*level*(1-level)
      mask.fillRect(x,y,1,1)
    }
  }
  strip.width=w
  strip.height=Math.round(strip.clientHeight/block)
  drawPortrait()
}
function drawPortrait(){
  // During a loop seek keep the last rendered frame instead of flashing the poster.
  if(hasVideoFrame&&(clip.seeking||clip.readyState<2))return
  const source=clip.readyState>=2?clip:still
  const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight
  if(!sw||!sh)return
  // Both canvases sample adjacent rows of one scaled frame.
  const w=canvas.width,h=canvas.height+strip.height,scale=Math.max(w/sw,h/sh)
  pixels.fillStyle=portraitTone
  pixels.fillRect(0,0,w,h)
  const x=(w-sw*scale)*(source===still ? .68 : strip.height ? .58 : .31),y=(h-sh*scale)*.25
  if(!$('home').hidden){
    pixels.drawImage(source,x,y-strip.height,sw*scale,sh*scale)
    pixels.drawImage(shade,0,0)
  }
  if(strip.height){
    tint.save()
    tint.fillStyle=portraitTone
    tint.fillRect(0,0,w,strip.height)
    tint.globalAlpha=.19
    tint.fillStyle=document.documentElement.style.getPropertyValue('--hero-accent')||'#888'
    tint.fillRect(0,0,w,strip.height)
    tint.globalAlpha=.36
    tint.drawImage(source,x,y,sw*scale,sh*scale)
    tint.globalAlpha=1
    tint.globalCompositeOperation='destination-out'
    tint.drawImage(shade,0,0)
    tint.restore()
  }
}
function nextFrame(){
  if(!palette.length&&clip.readyState>=2&&clip.currentTime<1&&hasVideoFrame)tintPortrait(clip)
  drawPortrait()
  if(!clip.paused)frame=clip.requestVideoFrameCallback(nextFrame)
}
function syncPortrait(){
  const visible=(!$('home').hidden||$('home').hasAttribute('data-pixel-header'))&&$('home').classList.contains('land')&&(!sheet.open||!$('actions').hidden||!$('appearance').hidden)&&!document.hidden&&!contrast.matches
  if(!visible||motion.matches){
    clip.pause()
    if(frame)clip.cancelVideoFrameCallback(frame)
    return
  }
  if(clip.src&&clip.paused&&!clip.error)clip.play().catch(()=>drawPortrait())
}
clip.onplaying=()=>{
  clip.cancelVideoFrameCallback(frame)
  nextFrame()
}
clip.onloadeddata=()=>{
  hasVideoFrame=true
  tintPortrait(clip)
  syncPortrait()
}
clip.onerror=()=>{hasVideoFrame=false;if(still.naturalWidth)tintPortrait(still);say('Видео недоступно. Показан статичный портрет.')}
still.onload=()=>{if(!hasVideoFrame)tintPortrait(still)}
still.src='juggernaut.png'
const portraitSize=new ResizeObserver(resizePortrait)
portraitSize.observe(canvas)
portraitSize.observe(strip)
document.addEventListener('visibilitychange',syncPortrait)
motion.onchange=contrast.onchange=syncPortrait
const heroPath=id=>'/portraits/'+id+'.webm'
const portraitCache=()=>caches.open('gobro-portraits-v1')
const chosenHero=()=>localStorage.getItem('portrait')??'juggernaut'
async function localVideo(hero){
  const bytes=await window.__TAURI_INTERNALS__.invoke('portrait',{hero})
  return new Blob([bytes],{type:'video/webm'})
}
async function loadPortrait(){
  if(settings.hidden.includes('background'))return
  const hero=chosenHero()
  if(currentHero===hero)return
  currentHero=hero
  hasVideoFrame=false
  clip.pause()
  if(clip.src)URL.revokeObjectURL(clip.src)
  clip.removeAttribute('src')
  clip.load()
  drawPortrait()
  if(!hero){if(still.naturalWidth)tintPortrait(still);return}
  try{
    const cached=await portraitCache().then(cache=>cache.match(heroPath(hero))).catch(()=>null)
    const blob=cached?await cached.blob():await localVideo(hero)
    if(currentHero!==hero)return
    clip.src=URL.createObjectURL(blob)
    clip.load()
  }catch{if(currentHero===hero&&still.naturalWidth)tintPortrait(still)}
}
function paint(){
  if(!privateMode){
    const defaultEngine=settings.search==='https://search.brave.com/search?q={q}'?'Brave':''
    quick.value=localStorage.getItem('quickEngine')??defaultEngine
    if(quick.selectedIndex<0)quick.value=defaultEngine
  }
  showEngine()
  $('home').className=settings.hidden.includes('background')?'':'land'
  loadPortrait()
  syncPortrait()
  for(const id of ['field','clock'])$(id).hidden=settings.hidden.includes(id)
  const hideLinks=privateMode||settings.hidden.includes('links')
  $('homeBooks').hidden=hideLinks
  $('links').hidden=hideLinks
  inventory.hidden=hideLinks
  inventory.querySelectorAll('.emptySlot').forEach(slot=>slot.remove())
  $('links').replaceChildren()
  settings.links.forEach(([name,url],index)=>{
    $('links').append(linkTile(url,name,index))
  })
  if(!privateMode){
    const add=button('','Добавить ссылку',()=>edit(-1))
    icon(add,'plus')
    add.setAttribute('aria-label',add.title)
    add.className='link'
    $('links').append(add)
    const blanks=5-settings.links.length%6
    for(let i=0;i<blanks;i++){
      const slot=document.createElement('div')
      slot.className='emptySlot'
      slot.setAttribute('aria-hidden','true')
      inventory.append(slot)
    }
  }
  orderTiles()
}
async function save(changes,close=true){
  const next={...settings,...changes}
  await call('save',0,next)
  settings=next
  paint()
  if(close)await dismiss()
}
const linkActions=$('linkActions')
let selectedTile
const inventory=$('shortcuts')
function tileOrder(){
  try{
    const ids=JSON.parse(localStorage.getItem('tileOrder'))
    if(Array.isArray(ids))return ids
  }catch{}
  return []
}
function orderTiles(ids=tileOrder()){
  for(const tile of inventory.querySelectorAll('[data-tile]')){
    const pos=ids.indexOf(tile.dataset.tile)
    tile.style.order=pos<0?0:pos-ids.length
  }
}
let draggedTile
function linkTile(url,name,index){
  const box=document.createElement('div')
  box.className='link'
  const open=siteButton(url,name)
  box.dataset.tile=String(index)
  open.draggable=true
  open.ondragstart=e=>{
    draggedTile=box
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('application/x-gobro-tile','swap')
    box.classList.add('dragging')
  }
  open.ondragend=()=>{
    draggedTile=null
    box.classList.remove('dragging')
  }
  box.ondragover=e=>{
    if(draggedTile&&draggedTile!==box)e.preventDefault()
  }
  box.ondrop=e=>{
    if(!draggedTile||draggedTile===box)return
    e.preventDefault()
    const ids=[...inventory.querySelectorAll('[data-tile]')]
      .sort((a,b)=>a.style.order-b.style.order).map(tile=>tile.dataset.tile)
    const a=ids.indexOf(draggedTile.dataset.tile),b=ids.indexOf(box.dataset.tile)
    if(a<0||b<0)return
    ;[ids[a],ids[b]]=[ids[b],ids[a]]
    localStorage.setItem('tileOrder',JSON.stringify(ids))
    orderTiles(ids)
  }
  if(name){open.title=name;open.setAttribute('aria-label',name)}
  const more=document.createElement('button')
  more.textContent='⋯'
  more.title='Действия: '+open.title
  more.setAttribute('aria-label',more.title)
  more.className='more'
  more.setAttribute('popovertarget','linkActions')
  more.onclick=()=>{
    selectedTile=index
    const r=more.getBoundingClientRect()
    linkActions.style.left=Math.max(4,r.right-160)+'px'
    linkActions.style.top=Math.max(4,r.top-80)+'px'
  }
  box.append(open,more)
  return box
}
click('renameLink',()=>{
  linkActions.hidePopover()
  return edit(selectedTile)
})
click('delete',async()=>{
  linkActions.hidePopover()
  const index=selectedTile
  await save({links:settings.links.filter((_,i)=>i!==index)})
  const ids=tileOrder().filter(id=>id!==String(index)).map(id=>Number(id)>index?String(Number(id)-1):id)
  localStorage.setItem('tileOrder',JSON.stringify(ids))
  orderTiles(ids)
})
async function edit(index){
  editing=index
  const [name,url]=settings.links[index]||['','']
  $('name').value=name;$('link').value=url
  await dialog('shortcut',index===-1?'Добавить ссылку':'Переименовать')
  $('name').select()
}
submit('shortcut',async()=>{
  const links=settings.links.slice()
  const url=$('link').value.trim()
  const name=$('name').value.trim()
  if(!name)return say('Введите название')
  const resolved=await call('link',0,url)
  links[editing<0?links.length:editing]=[name,resolved]
  await save({links})
  if(editing<0)$('links').lastChild.scrollIntoView({block:'nearest'})
})

const heroSelect=$('hero'), heroPreview=$('heroPreview')
const showBackground=$('appearance').querySelector('[value=background]')
function releasePreview(){
  heroPreview.hidden=true
  if(!heroPreview.src)return
  URL.revokeObjectURL(heroPreview.src)
  heroPreview.removeAttribute('src')
  heroPreview.load()
}
async function updateHero(){
  releasePreview()
  const id=heroSelect.value
  $('heroSettings').hidden=!showBackground.checked
  $('heroCard').hidden=!id
  icon($('applyHero'),'check',true)
  if(!id||!showBackground.checked)return
  $('fetchHero').hidden=true
  $('heroState').textContent='Проверяем загрузку…'
  const hit=await portraitCache().then(cache=>cache.match(heroPath(id))).catch(()=>null)
  if(!hit){
    $('heroState').textContent='Портрет из папки Steam. Можно сохранить в gobro.'
    $('fetchHero').hidden=false
    return
  }
  const blob=await hit.blob()
  heroPreview.onerror=()=>{
    $('heroState').textContent='Видео не открывается. Скачайте его ещё раз.'
    $('fetchHero').hidden=false
    }
  heroPreview.src=URL.createObjectURL(blob)
  heroPreview.hidden=false
  $('heroState').textContent='В gobro · '+(blob.size/1048576).toFixed(1).replace('.',',')+' МБ'
}
heroSelect.onchange=()=>run(async()=>{
  localStorage.setItem('portrait',heroSelect.value)
  await Promise.all([loadPortrait(),updateHero()])
})
click('fetchHero',async()=>{
  const id=heroSelect.value
  if(!id)return
  $('fetchHero').disabled=true
  $('heroState').textContent='Загрузка…'
  try{
    const blob=await localVideo(id)
    await (await portraitCache()).put(heroPath(id),new Response(blob))
    await updateHero()
    $('applyHero').focus()
  }catch{
    $('heroState').textContent='Не удалось загрузить. Проверьте папку игры и свободное место.'
  }finally{$('fetchHero').disabled=false}
})
function applyPalette(color){
  $('palette').value=color
  document.documentElement.style.setProperty('--accent',$('palette').value)
}
async function appearance(){
  $('palette').value=localStorage.getItem('accent')||''
  for(const input of $('appearance').querySelectorAll('input'))input.checked=!settings.hidden.includes(input.value)
  $('homeGlow').checked=!$('home').hasAttribute('data-flat')
  $('pixelHeader').checked=$('home').hasAttribute('data-pixel-header')
  $('blackRight').checked=$('home').hasAttribute('data-black')
  const names=new Set(await call('portraits'))
  const saved=await portraitCache().then(cache=>cache.keys()).catch(()=>[])
  for(const key of saved)names.add(new URL(key.url).pathname.split('/').pop().slice(0,-5))
  heroSelect.replaceChildren(new Option('Статичный портрет',''))
  for(const name of [...names].sort())heroSelect.add(new Option(name.replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase()),name))
  const chosen=chosenHero()
  heroSelect.value=names.has(chosen)?chosen:''
  await dialog('appearance','Вид новой вкладки')
  await updateHero()
}
click('look',appearance)
click('custom',appearance)
function applyHomeColors(){
  localStorage.setItem('homeGlow',$('homeGlow').checked?'on':'off')
  localStorage.setItem('pixelHeader',$('pixelHeader').checked?'on':'off')
  localStorage.setItem('blackRight',$('blackRight').checked?'on':'off')
  localStorage.setItem('accent',$('palette').value)
  applyPalette($('palette').value)
  applyBackground()
}
function homeOptions(){
  return {frequent:false,hidden:[...$('appearance').querySelectorAll('input[value]:not(:checked)')].map(el=>el.value)}
}
$('pixelHeader').onchange=$('homeGlow').onchange=$('blackRight').onchange=$('palette').onchange=applyHomeColors
for(const input of $('appearance').querySelectorAll('input[value]')){
  input.onchange=()=>run(async()=>{
    await save(homeOptions(),false)
    if(input===showBackground)await updateHero()
  })
}
submit('appearance',async()=>{
  applyHomeColors()
  await save(homeOptions())
})
function template(){return $('preset').value==='custom'?$('pattern').value.trim():$('preset').value}
function preview(){
  $('pattern').hidden=$('preset').value!=='custom'
  let text='Поисковые запросы не отправляются'
  if($('preset').value)try{text='Получатель запросов — '+new URL(template()).origin}catch{text='Укажите HTTPS-адрес с {q} в параметрах'}
  $('destination').textContent=text
}
click('engine',()=>{
  $('preset').value=settings.search
  if($('preset').selectedIndex<0)$('preset').value='custom'
  $('pattern').value=$('preset').value==='custom'?settings.search:''
  preview()
  return dialog('provider','Поисковая система')
})
$('preset').onchange=preview
$('pattern').oninput=preview
submit('provider',()=>save({search:template()}))
async function loadHome(){
  if(privateMode)quick.value='Brave'
  else{
    applyBackground()
    applyPalette(localStorage.getItem('accent')||'')
  }
  if(privateMode){
    $('incognito').hidden=false
    for(const id of ['cleanup','visits','books','reading','look','custom','launch','engine'])$(id).hidden=true
  }
  try{settings=await call('load')}catch{say('Не удалось прочитать настройки. Исходный файл сохранён.')}
  paint()
  clock()
  setInterval(clock,1000)
}
run(async()=>{
  for(const el of document.querySelectorAll('button[title]'))el.setAttribute('aria-label',el.title)
  $('menu').setAttribute('aria-label','Меню')
  for(const name of ['plus','back','menu'])icon($(name),name)
  icon($('forward'),'next')
  for(const id of ['dismiss','endFind'])icon($(id),'close')
  icon($('minimize'),'minimize')
  icon($('closeWindow'),'close')
  await windowState()
  icon($('tabSearch'),'search')
  icon($('homeBooks'),'book')
  for(const el of document.querySelectorAll('#sheet button,#retry,#incognito')){
    const name=el.id?glyphs[el.id]:el.closest('#provider,#groupForm')?'check':'save'
    if(name)icon(el,name,true)
  }
  icon(document.querySelector('#zoom span'),'search',true)
  for(const [selector,name] of Object.entries({palette:'palette',hero:'image',background:'image',clock:'clock',field:'search',links:'link',
    groupName:'group',enabled:'shield',hosts:'file',exceptions:'check',preset:'search',name:'edit',link:'link',category:'trash',
    directory:'folder',filename:'file',mode:'power',pages:'tabs',itemName:'edit',itemUrl:'link',parent:'folder'})){
    const input=document.querySelector('#appearance [value="'+selector+'"]:not(option)')||$(selector)
    icon(input.closest('label'),name,true)
  }
  privateMode=await call('private')
  if(window.spare)return call('prepared')
  await loadHome()
  if(window.detachedFrom)return call('ready',window.detachedTab,window.detachedFrom)
  await create()
  await startup()
})

let section, items=[], editingItem, removing, suggestion=0
async function suggest(){
  const rev=++suggestion,query=address.value.trim()
  $('suggestions').replaceChildren()
  if(privateMode||!query)return
  try{
    const rows=await call('history',0,{query})
    if(rev!==suggestion||query!==address.value.trim())return
    const seen=new Set()
    for(const row of rows){
      if(seen.has(row.url))continue
      seen.add(row.url)
      $('suggestions').append(new Option(row.title,row.url))
      if(seen.size===8)break
    }
  }catch(e){say(String(e))}
}
const names={book:'Закладки',history:'История',read:'Список чтения',folder:'Папка'}
click('visits',()=>library('history'))
click('books',()=>library('book'))
click('homeBooks',()=>library('book'))
click('reading',()=>library('read'))
async function library(kind,query=''){
  section=kind
  $('filter').value=query
  $('addItem').hidden=kind==='history'
  $('addFolder').hidden=kind!=='book'
  $('addItem').textContent=kind==='read'?'Добавить в список':'Добавить закладку'
  icon($('addItem'),'plus',true)
  await dialog('library',names[kind])
  await listItems()
}
function folderPath(id){
  const path=[]
  const seen=new Set()
  while(id&&!seen.has(id)){
    seen.add(id)
    const folder=items.find(r=>r.id===id)
    if(!folder)break
    path.unshift(folder.title)
    id=folder.parent
  }
  return path.join(' / ')
}
async function listItems(before){
  const box=$('entries'),query=$('filter').value.trim().toLowerCase()
  if(!before)box.replaceChildren()
  const history=section==='history'
  let rows
  if(history)rows=await call('history',0,{query,before})
  else{
    items=await call('items')
    rows=items.filter(r=>(r.kind===section||section==='book'&&r.kind==='folder')&&
      [r.title,r.url,folderPath(r.parent)].some(s=>s.toLowerCase().includes(query)))
    if(section==='book')rows.sort((a,b)=>folderPath(a.kind==='folder'?a.id:a.parent).localeCompare(folderPath(b.kind==='folder'?b.id:b.parent),'ru'))
  }
  if(!rows.length&&!before)box.textContent=query?'Совпадений нет':'Здесь пока пусто'
  for(const r of rows){
    const row=document.createElement('div')
    row.className='row entry'
    const folder=r.kind==='folder'
    const open=button((folder?'Папка · ':'')+(r.title||r.url),r.url||r.title,async()=>{
      if(folder)return editItem(r.kind,r)
      const url=await call('link',0,r.url)
      await dismiss()
      await navigate(url)
    })
    const detail=document.createElement('small')
    icon(open,folder?'folder':history?'history':section==='read'?'read':'book',true)
    detail.textContent=[history?new Date(r.stamp*1000).toLocaleString('ru'):folderPath(r.parent),r.url].filter(Boolean).join(' · ')
    open.append(detail)
    row.append(open)
    if(section==='read')row.append(button(r.done?'Прочитано':'Не прочитано','Изменить отметку',async()=>{await call('toggle',r.id);await listItems()},r.done?'check':'read'))
    if(r.kind==='book')row.append(button('Изменить','Изменить или переместить',()=>editItem(r.kind,r),'edit'))
    row.append(button('×','Удалить '+(r.title||r.url),()=>{
      removing=r
      $('deleteText').textContent='Удалить «'+(r.title||r.url)+'»?'
      return dialog('confirmDelete','Удаление')
    }))
    box.append(row)
  }
  if(history&&rows.length===100){
    const more=button('Показать ещё','Следующие посещения',()=>{more.remove();return listItems(rows.at(-1).id)},'plus')
    box.append(more)
  }
}
$('filter').oninput=()=>run(()=>listItems())
function refresh(){return library(section,$('filter').value)}
click('confirmNo',refresh)
click('confirmYes',async()=>{
  await call(section==='history'?'forget':'delete',removing.id)
  ++suggestion
  $('suggestions').replaceChildren()
  await refresh()
})
click('addFolder',()=>editItem('folder'))
click('addItem',()=>editItem(section))
click('cancelItem',refresh)
function editItem(kind,r){
  editingItem={kind,id:r?.id||0}
  $('itemName').value=r?.title??(kind==='folder'?'':active.title||active.url)
  $('urlLabel').hidden=$('itemUrl').disabled=kind==='folder'
  $('itemUrl').value=r?.url??active.url
  $('parentLabel').hidden=kind==='read'
  $('parent').replaceChildren(new Option('Без папки',''))
  for(const f of items)if(f.kind==='folder'&&f.id!==r?.id)$('parent').append(new Option(folderPath(f.id),f.id))
  $('parent').value=r?.parent||''
  return dialog('item',kind==='book'?'Закладка':names[kind])
}
submit('item',async()=>{
  const {kind,id}=editingItem
  const parent=Number($('parent').value)||null
  await call('put',id,{kind,parent,title:$('itemName').value,url:$('itemUrl').value})
  await library(section)
})

let options={mode:'new'},recoverable,lastSnapshot,recordSession=false
async function checkpoint(){
  if(!recordSession||recoverable||!active)return
  const snapshot={tabs:tabs.map(t=>t.error?'':t.url),active:tabs.indexOf(active)}
  if(pinCount())snapshot.pins=pinCount()
  if(tabs.some(t=>t.group))snapshot.groups=tabs.map(t=>t.group||'')
  const encoded=JSON.stringify(snapshot)
  if(encoded!==lastSnapshot){
    await call('session',0,snapshot)
    lastSnapshot=encoded
  }
}
async function restoreSession(snapshot){
  for(const [i,url] of snapshot.tabs.entries()){
    if(i)await create()
    active.pinned=i<(snapshot.pins||0)
    active.group=snapshot.groups?.[i]
    draw(active)
    if(url)await navigate(url)
  }
  await choose(tabs[snapshot.active])
}
async function startup(){
  let state
  try{state=await call('startup')}
  catch(e){say('Открыта новая вкладка. Проверьте локальную базу. '+e);return}
  options=state.options
  recordSession=true
  if(state.damaged){
    say('Данные запуска повреждены. Открыта новая вкладка.')
    return
  }
  if(state.dirty){
    if(state.last?.tabs.some(Boolean)){
      recoverable=state.last
      $('recoveryText').textContent='Предыдущее окно закрылось неожиданно. Восстановить вкладки ('+recoverable.tabs.length+')?'
      await dialog('recovery','Восстановление сессии')
    }
    return
  }
  const snapshot=options.mode==='last'?state.last:options.pages
  if(snapshot)await restoreSession(snapshot)
}
click('skip',()=>dismiss())
click('recover',async()=>{
  const snapshot=recoverable
  await dismiss()
  await restoreSession(snapshot)
})
click('launch',()=>{
  $('mode').value=options.mode
  $('pages').value=options.pages?.tabs.join('\n')||''
  $('mode').onchange()
  return dialog('launchForm','При запуске')
})
$('mode').onchange=()=>$('pageList').hidden=$('mode').value!=='pages'
click('current',()=>$('pages').value=tabs.map(t=>t.url).filter(Boolean).join('\n'))
submit('launchForm',async()=>{
  const mode=$('mode').value
  const next={mode}
  if(mode==='pages'){
    const urls=$('pages').value.split('\n').map(s=>s.trim()).filter(Boolean)
    if(!urls.length)throw Error('Добавьте адрес')
    next.pages={active:0,tabs:await Promise.all(urls.map(url=>call('link',0,url)))}
  }
  await call('options',0,next)
  options=next
  await dismiss()
})

let asking=0
const jobs=new Map()
click('cancelSave',()=>dismiss())
click('browse',async()=>{
  const path=await call('browse')
  if(path)$('directory').value=path
})
click('pdf',async()=>{
  $('source').textContent=new URL(active.url).origin
  $('filename').value='Страница.pdf'
  $('directory').value=''
  await dialog('saveFile','Сохранить страницу в PDF')
})
submit('saveFile',async()=>{
  if(!asking){
    await page('pdf',{origin:$('source').textContent,dir:$('directory').value,name:$('filename').value})
    return dismiss()
  }
  await call('download',asking,{dir:$('directory').value,name:$('filename').value})
  asking=0
  await transfers()
})
click('transfers',transfers)
function transfers(){
  paintJobs()
  return dialog('downloads','Загрузки')
}
function updateJob(event){
  const job=jobs.get(event.job)||{}
  Object.assign(job,event)
  jobs.set(event.job,job)
  if(sheet.open&&!$('downloads').hidden)paintJobs()
  else if(event.status)say(job.name+' · '+job.status)
}
function paintJobs(){
  const box=$('jobs')
  box.textContent=jobs.size?'':'В этом сеансе загрузок нет'
  for(const [id,job] of [...jobs].reverse()){
    const row=document.createElement('div')
    row.className='row entry'
    const text=document.createElement('div')
    text.textContent=job.name
    icon(text,'file',true)
    const detail=document.createElement('small')
    detail.textContent=(job.status||'Загружается')+' · '+job.bytes.toLocaleString('ru')+(job.total>0?' из '+job.total.toLocaleString('ru'):'')+' Б'
    text.append(detail)
    row.append(text)
    if(!job.status)row.append(button('Отменить','Отменить загрузку',()=>call('cancelDownload',id),'close'))
    if(job.status==='Сохранено')row.append(button('Папка','Открыть папку',()=>call('folder',id),'folder'))
    box.append(row)
  }
}

