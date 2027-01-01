(()=>{
  const lang=(document.documentElement.lang||document.body?.lang||'').trim().toLowerCase().split(/[-_]/)[0]
  if(/^[a-z]{2,3}$/.test(lang)&&lang!=='und')return lang
  const text=(document.body?.innerText||'').slice(0,3500).toLowerCase()
  // shortcut: infer only clear Russian or English text when markup is missing, use a local detector for more languages.
  if(/[а-яё]/.test(text)&&!/[іїєґў]/.test(text)&&(text.match(/[а-яё]/g)||[]).length>60)return 'ru'
  if((text.match(/\b(the|and|this|that|with|for|from|you|your|are|is|of|to)\b/g)||[]).length>=5)return 'en'
  return ''
})()
