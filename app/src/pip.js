(async()=>{
  if(document.pictureInPictureElement)await document.exitPictureInPicture()
  else{
    const videos=[...document.querySelectorAll('video')].filter(v=>v.videoWidth&&!v.disablePictureInPicture)
    const video=videos.find(v=>!v.paused)||videos[0]
    if(!video||!document.pictureInPictureEnabled)return false
    await video.requestPictureInPicture()
  }
  return true
})()
