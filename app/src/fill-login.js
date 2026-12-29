({origin,username,password,readLogin,readyOnly,probe,automatic,field})=>{
  if(window!==window.top||location.protocol!=='https:'||location.origin!==origin)return
  if(readyOnly&&!document.querySelector('input[type=password i]'))return
  const visible=input=>{
    const r=input.getBoundingClientRect()
    return !input.disabled&&!input.readOnly&&r.width>8&&r.height>8&&r.bottom>0&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&input.checkVisibility({opacityProperty:true,visibilityProperty:true})
  }
  const inputs=[...document.querySelectorAll('input')].filter(visible)
  const focused=inputs.includes(document.activeElement)?document.activeElement:null
  const group=focused?inputs.filter(i=>i.form===focused.form):inputs
  const fields=group.filter(i=>i.type==='password')
  if(fields.length>2||group.some(i=>i.autocomplete.includes('one-time-code')))return
  const secret=fields[0]
  const safe=i=>!i?.form||(i.form.method!=='dialog'&&new URL(i.form.action).origin===origin&&
    [...i.form.querySelectorAll('[formaction]')].every(b=>new URL(b.formAction).origin===origin))
  if(!fields.every(safe)||fields.some(i=>/old[-_]?pass|current[-_]?pass/i.test(i.name+' '+i.id))&&fields.length>1)return
  const users=group.filter(i=>['email','text','tel'].includes(i.type)&&(!secret||i.form===secret.form))
  const candidates=users.filter(i=>i.autocomplete.includes('username')||i.type==='email'||/login|username|email|identifier/i.test(i.name+' '+i.id))
  const user=candidates.includes(focused)?focused:candidates[0]||(secret&&users.length===1?users[0]:null)
  if(!safe(user)||(!user&&!secret))return
  if(!secret&&(!user||(!/username|login|identifier/i.test(user.autocomplete+' '+user.name+' '+user.id)&&!/login|signin|sign-in|auth|account|register|signup|sign-up/i.test(location.pathname))))return
  const form=(secret||user).form
  const submit=form?.querySelector('button:not([type]),button[type=submit],input[type=submit]')
  const purpose=[location.pathname,form?.id,form?.name,form?.getAttribute('action'),form?.getAttribute('aria-label'),
    form?.querySelector('h1,h2,legend')?.textContent,submit?.textContent,submit?.value,
    secret?.id,secret?.name,secret?.placeholder,user?.name,user?.id].join(' ')
  if(/(?:change|reset|update|forgot|old)[\s_/-]*(?:pass|pwd)|password[\s_/-]*(?:change|reset|update)|(?:смен|измен|сброс).*парол/i.test(purpose))return
  const signup=/sign[\s_-]*up|register|registration|create[\s_-]*account|регистрац|зарегистр|создать аккаунт/i.test(purpose)
  const registration=signup||fields.some(i=>i.autocomplete.includes('new-password'))
  if(registration){
    if(automatic||readyOnly||readLogin||!user||(!signup&&!candidates.length)||!focused||
      ![user,...fields].includes(focused)||fields.some(i=>i.autocomplete.includes('current-password')))return
  }else if(fields.length>1||/(?:new|confirm)[\s_/-]*(?:pass|pwd)/i.test(purpose))return
  if(readyOnly)return {ready:!!(user?.value.trim()&&secret?.value)&&inputs.filter(i=>i.type==='password').length===1}
  if(readLogin){
    if(!secret?.value||fields.length!==1||inputs.filter(i=>i.type==='password').length!==1)return
    return {username:user?.value||'',password:secret.value}
  }
  const stage=(user?1:0)+(secret?2:0)
  const info=window.gobroField
  const identity=[registration?'r':'l',user&&info(user).id,...fields.map(i=>info(i).id)].join('-')
  if(field&&field!==identity)return
  if(probe){
    const result={stage,field:identity,registration}
    if(user&&focused===user&&info(user).typing)result.typingUser=true
    if(focused&&(focused===user||fields.includes(focused))&&document.hasFocus()&&!info(focused).typing){
      const r=focused.getBoundingClientRect()
      result.rect=[r.left,r.top,r.bottom].map(n=>Math.round(n*devicePixelRatio))
      result.focus=info(focused).focus
    }
    return result
  }
  if(automatic&&((user&&(info(user).edited||user.value&&user.value!==username))||
    (secret&&(info(secret).edited||secret.value))))return
  function set(input,value){
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value)
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  if(user&&username&&user.value!==username)set(user,username)
  if(password)for(const input of fields){
    if(input.isConnected&&input.type==='password'&&input.form===form&&visible(input)&&safe(input))set(input,password)
  }
}
