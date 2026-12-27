action=>{
  const host=location.hostname
  const soundcloud=host==='soundcloud.com'||host.endsWith('.soundcloud.com')
  const youtube=host==='youtube.com'||host.endsWith('.youtube.com')
  const selectors=soundcloud
    ? {previous:'.skipControl__previous',toggle:'.playControl',next:'.skipControl__next'}
    : youtube ? {previous:'.ytp-prev-button',toggle:'.ytp-play-button',next:'.ytp-next-button'} : {}
  const control=selectors[action]&&document.querySelector(selectors[action])
  if(control)return control.click()
  const media=[...document.querySelectorAll('audio,video')]
  const current=media.find(el=>!el.paused)||media.find(el=>el.currentTime>0)||media[0]
  if(current&&action==='toggle')current.paused?current.play().catch(()=>{}):current.pause()
}
