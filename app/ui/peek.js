'use strict'
const {title,detail,image,tint}=window.preview
document.body.style.background=tint
document.querySelector('strong').textContent=title
document.querySelector('small').textContent=detail
if(image){
  const img=document.querySelector('img')
  img.src=image
  img.hidden=false
}
