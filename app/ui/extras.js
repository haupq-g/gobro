'use strict'
Object.assign(glyphs,{controlCenter:'pulse',controlView:'pulse',pageKit:'edit',pageKitView:'edit',imageView:'image',importView:'download'})
let frameRate=30,weatherStrength=1,gameNames=[],vertical=false,folderDefault='',lastDraw=0
function remember(key,value){
  if(!privateMode)localStorage.setItem(key,value)
}
function storedList(key){
  try{
    const list=JSON.parse(localStorage.getItem(key))
    return Array.isArray(list)?list:[]
  }catch{return []}
}
function loadExtras(){
  if(!privateMode){
    for(const id of ['brightness','intensity','frameLimit','parallelLimit']){
      $(id).value=localStorage.getItem(id)??(id==='frameLimit'?30:id==='parallelLimit'?0:100)
    }
    $('verticalMode').checked=localStorage.getItem('verticalMode')==='true'
    folderDefault=localStorage.getItem('folderDefault')||''
    $('notifyDone').checked=localStorage.getItem('notifyDone')!=='false'
    $('scratch').value=localStorage.getItem('scratch')||''
    gameNames=storedList('gameNames')
    loadJobHistory()
  }else{
    $('brightness').value=$('intensity').value=100
    $('spacesLink').hidden=true
  }
  $('scratchState').textContent=privateMode?'До закрытия окна':'Сохраняются на этом устройстве'
  vertical=$('verticalMode').checked
  document.body.classList.toggle('vertical',vertical)
  updateEffects()
}
function updateEffects(){
  frameRate=Number($('frameLimit').value)||30
  weatherStrength=Number($('intensity').value)/100
  for(const id of ['brightness','intensity'])$(id+'Out').textContent=$(id).value+'%'
  document.body.style.setProperty('--brightness',$('brightness').value+'%')
}
for(const id of ['brightness','intensity','frameLimit']){
  $(id).oninput=()=>{remember(id,$(id).value);updateEffects();syncPortrait()}
}
function verticalList(){
  const list=$('verticalTabs')
  list.hidden=!vertical||video
  if(list.hidden)return
  list.style.top=document.querySelector('header').offsetHeight+'px'
  const pos=list.scrollTop
  list.replaceChildren()
  for(const t of tabs){
    const row=button(t.title||t.url||'Новая вкладка',t.url,()=>choose(t),t.locked?'padlock':t.pinned?'pin':t.url?'site':'home')
    row.setAttribute('aria-current',String(t===active))
    row.oncontextmenu=e=>{e.preventDefault();run(async()=>{await choose(t);await tabTools(e.clientX)})}
    list.append(row)
  }
  list.append(button('Новая вкладка','Открыть вкладку',()=>create(),'plus'))
  list.scrollTop=pos
}
$('verticalMode').onchange=()=>{
  vertical=$('verticalMode').checked
  document.body.classList.toggle('vertical',vertical)
  remember('verticalMode',vertical)
  verticalList()
}
click('saveWorkspace',async()=>{
  listSets(await call('saveSet',0,{name:$('setName').value,session:currentSession(),single:true}))
  $('setName').value=''
})
click('powerLink',()=>$('powerOptions').click())
click('taskLink',showTasks)
click('spacesLink',()=>$('savedSets').click())
click('saveGames',async()=>{
  const names=[...new Set($('gameList').value.split('\n').map(s=>s.trim().toLowerCase()).filter(Boolean))]
  if(names.length>100||names.some(s=>!/^([^\\/:*?"<>|]{1,250})\.exe$/i.test(s)))throw 'Введите до 100 имён .exe без пути'
  gameNames=names
  remember('gameNames',JSON.stringify(names))
  await updatePower()
  say('Список игр сохранён')
})
let monitor
click('controlCenter',async()=>{
  $('gameList').value=gameNames.join('\n')
  await dialog('controlView','Gobro Control')
  let previous
  const sample=async()=>{
    const now=performance.now(),stats=await call('resources')
    const cpu=previous?Math.max(0,Math.min(100,(stats.ticks-previous.ticks)/(now-previous.now)/100/navigator.hardwareConcurrency)).toFixed(1)+'%':'…'
    previous={now,ticks:stats.ticks}
    $('meters').textContent=fileSize(stats.bytes)+' RAM   ·   '+cpu+' CPU'
    $('controlStats').textContent='Процессов — '+stats.processes+' · вкладок — '+tabs.length+' · спят — '+tabs.filter(t=>t.asleep).length+' · отложено — '+tabs.filter(t=>t.lazy).length
  }
  await sample()
  monitor=setInterval(()=>sample().catch(say),1500)
})
function sitePrefs(t){
  if(!t.url)return {}
  if(privateMode)return t.sitePrefs||{}
  try{return JSON.parse(localStorage.getItem('site:'+new URL(t.url).origin))||{}}catch{return {}}
}
function applySitePrefs(t,reset=false){
  if(!t.url||t.lazy||t.error)return
  const prefs=sitePrefs(t)
  if(reset||prefs.dark||prefs.reader||prefs.size&&prefs.size!==100)
    return call('siteStyle',t.id,{...prefs,origin:new URL(t.url).origin})
}
click('pageKit',async()=>{
  $('siteKit').hidden=!active.url||!!active.error||active.busy
  const prefs=sitePrefs(active)
  $('siteHost').textContent=active.url?new URL(active.url).origin:''
  $('nightMode').checked=!!prefs.dark
  $('readingMode').checked=!!prefs.reader
  $('textScale').value=prefs.size||100
  $('textScaleOut').textContent=$('textScale').value+'%'
  await dialog('pageKitView','Инструменты страницы')
})
for(const id of ['nightMode','readingMode','textScale']){
  $(id).oninput=()=>{
    if(!active.url||$('siteHost').textContent!==new URL(active.url).origin)return
    const prefs={reader:$('readingMode').checked,dark:$('nightMode').checked,size:Number($('textScale').value)}
    $('textScaleOut').textContent=prefs.size+'%'
    if(privateMode)active.sitePrefs=prefs
    else remember('site:'+$('siteHost').textContent,JSON.stringify(prefs))
    applySitePrefs(active,true).catch(say)
  }
}
$('scratch').oninput=()=>remember('scratch',$('scratch').value)
const shot=$('shot')
let cropStart,cropRect
function resetCrop(){
  cropStart=cropRect=null
  $('selectionBox').hidden=true
}
click('resetCrop',resetCrop)
function shotPoint(e){
  const r=shot.getBoundingClientRect()
  return [Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*shot.width),Math.round(Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*shot.height)]
}
shot.onpointerdown=e=>{
  if($('resetCrop').hidden)return
  resetCrop()
  shot.setPointerCapture(e.pointerId)
  cropStart=shotPoint(e)
}
shot.onpointermove=e=>{
  if(!cropStart)return
  const [a,b]=cropStart,[x,y]=shotPoint(e)
  cropRect=[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)]
  const box=$('selectionBox')
  box.hidden=false
  for(const [i,key] of ['left','top','width','height'].entries())box.style[key]=100*cropRect[i]/(i%2?shot.height:shot.width)+'%'
}
shot.onpointerup=shot.onpointercancel=()=>{cropStart=null}
async function picture(mode){
  const tab=active
  resetCrop()
  $('resetCrop').hidden=mode!=='crop'
  if(mode==='qr'){
    if(tab.url.length>2000)throw 'Ссылка слишком длинная для QR-кода'
    const qr=new LocalQR(0,1)
    qr.addData(tab.url)
    qr.make()
    shot.width=shot.height=(qr.moduleCount+8)*6
    const ctx=shot.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,shot.width,shot.height)
    ctx.fillStyle='black'
    qr.modules.forEach((row,y)=>row.forEach((on,x)=>{if(on)ctx.fillRect((x+4)*6,(y+4)*6,6,6)}))
  }else{
    await dismiss()
    const png=await call('capturePage',tab.id,mode==='full')
    if(!png)throw 'Не удалось получить снимок'
    const img=new Image()
    img.src='data:image/png;base64,'+png
    await img.decode()
    if(img.width*img.height>64000000||img.height>32767)throw 'Слишком большая страница. Выберите область.'
    shot.width=img.width;shot.height=img.height
    shot.getContext('2d').drawImage(img,0,0)
  }
  $('imageHint').textContent=mode==='qr'?tab.url:mode==='crop'?'Выделите прямоугольник мышью.':shot.width+' × '+shot.height+' пикселей'
  await dialog('imageView',mode==='qr'?'QR-код':'Снимок страницы')
}
click('makeQr',()=>picture('qr'))
click('cropShot',()=>picture('crop'))
click('fullShot',()=>picture('full'))
click('saveShot',async()=>{
  let source=shot
  if(!$('resetCrop').hidden){
    if(!cropRect||!cropRect[2]||!cropRect[3])throw 'Сначала выделите область'
    source=document.createElement('canvas')
    source.width=cropRect[2];source.height=cropRect[3]
    source.getContext('2d').drawImage(shot,...cropRect,0,0,source.width,source.height)
  }
  const dir=await call('browse')
  if(!dir)return
  const name=await call('savePicture',0,{dir,data:source.toDataURL().split(',')[1]})
  await dismiss()
  say('Сохранено — '+name)
})
function loadJobHistory(){
  storedList('jobHistory').forEach((job,i)=>jobs.set(-i-1,job))
}
click('defaultFolder',async()=>{
  const dir=await call('browse')
  if(dir){folderDefault=dir;remember('folderDefault',dir);$('folderLabel').textContent=dir}
})
click('resetFolder',()=>{
  folderDefault=''
  remember('folderDefault','')
  $('folderLabel').textContent='Системная папка загрузок'
})
$('parallelLimit').onchange=()=>remember('parallelLimit',$('parallelLimit').value)
$('notifyDone').onchange=()=>remember('notifyDone',$('notifyDone').checked)
click('forgetJobs',()=>{
  for(const [id,job] of jobs)if(job.status)jobs.delete(id)
  remember('jobHistory','[]')
  paintJobs()
})
function importRows(raw){
  if(raw.trimStart().startsWith('<')){
    const template=document.createElement('template')
    template.innerHTML=raw
    return {history:false,rows:Array.from(template.content.querySelectorAll('a[href]'),a=>({url:a.getAttribute('href'),title:a.textContent}))}
  }
  const data=JSON.parse(raw)
  if(Array.isArray(data['Browser History']))return {history:true,rows:data['Browser History'].map(e=>({url:e.url,title:e.title,stamp:Math.floor(e.time_usec/1000000)})).reverse()}
  if(!data.roots)throw 'Неизвестный формат экспорта'
  const rows=[]
  function collect(node){
    if(node.type==='url')rows.push({url:node.url,title:node.name})
    else node.children?.forEach(collect)
  }
  Object.values(data.roots).forEach(collect)
  return {history:false,rows}
}
let importBatch
click('importPages',()=>{
  $('importSource').value=''
  $('applyImport').disabled=true
  $('importCount').textContent=''
  return dialog('importView','Импорт из браузера')
})
$('importSource').onchange=()=>run(async()=>{
  $('applyImport').disabled=true
  const file=$('importSource').files[0]
  if(!file||file.size>32000000)throw 'Выберите файл до 32 МБ'
  importBatch=importRows(await file.text())
  $('importCount').textContent=(importBatch.history?'Посещений':'Закладок')+' — '+importBatch.rows.length+'. Повторяющиеся адреса будут пропущены.'
  $('applyImport').disabled=!importBatch.rows.length
})
click('applyImport',async()=>{
  const count=await call('importPages',0,importBatch)
  $('importCount').textContent='Добавлено записей — '+count
  $('applyImport').disabled=true
  importBatch=null
})
