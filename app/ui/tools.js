'use strict'
let vaultTimer, vaultItems=[], addonPreview
const paneButtons=$('tools').querySelectorAll('[data-pane]')

function clearVault(){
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
function closeTools(){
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
function positionAddons(){
  const anchor=$('openAddons').getBoundingClientRect()
  sheet.style.setProperty('--addons-top',Math.round(anchor.bottom+6)+'px')
  sheet.style.setProperty('--addons-right',Math.max(10,Math.min(innerWidth-418,innerWidth-anchor.right))+'px')
}
window.addEventListener('resize',()=>{
  if($('tools').dataset.mode==='addons')positionAddons()
})
async function selectPane(name,transfer=false){
  closeTools()
  $('problem').textContent=''
  for(const tab of paneButtons)tab.setAttribute('aria-pressed',String(tab.dataset.pane===name))
  const addons=name==='addons'
  if(addons)positionAddons()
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

async function showUnlock(){
  clearVault()
  const exists=await call('vaultStatus')
  $('transferStep').textContent=exists?'Введите мастер-пароль Gobro.':'Придумайте мастер-пароль Gobro и повторите его. Он защитит перенесённые пароли.'
  $('vaultTitle').textContent=exists?'Открыть хранилище':'Создать хранилище паролей'
  $('repeatLabel').hidden=exists
  $('repeatMaster').required=!exists
  $('master').placeholder=exists?'':'Не менее 12 символов'
  $('master').minLength=exists?1:12
  $('unlockButton').textContent=exists?'Открыть':'Создать хранилище'
  $('unlock').hidden=false
  $('master').focus()
}
submit('unlock',async()=>{
  const master=$('master').value, exists=$('repeatLabel').hidden
  if(!exists&&master!==$('repeatMaster').value)throw 'Пароли не совпадают'
  $('unlock').reset()
  const result=await call(exists?'vaultOpen':'vaultCreate',0,{master})
  $('unlock').hidden=true
  $('unlocked').hidden=false
  updateLogins(result)
  if(!$('transferGuide').hidden){
    $('transferStep').textContent='Хранилище Gobro открыто.'
    $('importCsv').focus()
  }else $('findLogin').focus()
  vaultTimer=setTimeout(()=>{
    clearVault()
    run(showUnlock)
  },120000)
})
click('lockVault',async()=>{clearVault();await call('vaultLock');await showUnlock()})
function updateLogins({items,report}){
  $('problem').textContent=$('findLogin').value=''
  $('importResult').textContent=report?'Добавлено '+report.added+' · Дубликатов '+report.duplicate+' · Некорректных '+report.invalid:''
  vaultItems=items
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
  const q=$('findLogin').value.toLowerCase(), list=$('logins')
  list.replaceChildren()
  for(const item of vaultItems.filter(e=>(e.url+' '+e.username).toLowerCase().includes(q)).slice(0,100)){
    const row=toolRow(item.url,item.username||'Без логина')
    const reveal=toolButton('Показать',async()=>{
      if(row.querySelector('output'))return hide()
      const password=document.createElement('output')
      password.textContent=await call('vaultShow',0,item)
      row.append(password)
      reveal.textContent='Скрыть'
      setTimeout(()=>{if(password.isConnected)hide()},15000)
    })
    function hide(){row.querySelector('output')?.remove();reveal.textContent='Показать'}
    row.append(reveal,removeButton(async()=>updateLogins(await call('vaultDelete',0,item))))
    list.append(row)
  }
  if(!list.childElementCount)list.textContent=q?'Совпадений нет':'Нет паролей. Добавьте запись или выберите CSV из другого браузера.'
  else if(list.childElementCount===100)list.append('Показаны первые 100 записей. Уточните поиск.')
}
$('findLogin').oninput=renderLogins
for(const [id,form] of [['addLogin','newLogin'],['exportCsv','exportForm']]){
  click(id,()=>{
    const open=$(form).hidden
    for(const f of [$('newLogin'),$('exportForm')]){f.reset();f.hidden=true}
    if(open){$(form).hidden=false;$(form).querySelector('input').focus()}
  })
}
submit('newLogin',async()=>{
  const entry={url:$('loginSite').value,username:$('loginUser').value,password:$('loginPass').value}
  updateLogins(await call('vaultAdd',0,entry))
  $('newLogin').reset()
  $('newLogin').hidden=true
})
click('importCsv',async()=>{
  const path=await call('pickCsv')
  if(path)updateLogins(await call('vaultImport',0,path))
})
submit('exportForm',async()=>{
  const master=$('exportMaster').value
  $('exportForm').reset()
  const folder=await call('browse')
  if(!folder)return
  await call('vaultExport',0,{master,folder})
  $('exportForm').hidden=true
  $('problem').textContent=''
  $('importResult').textContent='Файл gobro-passwords.csv сохранён. Удалите его после переноса.'
})

async function loadAddons(){
  const entries=await call('addonList'), list=$('addonList')
  $('problem').textContent=''
  list.replaceChildren()
  for(const entry of entries){
    const row=toolRow(entry.name,(entry.enabled?'Включено':'Выключено'))
    row.title=entry.id
    const change=async action=>{await call(action,0,entry.id);await loadAddons()}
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

