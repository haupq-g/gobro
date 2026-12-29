'use strict'
let selectedBackground
function backgroundStore(action,data){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('gobro-backgrounds',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('files',{keyPath:'id'})
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction('files',action.startsWith('get')?'readonly':'readwrite')
      const store=tx.objectStore('files')
      const request=action==='getAll'?store.getAll():store[action](data)
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
      db.close()
    }
  })
}
function releaseBackground({media}){
  if(media.tagName==='VIDEO')media.pause()
  URL.revokeObjectURL(media.src)
  media.removeAttribute('src')
  if(media.tagName==='VIDEO')media.load()
}
async function decodeBackground(record){
  if(!record?.blob?.size)throw 'Файл пуст или локальная копия недоступна.'
  const media=document.createElement(record.video?'video':'img')
  if(record.video)media.muted=media.loop=media.playsInline=true
  let timer
  try{
    await new Promise((resolve,reject)=>{
      media[record.video?'onloadeddata':'onload']=resolve
      media.onerror=()=>reject('Файл повреждён или формат не поддерживается. Попробуйте JPEG, PNG, WebP, MP4 или WebM.')
      timer=setTimeout(()=>reject('Не удалось прочитать файл за 20 секунд.'),20000)
      media.src=URL.createObjectURL(record.blob)
    })
    const width=media.videoWidth||media.naturalWidth,height=media.videoHeight||media.naturalHeight
    if(!width||!height)throw 'В файле нет изображения или видеодорожки.'
    const crop=JSON.parse(localStorage.getItem(record.id)||'[100,50,50]')
    return {media,width,height,crop}
  }catch(e){
    releaseBackground({media})
    throw e
  }finally{
    clearTimeout(timer)
    media.onerror=media.onload=media.onloadeddata=null
  }
}
function drawPersonal(){
  const {media,width,height,crop}=personal
  if(media.tagName==='VIDEO'&&media.readyState<2)return
  if(!shadow)return
  const w=shade.width,h=shade.height+strip.height
  const scale=Math.max(w/width,h/height)*crop[0]/100
  const x=(w-width*scale)*crop[1]/100,y=(h-height*scale)*crop[2]/100
  for(const ctx of [pixels,tint]){
    ctx.fillStyle=portraitTone
    ctx.fillRect(0,0,w,h)
    ctx.drawImage(media,x,y-(ctx===pixels?strip.height:0),width*scale,height*scale)
  }
  drawShade()
  drawMosaic()
}
const cropInputs=[$('cropScale'),$('cropX'),$('cropY')]
function syncCrop(){
  $('cropControls').hidden=!personal
  if(personal)cropInputs.forEach((input,i)=>input.value=personal.crop[i])
}
for(const input of cropInputs)input.oninput=()=>{
  if(!personal)return
  personal.crop=cropInputs.map(el=>el.valueAsNumber)
  localStorage.setItem(currentHero,JSON.stringify(personal.crop))
  drawPortrait()
}
async function useBackground(record,prepared){
  if(!prepared&&currentHero===record.id)return
  const ready=prepared||await decodeBackground(record)
  localStorage.setItem('portrait',record.id)
  await loadPortrait(ready)
  markSelection()
  syncCrop()
}
async function showMyBackgrounds(){
  stopGallery()
  for(const id of ['showHeroes','showScenes','showMine'])$(id).setAttribute('aria-pressed',String(id==='showMine'))
  $('heroSearch').hidden=true
  $('importBackground').hidden=false
  $('problem').textContent=''
  gallery.replaceChildren()
  syncCrop()
  const records=await backgroundStore('getAll')
  if($('importBackground').hidden||!sheet.open)return
  if(!records.length){
    const empty=document.createElement('p')
    empty.textContent='Фото и видео хранятся только в этом профиле Gobro.'
    gallery.append(empty)
  }
  for(const {id,name,thumb,video} of records){
    const box=document.createElement('div'),tile=document.createElement('button'),img=new Image(),label=document.createElement('span')
    box.className='backgroundTile'
    tile.type='button'
    tile.dataset.id=id
    tile.title=name
    img.src=thumb
    img.alt=''
    label.textContent=(video?'Видео · ':'')+name
    tile.append(img,label)
    tile.onclick=()=>run(async()=>{
      $('problem').textContent=''
      await useBackground(await backgroundStore('get',id))
    })
    const more=document.createElement('button')
    more.type='button'
    more.className='more'
    more.textContent='⋯'
    more.title='Действия: '+name
    more.setAttribute('aria-label',more.title)
    more.setAttribute('popovertarget','backgroundActions')
    more.onclick=()=>{
      selectedBackground=id
      const r=more.getBoundingClientRect()
      $('backgroundActions').style.left=Math.max(4,r.right-160)+'px'
      $('backgroundActions').style.top=Math.max(4,Math.min(innerHeight-52,r.bottom+4))+'px'
    }
    box.append(tile,more)
    gallery.append(box)
  }
  markSelection()
  gallery.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
}
click('showMine',showMyBackgrounds)
async function addBackground(file,video){
  $('problem').textContent=''
  if(!file.size)throw 'Файл пуст. Выберите другой файл.'
  if(!file.type.startsWith(video?'video/':'image/')||file.type==='image/svg+xml')throw 'Тип файла не соответствует выбранной категории.'
  let blob
  try{
    // Copy bytes so the local gallery survives moving or deleting the original.
    blob=await new Response(file.stream(),{headers:{'Content-Type':file.type}}).blob()
  }catch{throw 'Не удалось прочитать файл. Проверьте доступ к нему.'}
  const record={id:'local-'+crypto.randomUUID(),video,blob,name:file.name}
  const ready=await decodeBackground(record)
  try{
    const thumb=document.createElement('canvas')
    thumb.width=240
    thumb.height=192
    const scale=Math.max(thumb.width/ready.width,thumb.height/ready.height)
    const w=ready.width*scale,h=ready.height*scale
    thumb.getContext('2d').drawImage(ready.media,(240-w)/2,(192-h)/2,w,h)
    record.thumb=thumb.toDataURL('image/webp',.8)
    await backgroundStore('put',record)
  }catch(e){
    releaseBackground(ready)
    throw e.name==='QuotaExceededError'?'Недостаточно места для фона.':'Не удалось сохранить локальную копию фона.'
  }
  await useBackground(record,ready)
  await showMyBackgrounds()
}
for(const [buttonId,inputId] of [['addPhoto','photoFile'],['addVideo','videoFile']]){
  const input=$(inputId)
  $(buttonId).onclick=()=>input.click()
  input.onchange=()=>{
    const file=input.files[0]
    input.value=''
    if(file)run(()=>addBackground(file,inputId==='videoFile'))
  }
}
async function removeMyBackground(id){
  if(!id?.startsWith('local-'))return
  await backgroundStore('delete',id)
  localStorage.removeItem(id)
  if(chosenHero()===id){
    localStorage.setItem('portrait','@dawn')
    await loadPortrait()
  }
  await showMyBackgrounds()
  gallery.querySelector('button')?.focus()
}
click('deleteBackground',async()=>{
  $('backgroundActions').hidePopover()
  await removeMyBackground(selectedBackground)
})
click('removeBackground',()=>personal&&removeMyBackground(currentHero))
window.addEventListener('storage',e=>{
  if(e.key==='portrait'&&!privateMode)run(async()=>{
    await loadPortrait()
    if(sheet.open&&!$('appearance').hidden)updateHero()
  })
  if(e.key===currentHero&&personal&&e.newValue){
    personal.crop=JSON.parse(e.newValue)
    drawPortrait()
  }
})
