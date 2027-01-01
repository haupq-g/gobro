'use strict'
let vaultTimer, vaultItems=[], addonPreview, saveSite='', loginScope='',loginOrigins=new Set()
const paneButtons=$('tools').querySelectorAll('[data-pane]')

function clearVault(){
  $('clearPasswords').close()
  $('deleteAllLogins').disabled=true
  saveSite=''
  loginScope=''
  $('loginCount').textContent=''
  clearTimeout(vaultTimer)
  vaultItems=[]
  $('logins').replaceChildren()
  $('findLogin').value=$('importResult').textContent=''
  for(const form of $('passwords').querySelectorAll('form')){
    form.reset()
    form.hidden=true
  }
  $('unlocked').hidden=true
}
const addonSurface=$('addonSurface')
function fitAddon(){
  if(addonSurface.hidden||!sheet.open)return
  const {x,y,width,height}=addonSurface.getBoundingClientRect()
  return call('addonBounds',0,[x,y,width,height])
}
window.addEventListener('resize',fitAddon)
click('addonBack',()=>selectPane('addons'))
async function showAddon(entry,page){
  $('addons').hidden=true
  $('tools').dataset.mode='extension'
  $('heading').textContent=page==='options'?'Настройки · '+entry.name:entry.name
  $('addonBack').hidden=addonSurface.hidden=false
  $('addonBack').focus()
  sheet.scrollTop=0
  try{
    await call('addonOpen',0,{id:entry.id,page})
    if(addonSurface.hidden)return call('addonClose')
    await fitAddon()
  }catch(error){
    if(!addonSurface.hidden)await selectPane('addons')
    throw error
  }
}
function closeTools(){
  if(!addonSurface.hidden){
    $('addonBack').hidden=addonSurface.hidden=true
    call('addonClose')
  }
  if(!$('passwords').hidden)call('vaultLock').catch(()=>{})
  clearVault()
  $('tools').removeAttribute('data-mode')
  $('transferGuide').hidden=true
  $('openAddons').setAttribute('aria-expanded','false')
  addonPreview=null
  $('addonEditor').hidden=true
  $('newAddon').setAttribute('aria-expanded','false')
  $('inspectAddon').hidden=true
  $('addonList').replaceChildren()
  for(const tab of paneButtons)$(tab.dataset.pane).hidden=true
}
async function selectPane(name,transfer=false){
  closeTools()
  $('problem').textContent=''
  for(const tab of paneButtons)tab.setAttribute('aria-pressed',String(tab.dataset.pane===name))
  const addons=name==='addons'
  if(addons)positionPopup('openAddons')
  $('tools').dataset.mode=addons?'addons':transfer?'transfer':'passwords'
  $('transferGuide').hidden=!transfer
  $('heading').textContent=addons?'Расширения':transfer?'Перенос паролей':'Менеджер паролей'
  icon($('heading'),addons?'puzzle':transfer?'download':'shield',true)
  $(name).hidden=false
  sheet.scrollTop=0
  if(name==='passwords')return showUnlock()
  if(addons){
    $('openAddons').setAttribute('aria-expanded','true')
    $('addonList').textContent='Загрузка…'
    $('storeUrl').value=storeId(active.url)?active.url:''
    $('addonStore').focus({preventScroll:true})
    await call('extensionProfile')
    return loadAddons()
  }
}
async function openPane(name,transfer=false){
  await dialog('tools','Инструменты')
  await selectPane(name,transfer)
}
click('openTransfer',()=>openPane('passwords',true))
click('openTools',()=>openPane('passwords'))
icons.key='M15 4a5 5 0 1 1-3.5 8.5L4 20H2v-4l8-8A5 5 0 0 1 15 4ZM16 8h1'
icon($('saveSiteLogin'),'key')
let loginPage='',loginStage=0,loginField='',probeTimer,loginRevision=0
let pendingLogin=new WeakMap(),loginItems=[],pickerRect='',pickerToken=0,pickerFocus=null,chosenLogin
function hideLogins(){
  if(!pickerRect)return
  pickerRect=''
  pickerToken++
  call('hideLogins').catch(()=>{})
}
function resetLoginOffer(){
  clearInterval(probeTimer)
  loginRevision++
  loginPage=''
  loginField=''
  loginStage=0
  loginItems=[]
  chosenLogin=null
  pickerFocus=null
  hideLogins()
}
function probeForm(){
  if(!active||active.busy||sheet.open||document.hidden||!loginPage)return
  const origin=new URL(active.url).origin
  call('probeLogin',active.id,{origin,readyOnly:!loginOrigins.has(origin),probe:true,revision:loginRevision}).catch(hideLogins)
}
async function useLogin(item,automatic=false){
  const revision=loginRevision,tab=active,stage=loginStage
  if(!loginPage||!stage||!item||sheet.open)return
  if(!automatic)hideLogins()
  const origin=new URL(tab.url).origin
  const password=stage&2?await call('vaultFill',0,{origin,...item}):null
  if(revision!==loginRevision||tab!==active||stage!==loginStage||sheet.open)return
  await call('fillLogin',tab.id,{origin,username:item.username,password,automatic,field:loginField})
  chosenLogin=item
  if(!automatic&&stage===1)pendingLogin.set(tab,{origin,item,until:Date.now()+120000})
  if(stage&2)pendingLogin.delete(tab)
}
function pickLogin(id,{loginPick,token}){
  if(id!==active?.id||!pickerRect||token!==pickerToken)return
  hideLogins()
  if(loginPick>=0)return useLogin(loginItems[loginPick])
}
async function offerLogin(id,{loginForm:form,origin,revision}){
  if(!loginPage||revision!==loginRevision||active?.id!==id||sheet.open||new URL(active.url).origin!==origin)return
  if(!loginOrigins.has(origin)){
    $('saveSiteLogin').hidden=!form?.ready
    return
  }
  const stage=form?.stage||0
  if(form?.typingUser)pendingLogin.delete(active)
  if(stage!==loginStage||loginField!==(form?.field||'')){
    hideLogins()
    pickerFocus=null
    chosenLogin=null
    loginStage=stage
    loginField=form?.field||''
    if(!stage)return
    if(!loginItems.length)loginItems=await call('vaultMatches',0,{origin})
    if(revision!==loginRevision||!loginItems.length||sheet.open)return
    const pending=pendingLogin.get(active)
    const saved=stage&2&&pending?.origin===origin&&pending.until>Date.now()&&loginItems.find(i=>i.url===pending.item.url&&i.username===pending.item.username)
    if(!form.registration&&(loginItems.length===1||saved))await useLogin(saved||loginItems[0],true)
  }
  if(!form?.rect||!loginItems.length){
    pickerFocus=null
    return hideLogins()
  }
  const rect=form.rect.join(',')
  if(pickerFocus===form.focus&&(!pickerRect||pickerRect===rect))return
  pickerFocus=form.focus
  pickerRect=rect
  const rows=loginItems.map(i=>i.username||'Без логина')
  await call('showLogins',id,{origin,rect:form.rect,rows,selected:loginItems.indexOf(chosenLogin),token:++pickerToken})
}
function loginHint(){
  if(active&&pendingLogin.has(active)&&(!active.url||pendingLogin.get(active).origin!==new URL(active.url).origin))pendingLogin.delete(active)
  const key=$('saveSiteLogin')
  const eligible=!privateMode&&active?.url&&!active.busy&&!active.error
  const match=!!eligible&&loginOrigins.has(new URL(active.url).origin)
  const page=eligible&&active.url.startsWith('https://')?active.id+' '+active.url:''
  if(!page||page!==loginPage||match)key.hidden=!match
  key.classList.toggle('hasLogins',!!match)
  key.classList.toggle('canSave',!match&&/^https?:\/\//i.test(active?.url))
  key.title=match?'Показать сохранённые логины этого сайта':'Сохранить логин и пароль для сайта'
  key.setAttribute('aria-label',key.title)
  if(page!==loginPage){
    resetLoginOffer()
    if(page){
      loginPage=page
      probeForm()
      probeTimer=setInterval(probeForm,match?80:300)
    }
  }
}
async function loadLoginHints(){
  if(privateMode)return
  const origins=await call('vaultOrigins').catch(()=>null)
  if(origins&&!vaultItems.length){loginOrigins=new Set(origins);loginHint()}
}
function siteLogins(site){
  if(!loginOrigins.has(site))return showSaveForm(site)
  loginScope=site
  $('heading').textContent='Пароли · '+site
  renderLogins()
}
click('saveSiteLogin',async()=>{
  if(privateMode||!/^https?:\/\//i.test(active.url))return
  const site=new URL(active.url).origin
  await openPane('passwords')
  if($('unlock').hidden)siteLogins(site)
  else saveSite=site
})
click('openAddons',()=>openPane('addons'))
function storeId(url){
  return url.match(/^https:\/\/chromewebstore\.google\.com\/detail\/(?:[^/?#]+\/)?([a-p]{32})(?:[/?#]|$)/)?.[1]
}
async function openService(url){
  if(sheet.open)await dismiss(false)
  const existing=tabs.find(t=>t.url===url||t.url.startsWith(url+'/')||t.url.startsWith(url+'?'))
  if(existing)return choose(existing)
  if(active.url||active.draft||$('query').value)await create()
  await navigate(url)
}
click('openChat',()=>openService('https://search.brave.com/ask'))
click('addonStore',()=>openService('https://chromewebstore.google.com/category/extensions'))
for(const tab of paneButtons)tab.onclick=()=>run(()=>selectPane(tab.dataset.pane))

let loginRequest=0
function applyLoginDraft(id,{loginDraft,origin,request}){
  if(request!==loginRequest||id!==active?.id||!sheet.open||$('newLogin').hidden||
     $('loginSite').value!==origin||$('loginUser').value||$('loginPass').value)return
  if(vaultItems.some(i=>new URL(i.url).origin===origin&&i.username===loginDraft.username))return
  $('loginUser').value=loginDraft.username
  $('loginPass').value=loginDraft.password
}
function showSaveForm(site){
  $('newLogin').hidden=false
  $('loginSite').value=site
  $('loginUser').focus()
  const request=++loginRequest
  if(site.startsWith('https://')&&new URL(active.url).origin===site)
    call('readLogin',active.id,{origin:site,readLogin:true,request}).catch(say)
}
async function showUnlock(){
  clearVault()
  const result=await call('vaultOpen')
  if(!result.legacy)return showPasswords(result)
  $('transferStep').textContent='Подключите прежнее хранилище Gobro.'
  $('unlock').hidden=false
  $('master').focus()
}
submit('unlock',async()=>{
  const master=$('master').value
  $('unlock').reset()
  const result=await call('vaultOpen',0,{master})
  if(!result.legacy)showPasswords(result)
})
function showPasswords(result){
  $('unlock').hidden=true
  $('unlocked').hidden=false
  updateLogins(result)
  if(!$('transferGuide').hidden){
    $('transferStep').textContent='Хранилище Gobro открыто.'
    $('importCsv').focus()
  }else if(saveSite){
    siteLogins(saveSite)
    saveSite=''
  }else $('findLogin').focus()
  vaultTimer=setTimeout(()=>run(()=>dismiss()),120000)
}
click('lockVault',()=>dismiss())
const vaultChanges=new BroadcastChannel('gobro-vault')
vaultChanges.onmessage=()=>run(()=>updateLogins({items:[]}))
click('deleteAllLogins',()=>{
  if(!vaultItems.length)return
  $('clearCount').textContent=vaultItems.length
  $('clearPasswords').showModal()
  $('cancelClear').focus()
})
$('clearPasswords').oncancel=e=>e.preventDefault()
click('cancelClear',()=>$('clearPasswords').close())
click('confirmClear',async()=>{
  if(!$('clearPasswords').open)return
  $('clearPasswords').close()
  const result=await call('vaultDeleteAll',0,{confirmed:true,count:Number($('clearCount').textContent)})
  vaultChanges.postMessage('cleared')
  updateLogins(result)
  $('findLogin').focus()
})
function updateLogins({items,report}){
  $('problem').textContent=$('findLogin').value=''
  const lines=[]
  if(report){
    lines.push('Добавлено записей: '+report.added+'.')
    if(report.duplicate)lines.push('Уже есть такой сайт и логин: '+report.duplicate+'. Старые пароли сохранены.')
    if(report.empty)lines.push('Пустой пароль: '+report.empty+'.')
    if(report.badUrl)lines.push('Нет допустимого адреса HTTP или HTTPS: '+report.badUrl+'.')
    if(report.long)lines.push('Слишком длинные поля: '+report.long+'.')
    if(!report.added&&!report.duplicate&&!report.invalid)lines.push('В файле есть только заголовки.')
  }
  $('importResult').textContent=lines.join('\n')
  vaultItems=items
  if(!items.length){
    $('clearPasswords').close()
    pendingLogin=new WeakMap()
  }
  resetLoginOffer()
  loginOrigins=new Set(items.map(item=>new URL(item.url).origin))
  loginHint()
  renderLogins()
}
function toolButton(title,fn){
  const button=document.createElement('button')
  button.textContent=title
  button.onclick=()=>run(fn)
  return button
}
function toolRow(title,detail){
  const row=document.createElement('div'), label=document.createElement('div'), small=document.createElement('small')
  row.className='toolRow'
  small.textContent=detail
  label.append(title,small)
  row.append(label)
  return row
}
function removeButton(fn){
  const button=toolButton('Удалить',()=>{
    if(button.textContent==='Подтвердить')return fn()
    button.textContent='Подтвердить'
    setTimeout(()=>button.textContent='Удалить',4000)
  })
  return button
}
function renderLogins(){
  $('deleteAllLogins').disabled=!vaultItems.length
  const q=$('findLogin').value.toLowerCase(), list=$('logins')
  list.replaceChildren()
  const matches=vaultItems.filter(e=>(!loginScope||new URL(e.url).origin===loginScope)&&(e.url+' '+e.username).toLowerCase().includes(q))
  $('loginCount').textContent=q?'Найдено: '+matches.length:'Сохранённые пароли · '+matches.length
  for(const item of matches.slice(0,100)){
    const row=toolRow(item.url,(item.username||'Без логина')+(item.reused?' · Пароль повторяется':''))
    const reveal=toolButton('Показать',async()=>{
      if(row.querySelector('output'))return hide()
      const password=document.createElement('output')
      password.textContent=await call('vaultShow',0,item)
      row.append(password)
      window.addEventListener('blur',hide,{once:true})
      reveal.textContent='Скрыть'
      setTimeout(()=>{if(password.isConnected)hide()},15000)
    })
    function hide(){window.removeEventListener('blur',hide);row.querySelector('output')?.remove();reveal.textContent='Показать'}
    const origin=new URL(item.url).origin
    if(origin.startsWith('https://')&&active.url&&new URL(active.url).origin===origin){
      const fill=toolButton('Заполнить',async()=>{
        const tab=active
        if(tab.busy||tab.error||new URL(tab.url).origin!==origin)throw 'Сайт изменился. Откройте пароли заново.'
        const password=await call('vaultShow',0,item)
        await call('fillLogin',tab.id,{origin,username:item.username,password})
        await dismiss()
      })
      fill.className='primary'
      row.append(fill)
    }
    row.append(reveal,removeButton(async()=>updateLogins(await call('vaultDelete',0,item))))
    list.append(row)
  }
  if(!list.childElementCount)list.textContent=q?'Совпадений нет':'Нет паролей. Добавьте запись или выберите CSV из другого браузера.'
  else if(matches.length>100)list.append('Показаны первые 100 записей. Уточните поиск.')
}
$('findLogin').oninput=renderLogins
click('generatePass',()=>{
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  const bytes=crypto.getRandomValues(new Uint8Array(24))
  $('loginPass').value=Array.from(bytes,n=>alphabet[n&63]).join('')
  $('loginPass').focus()
  $('loginPass').select()
})
for(const [id,form] of [['addLogin','newLogin'],['exportCsv','exportForm']]){
  click(id,()=>{
    const open=$(form).hidden
    for(const f of [$('newLogin'),$('exportForm')]){f.reset();f.hidden=true}
    if(open){
      $(form).hidden=false
      if(form==='newLogin'&&/^https?:\/\//i.test(active.url))return showSaveForm(new URL(active.url).origin)
      $(form).querySelector('input').focus()
    }
  })
}
click('cancelLogin',()=>{$('newLogin').reset();$('newLogin').hidden=true;$('addLogin').focus()})
submit('newLogin',async()=>{
  const site=$('loginSite').value.trim()
  const entry={url:site.includes('://')?site:'https://'+site,username:$('loginUser').value,password:$('loginPass').value}
  updateLogins(await call('vaultAdd',0,entry))
  $('newLogin').reset()
  $('newLogin').hidden=true
  $('importResult').textContent='Логин и пароль сохранены'
  $('logins').scrollTop=$('logins').scrollHeight
})
click('importCsv',async()=>{
  const path=await call('pickCsv')
  if(!path)return
  $('importResult').textContent=''
  const result=await call('vaultImport',0,path)
  loginScope=''
  $('tools').dataset.mode='passwords'
  $('transferGuide').hidden=true
  $('heading').textContent='Менеджер паролей'
  updateLogins(result)
})
submit('exportForm',async()=>{
  $('exportForm').reset()
  const folder=await call('browse')
  if(!folder)return
  await call('vaultExport',0,{folder})
  $('exportForm').hidden=true
  $('problem').textContent=''
  $('importResult').textContent='Файл gobro-passwords.csv сохранён. Удалите его после переноса.'
})

async function loadAddons(){
  const entries=await call('addonList'), list=$('addonList')
  $('problem').textContent=''
  list.replaceChildren()
  for(const entry of entries){
    const row=toolRow(entry.name,[entry.version,entry.enabled?'Включено':'Выключено'].filter(Boolean).join(' · '))
    row.append(toolButton('Доступ',()=>{
      const rights=[entry.access,entry.matches].flat(3).filter(Boolean)
      $('problem').textContent=(entry.compatible?'Проверка прав пройдена. ':'Совместимость не подтверждена. ')+([...new Set(rights)].join(', ')||'Разрешения не указаны')
    }))
    if(entry.version)row.append(toolButton('Обновление в магазине',async()=>{
      const preview=await call('addonStore',0,entry.id)
      const parts=v=>v.split('.').map(Number)
      const old=parts(entry.version),next=parts(preview.manifest.version)
      const diff=[0,1,2,3].map(i=>(next[i]||0)-(old[i]||0)).find(n=>n)
      if(!(diff>0))return say('Новых версий нет')
      previewAddon(preview)
    }))
    row.title=entry.id
    const change=async action=>{await call(action,0,entry.id);await loadAddons()}
    for(const [page,label] of [['popup','Открыть'],['options','Настройки']]){
      if(!entry[page])continue
      const button=toolButton(label,()=>showAddon(entry,page))
      button.disabled=!entry.enabled
      row.append(button)
    }
    row.append(toolButton(entry.enabled?'Отключить':'Включить',()=>change(entry.enabled?'addonDisable':'addonEnable')),
      removeButton(()=>change('addonRemove')))
    list.append(row)
  }
  if(!entries.length)list.textContent='Расширений пока нет. Выберите первое в магазине или создайте своё.'
}
click('refreshAddons',loadAddons)
click('newAddon',()=>{
  const form=$('addonEditor')
  form.hidden=!form.hidden
  $('newAddon').setAttribute('aria-expanded',String(!form.hidden))
  if(form.hidden)return
  $('inspectAddon').hidden=true
  if(!$('extSite').value&&/^https?:/.test(active.url))$('extSite').value=new URL(active.url).origin
  $('extName').focus()
})
submit('addonEditor',async()=>{
  const js=$('extJs').value,css=$('extCss').value
  if(!js.trim()&&!css.trim())throw 'Добавьте CSS или JavaScript'
  const folder=await call('browse')
  if(folder)previewAddon(await call('addonCreate',0,{folder,name:$('extName').value,site:$('extSite').value,css,js}))
})
submit('storeForm',async()=>{
  const id=storeId($('storeUrl').value.trim())
  if(!id)throw 'Вставьте ссылку на страницу расширения в Chrome Web Store'
  $('problem').textContent=''
  $('inspectAddon').hidden=true
  $('storeInstall').disabled=true
  $('storeInstall').textContent='Загрузка и проверка подписи…'
  try{
    previewAddon(await call('addonStore',0,id))
  }finally{
    $('storeInstall').disabled=false
    $('storeInstall').textContent='Проверить'
  }
})
click('pickAddon',async()=>{
  $('inspectAddon').hidden=true
  const folder=await call('browse')
  if(!folder)return
  const manifest=await call('addonInspect',0,{folder})
  previewAddon({folder,manifest})
})
function previewAddon(preview){
  addonPreview=preview
  $('addonEditor').hidden=true
  $('newAddon').setAttribute('aria-expanded','false')
  $('problem').textContent=''
  const m=preview.manifest
  $('addonName').textContent=m.name+' · '+m.version
  const access=[m.permissions,m.host_permissions,m.optional_permissions,m.optional_host_permissions,
    ...(m.content_scripts||[]).map(s=>s.matches)].flat().filter(Boolean)
  const source=preview.store?'Chrome Web Store · подпись проверена\n'+preview.store:preview.folder
  $('addonAccess').textContent=source+'\nЗапрошенные права и сайты\n'+([...new Set(access)].join(', ')||'Не указаны')+'\nУстанавливайте только доверенные расширения.'
  $('inspectAddon').hidden=false
  $('inspectAddon').scrollIntoView({block:'nearest'})
}
click('cancelAddon',()=>{$('inspectAddon').hidden=true;addonPreview=null})
click('installAddon',async()=>{
  await call('addonInstall',0,addonPreview)
  $('inspectAddon').hidden=true
  addonPreview=null
  await loadAddons()
})

