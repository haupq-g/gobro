'use strict'
let channel,sequence=0
const waiting=new Map()
function nativeCall(action,id=0,value=null){
  if(!channel){
    channel=chrome.runtime.connectNative('local.gobro.chromium')
    channel.onMessage.addListener(({seq,part,last})=>{
      const task=waiting.get(seq)
      if(!task)return
      task.body+=part
      if(!last)return
      waiting.delete(seq)
      try{
        const result=JSON.parse(task.body)
        if(result.error)task.reject(result.error)
        else task.resolve(result.value)
      }catch(e){task.reject(e)}
    })
    channel.onDisconnect.addListener(()=>{
      const error=chrome.runtime.lastError?.message||'Потеряно соединение с Gobro'
      channel=null
      for(const task of waiting.values())task.reject(error)
      waiting.clear()
    })
  }
  return new Promise((resolve,reject)=>{
    const seq=++sequence
    waiting.set(seq,{body:'',resolve,reject})
    channel.postMessage({action,id,value,seq})
  })
}

const historyUrls=new Map()
async function historyRows({query,before}){
  const found=await chrome.history.search({text:query||'',startTime:0,endTime:before||Date.now(),maxResults:100})
  return found.filter(r=>/^https?:/.test(r.url)).map(r=>{
    historyUrls.set(r.lastVisitTime,r.url)
    return {title:r.title,url:r.url,stamp:r.lastVisitTime/1000,id:r.lastVisitTime}
  })
}
async function setRules(rules){
  const existing=await chrome.declarativeNetRequest.getDynamicRules()
  const exceptions=rules.exceptions.map(url=>new URL(url).hostname)
  const condition={resourceTypes:['sub_frame','script','stylesheet','image','font','object','xmlhttprequest','ping','media','websocket','other']}
  if(exceptions.length)condition.excludedInitiatorDomains=exceptions
  const addRules=[]
  if(rules.enabled&&rules.hosts.length)
    addRules.push({id:1,action:{type:'block'},condition:{...condition,requestDomains:rules.hosts}})
  for(const urlFilter of ['||soundcloud.com/audio-ad','||soundcloud.com/promoted','||sndcdn.com/audio/','||p-cdn.us/public/','||doubleclick.net^','||adswizz.com^']){
    addRules.push({id:10+addRules.length,action:{type:'block'},condition:{...condition,urlFilter,initiatorDomains:['soundcloud.com']}})
  }
  await chrome.declarativeNetRequest.updateDynamicRules({removeRuleIds:existing.map(r=>r.id),addRules})
}
window.gobroCall=async(action,id=0,value=null)=>{
  switch(action){
    case 'private':return chrome.extension.inIncognitoContext
    case 'maximized':return (await chrome.windows.getCurrent()).state==='maximized'
    case 'overlay':case 'show':case 'focus':case 'extensionProfile':return
    case 'nextTab':return (await chrome.tabs.getCurrent()).id
    case 'newPrivate':return chrome.windows.create({incognito:true})
    case 'fullscreen':return chrome.windows.update(chrome.windows.WINDOW_ID_CURRENT,{state:value.full?'fullscreen':'normal'})
    case 'history':return historyRows(value)
    case 'forget':return chrome.history.deleteUrl({url:historyUrls.get(id)})
    case 'diagnostics':return {version:chrome.runtime.getManifest().version,arch:'x64',engine:'Chromium',runtime:(await navigator.userAgentData.getHighEntropyValues(['uaFullVersion'])).uaFullVersion,database:await nativeCall('database')}
    case 'addonList':return (await chrome.management.getAll()).filter(e=>e.id!==chrome.runtime.id&&e.type==='extension')
    case 'addonDisable':case 'addonEnable':return chrome.management.setEnabled(value,action==='addonEnable')
    case 'addonRemove':return chrome.management.uninstall(value,{showConfirmDialog:true})
    case 'save':{
      const previous=await nativeCall('load')
      await nativeCall(action,id,value)
      try{await setRules(value.rules)}catch(e){await nativeCall('save',0,previous);throw e}
      return
    }
    case 'reset':{
      if(value==='history')return chrome.history.deleteAll()
      const current=await nativeCall('load')
      if(value==='hosts'){current.rules.enabled=false;current.rules.hosts=[]}
      if(value==='exceptions')current.rules.exceptions=[]
      if(value==='appearance')current.hidden=[]
      await gobroCall('save',0,current)
      window.receive(0,{reset:value})
      return
    }
    default:return nativeCall(action,id,value)
  }
}
