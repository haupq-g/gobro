(key,n)=>{
  if(!window.gobroLevels){
    window.gobroLevels={}
    document.addEventListener('loadedmetadata',e=>{
      if(e.target instanceof HTMLMediaElement)Object.assign(e.target,window.gobroLevels)
    },true)
  }
  window.gobroLevels[key]=n
  for(const m of document.querySelectorAll('video,audio'))m[key]=n
  return true
}
