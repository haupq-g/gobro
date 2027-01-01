targetLanguage=>{
  const previous=window.gobroTranslation
  if(previous?.changes){
    previous.state='original'
    for(const [node,before,after] of previous.changes){
      if(node.isConnected&&node.data===after)node.data=before
    }
    delete window.gobroTranslation
  }
  if(targetLanguage==='restore')return 'original'
  const sourceLanguage=document.documentElement.lang.split('-')[0].toLowerCase()
  if(!sourceLanguage||sourceLanguage===targetLanguage||!window.Translator)return 'unavailable'
  const job=window.gobroTranslation={state:'busy',changes:[]}
  async function translate(){
    const options={sourceLanguage,targetLanguage}
    if(await Translator.availability(options)!=='available')return 'unavailable'
    const engine=await Translator.create(options)
    try{
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
      while(walker.nextNode()&&job.state==='busy'){
        const node=walker.currentNode,el=node.parentElement,before=node.data
        if(!before.trim()||el.isContentEditable||el.closest('script,style,noscript,code,pre,textarea,select,svg,[translate=no],[hidden]')||!el.getClientRects().length)continue
        const after=await engine.translate(before.trim())
        if(job.state!=='busy'||!node.isConnected||node.data!==before)continue
        node.data=before.replace(before.trim(),()=>after)
        job.changes.push([node,before,node.data])
      }
      return job.changes.length?'done':'unavailable'
    }finally{engine.destroy()}
  }
  translate().then(state=>job.state=state).catch(()=>job.state=job.changes.length?'partial':'unavailable')
  return 'busy'
}
