({origin,username,password})=>{
  if(window!==window.top||location.protocol!=='https:'||location.origin!==origin)return
  const visible=input=>!input.disabled&&!input.readOnly&&input.checkVisibility({opacityProperty:true,visibilityProperty:true})
  const inputs=[...document.querySelectorAll('input')].filter(visible)
  const fields=inputs.filter(i=>i.type==='password')
  if(fields.length>1||fields.some(i=>i.autocomplete.includes('new-password')))return
  const secret=fields[0]
  if(secret?.form&&new URL(secret.form.action).origin!==origin)return
  const users=inputs.filter(i=>['email','text','tel'].includes(i.type)&&(!secret||i.form===secret.form))
  const user=users.find(i=>i.autocomplete==='username'||i.type==='email'||/login|username|email|identifier/i.test(i.name))
    ||(secret&&users.length===1?users[0]:null)
  function set(input,value){
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value)
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  if(user&&username)set(user,username)
  if(secret&&secret.isConnected&&secret.type==='password'&&visible(secret))set(secret,password)
}
