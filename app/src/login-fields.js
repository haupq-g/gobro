(()=>{
  if(window!==window.top||location.protocol!=='https:')return
  const edited=new WeakSet(),ids=new WeakMap()
  let sequence=0,focus=0,typing=false,picker=null,enter=false
  // WebView2 sends printable keys, including Enter, directly to the document.
  Object.defineProperty(window,'gobroPicker',{
    set(open){picker=open?document.activeElement:null;enter=false},
    get(){const pressed=enter;enter=false;return pressed}
  })
  addEventListener('keydown',e=>{
    if(!e.isTrusted||e.isComposing||e.key!=='Enter'||e.target!==picker)return
    e.preventDefault()
    e.stopImmediatePropagation()
    enter=true
  },true)
  addEventListener('focusin',()=>{focus++;typing=false;picker=null},true)
  addEventListener('input',e=>{
    if(e.isTrusted){edited.add(e.target);typing=true;picker=null}
  },true)
  window.gobroField=input=>{
    if(!ids.has(input))ids.set(input,++sequence)
    return {id:ids.get(input),edited:edited.has(input),focus,typing}
  }
})()
