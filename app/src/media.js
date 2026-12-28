action=>{
  const host=location.hostname
  const soundcloud=host==='soundcloud.com'||host.endsWith('.soundcloud.com')
  const youtube=host==='youtube.com'||host.endsWith('.youtube.com')
  if(youtube){
    const videos=[...document.querySelectorAll('video')]
    const video=videos.find(v=>!v.paused&&!v.ended&&v.closest('#movie_player,ytd-reel-video-renderer'))
      ||videos.find(v=>!v.paused&&!v.ended)
      ||document.querySelector('ytd-reel-video-renderer[is-active] video,#movie_player video.html5-main-video')
    if(video&&action==='toggle'){
      if(video.paused)video.play().catch(()=>{})
      else video.pause()
      return
    }
    const player=video?.closest('.html5-video-player')||document.getElementById('movie_player')
    const button=player?.querySelector('.ytp-'+(action==='previous'?'prev':action==='next'?'next':'play')+'-button')
    if(button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true')button.click()
    else if(action==='previous'&&video)video.currentTime=0
    return
  }
  const selectors=soundcloud
    ? {previous:'.skipControl__previous',toggle:'.playControl',next:'.skipControl__next'}
    : {}
  const control=selectors[action]&&document.querySelector(selectors[action])
  if(control)return control.click()
  const media=[...document.querySelectorAll('audio,video')]
  const current=media.find(el=>!el.paused)||media.find(el=>el.currentTime>0)||media[0]
  if(current&&action==='toggle')current.paused?current.play().catch(()=>{}):current.pause()
}
