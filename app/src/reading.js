(origin,reader,dark,size)=>{
  if(location.origin!==origin)return
  document.querySelector('style#gobro-site-style')?.remove()
  document.querySelectorAll('[data-gobro-article]').forEach(el=>el.removeAttribute('data-gobro-article'))
  if(!reader&&!dark&&size===100)return
  const style=document.createElement('style')
  style.id='gobro-site-style'
  let css=size===100?'':'html{font-size:'+size+'%!important}'
  if(reader){
    const article=document.querySelector('article')||document.querySelector('main,[role=main]')||document.body
    article.setAttribute('data-gobro-article','')
    css+='body *:not([data-gobro-article],[data-gobro-article] *):not(:has([data-gobro-article])),[data-gobro-article] :is(nav,aside,footer,form){display:none!important} [data-gobro-article]{max-width:70ch!important;margin:auto!important;padding:2rem!important} [data-gobro-article] :is(p,li){font:1.15rem/1.75 Georgia,serif!important} [data-gobro-article] img{max-width:100%!important;height:auto!important}'
  }
  if(dark)css+='html,body,body *:not(svg,svg *,img,video,canvas){color-scheme:dark!important;background-color:#191b20!important;color:#e4e6ed!important;border-color:#464950!important}body a,body a *{color:#9ccaff!important}'
  style.textContent=css
  document.head?.append(style)
}
