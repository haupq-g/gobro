'use strict'
const $ = id => document.getElementById(id)
const call = (action,id=0,value=null) => window.__TAURI_INTERNALS__.invoke('control',{action,id,value})
const tabs = [], sheet = $('sheet'), address = $('address')
let settings={hidden:[],links:[],search:'',rules:{ads:true,enabled:false,hosts:[],exceptions:[]}}, active, full=false, video=false
document.addEventListener('contextmenu',e=>{
  if(!e.target.matches('input,textarea')&&!e.target.isContentEditable)e.preventDefault()
})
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
icons.puzzle='M3 4h6a3 3 0 1 1 6 0h5v6a3 3 0 1 1 0 6v5h-6a3 3 0 1 0-6 0H3v-6a3 3 0 1 0 0-6Z'
icons.chat='M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z'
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
  star:'M12 2.5l3 6.1 6.8 1-4.9 4.8 1.15 6.75L12 18l-6.05 3.15L7.1 14.4 2.2 9.6l6.8-1Z',
  link:'M10 7l2-2a5 5 0 0 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2M9 15l6-6',
  save:'M4 3h13l4 4v14H4ZM8 3v6h8V3M8 21v-8h9v8',
  power:'M12 2v10M7 5a9 9 0 1 0 10 0',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2'
})
const glyphs={
  tools:'group',openTools:'shield',openTransfer:'download',
  newPrivate:'private',create:'plus',manageTab:'tabs',listTabs:'search',restore:'history',find:'search',print:'print',pdf:'file',
  screen:'expand',visits:'history',books:'book',reading:'read',look:'palette',transfers:'download',launch:'power',filtering:'shield',
  engine:'search',cleanup:'trash',about:'info',remove:'close',retry:'reload',ungroup:'back',dissolve:'group',
  delete:'trash',revoke:'reload',clearSite:'trash',cancelReset:'close',applyReset:'check',keepData:'back',
  erase:'trash',deny:'close',allow:'check',browse:'folder',cancelSave:'close',current:'tabs',skip:'plus',recover:'history',
  addFolder:'folder',cancelItem:'close',confirmYes:'trash',confirmNo:'back',incognito:'private',
  saveFile:'save',permission:'shield',tabTools:'tabs',tabPicker:'search',rules:'shield',details:'info',diagnostics:'info',
  resetForm:'trash',clearConfirm:'trash',shortcut:'link',appearance:'palette',provider:'search',confirmDelete:'trash',
  item:'book',recovery:'history',restartPrompt:'power',launchForm:'power',downloads:'download'
}
function icon(el,name,inline=false){
  if(!icons[name])return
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
let music
Object.assign(icons,{
  SoundCloud:'M2 12v4m3-6v8m3-11v11m3-13v13m3-12a6 6 0 0 1 6 6 3 3 0 0 1 0 6h-6Z',
  previousTrack:'M5 5v14M19 5 8 12l11 7Z',nextTrack:'M19 5v14M5 5l11 7-11 7Z',
  pause:'M8 5v14M16 5v14',play:'M6 4v16l13-8Z'
})
for(const action of ['previousTrack','toggleTrack','nextTrack']){
  const control=$(action)
  icon(control,action==='toggleTrack'?'pause':action)
  control.onclick=()=>{
    const tab=music
    if(tab)run(()=>tabs.includes(tab)&&call('media',tab.id,action))
  }
}
$('musicSource').onclick=()=>{
  const tab=music
  if(tab)run(()=>tabs.includes(tab)&&tab!==active&&choose(tab))
}
function updatePlayer(){
  if(!music||!tabs.includes(music)||music.muted||!music.url||music.error)music=null
  if(!music?.playing)music=tabs.find(t=>t.playing&&!t.muted&&t.url&&!t.error)||music
  $('player').hidden=!music
  if(!music){
    $('musicSource').lastElementChild.textContent=''
    return
  }
  const source=$('musicSource'),site=siteInfo(music.url)
  const mark=source.firstElementChild
  if(site.host==='soundcloud.com'||site.host.endsWith('.soundcloud.com')){
    icon(mark,'SoundCloud')
    mark.dataset.origin='soundcloud'
  }else if(mark.dataset.origin!==music.icon.dataset.origin||mark.dataset.source!==music.icon.dataset.source){
    const copy=music.icon.cloneNode(true)
    copy.className=''
    mark.replaceWith(copy)
  }
  source.lastElementChild.textContent=music.title||site.name
  const canSkip=['soundcloud.com','youtube.com'].some(domain=>site.host===domain||site.host.endsWith('.'+domain))
  $('previousTrack').hidden=$('nextTrack').hidden=!canSkip
  source.title=site.name+' · '+(music.title||'Открыть вкладку')
  source.setAttribute('aria-label',source.title)
  $('toggleTrack').title=music.playing?'Пауза':'Продолжить'
  icon($('toggleTrack'),music.playing?'pause':'play')
}
function draw(t){
  t.node.classList.toggle('asleep',!!t.asleep||!!t.lazy)
  if(t.node.classList.contains('locked')!==!!t.locked){
    t.node.classList.toggle('locked',!!t.locked)
    const close=t.node.querySelector('.closeTab')
    close.title=t.locked?'Вкладка защищена':'Закрыть вкладку'
    close.setAttribute('aria-label',close.title)
    icon(close,t.locked?'padlock':'close')
  }
  if(pair?.includes(t))paintPanes()
  const title=t.title||t.url||'Новая вкладка'
  t.name.textContent=title
  t.node.classList.toggle('pinned',!!t.pinned)
  t.badge.textContent=t.group||''
  t.badge.hidden=!t.group||!!t.pinned
  t.sound.hidden=!t.muted&&!t.playing
  if(!t.sound.hidden)icon(t.sound,t.muted?'muted':'playing')
  t.select.setAttribute('aria-label',[t.lazy&&'Загрузится при выборе',t.asleep&&'Спит',t.locked&&'Защищена',t.pinned&&'Закреплена',t.group,title,t.muted?'Без звука':t.playing&&'Воспроизведение'].filter(Boolean).join(' · '))
  const origin=t.url?new URL(t.url).origin:''
  const source=favicons[origin]||''
  t.icon.dataset.origin=origin
  if(t.icon.dataset.source!==source){
    icon(t.icon,origin?(siteInfo(t.url).host==='soundcloud.com'?'SoundCloud':'site'):'home')
    t.icon.dataset.source=source
    if(source)siteImage(t.icon,source)
  }
  t.icon.className=t.busy?'busy':''
  if(vertical)verticalList()
  updatePlayer()
  if(t!==active)return
  loginHint()
  syncStar()
  $('home').hidden=!!t.url
  syncPortrait()
  $('error').hidden=!t.error
  $('reason').textContent=t.error||''
  $('back').disabled=!t.back
  $('forward').disabled=!t.forward
  $('reload').disabled=!t.url
  paintTranslation(t)
  icon($('reload'),t.busy?'close':'reload')
  $('reload').title=t.busy?'Остановить':'Обновить'
  $('reload').setAttribute('aria-label',$('reload').title)
  const insecure=t.url.startsWith('http:')
  icon($('info'),insecure?'warning':'info')
  $('info').setAttribute('aria-label',insecure?'Сведения о сайте, HTTP без шифрования':'Сведения о сайте')
  if(t.draft===undefined)address.value=t.url
}
async function display(focus=true){
  const t=active
  await loadTab(t)
  if(pair&&dock&&t!==pair[0])pair[1]=t
  if(pair?.includes(t))for(const tab of pair)if(tabs.includes(tab))await loadTab(tab)
  draw(t)
  if(pair&&(!pair.includes(t)||pair.some(tab=>!tabs.includes(tab)||tab.error||!tab.url&&!(dock&&tab===t&&tab===pair[1]))))pair=null
  if(!pair)dock=0
  paintPanes()
  const other=!video&&pair?.find(tab=>tab!==t)
  await wakeTab(t)
  if(other)await wakeTab(other)
  verticalList()
  await call('show',t.url&&!t.error?t.id:0,{focus,second:other?.id||0,right:pair?.[1]===t,rail:!$('rail').hidden,dock,vertical})
  placeRail()
}
async function fullscreen(windowMode,elementMode){
  full=windowMode
  video=elementMode
  await call('fullscreen',0,{full:full||video,video})
  if(active&&!sheet.open)await display(false)
}
async function dismiss(restore=true){
  clearInterval(monitor)
  if(!$('imageView').hidden&&sheet.open)shot.width=1
  $('selectedText').value=''
  if(asking){
    await call('download',asking)
    asking=0
  }
  if(pending){
    await call('permission',pending.id,{token:pending.token,allow:false})
    pending=null
  }
  if(!$('recovery').hidden&&sheet.open)recoverable=null

  if(!$('tools').hidden)closeTools()
  if(!$('appearance').hidden){
    stopGallery()
    gallery.replaceChildren()
  }
  sheet.close()
  delete sheet.dataset.anchor
  $('openDownloads').setAttribute('aria-expanded','false')
  $('menu').setAttribute('aria-expanded','false')
  for(const preview of document.querySelectorAll('#previews img[src]')){
    URL.revokeObjectURL(preview.src)
    preview.removeAttribute('src')
  }
  if(restore)await display()
}
function omnibox(){
  return active.url||$('field').hidden?address:$('query')
}
async function choose(t,focus=true){
  hidePeek()
  if(!$('finder').hidden)await stopFind()
  if(sheet.open)await dismiss(false)
  if(video&&t!==active)await fullscreen(full,false)
  closeHints()
  if(active&&active!==t){
    active.lastUsed=Date.now()
    if(tabs.includes(active)&&active.url&&!sheet.open&&!pair?.includes(t)&&!gaming)thumbnail(active)
  }
  active=t
  for(const tab of tabs){
    tab.node.classList.toggle('active',tab===t)
    tab.select.setAttribute('aria-selected',tab===t)
  }
  t.node.scrollIntoView({block:'nearest',inline:'nearest'})
  address.value=t.draft??t.url
  $('query').value=t.query||''
  await display(focus)
  if(focus&&!t.url)omnibox().focus()
}
const closed=[]
const pinCount=()=>tabs.filter(t=>t.pinned).length
$('tabs').addEventListener('wheel',event=>{
  const row=event.currentTarget
  if(event.ctrlKey||row.scrollWidth<=row.clientWidth||!event.deltaY)return
  event.preventDefault()
  row.scrollLeft+=event.deltaY*(event.deltaMode===1?32:1)
},{passive:false})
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
// WebView2 loses pointer capture when the tab changes windows.
async function followTab(t,grab){
  const row=$('tabs')
  const offset=Math.max(0,Math.min(innerWidth-500,grab-row.offsetLeft-t.node.offsetWidth/2))
  if(offset)row.style.marginLeft=offset+'px'
  try{
    while(tabs.length===1&&active===t&&!sheet.open){
      const target=await call('trackTab',t.id,grab)
      if(target?.destination){
        window.receive(t.id,target)
        return
      }
      if(!target?.held)break
      await new Promise(requestAnimationFrame)
    }
  }finally{
    row.style.marginLeft=''
    if(offset&&!motion.matches)row.animate([{marginLeft:offset+'px',offset:0}],tabTiming)
  }
}
function dragTab(t,e,dropX){
  if(e&&(e.button!==0||!e.isPrimary||e.target.closest('.closeTab')))return
  const node=t.node,row=$('tabs'),strip=row.getBoundingClientRect()
  const from=tabs.indexOf(t),start=row.scrollLeft
  const rect=node.getBoundingClientRect()
  const originX=e?.clientX??Math.max(rect.left+8,Math.min(dropX,rect.right-8))
  const originY=e?.clientY??20
  let index=from,dragging=false,cancelled=false
  const cancel=()=>{
    cancelled=true
    node.onpointermove=node.onpointerup=node.onlostpointercapture=null
    document.removeEventListener('keydown',escape)
    if(e&&node.hasPointerCapture(e.pointerId))node.releasePointerCapture(e.pointerId)
    if(!dragging)return
    node.classList.remove('dragging')
    for(const tab of tabs)tab.node.style.removeProperty('transform')
    row.classList.remove('reordering')
  }
  const escape=key=>{if(key.key==='Escape')cancel()}
  document.addEventListener('keydown',escape)
  const move=(x,y)=>{
    if(!dragging&&e&&Math.hypot(x-originX,y-originY)<5)return
    if(tabs.length===1||y<strip.top-12||y>strip.bottom+12||x<0||x>innerWidth){
      cancel()
      if(tabs.length===1)followTab(t,originX).catch(say)
      else run(()=>call('detach',t.id))
      return
    }
    if(!dragging){
      dragging=true
      if(e)node.setPointerCapture(e.pointerId)
      node.classList.add('dragging')
      row.classList.add('reordering')
    }
    if(x<strip.left+16)row.scrollLeft-=12
    if(x>strip.right-16)row.scrollLeft+=12
    const dx=x-originX+row.scrollLeft-start
    const width=node.offsetWidth
    const lift=motion.matches?0:Math.max(-7,Math.min(7,(y-originY)*.25))
    node.style.transform='translate('+dx+'px,'+lift+'px)'
    index=from
    for(const [i,tab] of tabs.entries()){
      if(tab===t||!!tab.pinned!==!!t.pinned)continue
      const center=tab.node.offsetLeft+tab.node.offsetWidth/2
      let shift=0
      if(i>from&&node.offsetLeft+width+dx>center){shift=-width;index=i}
      if(i<from&&node.offsetLeft+dx<center){shift=width;index=Math.min(index,i)}
      tab.node.style.transform='translateX('+shift+'px)'
    }
  }
  const finish=()=>{
    const left=node.getBoundingClientRect().left
    cancel()
    if(!dragging)return
    run(()=>{
      moveTab(t,index)
      const dx=left-node.getBoundingClientRect().left
      if(!motion.matches&&dx)node.animate([{transform:'translateX('+dx+'px)',offset:0}],tabTiming)
    })
  }
  if(e){
    node.onlostpointercapture=cancel
    node.onpointermove=event=>{
      if(event.pointerId===e.pointerId)move(event.clientX,event.clientY)
    }
    node.onpointerup=finish
  }else{
    const resume=async()=>{
      while(!cancelled){
        const point=await call('trackTab',t.id)
        if(cancelled)return
        if(!point||active!==t||sheet.open)return cancel()
        if(!point.held)return finish()
        move(point.x,point.y)
        await new Promise(requestAnimationFrame)
      }
    }
    move(dropX,20)
    resume().catch(err=>{cancel();say(err)})
  }
}
function releaseTabWidths(){
  $('tabs').style.removeProperty('--tab-width')
}
document.querySelector('.top').addEventListener('mouseleave',releaseTabWidths)
window.addEventListener('resize',releaseTabWidths)
function closeWithMouse(t){
  // Keep the following close button under the pointer until it leaves the strip.
  if(!t.pinned&&t!==tabs.at(-1)&&t.node.matches(':hover')){
    const row=$('tabs')
    const regular=tabs.find(tab=>!tab.pinned&&tab!==active)
    if(regular)row.style.setProperty('--tab-width',regular.node.getBoundingClientRect().width+'px')
  }else releaseTabWidths()
  return closeTab(t)
}
const tabTiming={duration:180,easing:'cubic-bezier(.2,.7,.25,1)'}
const collapsedTab={width:'0px',minWidth:'0px',opacity:0}
function shiftForTransfer(change){
  if(motion.matches)return change()
  const before=tabs.map(({node})=>[node,node.getBoundingClientRect().left])
  change()
  for(const [node,left] of before){
    if(!node.isConnected)continue
    const dx=left-node.getBoundingClientRect().left
    if(dx)node.animate([{translate:dx+'px',offset:0}],{duration:130,easing:'ease-out'})
  }
}
async function create(saved,animate=true,at=tabs.length,background=false){
  releaseTabWidths()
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
  const close=button('×','Закрыть вкладку',()=>closeWithMouse(t))
  close.className='closeTab'
  t.node.append(t.select,close)
  t.node.oncontextmenu=e=>{
    e.preventDefault()
    run(async()=>{if(active!==t)await choose(t);await tabTools(e.clientX)})
  }
  t.node.onmousedown=e=>{
    if(e.button!==1)return
    e.preventDefault()
    run(()=>closeWithMouse(t))
  }
  t.node.onpointerenter=e=>{if(!e.buttons)peek(t)}
  t.node.onpointerleave=hidePeek
  t.node.onpointerdown=e=>{hidePeek();dragTab(t,e)}
  const insert=()=>$('tabs').insertBefore(t.node,tabs[at]?.node??null)
  if(!background&&saved&&!animate&&tabs.length)shiftForTransfer(insert)
  else insert()
  tabs.splice(at,0,t)
  if(background)return t
  if(animate&&(tabs.length>1||saved)&&!motion.matches){
    const opening=t.node.animate([{...collapsedTab,offset:0}],tabTiming)
    opening.onfinish=()=>{
      if(active===t)t.node.scrollIntoView({block:'nearest',inline:'nearest'})
    }
  }
  await choose(t)
  if(tabs.length===2)call('prepare').catch(say)
}
async function closeTab(t,moved=false){
  const index=tabs.indexOf(t)
  if(index<0)return
  if(!moved&&t.locked)return say('Сначала снимите защиту в меню вкладки')
  if(tabs.length===1)return call('closeWindow')
  if(t===active&&!$('finder').hidden)await stopFind()
  if(sheet.open)await dismiss(false)
  if(t===active&&video)await fullscreen(full,false)
  if(!moved&&!privateMode)closed.push({index,url:t.url,pinned:t.pinned,group:t.group})
  if(closed.length>30)closed.shift()
  tabs.splice(index,1)
  if(moved)shiftForTransfer(()=>t.node.remove())
  else if(motion.matches||document.hidden)t.node.remove()
  else{
    const width=t.node.getBoundingClientRect().width+'px'
    t.node.inert=true
    t.node.classList.remove('active')
    const closing=t.node.animate([{width,minWidth:width},collapsedTab],{...tabTiming,fill:'forwards'})
    closing.onfinish=()=>t.node.remove()
  }
  updatePlayer()
  if(t===active)await choose(tabs[Math.min(index,tabs.length-1)],!moved)
  else if(pair?.includes(t))await display(false)
  if(!moved&&t.url&&!t.lazy)await call('close',t.id)
  if(vertical)verticalList()
}
async function navigate(input,engine){
  closeHints()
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
function positionPopup(id){
  const anchor=$(id).getBoundingClientRect()
  sheet.dataset.anchor=id
  sheet.style.setProperty('--popup-top',Math.round(anchor.bottom+6)+'px')
  sheet.style.setProperty('--popup-right',Math.max(10,Math.min(innerWidth-418,innerWidth-anchor.right))+'px')
}
window.addEventListener('resize',()=>{
  if(sheet.open&&sheet.dataset.anchor)positionPopup(sheet.dataset.anchor)
})
async function dialog(id,title){
  hidePeek()
  hideLogins()
  if(!$('finder').hidden)await stopFind()
  if(sheet.open)await dismiss(false)
  await call('overlay')
  if(id==='saveFile')resetZone()
  if(id==='downloads'||id==='saveFile'){
    positionPopup('openDownloads')
    $('openDownloads').setAttribute('aria-expanded','true')
    if(id==='saveFile'&&!$('folderChoices').querySelector('[data-path]')){
      const folders=await call('downloadFolders').catch(()=>[])
      for(const [name,path] of folders){
        if(!path)continue
        const choice=button(name,path,()=>{resetZone();$('directory').value=path})
        choice.type='button'
        choice.dataset.path=path
        $('browse').before(choice)
      }
    }
  }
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
    if($('clearPasswords').open)return $('clearPasswords').close()
    if($('arcade').open)return $('arcade').close()
    if(engineMenu.matches(':popover-open'))return engineMenu.hidePopover()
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
  if(/^tab[1-9]$/.test(k)){
    const target=k==='tab9'?tabs.at(-1):tabs[Number(k[3])-1]
    if(target)await choose(target)
    return
  }
  if(k==='new')return create()
  if(k==='close')return closeTab(active)
  if(k==='next'||k==='prev')return choose(tabs[(tabs.indexOf(active)+(k==='next'?1:-1)+tabs.length)%tabs.length])
  if(sheet.open)await dismiss()
  if(k==='tasks'&&!asking&&!pending&&!video)return showTasks()
  if(k==='address'){
    if(video)await fullscreen(false,false)
    await call('focus')
    const input=omnibox()
    input.focus()
    input.select()
  }
  if(k==='reload'&&active.url)return active.error?reload():call('reload',active.id)
  if(k==='fullscreen')return fullscreen(!full,false)
}
window.receive=(id,event)=>run(async()=>{
  if(event.reset){
    if(!tabs.length)return
    if(event.reset==='history'){
      closeHints()
      if(sheet.open&&section==='history'&&!$('library').hidden)await refresh()
    }else{
      settings=await call('load')
      paint()
      if(sheet.open&&!$('rules').hidden)await dismiss()
    }
    return
  }
  if(event.tab){
    recordSession=true
    if(window.spare){await loadHome();window.spare=false}
    const joining=Number.isFinite(event.dropX)
    let at=tabs.length
    if(joining){
      at=tabs.filter(t=>{
        const rect=t.node.getBoundingClientRect()
        return rect.left+rect.width/2<event.dropX
      }).length
      at=event.tab.pinned?Math.min(at,pinCount()):Math.max(at,pinCount())
    }
    await create({...event.tab,id},joining&&!event.held,at)
    if(!joining)followTab(active,event.grab).catch(say)
    else if(event.held)dragTab(active,null,event.dropX)
    return
  }
  if(event.destination){
    const t=tabs.find(tab=>tab.id===id)
    const {node,icon,name,select,badge,sound,...tab}=t||{}
    const move=t&&!sheet.open&&!video
    if(move&&active===t&&!$('finder').hidden)await stopFind()
    const parked=await call('transfer',id,{destination:event.destination,dropX:event.dropX,
      held:event.held,only:tabs.length===1,tab:move?tab:null})
    if(parked){
      t.node.remove()
      tabs.length=0
      active=null
      updatePlayer()
      return
    }
    if(move)await closeTab(t,true)
    if(tabs.length>1)call('prepare').catch(say)
    return
  }
  if('loginDraft'in event)return applyLoginDraft(id,event)
  if('loginForm'in event)return offerLogin(id,event)
  if('loginPick'in event)return pickLogin(id,event)
  if(event.job)return updateJob(event)
  if(event.download||event.downloadRejected){
    const tab=tabs.find(t=>t.id===id)
    if(tab){
      Object.assign(tab,tab.previous||{url:'',title:''},{error:'',busy:false,download:true})
      draw(tab)
    }
    if(event.downloadRejected)return say(event.warning)
    if(active.id!==id||sheet.open||video){
      await call('download',event.download)
      say('Загрузка остановлена. Вернитесь на вкладку сайта и повторите без открытого меню или полноэкранного видео.')
      return
    }
    asking=event.download
    $('directory').value=folderDefault||event.dir||''
    $('filename').value=event.name
    $('source').textContent='Источник — '+event.origin
    $('fileCaution').hidden=!event.caution
    $('confirmSave').textContent=event.caution?'Всё равно сохранить':'Сохранить'
    await dialog('saveFile','Сохранить файл')
    if(event.caution)$('cancelSave').focus()
    return
  }
  if(event.warning)return say(event.warning)
  if(event.key)return key(event.key)
  const t=tabs.find(t=>t.id===id)
  if(!t)return
  if(event.paneFocus){
    if(dock&&!active.url)return
    if(pair?.includes(t)&&t!==active&&!sheet.open&&!video)await choose(t,false)
    return
  }
  if('asleep'in event){
    t.napping=false
    t.asleep=event.asleep
    if(t.asleep&&(t===active||pair?.includes(t)||excluded(t)))await wakeTab(t)
    draw(t)
    napStats()
    return
  }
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
    if((t===active||pair?.includes(t))&&!sheet.open)await display()
    return
  }
  if(event.popup){
    if(t!==active||sheet.open)return
    await create()
    return navigate(event.popup)
  }
  if(event.blocked&&t===active)say('Всплывающее окно заблокировано')
  if(event.permission){
    if(denied(event.origin))return call('permission',id,{token:event.token,allow:false})
    if(t!==active||sheet.open||video)return call('permission',id,{token:event.token,allow:false})
    $('request').textContent=event.origin+' запрашивает доступ — '+event.permission
    await dialog('permission','Разрешение сайта')
    pending={id,token:event.token,origin:event.origin,kind:event.permission}
    return
  }
  if('video'in event&&t===active)await fullscreen(full,event.video)
  if(event.start){
    if(privateMode&&t.url&&new URL(t.url).origin!==new URL(event.start).origin)delete t.sitePrefs
    t.language=''
    thumbnails.delete(t)
    if(pendingLogin.has(t)&&pendingLogin.get(t).origin!==new URL(event.start).origin)pendingLogin.delete(t)
    if(t===active)resetLoginOffer()
    if(music===t){music=null;t.playing=false}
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
      t.error=(event.end<=5?'Защищённое соединение не установлено. ':'Проверьте адрес и соединение. ')+'Код WebView2 — '+event.end
    }
    if(!event.end){
      t.previous={url:t.url,title:t.title}
      applySitePrefs(t)?.catch(say)
      const url=t.url
      call('language',t.id).then(lang=>{
        if(t.url===url&&!t.busy&&tabs.includes(t)){
          t.language=typeof lang==='string'&&/^[a-z]{2,3}$/.test(lang)?lang:''
          if(t===active)paintTranslation(t)
        }
      }).catch(()=>{})
      for(const [key,n] of Object.entries(t.levels||{}))call('adjust',t.id,{key,n}).catch(say)
      setTimeout(()=>{if(t===active&&!sheet.open&&!t.busy&&!gaming)thumbnail(t)},500)
    }
    t.stopped=false
    if((t===active||pair?.includes(t))&&!sheet.open&&t.error)return display()
  }
  draw(t)
})
address.oninput=()=>{
  active.draft=address.value
  suggest()
}
$('query').oninput=()=>{
  active.query=$('query').value
  suggest()
}
function submit(id,fn){$(id).onsubmit=e=>{e.preventDefault();run(fn)}}
submit('bar',()=>navigate(correctLayout(address.value)))
const quick=$('chooser'),engineMenu=$('engineMenu'),optionsList=$('engineOptions')
const engines=['Brave','Яндекс','Google','DuckDuckGo','Startpage']
function showEngine(){
  const engine=quick.value
  quick.title='Поисковик · '+engine
  quick.setAttribute('aria-label',quick.title)
  icon(quick,engine)
  const current=$('currentEngine')
  current.textContent=engine
  icon(current,engine,true)
  $('query').placeholder='Поиск в '+engine+($('query').clientWidth<290?'':' или адрес сайта')
}
function placeEngines(){
  const r=$('field').getBoundingClientRect()
  const below=innerHeight-r.bottom-12,above=r.top-12
  engineMenu.style.maxHeight=Math.max(below,above)+'px'
  engineMenu.style.left=r.left+'px'
  engineMenu.style.top=(engineMenu.offsetHeight<=below?r.bottom+6:r.top-engineMenu.offsetHeight-6)+'px'
}
engineMenu.onbeforetoggle=e=>{
  if(e.newState!=='open')return
  optionsList.hidden=true
  $('changeEngine').hidden=false
  engineMenu.scrollTop=0
  requestAnimationFrame(placeEngines)
}
$('changeEngine').onclick=()=>{
  $('changeEngine').hidden=true
  optionsList.hidden=false
  optionsList.replaceChildren(...engines.filter(name=>name!==quick.value).map(name=>
    button(name,'',()=>{quick.value=name;quick.onchange()},name)
  ))
  optionsList.firstElementChild.focus({preventScroll:true})
  placeEngines()
}
new ResizeObserver(()=>{
  showEngine()
  if(engineMenu.matches(':popover-open'))placeEngines()
}).observe($('query'))
quick.onchange=()=>{
  engineMenu.hidePopover()
  showEngine()
  if(!privateMode)localStorage.setItem('quickEngine',quick.value)
  $('query').focus()
}
submit('field',()=>navigate(correctLayout($('query').value),quick.value))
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
function otherTabs(right){
  const start=right?tabs.indexOf(active)+1:0
  return tabs.slice(start).filter(t=>!t.pinned&&!t.locked&&t!==active)
}
async function tabTools(x){
  const anchor=x??active.node.getBoundingClientRect().left
  sheet.style.setProperty('--tab-menu-x',anchor+'px')
  $('closeOthers').disabled=!otherTabs(false).length
  $('closeRight').disabled=!otherTabs(true).length
  $('reopenTab').disabled=!closed.length
  $('lockTab').textContent=active.locked?'Снять защиту от закрытия':'Защитить от закрытия'
  $('closeCurrent').disabled=!!active.locked
  const count=duplicates().length
  $('deduplicate').disabled=!count
  $('deduplicate').textContent='Закрыть дубликаты'+(count?' ('+count+')':'')
  $('mediaOptions').hidden=!active.url||!!active.error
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
click('closeCurrent',()=>closeTab(active))
click('reopenTab',async()=>{await dismiss();await key('restore')})
click('duplicateTab',async()=>{
  const original=active,index=tabs.indexOf(active)
  await create()
  moveTab(active,index+1)
  if(original.url)await navigate(original.url)
})
for(const id of ['closeOthers','closeRight']){
  click(id,async()=>{
    await dismiss()
    for(const t of otherTabs(id==='closeRight').reverse())await closeTab(t)
  })
}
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
    const open=button(t.title||t.url||'Новая вкладка',t.select.getAttribute('aria-label'),()=>tabs.includes(t)&&choose(t))
    icon(open,t.pinned?'pin':'tabs',true)
    open.type='button'
    const detail=document.createElement('small')
    detail.textContent=[t.locked&&'Защищена',t.pinned&&'Закреплена',t.group,t.url].filter(Boolean).join(' · ')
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
icons['Яндекс']='M8 2H19V22H15V6H9V8H8V12H12V15H10V18H8V22H3V19H5V16H7V14H5V12H4V6H6V4H8Z'
icons.DuckDuckGo='M6 2H15V4H17V9H23V12H16V15H13V18H17V22H5V18H8V14H5V11H3V6H6ZM11 6V9H14V6Z'
icons.Startpage='M5 2H19V4H21V8H17V6H7V10H19V12H21V20H19V22H5V20H3V16H7V18H17V14H5V12H3V4H5Z'
icons.site='M6 2H18V4H20V6H22V18H20V20H18V22H6V20H4V18H2V6H4V4H6ZM6 6V10H9V6ZM11 4V10H13V4ZM15 6V10H18V6ZM4 12V14H9V12ZM11 12V20H13V12ZM15 12V14H20V12ZM6 16V18H9V16ZM15 16V18H18V16Z'
let favicons={}
try{
  const saved=JSON.parse(localStorage.getItem('favicons')||'{}')
  if(saved&&typeof saved==='object'&&!Array.isArray(saved))favicons=saved
}catch{}
function siteImage(mark,source){
  if(typeof source!=='string'||source.length>90000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(source))return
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
  for(const mark of document.querySelectorAll('#shortcuts i[data-origin],#topLinks i[data-origin],#tabs i[data-origin]')){
    if(mark.dataset.origin===origin)siteImage(mark,source)
  }
}
const brands=new Map([
  ['soundcloud.com',['SoundCloud','#ff773e']],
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
  siteImage(mark,favicons[origin])
  mark.setAttribute('aria-hidden','true')
  if(site.color)mark.style.color=site.color
  open.title=name&&![site.host,'www.'+site.host,url].includes(name.toLowerCase())?name:site.name
  open.setAttribute('aria-label',open.title)
  open.append(mark)
  return open
}
let filterTimer,filterMessage=''
function refreshFilters(){
  clearTimeout(filterTimer)
  if(privateMode||!settings.rules.automatic)return
  filterMessage='Загружаем список…'
  call('refreshFilters').then(count=>{
    filterMessage='В списке '+count.toLocaleString('ru')+' доменов.'
  }).catch(()=>{
    filterMessage='Обновить список не удалось. Если есть сохранённая копия, она продолжит работать.'
  }).finally(()=>{
    filterTimer=setTimeout(refreshFilters,86400000)
    if(!$('rules').hidden)filterStatus()
  })
}
function filterStatus(){
  $('filterStatus').textContent='HaGeZi Multi Light обновляется раз в сутки с cdn.jsdelivr.net. '+(settings.rules.automatic?filterMessage:'')
}
click('exceptSite',()=>{
  const origin=new URL(active.url).origin
  const field=$('exceptions')
  const lines=field.value.split('\n').map(s=>s.trim().replace(/\/$/,'')).filter(Boolean)
  const remove=lines.includes(origin)
  field.value=(remove?lines.filter(s=>s!==origin):[...lines,origin]).join('\n')
  $('exceptSite').textContent=remove?'Отключить на этом сайте':'Включить на этом сайте'
})
click('filtering',()=>{
  const rules=settings.rules
  $('blockAds').checked=!!rules.ads
  $('blockTrackers').checked=!!rules.trackers
  $('autoFilters').checked=!!rules.automatic
  $('autoFilters').parentElement.hidden=$('filterStatus').hidden=privateMode
  $('exceptSite').hidden=!active.url
  if(active.url)$('exceptSite').textContent=rules.exceptions.includes(new URL(active.url).origin)?'Включить на этом сайте':'Отключить на этом сайте'
  filterStatus()
  $('enabled').checked=rules.enabled
  $('hosts').value=rules.hosts.join('\n')
  $('exceptions').value=rules.exceptions.join('\n')
  $('blockedCount').textContent='Заблокировано на странице — '+(active.filtered||0)
  $('ruleHint').textContent=(privateMode?'Только до закрытия приватного окна. ':'')+'Изменения действуют на новые запросы. Для повторной загрузки обновите страницу.'
  return dialog('rules','Gobro Shield')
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
  rules.ads=$('blockAds').checked
  if($('blockTrackers').checked)rules.trackers=true
  if(!privateMode){
    if($('autoFilters').checked)rules.automatic=true
    await save({rules})
    refreshFilters()
    return
  }
  await call('privateRules',0,rules)
  settings.rules=rules
  await dismiss()
})

async function menu(){
  const available=!!active.url&&!active.error
  for(const id of ['zoom','find','print','pdf'])$(id).hidden=!available
  $('translatePage').hidden=!available
  $('splitPages').hidden=!available
  $('splitPages').textContent=pair?'Завершить разделение':'Разделить экран'
  icon($('splitPages'),'split',true)
  if(available)$('resetZoom').textContent=await page('zoom')+'%'
  $('screen').querySelector('span').textContent=full?'Выйти из полного экрана ':'На весь экран '
  if(available){
    $('previews').style.top=document.querySelector('header').offsetHeight+'px'
    const pages=pair&&!video?pair:[active]
    $('previews').classList.toggle('dual',pages.length===2)
    $('previews').style.gridTemplateColumns=dock&&pages.length===2?$('panes').style.gridTemplateColumns:''
    await Promise.all(pages.map(async(tab,index)=>{
      const preview=$(index?'sidePreview':'menuPreview')
      try{
        const data=await window.__TAURI_INTERNALS__.invoke('menu_preview',{id:tab.id})
        preview.src=URL.createObjectURL(new Blob([data],{type:'image/jpeg'}))
        await preview.decode()
      }catch{ /* The menu also works before the site has painted. */ }
    }))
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
const privateDenials=new Set()
function denied(origin){
  return privateMode?privateDenials.has(origin):localStorage.getItem('deny:'+origin)==='1'
}
$('denySite').onchange=()=>{
  const origin=new URL(active.url).origin
  const deny=$('denySite').checked
  if(privateMode)deny?privateDenials.add(origin):privateDenials.delete(origin)
  else if(deny)localStorage.setItem('deny:'+origin,'1')
  else localStorage.removeItem('deny:'+origin)
}
function translatable(raw){
  try{
    const url=new URL(raw)
    if(!/^https?:$/.test(url.protocol)||url.username||url.password||!url.hostname.includes('.')||
      /(^|\.)(localhost|local|internal)$|^[\d.]+$/.test(url.hostname))return
    url.hash=''
    url.search=''
    return url.href
  }catch{return}
}
const systemLang=(window.systemLanguage||navigator.language).split('-')[0].toLowerCase()
const languageNames=new Intl.DisplayNames('ru',{type:'language'})
if(![...$('targetLang').options].some(o=>o.value===systemLang)){
  $('targetLang').add(new Option(languageNames.of(systemLang),systemLang))
}
$('targetLang').value=systemLang
function translatedPage(url){
  if(!url)return false
  const host=new URL(url).hostname
  return host.endsWith('.translate.goog')||host==='translate.google.com'
}
function paintTranslation(t){
  const translated=translatedPage(t.url)
  const available=t.url&&!t.error&&!t.busy&&!video
  const original=translated&&t.translationSource&&t.back
  const quick=$('quickTranslate')
  quick.hidden=!available||translated&&!original||t.language===systemLang&&!original
  const offer=!quick.hidden&&!original&&t.language
  quick.textContent=original?'Оригинал':offer?'Перевести страницу? '+languageNames.of(t.language)+' → '+languageNames.of(systemLang):'Перевести'
  quick.title=original?'Вернуться к оригиналу':quick.textContent
  quick.setAttribute('aria-label',quick.title)
}
click('quickTranslate',()=>{
  if(active.translationSource&&translatedPage(active.url)&&active.back)return historyStep('back')
  const url=translatable(active.url)
  if(url&&active.language&&active.language!==systemLang)return translateURL(url,systemLang)
  $('targetLang').value=systemLang
  $('translatePage').click()
})
click('translatePage',async()=>{
  const url=translatable(active.url)
  $('translationUrl').textContent=url||'Адрес локального сайта не будет отправлен в Google.'
  $('sendTranslation').hidden=!url
  $('localOptions').open=!url
  const text=await call('selection',active.id).catch(()=>'')
  translationStatus(await call('translationState',active.id))
  await dialog('translator','Перевод')
  $('selectedText').value=typeof text==='string'?text.slice(0,4000):''
})
function translationStatus(state){
  const undo=['busy','partial','done'].includes(state)
  $('localTranslate').dataset.undo=String(undo)
  $('localTranslate').textContent=undo?'Вернуть оригинал':'Перевести на месте'
  $('localStatus').textContent=({
    busy:'Переводим…',done:'Страница переведена.',partial:'Удалось перевести часть страницы.',
    unavailable:'Локальный перевод недоступен. Для публичной страницы выберите перевод через Google выше.'
  })[state]||'Используется установленная модель WebView2 и язык из разметки страницы.'
}
click('localTranslate',async()=>{
  const tab=active
  const target=$('localTranslate').dataset.undo==='true'?'restore':$('targetLang').value
  let state=await call('translateHere',tab.id,target)
  translationStatus(state)
  if(state!=='busy')return
  const url=tab.url
  async function check(){
    if(active!==tab||tab.url!==url||!sheet.open||$('translator').hidden)return
    state=await call('translationState',tab.id).catch(()=>'unavailable')
    if(tab===active&&sheet.open&&!$('translator').hidden)translationStatus(state)
    if(state==='busy')setTimeout(check,750)
    else if(tab===active&&state==='done'&&sheet.open&&!$('translator').hidden)run(()=>dismiss())
  }
  setTimeout(check,350)
})
click('sendSelection',async()=>{
  const text=$('selectedText').value.trim()
  if(!text)throw 'Выделите или введите текст для перевода'
  const params=new URLSearchParams({sl:'auto',tl:$('targetLang').value,text,op:'translate'})
  if(params.toString().length>7900)throw 'Выберите более короткий фрагмент'
  await openTranslation('https://translate.google.com/?'+params)
})
click('sendTranslation',async()=>{
  const url=$('translationUrl').textContent
  if(!url||url!==translatable(active.url))throw 'Страница изменилась. Откройте перевод заново.'
  await translateURL(url,$('targetLang').value)
})
function translateURL(url,target){
  const params=new URLSearchParams({sl:active.language==='en'?'en':'auto',tl:target,u:url})
  return openTranslation('https://translate.google.com/translate?'+params)
}
async function openTranslation(url){
  if(sheet.open)await dismiss(false)
  active.translationSource=true
  await navigate(url)
}
function showPreferences(){
  const list=$('prefList')
  const query=$('prefSearch').value.trim().toLowerCase()
  list.replaceChildren()
  for(const [category,items] of [
    ['Основные',[['launch','При запуске и восстановление вкладок'],['savedSets','Сохранённые сессии и окна'],['engine','Поисковая система'],['look','Вид новой вкладки и фон']]],
    ['Конфиденциальность',[['info','Разрешения и данные текущего сайта · камера, микрофон, уведомления, геопозиция'],['filtering','Блокировка рекламы и фильтрация запросов'],['cleanup','Очистка истории и сброс настроек'],['openTools','Менеджер паролей'],['openTransfer','Перенос паролей']]],
    ['Окно и ресурсы',[['toggleRail','Боковая панель'],['powerOptions','Производительность, спящие вкладки и игровой режим'],['taskManager','Диспетчер задач']]],
    ['Инструменты',[['pageKit','Чтение, тёмная тема, размер текста, снимки, QR-код и заметки'],['controlCenter','Gobro Control · память, процессор, игры, фон и вертикальные вкладки'],['importPages','Импорт закладок и истории']]],
    ['Сервис',[['transfers','Загрузки, очередь, папка и история'],['about','О браузере и обновления']]]
  ]){
    const group=document.createElement('section')
    const heading=document.createElement('h3')
    heading.textContent=category
    group.append(heading)
    for(const [id,title] of items){
      if($(id).hidden||id==='info'&&!active.url||!(category+' '+title).toLowerCase().includes(query))continue
      const link=document.createElement('button')
      link.textContent=title
      link.onclick=()=>$(id).click()
      group.append(link)
    }
    if(group.childElementCount>1)list.append(group)
  }
  if(!list.children.length)list.textContent='Ничего не найдено'
}
$('prefSearch').oninput=showPreferences
click('preferences',()=>{
  $('prefSearch').value=''
  showPreferences()
  return dialog('preferencesView','Настройки')
})
click('info',()=>{
  const url=active.url&&new URL(active.url)
  $('denyLabel').hidden=!url
  $('denySite').checked=!!url&&denied(url.origin)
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
  for(const t of tabs)if(t.url&&!t.lazy&&new URL(t.url).origin===origin)await call('reload',t.id)
})
click('about',async()=>{
  const info=await call('diagnostics')
  const version=info.runtime
  $('buildInfo').textContent='gobro '+info.version+' · '+info.arch+(info.debug?' · debug':' · release')
  $('runtimeInfo').textContent=(info.engine||'WebView2')+' · '+(version||'версия неизвестна')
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
  $('clearHttp').checked=false
  $('clearOrigin').textContent=$('origin').textContent
  return dialog('clearConfirm','Удалить данные сайта?')
})
click('keepData',()=>dismiss())
click('erase',async()=>{
  const origin=$('clearOrigin').textContent
  await dismiss()
  await page('clear',{origin,cache:$('clearHttp').checked})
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
const shade=document.createElement('canvas')
const motion=matchMedia('(prefers-reduced-motion: reduce)'), contrast=matchMedia('(forced-colors: active)')
const clip=document.createElement('video')
let hasVideoFrame=false
clip.loop=clip.muted=clip.playsInline=true
let currentHero, frame, shadeTimer, animateShade=false, personal,portraitRevision=0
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
  const peak=Math.max(1,...sum)
  backdrop=palette.length?'rgb('+sum.map(v=>Math.round(16+6*v/peak)).join(',')+')':neutralTone
  document.body.style.setProperty('--tone',backdrop)
  const root=document.body.style
  // Use the same weighted portrait sample, with a bright floor for dark heroes.
  const low=Math.min(...sum), range=peak-low
  if(palette.length&&range>peak*.08){
    const accent=sum.map(v=>Math.round(115+130*(v-low)/range))
    root.setProperty('--hero-accent','rgb('+accent.join(',')+')')
  }else root.removeProperty('--hero-accent')
  resizePortrait()
}
let portraitTone=neutralTone
function applyBackground(){
  $('home').toggleAttribute('data-dark-right',localStorage.getItem('darkRight')==='on')
  $('home').toggleAttribute('data-flat',localStorage.getItem('homeGlow')==='off')
  resizePortrait()
  syncPortrait()
}
const strip=$('tabPortrait'),tint=strip.getContext('2d')
const mask=shade.getContext('2d',{willReadFrequently:true})
const mosaic=document.createElement('canvas').getContext('2d',{alpha:false})
const sparks=[],columns=[]
const subdivisions=4
let shadow,grain
function resizePortrait(){
  sparks.length=0
  portraitTone=getComputedStyle($('home')).getPropertyValue('--dark-right')||backdrop
  const width=canvas.clientWidth||strip.clientWidth
  if(!width)return
  const height=canvas.clientHeight||Math.max(1,innerHeight-88)
  const block=personal||landscapes.has(currentHero)?Math.max(2,height/150):Math.max(4,Math.round(height/80))
  const w=shade.width=mosaic.canvas.width=Math.max(3,Math.round(width/block))
  const h=shade.height=mosaic.canvas.height=Math.round(height/block)
  canvas.width=w*subdivisions
  canvas.height=h*subdivisions
  columns.length=0
  // Keep the face on its original grid, then grow the squares a fraction at a time.
  for(let x=Math.floor(w*.5);x<w-1;){
    const t=Math.max(0,(x/w-.5)/.5)
    const size=1+1.35*t*t
    const end=Math.min(w-1,x+size)
    const left=Math.round(x*subdivisions)
    columns.push({x,width:end-x,rows:Math.round(h/size),left,span:Math.round(end*subdivisions)-left})
    x=end
  }
  strip.width=w
  strip.height=Math.max(1,Math.round(strip.clientHeight/block))
  mask.fillStyle=portraitTone
  mask.fillRect(0,0,w,h)
  shadow=mask.getImageData(0,0,w,h)
  grain=new Float32Array(w*h)
  // Keep the grain anchored while the shadow passes through it.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const seed=Math.sin(x*12.9898+y*78.233)*43758.5453
    const noise=seed-Math.floor(seed)
    grain[y*w+x]=noise-.5
    if(palette.length&&x/w>.61&&x/w<.78&&noise<.06){
      const key=Math.floor(Math.abs(seed))
      sparks.push({x,y,phase:noise/.06,duration:6+key%4,color:palette[key%palette.length]})
    }
  }
  drawPortrait()
}
function drawShade(){
  const {width:w,height:h,data}=shadow
  const time=animateShade?performance.now()/1000:0
  for(let y=0;y<h;y++){
    const swell=Math.sin(y*.13+time*1.1)
    const wave=.34*swell+.17*Math.sin(y*.31-time*.7)
    for(let x=0;x<w;x++){
      const i=y*w+x
      const u=x/(w-1)
      const bend=.018*swell*u*u
      const t=Math.min(1,Math.max(0,(u-.45)/(.515-bend)))
      const level=t*t*(3-2*t)
      const noise=grain[i]
      const drift=wave+.32*Math.sin(noise*13+time*1.5+y*.16)
      data[i*4+3]=255*(level+(noise*1.2+drift)*level*(1-level))
      if(u>.65){
        // A faint reflection follows the same bend even on very dark portraits.
        const rim=Math.max(0,1-Math.abs(u-.82+.04*swell)/.13)
        const light=rim*rim*(2-swell)
        for(let c=0;c<3;c++)data[i*4+c]=data[c]+light
      }
    }
  }
  mask.putImageData(shadow,0,0)
  // Mirror the moving shadow across the seam with the tab strip.
  tint.save()
  tint.translate(0,strip.height)
  tint.scale(1,-1)
  tint.drawImage(shade,0,0)
  tint.restore()
  pixels.drawImage(shade,0,0)
  for(const {x,y,phase,duration,color} of sparks){
    const p=(time/duration+phase)%1
    pixels.fillStyle=color
    pixels.globalAlpha=.24*Math.sin(Math.PI*p)**2
    const size=.45+.8*p
    const drift=Math.min(w*.22,w-x-2)*p*(1.25-.25*p)
    pixels.fillRect(x+drift,y-p*(4+phase*6),size,size)
  }
  pixels.globalAlpha=1
}
function drawMosaic(){
  // Sample the small frame before expanding it with crisp, shared column edges.
  const h=shade.height
  const face=columns[0].x
  mosaic.drawImage(canvas,0,0,face,h,0,0,face,h)
  columns.forEach(({x,width,rows},i)=>{
    mosaic.drawImage(canvas,x,0,width,h,face+i,0,1,rows)
  })
  pixels.imageSmoothingEnabled=false
  pixels.drawImage(mosaic.canvas,0,0,face,h,0,0,face*subdivisions,canvas.height)
  columns.forEach(({left,span,rows},i)=>{
    pixels.drawImage(mosaic.canvas,face+i,0,1,rows,left,0,span,canvas.height)
  })
  pixels.fillStyle=portraitTone
  pixels.fillRect(canvas.width-subdivisions,0,subdivisions,canvas.height)
  pixels.imageSmoothingEnabled=true
}
const landscapes=new Map([
  ['@dawn',['Amber Dawn','#302741','#ef8157','#ffe8a6','#9a4f55','#492e46','#191727']],
  ['@polar',['Polar Night','#101334','#369eaa','#cefff3','#245374','#183355','#0c142a']],
  ['@plum',['Lilac Twilight','#241b4f','#cc7bb3','#ffe8f7','#784486','#452961','#18132f']],
  ['@ember',['Ashen Mountains','#231c2a','#bb432c','#ffbe65','#742e31','#411e29','#150f1a']]
])
for(const [id,title] of pixelScenes)landscapes.set(id,[title])
const scenery=document.createElement('canvas')
scenery.width=160
scenery.height=192
function landscape(id,target=scenery,t=animateShade?performance.now()/1000:0){
  const [,sky,horizon,light,far,near,ink]=landscapes.get(id)
  const c=target.getContext('2d')
  if(pixelScenes.has(id)){paintScene(c,id,t);return target}
  const gradient=c.createLinearGradient(0,0,0,128)
  gradient.addColorStop(0,sky)
  gradient.addColorStop(1,horizon)
  c.fillStyle=gradient
  c.fillRect(0,0,160,192)
  c.fillStyle=light
  for(let i=0;i<76;i++){
    c.globalAlpha=.5+.4*Math.sin(t*1.6+i*7)
    const x=i*73%160,y=(i*i*11)%83
    c.fillRect(x,y,1,1)
    if(i%13===0&&c.globalAlpha>.7){
      c.fillRect(x-1,y,3,1)
      c.fillRect(x,y-1,1,3)
    }
  }
  c.globalAlpha=1
  const radius=id==='@polar'?15:26
  for(let y=-radius;y<=radius;y++){
    const dx=Math.round(Math.sqrt(radius*radius-y*y))
    c.fillRect(69-dx,76+y,2*dx+1,1)
  }
  if(id==='@polar'){
    for(let x=0;x<160;x++){
      const y=43+16*Math.sin(x*.05+t*.45)+9*Math.sin(x*.1-t*.6)
      const glow=c.createLinearGradient(0,y-33,0,y)
      glow.addColorStop(0,'#52ffdd00')
      glow.addColorStop(1,'#52ffdd88')
      c.fillStyle=glow
      c.fillRect(x,Math.floor(y)-33,1,33)
    }
  }
  for(let i=0;i<24;i++){
    c.fillStyle=horizon
    c.globalAlpha=.4
    c.fillRect(Math.floor((i*57+t*(2+i%4))%210)-50,36+i*29%64,12+i%7*5,1+i%3)
  }
  c.globalAlpha=1
  for(const [k,color] of [far,near,ink].entries()){
    c.fillStyle=color
    for(let x=0;x<160;x++){
      const y=109+k*11+11*Math.sin(x*.071+k*3)+5*Math.sin(x*.16+k)+2*Math.cos(x*.43)
      c.fillRect(x,Math.floor(y),1,65)
      if(k<2){
        c.fillStyle=light+'50'
        c.fillRect(x,Math.floor(y),1,1+Math.round(2+2*Math.sin(x*.52+k)))
        c.fillStyle=color
      }
    }
  }
  c.fillStyle=near
  c.fillRect(0,143,160,49)
  for(let y=143;y<192;y++){
    const wave=Math.sin(y*17+t*2)+Math.cos(y*7-t)
    c.fillStyle=y%3?ink:far
    c.fillRect(Math.round(12*wave),y,160,1)
    c.fillStyle=y%4?light:horizon
    const width=Math.round((2+wave)*6+2)
    c.fillRect(69+Math.round(wave*5)-width/2|0,y,width,1)
    if(y%3===0)c.fillRect(Math.round(69+wave*7+(y%2?25:-24)),y,3+y%7,1)
  }
  c.fillStyle=ink
  for(let i=0;i<22;i++){
    const x=i*7%38,h=18+((i*17)%42)
    for(let j=0;j<h;j++){
      const a=Math.floor(j*.15*(1-j%9/18))
      c.fillRect(x-a,174-h+j,1+2*a,1)
    }
    c.fillRect(x,171,2,14)
  }
  if(id==='@ember'){
    c.fillStyle=light
    for(let i=0;i<65;i++)c.fillRect(Math.floor(i*71%160+3*Math.sin(t+i)),191-Math.floor((i*43+t*(6+i%8))%190),1,2)
  }
  return target
}

function drawPortrait(){
  if(personal)return drawPersonal()
  // During a loop seek keep the last rendered frame instead of flashing the poster.
  if(currentHero&&!landscapes.has(currentHero)&&(!hasVideoFrame||clip.seeking||clip.readyState<2))return
  const source=landscapes.has(currentHero)?landscape(currentHero):clip.readyState>=2?clip:landscape('@dawn')
  const sw=source.videoWidth||source.width,sh=source.videoHeight||source.height
  if(!sw||!sh)return
  // Both canvases sample adjacent rows of one scaled frame.
  const w=shade.width,h=shade.height+strip.height,scale=Math.max(w/sw,h*1.08/sh)
  pixels.fillStyle=portraitTone
  pixels.fillRect(0,0,w,h)
  const x=(w-sw*scale)*.58,y=(h-sh*scale)*.25-h*.06
  tint.fillStyle=portraitTone
  tint.fillRect(0,0,w,strip.height)
  tint.drawImage(source,x,y,sw*scale,sh*scale)
  if(!$('home').hidden&&shadow){
    pixels.drawImage(source,x,y-strip.height,sw*scale,sh*scale)
    drawShade()
    drawMosaic()
  }
}
function nextFrame(){
  if(!palette.length&&clip.readyState>=2&&clip.currentTime<1&&hasVideoFrame)tintPortrait(clip)
  const now=performance.now()
  if(now-lastDraw>=1000/frameRate-2){drawPortrait();lastDraw=now}
  if(!clip.paused)frame=clip.requestVideoFrameCallback(nextFrame)
}
function syncPortrait(){
  syncWeather()
  clearInterval(shadeTimer)
  const visible=!$('home').hidden&&$('home').classList.contains('land')&&!document.hidden&&!contrast.matches
  animateShade=visible&&!motion.matches&&!gaming
  if(personal){
    const video=personal.media
    if(video.tagName==='VIDEO'){
      if(!animateShade)video.pause()
      else video.play().catch(()=>drawPortrait())
    }
    if(animateShade)shadeTimer=setInterval(drawPortrait,1000/frameRate)
    return
  }
  if(!animateShade){
    clip.pause()
    if(frame)clip.cancelVideoFrameCallback(frame)
    return
  }
  if(clip.src&&clip.paused&&!clip.error)clip.play().catch(()=>drawPortrait())
  if(!hasVideoFrame||clip.error)shadeTimer=setInterval(drawPortrait,1000/frameRate)
}
clip.onplaying=()=>{
  clip.cancelVideoFrameCallback(frame)
  nextFrame()
}
clip.onloadeddata=()=>{
  fadePortrait()
  hasVideoFrame=true
  tintPortrait(clip)
  drawPortrait()
  syncPortrait()
}
function unavailablePortrait(){
  localStorage.setItem('portrait','@dawn')
  markSelection()
  loadPortrait()
  say('Видео недоступно. Включён «Янтарный рассвет».')
}
clip.onerror=()=>{if(clip.src&&!landscapes.has(currentHero))unavailablePortrait()}
const portraitSize=new ResizeObserver(resizePortrait)
portraitSize.observe(canvas)
portraitSize.observe(strip)
document.addEventListener('visibilitychange',syncPortrait)
motion.onchange=contrast.onchange=syncPortrait
// CacheStorage accepts HTTP(S) keys. These are local cache keys, never fetched.
const heroPath=id=>'/portraits/'+id+'.webm'
const portraitCache=()=>caches.open('gobro-portraits-v1')
function chosenHero(){
  const id=localStorage.getItem('portrait')
  return id&&(landscapes.has(id)||/^[a-z0-9_]{1,80}$/.test(id)||/^local-[a-f0-9-]{36}$/.test(id))?id:'@dawn'
}
async function localVideo(hero){
  const bytes=await window.__TAURI_INTERNALS__.invoke('portrait',{hero})
  return new Blob([bytes],{type:'video/webm'})
}
async function portraitBlob(hero){
  const cached=await portraitCache().then(cache=>cache.match(heroPath(hero))).catch(()=>null)
  return cached?cached.blob():localVideo(hero)
}
function fadePortrait(){
  if(currentHero&&!motion.matches&&canvas.width&&!$('home').hidden){
    const old=document.createElement('canvas')
    old.width=canvas.width;old.height=canvas.height
    old.getContext('2d').drawImage(canvas,0,0)
    old.className='portraitFade'
    canvas.after(old)
    old.animate([{opacity:1},{opacity:0}],{duration:320,easing:'ease-out'}).finished.then(()=>old.remove())
  }
}
async function loadPortrait(prepared){
  if(settings.hidden.includes('background'))return
  const revision=++portraitRevision
  const hero=chosenHero()
  if(currentHero===hero)return
  if(hero.startsWith('local-')&&!prepared){
    try{
      prepared=await decodeBackground(await backgroundStore('get',hero))
      if(revision!==portraitRevision)return releaseBackground(prepared)
    }catch(error){
      if(revision!==portraitRevision)return
      localStorage.setItem('portrait',currentHero||'@dawn')
      if(!currentHero)await loadPortrait()
      say(String(error))
      return
    }
  }
  if(landscapes.has(hero)||prepared)fadePortrait()
  if(personal)releaseBackground(personal)
  personal=prepared
  currentHero=hero
  hasVideoFrame=false
  clip.pause()
  if(clip.src)URL.revokeObjectURL(clip.src)
  clip.removeAttribute('src')
  clip.load()
  if(personal){
    tintPortrait(personal.media)
    resizePortrait()
    syncPortrait()
    return
  }
  resizePortrait()
  syncPortrait()
  if(landscapes.has(hero)){tintPortrait(landscape(hero));return}
  try{
    const blob=await portraitBlob(hero)
    if(currentHero!==hero)return
    clip.src=URL.createObjectURL(blob)
    clip.load()
  }catch{if(currentHero===hero)unavailablePortrait()}
}
const star=$('pinLink')
icon(star,'star')
function syncStar(){
  star.hidden=privateMode||!/^https?:/.test(active?.url)||!!active.error||active.busy
  if(star.hidden)return
  const pinned=[settings.links,settings.toolbar||[]].some(list=>list.some(([,url])=>url===active.url))
  star.setAttribute('aria-pressed',String(pinned))
  star.title=pinned?'Изменить место сохранения сайта':'Сохранить сайт'
  star.setAttribute('aria-label',star.title)
}
const topLinks=$('topLinks')
let pinTarget
function renderToolbar(){
  const links=privateMode?[]:settings.toolbar||[]
  topLinks.hidden=!links.length
  topLinks.replaceChildren()
  for(const [name,url] of links){
    const open=siteButton(url,name)
    const label=document.createElement('span')
    label.textContent=name
    open.append(label)
    open.title=name+'\n'+url
    topLinks.append(open)
  }
  reserveHints(hintHeight)
}
topLinks.onwheel=e=>{
  if(e.ctrlKey||!e.deltaY||topLinks.scrollWidth<=topLinks.clientWidth)return
  e.preventDefault()
  topLinks.scrollLeft+=e.deltaY
}
click('pinLink',async()=>{
  if(star.hidden||privateMode)return
  const {url,title}=active
  pinTarget=[Array.from(title?.trim()||new URL(url).hostname).slice(0,60).join(''),await call('link',0,url)]
  $('pinName').textContent=pinTarget[0]
  $('pinTop').checked=(settings.toolbar||[]).some(([,u])=>u===url)
  $('pinBelow').checked=settings.links.some(([,u])=>u===url)
  await dialog('pinPlaces','Где сохранить сайт?')
  positionPopup('pinLink')
})
submit('pinPlaces',async()=>{
  if(privateMode||!pinTarget||!sheet.open||$('pinPlaces').hidden)return
  const pick=(list,checked)=>{
    const rest=list.filter(([,u])=>u!==pinTarget[1])
    if(!checked)return rest
    return rest.length===list.length?[...list,pinTarget]:list
  }
  const below=$('pinBelow').checked
  const next=await call('load')
  await save({...next,toolbar:pick(next.toolbar||[],$('pinTop').checked),links:pick(next.links,below),
    hidden:below?next.hidden.filter(id=>id!=='links'):next.hidden})
})
function paint(){
  syncStar()
  renderToolbar()
  if(!privateMode){
    const saved=localStorage.getItem('quickEngine')
    quick.value=engines.includes(saved)?saved:'Brave'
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
  }
  orderTiles()
}
async function save(changes,close=true){
  const next={...settings,...changes}
  await call('save',0,next)
  settings=next
  paint()
  if(!privateMode)try{localStorage.setItem('settingsChange',Date.now())}catch{}
  if(close)await dismiss()
}
window.addEventListener('storage',e=>{
  if(!privateMode&&e.key==='settingsChange')run(async()=>{settings=await call('load');paint()})
})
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

const gallery=$('gallery'),showBackground=$('appearance').querySelector('[value=background]')
let heroNames=[],galleryTimer,heroLoading
// Exceptions to title case from https://www.dota2.com/datafeed/herolist?language=english
const heroTitles=new Map(Object.entries({
  antimage:'Anti-Mage',nevermore:'Shadow Fiend',vengefulspirit:'Vengeful Spirit',
  windrunner:'Windranger',zuus:'Zeus',necrolyte:'Necrophos',queenofpain:'Queen of Pain',
  skeleton_king:'Wraith King',rattletrap:'Clockwerk',furion:"Nature's Prophet",
  life_stealer:'Lifestealer',doom_bringer:'Doom',obsidian_destroyer:'Outworld Destroyer',
  treant:'Treant Protector',keeper_of_the_light:'Keeper of the Light',wisp:'Io',
  centaur:'Centaur Warrunner',magnataur:'Magnus',shredder:'Timbersaw',
  abyssal_underlord:'Underlord',bex:'Bex & Bogg',sylph:'Dark Willow'
}))
function heroTitle(id){
  const base=id.replace(/_(persona1|carnival)$/,'')
  const title=heroTitles.get(base)??base.replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase())
  if(id===base)return title
  return title+(id.endsWith('_persona1')?' · Persona 1':' · Carnival')
}
const heroKey=text=>text.toLowerCase().replace(/[\s_’'&·-]/g,'')
const visiblePreviews=new Map()
function releaseTile(tile){
  const media=visiblePreviews.get(tile)
  visiblePreviews.delete(tile)
  if(media?.tagName==='VIDEO'){
    media.pause()
    media.onerror=null
    if(media.src)URL.revokeObjectURL(media.src)
    media.removeAttribute('src')
    media.load()
  }
}
function stopGallery(){
  clearInterval(galleryTimer)
  previewObserver.disconnect()
  for(const tile of visiblePreviews.keys())releaseTile(tile)
}
function updatePreviews(){
  if(document.hidden)return
  const time=motion.matches?0:performance.now()/1000
  for(const [tile,media] of visiblePreviews){
    if(media.tagName==='CANVAS')landscape(tile.dataset.id,media,time)
  }
}
function paintHeroTile(video){
  const tile=video.nextElementSibling
  const w=video.videoWidth,h=video.videoHeight
  if(!w||!h)return
  const scale=Math.max(tile.width/w,tile.height/h)
  const ctx=tile.getContext('2d')
  ctx.clearRect(0,0,tile.width,tile.height)
  ctx.drawImage(video,(tile.width-w*scale)*.44,(tile.height-h*scale)*.52,w*scale,h*scale)
  tile.classList.add('ready')
  previewObserver.unobserve(video.parentElement)
  releaseTile(video.parentElement)
}
async function previewVideo(tile,media){
  try{
    const blob=await portraitBlob(tile.dataset.id)
    if(visiblePreviews.get(tile)!==media||!media.isConnected||media.src)return
    media.src=URL.createObjectURL(blob)
  }catch{
    if(visiblePreviews.get(tile)===media&&media.isConnected)media.onerror?.()
  }
}
const previewObserver=new IntersectionObserver(entries=>{
  for(const {target:tile,isIntersecting} of entries){
    if(!tile.isConnected||!isIntersecting||!sheet.open||$('appearance').hidden){
      releaseTile(tile)
      continue
    }
    if(visiblePreviews.has(tile))continue
    const media=tile.firstElementChild
    visiblePreviews.set(tile,media)
    if(media.tagName==='CANVAS')landscape(tile.dataset.id,media,motion.matches?0:performance.now()/1000)
    else{
      media.onerror=()=>{
        tile.disabled=true
        tile.title='Не удалось открыть локальное видео'
        tile.lastElementChild.textContent='Недоступно'
      }
      previewVideo(tile,media)
    }
  }
},{root:gallery,threshold:0})
function syncGallery(){
  clearInterval(galleryTimer)
  if(!sheet.open||$('appearance').hidden||$('heroSettings').hidden)return
  const play=!motion.matches&&!document.hidden
  if(play&&$('showScenes').getAttribute('aria-pressed')==='true')galleryTimer=setInterval(updatePreviews,100)
}
document.addEventListener('visibilitychange',syncGallery)
motion.addEventListener('change',syncGallery)
function markSelection(){
  for(const tile of gallery.querySelectorAll('button[data-id]')){
    tile.setAttribute('aria-pressed',String(tile.dataset.id===chosenHero()))
  }
}
function showGallery(heroes,reset=true){
  stopGallery()
  $('showMine').setAttribute('aria-pressed','false')
  $('importBackground').hidden=$('cropControls').hidden=true
  $('showScenes').setAttribute('aria-pressed',String(!heroes))
  $('showHeroes').setAttribute('aria-pressed',String(heroes))
  const search=$('heroSearch')
  if(reset)search.value=''
  search.hidden=!heroes||!heroNames.length
  const query=heroKey(search.value)
  const ids=heroes?heroNames.filter(id=>heroKey(id).includes(query)||
    heroKey(heroTitle(id)).includes(query)||(id==='dark_willow'&&'sylph'.includes(query))):Array.from(landscapes.keys())
  gallery.replaceChildren()
  gallery.scrollTop=0
  if(!ids.length){
    const empty=document.createElement('p')
    empty.textContent=heroLoading?'Загрузка героев…':heroNames.length?'Герой не найден':'Нет локальных портретов. Для этой категории нужны видео из установленной Dota 2.'
    gallery.append(empty)
    return
  }
  for(const id of ids){
    const title=heroes?heroTitle(id):landscapes.get(id)[0]
    const tile=document.createElement('button')
    tile.type='button'
    tile.title=title
    tile.dataset.id=id
    const media=document.createElement(heroes?'video':'canvas')
    media.setAttribute('aria-hidden','true')
    if(heroes){
      media.preload='auto'
      media.onloadeddata=()=>paintHeroTile(media)
      media.disablePictureInPicture=true
    }else{
      media.width=160
      media.height=192
    }
    const label=document.createElement('span')
    label.textContent=title
    tile.append(media)
    if(heroes){
      const pixels=document.createElement('canvas')
      pixels.width=48
      pixels.height=38
      pixels.setAttribute('aria-hidden','true')
      tile.append(pixels)
    }
    tile.append(label)
    tile.onclick=()=>run(async()=>{
      if(chosenHero()===id)return
      localStorage.setItem('portrait',id)
      markSelection()
      await loadPortrait()
    })
    gallery.append(tile)
    previewObserver.observe(tile)
  }
  markSelection()
  const selected=gallery.querySelector('[aria-pressed=true]')
  if(selected&&reset)gallery.scrollTop=Math.max(0,selected.offsetTop-gallery.clientHeight/2+selected.offsetHeight/2)
  syncGallery()
}
$('showScenes').onclick=()=>showGallery(false)
function showHeroes(){
  if(!heroLoading)heroLoading=loadHeroNames().catch(say).finally(()=>{
    heroLoading=null
    if(sheet.open&&!$('appearance').hidden&&showBackground.checked&&$('showHeroes').getAttribute('aria-pressed')==='true')showGallery(true,false)
  })
  showGallery(true)
}
$('showHeroes').onclick=showHeroes
$('heroSearch').oninput=()=>showGallery(true,false)
$('heroSearch').onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
function updateHero(){
  $('heroSettings').hidden=!showBackground.checked
  if(!showBackground.checked)return stopGallery()
  if(chosenHero().startsWith('local-'))return showMyBackgrounds().catch(say)
  if(landscapes.has(chosenHero()))showGallery(false)
  else showHeroes()
}
const hints=$('hints')
hints.onchange=()=>{
  localStorage.setItem('hints',hints.checked?'on':'off')
  closeHints()
}
window.addEventListener('storage',e=>{
  if(e.key!=='hints')return
  hints.checked=e.newValue!=='off'
  if(!hints.checked)closeHints()
})
async function appearance(){
  hints.checked=localStorage.getItem('hints')!=='off'
  for(const input of $('appearance').querySelectorAll('input[value]'))input.checked=!settings.hidden.includes(input.value)
  $('darkRight').checked=$('home').hasAttribute('data-dark-right')
  $('homeGlow').checked=!$('home').hasAttribute('data-flat')
  $('showScenes').lastElementChild.textContent=landscapes.size
  icon($('applyHero'),'check',true)
  await dialog('appearance','Вид новой вкладки')
  updateHero()
  sheet.scrollTop=0
}
async function loadHeroNames(){
  const [files,saved]=await Promise.all([call('portraits'),portraitCache().then(cache=>cache.keys()).catch(()=>[])])
  const names=new Set(files)
  for(const key of saved)names.add(new URL(key.url).pathname.split('/').pop().slice(0,-5))
  names.delete('armadillo')
  if(names.has('dark_willow')&&names.has('sylph'))
    names.delete(chosenHero()==='sylph'?'dark_willow':'sylph')
  heroNames=[...names].filter(id=>/^[a-z0-9_]{1,80}$/.test(id)).sort()
  $('showHeroes').lastElementChild.textContent=heroNames.length
}
click('look',appearance)
click('custom',appearance)
function applyHomeColors(){
  localStorage.setItem('darkRight',$('darkRight').checked?'on':'off')
  localStorage.setItem('homeGlow',$('homeGlow').checked?'on':'off')
  applyBackground()
}
function homeOptions(){
  return {frequent:false,hidden:[...$('appearance').querySelectorAll('input[type=checkbox][value]:not(:checked)')].map(el=>el.value)}
}
$('darkRight').onchange=$('homeGlow').onchange=applyHomeColors
for(const input of $('appearance').querySelectorAll('input[value]')){
  input.onchange=()=>run(async()=>{
    await save(homeOptions(),false)
    if(input===showBackground)updateHero()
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
  loadExtras()
  loadWorkspace()
  localStorage.removeItem('webHints')
  changeWeather(privateMode?'':localStorage.getItem('weather'))
  if(privateMode)quick.value='Brave'
  else{
    applyBackground()
  }
  if(privateMode){
    $('incognito').hidden=false
    $('savedSets').hidden=true
    $('importPages').hidden=true
    for(const id of ['openTools','openTransfer','cleanup','visits','books','reading','look','custom','launch','engine'])$(id).hidden=true
  }
  try{settings=await call('load')}catch{say('Не удалось прочитать настройки. Исходный файл сохранён.')}
  if(!window.spare&&!window.detachedFrom&&!window.restored)refreshFilters()
  paint()
  await loadLoginHints()
  clock()
  setInterval(clock,1000)
}
window.addEventListener('DOMContentLoaded',()=>run(async()=>{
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
  for(const el of document.querySelectorAll('#sheet button:not([data-color]):not([data-mode]):not([data-pane]),#retry,#incognito')){
    const name=el.id?glyphs[el.id]:el.closest('#provider,#groupForm')?'check':'save'
    if(name)icon(el,name,true)
  }
  icon(document.querySelector('#zoom span'),'search',true)
  for(const [selector,name] of Object.entries({background:'image',clock:'clock',field:'search',links:'link',
    groupName:'group',enabled:'shield',hosts:'file',exceptions:'check',preset:'search',name:'edit',link:'link',category:'trash',
    directory:'folder',filename:'file',mode:'power',pages:'tabs',itemName:'edit',itemUrl:'link',parent:'folder'})){
    const input=document.querySelector('#appearance [value="'+selector+'"]:not(option)')||$(selector)
    icon(input.closest('label'),name,true)
  }
  privateMode=await call('private')
  if(!privateMode){
    icon($('openAddons'),'puzzle')
    icon($('openChat'),'chat')
    $('openAddons').hidden=$('openChat').hidden=false
  }
  if(window.spare)return call('prepared')
  await loadHome()
  if(window.detachedFrom)return call('ready',window.detachedTab,window.detachedFrom)
  await create()
  if(window.restored){
    recordSession=true
    return restoreSession(window.restored)
  }
  const resume=privateMode?null:await call('updateResume')
  await startup(resume)
  if(!privateMode){
    async function checkLinks(){
      try{
        if(!sheet.open&&!video){
          const url=await call('externalLink')
          if(url)await run(async()=>{await create();await navigate(url)})
        }
      }catch(e){say(String(e))}
      finally{setTimeout(checkLinks,750)}
    }
    checkLinks()
  }
  if(resume){
    await checkpoint()
    await call('updateReady')
    updateResult((resume.rollback?'Откат к Gobro ':'Обновлено до Gobro ')+resume.version+(resume.legacy?' · Для новых параметров защиты закройте и снова откройте Gobro.':''))
  }
  if(!privateMode){
    setTimeout(checkUpdate,3000)
    setInterval(checkUpdate,75000)
    window.addEventListener('focus',checkUpdate)
    window.addEventListener('online',checkUpdate)
  }
}))

const banner=$('updateBanner'),getUpdate=$('updateGet'),later=$('updateLater'),meter=$('updateMeter')
let dismissedVersion,checkingUpdate=false,lastCheck=0,updateTimer,preparedVersion
function scheduleDownload(release){
  clearTimeout(updateTimer)
  if(privateMode||release.version===preparedVersion)return
  const key='updateAfter.'+release.version
  const due=release.critical?Date.now():Number(localStorage.getItem(key))||Date.now()+86400000
  localStorage.setItem(key,due)
  updateTimer=setTimeout(async()=>{
    if(privateMode||release.version===preparedVersion)return
    localStorage.setItem(key,Date.now()+3600000)
    try{
      const latest=await call('checkUpdate')
      if(latest?.version!==release.version){
        if(latest)offerUpdate(latest)
        else scheduleDownload(release)
        return
      }
      updateProgress('download',0,release.size)
      banner.hidden=false
      await call('downloadUpdate',0,release.version)
      preparedVersion=release.version
      localStorage.setItem(key,Date.now())
      readyUpdate(release)
    }catch{offerUpdate(release,'Повторить','Не удалось скачать или проверить обновление')}
  },Math.max(0,Math.min(86400000,due-Date.now())))
}
function readyUpdate(release){
  offerUpdate(release,'Перезапустить','Gobro '+release.version+' готов к установке')
  click('updateGet',()=>installUpdate(release,0))
}
function updateResult(text){
  delete banner.dataset.stage
  $('updateTitle').textContent=text
  getUpdate.hidden=meter.hidden=true
  later.hidden=banner.hidden=false
  later.textContent='Закрыть'
  later.onclick=()=>banner.hidden=true
}
function updateProgress(stage,bytes,total){
  banner.dataset.stage=stage
  getUpdate.hidden=later.hidden=true
  meter.hidden=stage!=='download'
  if(!meter.hidden){
    meter.max=total
    meter.value=bytes
  }
  $('updateTitle').textContent=({download:'Загрузка · '+Math.floor(100*bytes/total)+'%',
    verify:'Проверка подписи',install:'Установка',restart:'Перезапуск Gobro'})[stage]
}
function offerUpdate(release,label='Обновить',title){
  if(!release.critical||!title)scheduleDownload(release)
  updateResult((release.critical?'Обновление безопасности · ':'')+(title||('Gobro '+release.version+(release.preview?' · Предрелиз':'')+(release.critical?'':' · автозагрузка в течение суток'))))
  later.hidden=!!release.critical
  getUpdate.hidden=false
  getUpdate.textContent=label
  later.textContent='Позже'
  later.onclick=()=>{
    dismissedVersion=release.version
    banner.hidden=true
  }
  getUpdate.onclick=async()=>{
    clearTimeout(updateTimer)
    try{
      updateProgress('download',0,release.size)
      await call('downloadUpdate',0,release.version)
      preparedVersion=release.version
      run(()=>installUpdate(release,0))
    }catch(error){
      offerUpdate(release,'Повторить',String(error).includes('подпись')?'Неверная подпись пакета':'Не удалось загрузить или проверить пакет')
    }
  }
}
async function installUpdate(release,confirmed){
  try{
    if(sheet.open||$('arcade').open)return readyUpdate(release)
    updateProgress('verify')
    const risks=await call('installUpdate',confirmed,release.version)
    if(!risks)return
    readyUpdate(release)
    $('restartRisks').textContent=[
      risks&1?'На страницах может остаться несохранённый ввод.':'',
      risks&2?'Активные загрузки прервутся.':'',
      risks&4?'Открыто приватное окно. Оно останется в прежней версии.':''
    ].filter(Boolean).join(' ')
    click('restartLater',()=>dismiss())
    click('restartNow',async()=>{
      await dismiss()
      await installUpdate(release,risks)
    })
    await dialog('restartPrompt','Перезапустить Gobro?')
  }catch(e){
    offerUpdate(release,'Повторить',String(e))
  }
}
async function checkUpdate(){
  if(privateMode||!banner.hidden||checkingUpdate||Date.now()-lastCheck<10000)return
  checkingUpdate=true
  lastCheck=Date.now()
  const release=await call('checkUpdate').catch(()=>null)
  checkingUpdate=false
  if(release&&(release.critical||release.version!==dismissedVersion))offerUpdate(release)
}

let section, items=[], editingItem, removing
const commonSearches=`погода|погода сегодня|погода завтра|погода на неделю|погода на выходных|погода на месяц|погода в москве|погода в санкт-петербурге
переводчик|переводчик с английского|переводчик по фото|перевод текста|перевод с русского на английский|поиск по картинке|поиск музыки
курс доллара|курс евро|курс валют сегодня|конвертер валют|карта мира|карты онлайн|калькулятор|календарь|календарь праздников
новости сегодня|новости спорта|новости игр|новости технологий|как дела|как сделать скриншот|как скачать видео|как обновить браузер|как установить игру|как узнать свой ip|как очистить кеш|как поменять язык|как приготовить блины
привет мир|музыка онлайн|музыка для работы|музыка без слов|фильмы онлайн|фильмы 2026|фильмы на вечер|фильмы про космос|сериалы 2026|расписание поездов|расписание электричек|точное время|тест скорости интернета
яндекс карты|яндекс музыка|яндекс переводчик|ютуб|ютуб музыка|ютуб видео|вконтакте|госуслуги|почта россии|картинки на рабочий стол|обои на телефон|обои на рабочий стол
google translate|google maps|google docs|google drive|google meet|youtube|youtube music|youtube shorts|youtube studio|youtube kids|youtube video|github|github desktop|github copilot|steam|steam community|steam support|discord|discord download|twitch|twitch drops|minecraft|minecraft mods|dota 2|dota 2 heroes|gobro github
weather today|weather tomorrow|weather forecast|translate to english|time now|speed test|music online|windows 11|windows update|chatgpt|chatgpt desktop|python download|python tutorial`.split(/[|\n]/)
for(const city of ['Москве','Санкт-Петербурге','Екатеринбурге','Казани','Новосибирске','Краснодаре','Сочи','Самаре','Уфе','Минске','Алматы','Астане']){
  for(const period of ['',' сегодня',' завтра',' на неделю'])commonSearches.push('погода в '+city+period)
}
for(const topic of ['телефон','ноутбук','компьютер','монитор','видеокарту','наушники','клавиатуру','мышь','роутер','телевизор','планшет','велосипед']){
  for(const start of ['как выбрать','как подключить','где купить'])commonSearches.push(start+' '+topic)
}
for(const game of ['майнкрафт','дота 2','кс 2','minecraft','dota 2','cs2','roblox','gta 5','terraria','valorant','fortnite']){
  for(const topic of ['системные требования','настройки','как повысить фпс','гайды','обновление'])commonSearches.push(game+' '+topic)
}
for(const dish of ['блины','сырники','пиццу','плов','рис','борщ','омлет','картошку','курицу','пельмени','пасту','шарлотку']){
  commonSearches.push('как приготовить '+dish)
}
const hintList=$('suggestions')
let recentQueries
const searchPages=new Map([
  ['https://search.brave.com/search','q'],['https://www.google.com/search','q'],
  ['https://www.google.ru/search','q'],['https://yandex.ru/search','text'],
  ['https://ya.ru/search','text'],['https://duckduckgo.com','q'],
  ['https://www.startpage.com/sp/search','query'],['https://www.bing.com/search','q']
])
function previousQueries(visits){
  const counts=new Map()
  for(const visit of visits){
    let url
    try{url=new URL(visit.url)}catch{continue}
    const param=searchPages.get(url.origin+url.pathname.replace(/\/$/,''))
    const term=param&&url.searchParams.get(param)?.trim().replace(/\s+/g,' ')
    if(!term||term.length>160||!/^[-\p{L}\d ]+$/u.test(term)||!/[\p{L}]/u.test(term))continue
    const key=term.toLowerCase()
    if(!counts.has(key))counts.set(key,{term,count:0})
    counts.get(key).count++
  }
  return [...counts.values()].sort((a,b)=>b.count-a.count).map(item=>item.term)
}
function* completions(prefix){
  const start=prefix.lastIndexOf(' ')+1,word=prefix.slice(start)
  if(word.length<2)return
  for(let i=searchWords.indexOf('\n'+word);i>=0;i=searchWords.indexOf('\n'+word,i+1)){
    yield prefix.slice(0,start)+searchWords.slice(i+1,searchWords.indexOf('\n',i+1))
  }
}
function* relatedQueries(terms,prefix){
  const normalize=text=>text.toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ')
  const needle=normalize(prefix),parts=needle.split(' ')
  const matches=[]
  for(const term of terms){
    const text=normalize(term)
    if(text.startsWith(needle))yield term
    else if(text.includes(' '+needle))matches.push(term)
    else if(parts.length>1){
      const words=text.split(' ')
      if(parts.every(part=>words.some(word=>word.startsWith(part))))matches.push(term)
    }
  }
  yield* matches
}
let reservedHeight=0,hintHeight=0,selectedHint=-1
function reserveHints(height){
  const reserved=height+topLinks.offsetHeight
  hintHeight=height
  if(reserved===reservedHeight)return
  reservedHeight=reserved
  call('hintHeight',reserved).catch(()=>{})
}
function closeHints(){
  recentQueries=null
  $('navigation').style.removeProperty('--hint-space')
  hintList.replaceChildren()
  selectedHint=-1
  for(const field of [address,$('query')]){
    field.setAttribute('aria-expanded','false')
    field.removeAttribute('aria-activedescendant')
  }
  reserveHints(0)
}
function positionHints(){
  if(!hintList.childElementCount)return reserveHints(0)
  const field=omnibox(),bar=field===address
  const r=$(bar?'bar':'field').getBoundingClientRect()
  const space=bar?innerHeight-100:r.top-8
  hintList.style.cssText='left:'+r.left+'px;width:'+r.width+'px;max-height:'+Math.max(0,space)+'px'
  const height=hintList.offsetHeight
  if(bar)$('navigation').style.setProperty('--hint-space',height+'px')
  hintList.style.top=(bar?$('bar').getBoundingClientRect().top:r.top)-height-4+'px'
  field.setAttribute('aria-expanded','true')
  reserveHints(bar&&active.url?height:0)
}
function chooseHint(row){
  const field=omnibox()
  field.value=row.value
  closeHints()
  run(()=>navigate(row.value,field===address?undefined:quick.value))
}
for(const field of [address,$('query')]){
  field.addEventListener('blur',closeHints)
  field.addEventListener('keydown',e=>{
    if(e.isComposing||!hintList.childElementCount)return
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return closeHints()}
    if(e.key==='Enter'&&selectedHint>=0){
      e.preventDefault()
      return chooseHint(hintList.children[selectedHint])
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key))return
    e.preventDefault()
    const rows=hintList.children
    rows[selectedHint]?.setAttribute('aria-selected','false')
    selectedHint=e.key==='ArrowDown'?(selectedHint+1)%rows.length:selectedHint<=0?rows.length-1:selectedHint-1
    const row=rows[selectedHint]
    row.setAttribute('aria-selected','true')
    field.setAttribute('aria-activedescendant',row.id)
    row.scrollIntoView({block:'nearest'})
  })
}
window.addEventListener('resize',positionHints)
$('navigation').addEventListener('animationend',positionHints)
$('home').addEventListener('scroll',positionHints)
window.addEventListener('blur',closeHints)
hintList.onmousedown=e=>e.preventDefault()
function suggest(){
  const field=omnibox(),raw=field.value.trim(),query=correctLayout(raw)
  if(privateMode||!raw||localStorage.getItem('hints')==='off'||!/^[-\p{L}\d ]+$/u.test(query))return closeHints()
  const prefix=query.toLowerCase(),seen=new Set([raw.toLowerCase()])
  if(!recentQueries){
    const session=recentQueries={terms:[]}
    call('history',0,{query:''}).then(visits=>{
      if(recentQueries!==session)return
      session.terms=previousQueries(visits)
      if(selectedHint<0&&session.terms.length)suggest()
    }).catch(()=>{})
  }
  const rows=[]
  function* candidates(){
    yield query
    yield* relatedQueries(recentQueries.terms,prefix)
    yield* relatedQueries(commonSearches,prefix)
    yield* completions(prefix)
  }
  for(const value of candidates()){
    const key=value.toLowerCase()
    if(seen.has(key))continue
    seen.add(key)
    const row=document.createElement('button')
    row.type='button'
    row.tabIndex=-1
    row.id='hint-'+rows.length
    row.setAttribute('role','option')
    row.value=value
    row.dataset.kind=value===query?'layout':'search'
    const text=document.createElement('span')
    text.textContent=value
    row.append(text)
    row.onclick=()=>chooseHint(row)
    rows.push(row)
    if(rows.length===8)break
  }
  if(!rows.length){
    hintList.replaceChildren()
    selectedHint=-1
    field.setAttribute('aria-expanded','false')
    field.removeAttribute('aria-activedescendant')
    $('navigation').style.removeProperty('--hint-space')
    return reserveHints(0)
  }
  selectedHint=-1
  field.removeAttribute('aria-activedescendant')
  hintList.replaceChildren(...rows)
  hintList.scrollTop=0
  positionHints()
}
const names={book:'Закладки',history:'История',read:'Список чтения',folder:'Папка'}
click('visits',()=>library('history'))
click('books',()=>library('book'))
click('crest',()=>{
  const rune=$('crest')
  rune.setAttribute('aria-pressed',String(rune.getAttribute('aria-pressed')!=='true'))
})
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
  closeHints()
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

let options={mode:'new'},recoverable,lastSnapshot,recordSession=false,protectedWindow=false
async function checkpoint(){
  const locked=tabs.some(t=>t.locked)
  if(locked!==protectedWindow){await call('protect',0,locked);protectedWindow=locked}
  if(!recordSession||privateMode||recoverable||!active)return
  const snapshot=currentSession()
  const encoded=JSON.stringify(snapshot)
  if(encoded!==lastSnapshot){
    await call('session',0,snapshot)
    lastSnapshot=encoded
  }
}
function currentSession(){
  const snapshot={tabs:tabs.map(t=>t.error?'':t.url),active:tabs.indexOf(active)}
  if(pinCount())snapshot.pins=pinCount()
  if(tabs.some(t=>t.group))snapshot.groups=tabs.map(t=>t.group||'')
  if(tabs.some(t=>t.locked))snapshot.locks=tabs.map(t=>!!t.locked)
  if(pair&&pair.includes(active)&&pair.every(t=>tabs.includes(t)&&t.url&&!t.error)){
    snapshot.pair=pair.map(t=>tabs.indexOf(t))
    if(dock)snapshot.dock=dock
  }
  return snapshot
}
async function loadTab(t){
  if(!t.lazy)return
  t.lazy=false
  try{
    await call('open',t.id,t.url)
    t.busy=true
  }catch(e){t.error=String(e)}
  draw(t)
}
async function restoreSession(snapshot){
  const count=snapshot.tabs.length-1
  const first=count?await call('nextTab',count):0
  for(const [i,url] of snapshot.tabs.entries()){
    const t=i?await create({id:first+i-1},false,tabs.length,true):tabs[0]
    Object.assign(t,{url,lazy:!!url,pinned:i<(snapshot.pins||0),group:snapshot.groups?.[i],locked:!!snapshot.locks?.[i]})
    draw(t)
  }
  pair=snapshot.pair?.map(i=>tabs[i])||null
  dock=snapshot.dock||0
  await choose(tabs[snapshot.active])
  for(const other of snapshot.extra||[])await call('restoreWindow',0,other)
}
function updateSnapshot(){
  if(!active||recoverable)return null
  return {...currentSession(),tabs:tabs.map(t=>t.url),pins:pinCount(),groups:tabs.map(t=>t.group||''),
    edited:sheet.open||$('arcade').open||tabs.some(t=>!!t.query||t.draft!==undefined)}
}
async function startup(resume){
  let state
  try{state=await call('startup')}
  catch(e){if(resume)throw e;say('Открыта новая вкладка. Проверьте локальную базу. '+e);return}
  options=state.options
  recordSession=true
  if(resume){
    const [first,...extra]=resume.windows
    return restoreSession({...first,extra})
  }
  if(state.damaged){
    say('Данные запуска повреждены. Открыта новая вкладка.')
    return
  }
  if(state.dirty){
    if(state.last?.tabs.some(Boolean)||state.last?.extra?.length){
      recoverable=state.last
      const windows=[recoverable,...recoverable.extra||[]]
      $('recoveryText').textContent='Gobro закрылся неожиданно. Восстановить сессию? Окон — '+windows.length+', вкладок — '+windows.reduce((n,w)=>n+w.tabs.length,0)+'.'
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

function resetZone(){
  $('zoneWarning').hidden=true
  $('allowUnmarked').checked=false
}
for(const id of ['directory','filename'])$(id).addEventListener('input',resetZone)
let asking=0
const jobs=new Map()
click('cancelSave',()=>dismiss())
click('browse',async()=>{
  const path=await call('browse')
  if(path){resetZone();$('directory').value=path}
})
click('pdf',async()=>{
  $('fileCaution').hidden=true
  $('confirmSave').textContent='Сохранить'
  $('source').textContent=new URL(active.url).origin
  $('filename').value='Страница.pdf'
  $('directory').value=''
  await dialog('saveFile','Сохранить страницу в PDF')
})
submit('saveFile',async()=>{
  const file={dir:$('directory').value,name:$('filename').value,unmarked:$('allowUnmarked').checked}
  try{
    if(!asking){
      await page('pdf',{...file,origin:$('source').textContent})
      return dismiss()
    }
    await call('download',asking,{...file,limit:Number($('parallelLimit').value)})
  }catch(e){
    if(String(e).includes('не поддерживает метку')){
      $('zoneWarning').hidden=false
      $('cancelSave').focus()
    }
    throw e
  }
  asking=0
  await transfers()
})
icon($('openDownloads'),'download')
click('openDownloads',transfers)
click('transfers',transfers)
function transfers(){
  $('folderLabel').textContent=folderDefault||'Системная папка загрузок'
  paintJobs()
  return dialog('downloads','Загрузки')
}
setInterval(()=>{
  if(sheet.open&&!$('downloads').hidden){
    for(const el of $('jobs').querySelectorAll('[data-transfer]'))el.textContent=progressLabel(jobs.get(+el.dataset.transfer))
  }
},2000)
async function updateJob(event){
  const job=jobs.get(event.job)||{}
  const now=Date.now()
  if(event.paused!==undefined||event.saving||event.status)job.rate=0
  if(event.bytes!==undefined&&job.bytes!==event.bytes){
    if(job.changed&&now>job.changed&&event.bytes>job.bytes&&!job.paused){
      const rate=(event.bytes-job.bytes)*1000/(now-job.changed)
      job.rate=job.rate?job.rate*.75+rate*.25:rate
    }
    job.changed=now
  }
  if(event.paused===false)job.changed=now
  Object.assign(job,event)
  jobs.set(event.job,job)
  if(event.status&&!privateMode&&!job.recorded&&await call('historyOwner')){
    job.recorded=true
    const history=storedList('jobHistory')
    history.push({name:job.name,bytes:job.bytes,status:job.status,when:Date.now()})
    remember('jobHistory',JSON.stringify(history.slice(-200)))
  }
  $('openDownloads').classList.toggle('downloading',[...jobs.values()].some(j=>!j.status))
  if(sheet.open&&!$('downloads').hidden)paintJobs()
  else if(event.status&&$('notifyDone').checked)say(job.name+' · '+job.status)
}
function fileSize(bytes){
  const unit=Math.min(3,Math.floor(Math.log(Math.max(1,bytes))/Math.log(1024)))
  return (bytes/1024**unit).toLocaleString('ru',{maximumFractionDigits:1})+' '+['Б','КБ','МБ','ГБ'][unit]
}
function progressLabel(job){
  if(job.queued&&!job.status)return 'В очереди'
  const seconds=Math.floor((Date.now()-job.changed)/1000)
  const speed=job.rate>0&&seconds<5&&!job.paused&&!job.saving&&!job.status
    ?' · '+fileSize(job.rate)+'/с'+(job.total>job.bytes?' · осталось ≈ '+Math.ceil((job.total-job.bytes)/job.rate)+' с':''):''
  const status=job.status||(job.paused?(job.interrupted?'Прервано':'На паузе'):job.saving?'Сохранение на диск':
    job.total>0&&job.bytes>=job.total?'Файл получен. Ожидание завершения загрузки':
    seconds>=20?'Нет данных '+seconds+' с. Проверьте сеть или отмените и повторите скачивание':'Загружается')
  return status+' · '+fileSize(job.bytes||0)+(job.total>0&&!job.status?' из '+fileSize(job.total):'')+speed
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
    detail.textContent=progressLabel(job)+(job.when?' · '+new Date(job.when).toLocaleString('ru'):'')
    if(!job.status)detail.dataset.transfer=id
    text.append(detail)
    if(!job.status){
      const progress=document.createElement('progress')
      progress.setAttribute('aria-label',job.name)
      if(job.total>0){progress.max=job.total;progress.value=job.bytes||0}
      text.append(progress)
    }
    row.append(text)
    if(job.status&&job.status!=='Сохранено'&&job.retry){
      row.append(button('Повторить','Заново открыть ссылку в новой вкладке',async()=>{
        await create()
        await navigate(job.retry)
      }))
    }
    if(!job.status&&!job.saving&&!job.queued){
      const label=job.paused?'Продолжить':'Пауза'
      row.append(button(label,label,()=>call(job.paused?'resumeDownload':'pauseDownload',id)))
    }
    if(!job.status&&!job.saving)row.append(button('Отменить','Отменить загрузку',()=>call('cancelDownload',id),'close'))
    if(job.status==='Сохранено'&&!job.when)row.append(button('Папка','Открыть папку',()=>call('folder',id),'folder'))
    box.append(row)
  }
}

