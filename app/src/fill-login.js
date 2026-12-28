({origin,username,password,probe,automatic})=>{
  if(window!==window.top||location.protocol!=='https:'||location.origin!==origin)return
  const visible=input=>{
    const r=input.getBoundingClientRect()
    return !input.disabled&&!input.readOnly&&r.width>8&&r.height>8&&r.bottom>0&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&input.checkVisibility({opacityProperty:true,visibilityProperty:true})
  }
  const inputs=[...document.querySelectorAll('input')].filter(visible)
  const fields=inputs.filter(i=>i.type==='password')
  if(fields.length>1||fields.some(i=>i.autocomplete.includes('new-password')))return
  const secret=fields[0]
  const safe=i=>!i?.form||(i.form.method!=='dialog'&&new URL(i.form.action).origin===origin)
  if(!safe(secret))return
  const users=inputs.filter(i=>['email','text','tel'].includes(i.type)&&(!secret||i.form===secret.form))
  const user=users.find(i=>i.autocomplete==='username'||i.type==='email'||/login|username|email|identifier/i.test(i.name))
    ||(secret&&users.length===1?users[0]:null)
  if(!safe(user)||(!user&&!secret))return
  if(!secret&&(!user||(!/username|login|identifier/i.test(user.autocomplete+' '+user.name+' '+user.id)&&!/login|signin|sign-in|auth|account/i.test(location.pathname))))return
  if(probe)return (user?1:0)+(secret?2:0)
  if(automatic&&((user?.value&&user.value!==username)||secret?.value))return
  function set(input,value){
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value)
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  if(user&&username&&user.value!==username)set(user,username)
  if(password&&secret&&secret.isConnected&&secret.type==='password'&&visible(secret)&&safe(secret))set(secret,password)
}
