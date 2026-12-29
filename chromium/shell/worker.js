'use strict'
const homeURL=chrome.runtime.getURL('index.html')
// The startup tab can be created before Chromium registers the new-tab override.
async function refreshStartupTab(){
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true})
  if(tab && ['chrome://newtab/','chrome://new-tab-page/'].includes(tab.pendingUrl||tab.url))
    await chrome.tabs.update(tab.id,{url:'chrome://newtab/'})
}
chrome.runtime.onStartup.addListener(refreshStartupTab)
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:homeURL+'#menu'}))
chrome.commands.onCommand.addListener((name,tab)=>{
  if(name==='chat')return openChat()
  if(name==='mute'&&tab)return chrome.tabs.update(tab.id,{muted:!tab.mutedInfo?.muted})
})
async function openChat(){
  const [existing]=await chrome.tabs.query({currentWindow:true,url:'https://search.brave.com/ask*'})
  if(existing)return chrome.tabs.update(existing.id,{active:true})
  return chrome.tabs.create({url:'https://search.brave.com/ask'})
}
chrome.runtime.onInstalled.addListener(({reason})=>{
  if(reason==='install')refreshStartupTab()
  chrome.contextMenus.removeAll(()=>{
    chrome.contextMenus.create({id:'chat',title:'Чат с ИИ',contexts:['action']})
    chrome.contextMenus.create({id:'addons',title:'Расширения',contexts:['action']})
    chrome.contextMenus.create({id:'book',title:'В закладки Gobro',contexts:['page'],documentUrlPatterns:['https://*/*','http://*/*']})
    chrome.contextMenus.create({id:'read',title:'В список чтения Gobro',contexts:['page'],documentUrlPatterns:['https://*/*','http://*/*']})
  })
})
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
  const key=info.menuItemId
  if(key==='chat')return openChat()
  if(key==='addons')return chrome.tabs.create({url:homeURL+'#addons'})
  if(!['book','read'].includes(key)||!/^https?:/.test(tab.url)||tab.incognito)return
  await chrome.tabs.create({url:homeURL+'#'+key+'-'+tab.id})
})
