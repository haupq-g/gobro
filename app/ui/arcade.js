;(()=>{
  const dialog=$('arcade'), view=$('gameView')
  let last=0, taps=0
  const skins=[['classic','Аркада',0],['graphite','Графит',5000],['amber','Янтарь',10000],['terminal','Терминал',20000],['fox','Лисёнок',25000],['owl','Филин',35000]]
  const scenes=[['night','Сумерки',0],['dunes','Дюны',15000],['frost','Полярное сияние',40000],['city','Ночной порт',80000]]
  const effects=[100,102,105,108,112,120,130,145,165,200]
  const fmt=n=>n.toLocaleString('ru-RU')
  const freshProgress=()=>({coins:0,power:1,total:0,owned:['classic','night'],skin:'classic',scene:'night',effect:0,cents:0,auto:0,played:0})
  let progress=freshProgress(), privateProgress=freshProgress(), drawClicker, tickGame, timer
  function loadProgress(){
    progress=privateMode?privateProgress:freshProgress()
    if(!privateMode)try{
      const saved=JSON.parse(localStorage.getItem('arcade.progress'))
      if(saved&&['coins','power','total'].every(k=>Number.isSafeInteger(saved[k])&&saved[k]>=0)&&
        saved.power>=1&&saved.total>=saved.coins&&Array.isArray(saved.owned)&&
        saved.owned.includes('classic')&&skins.some(([id])=>id===saved.skin)&&saved.owned.includes(saved.skin)){
        progress={...freshProgress(),...saved}
        if(!progress.owned.includes('night'))progress.owned.push('night')
        if(!scenes.some(([id])=>id===progress.scene&&progress.owned.includes(id)))progress.scene='night'
        if(!Number.isInteger(progress.effect)||!effects[progress.effect])progress.effect=0
        if(!Number.isInteger(progress.cents)||progress.cents<0||progress.cents>99)progress.cents=0
        for(const k of ['played','auto'])if(!Number.isSafeInteger(progress[k])||progress[k]<0)progress[k]=0
        if('combo' in saved){
          const refund=50*saved.combo*(saved.combo+1)
          if(Number.isSafeInteger(saved.combo)&&saved.combo>=0&&refund<=saved.total-saved.coins)progress.coins+=refund
          delete progress.combo
          delete progress.taps
          localStorage.setItem('arcade.progress',JSON.stringify(progress))
        }
      }
    }catch{}
    if(dialog.dataset.skin!==progress.skin){
      dialog.dataset.skin=progress.skin
      dialog.querySelector('.gameBar .mascot')?.remove()
      if(['fox','owl'].includes(progress.skin))dialog.querySelector('.gameBar').insertBefore(mascot(progress.skin),$('gameClose'))
    }
  }
  function mascot(id){
    const c=document.createElement('canvas')
    c.width=c.height=12
    c.className='mascot'
    c.setAttribute('aria-hidden','true')
    const ctx=c.getContext('2d')
    const owl=id==='owl'
    const palette=['','#161324',owl?'#629be0':'#ed6534','#ffedc2',owl?'#efb641':'#ffb643']
    const rows=owl?['100000','211001','222112','233322','334432','341143','341143','233334','022232','012323','001222','000144']:['010000','121000','132100','132211','122222','022122','033112','003322','000331','000013','000001']
    rows.forEach((row,y)=>[...row].forEach((v,x)=>{
      if(v==='0')return
      ctx.fillStyle=palette[v]
      ctx.fillRect(x,y,1,1)
      ctx.fillRect(11-x,y,1,1)
    }))
    return c
  }
  function saveProgress(earned=0){
    if(privateMode)privateProgress=progress
    else try{localStorage.setItem('arcade.progress',JSON.stringify(progress))}
    catch{say('Не удалось сохранить прогресс игры. Проверьте свободное место в профиле.')}
    if(dialog.dataset.skin!==progress.skin){
      dialog.dataset.skin=progress.skin
      dialog.querySelector('.gameBar .mascot')?.remove()
      if(['fox','owl'].includes(progress.skin))dialog.querySelector('.gameBar').insertBefore(mascot(progress.skin),$('gameClose'))
    }
    drawClicker?.(earned)
    updateShop()
  }
  function updateShop(){
    const balance=view.querySelector('.shopBalance')
    if(!balance)return
    balance.textContent=fmt(progress.coins)+' монет'
    for(const button of view.querySelectorAll('.gameShop button')){
      const key=button.dataset.scene?'scene':'skin'
      const [id,,price]=(key==='scene'?scenes:skins).find(s=>s[0]===button.dataset[key])
      const owned=progress.owned.includes(id), selected=progress[key]===id
      button.setAttribute('aria-pressed',String(selected))
      button.querySelector('small').textContent=selected?'Выбрано':owned?'Применить':fmt(price)+' монет'
      button.disabled=!owned&&progress.coins<price
    }
  }
  function shop(){
    const details=add(view,'details')
    details.className='gameShop'
    const summary=add(details,'summary','Магазин')
    add(summary,'span').className='shopBalance'
    if(dialog.dataset.game==='0')choices(details,'scene','Фон кликера',scenes)
    choices(details,'skin','Рамка для всех игр',skins)
    updateShop()
  }
  function choices(details,key,title,options){
    add(details,'p',title)
    const list=add(details,'div')
    list.className='gameSkins'
    for(const [id,name,price] of options){
      const button=add(list,'button')
      button.dataset[key]=id
      if(key==='scene')sky(button,id)
      else if(['fox','owl'].includes(id))button.append(mascot(id))
      else add(button,'i').setAttribute('aria-hidden','true')
      add(button,'span',name)
      add(button,'small')
      button.onclick=()=>{
        loadProgress()
        if(!progress.owned.includes(id)){
          if(progress.coins<price){updateShop();drawClicker?.();return}
          progress.coins-=price
          progress.owned.push(id)
        }
        progress[key]=id
        saveProgress()
      }
    }
  }
  window.addEventListener('storage',e=>{
    if(e.key!=='arcade.progress'||privateMode||!dialog.open)return
    loadProgress()
    drawClicker?.()
    updateShop()
  })
  $('crest').addEventListener('click',e=>{
    taps=e.timeStamp-last>450?1:taps+1
    last=e.timeStamp
    if(taps!==5)return
    taps=0
    menu()
    dialog.showModal()
    tick()
    timer=setInterval(tick,1000)
  })
  $('gameClose').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    clearInterval(timer)
    tickGame=refreshRecord=null
    drawClicker=null
    view.replaceChildren()
    $('gameReset').onclick=null
    $('query').focus()
  }
  $('gameBack').onclick=menu

  // Each row is an eight-pixel mask, from left to right.
  const sprites=[
    ['#ffcc68',60,126,219,153,153,219,126,60],
    ['#ff8073',16,82,60,126,223,126,60,74],
    ['#69d7ff',24,60,126,255,126,60,24,0],
    ['#99df98',0,31,63,123,119,110,92,128],
    ['#d3a5ff',0,102,255,255,126,60,24,0],
    ['#ff8073',124,126,124,112,64,64,224,0]
  ]
  function pixel(id,level=1){
    const [color,...rows]=sprites[id]
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=8
    canvas.setAttribute('aria-hidden','true')
    const ctx=canvas.getContext('2d')
    if(id===0){
      canvas.width=canvas.height=16
      const hue=(level-1)*137%360
      const palette=level===1?['','#6a293e','#c55926','#f69422','#ffca34','#fff5a2']:
        ['',...[19,35,51,67,89].map((light,i)=>`hsl(${hue+i*6} 85% ${light}%)`)]
      const rows=['0000011111100000','0001155555411000','0015544444443100',
        '0154422222244310','0154233333324310','1542345555432431',
        '1542345225432431','1542345222232431','1442345255432431',
        '1442345225432431','1432345555432431','0143233333324310',
        '0144322222243310','0014334444332100','0001122222211000','0000011111100000']
      rows.forEach((row,y)=>Array.from(row,(v,x)=>{
        if(v!=='0'){
          ctx.fillStyle=palette[v]
          ctx.fillRect(x,y,1,1)
        }
      }))
      if(level>1){
        const [, ...mark]=sprites[1+(level-2)%5]
        ctx.fillStyle=palette[3]
        ctx.fillRect(4,4,8,8)
        mark.forEach((bits,y)=>{
          for(let x=0;x<8;x++)if(bits&(128>>x)){
            ctx.fillStyle=y<4?palette[5]:palette[1]
            ctx.fillRect(4+x,4+y,1,1)
          }
        })
      }
      return canvas
    }
    rows.forEach((row,y)=>{
      for(let x=0;x<8;x++)if(row&(128>>x)){
        ctx.fillStyle=y<2||x+y===4?'#fff1d2':y>5||x>5?color+'aa':color
        ctx.fillRect(x,y,1,1)
      }
    })
    return canvas
  }
  function add(parent,tag,text=''){
    const el=document.createElement(tag)
    el.textContent=text
    parent.append(el)
    return el
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  function animate(el,frames,duration,delay=0){
    if(reduced.matches)return
    return el.animate(frames,{duration,delay,fill:'backwards',easing:'steps(12)'}).finished.catch(()=>{})
  }
  function burst(el,color,count=10){
    if(reduced.matches)return
    for(let i=0;i<count;i++){
      const spark=add(el,'i')
      spark.className='spark'
      spark.style.background=i%3?color:'#fff8ca'
      const angle=i*2*Math.PI/count, r=28+(i%4)*10
      animate(spark,[{transform:'translate(0,0)'},{transform:'translate('+Math.round(Math.cos(angle)*r)+'px,'+Math.round(Math.sin(angle)*r)+'px) scale(.3)',opacity:0}],440).then(()=>spark.remove())
    }
  }
  // Draw at native pixel resolution so even the distant ridges stay sharp.
  function sky(parent,scene='night'){
    const c=add(parent,'canvas')
    c.className='gameSky'
    c.width=160
    c.height=40
    c.setAttribute('aria-hidden','true')
    const ctx=c.getContext('2d')
    function box(x,y,w,h,color){
      ctx.fillStyle=color
      ctx.fillRect(x,y,w,h)
    }
    if(scene!=='night'){
      c.height=88
      const palette={
        dunes:['#592956','#b64053','#f47947','#ffc665','#cc5a35','#963147','#401d41'],
        frost:['#0d1c48','#104169','#17778a','#83e6cf','#587fc5','#354e91','#182654'],
        city:['#1b1643','#382974','#9b477c','#fa8769','#463065','#262251','#11162e']
      }[scene]
      palette.slice(0,4).forEach((color,i)=>box(0,i*14,160,20,color))
      for(let i=0;i<38;i++)box(i*43%160,i*11%32,1,1,'#ffecb7')
      for(let y=-12;y<=12;y++){
        const w=Math.round(Math.sqrt(144-y*y))
        if(scene!=='dunes'||y<4||y%3)box(126-w,24+y,w*2+1,1,'#ffefac')
      }
      for(let x=0;x<160;x++){
        const wave=Math.sin(x/17)
        if(scene==='dunes'){
          box(x,Math.round(46+6*wave),1,45,palette[4])
          box(x,Math.round(57+8*Math.sin(x/24+3)),1,45,palette[5])
          box(x,Math.round(72+5*wave),1,24,palette[6])
        }else if(scene==='frost'){
          const y=Math.round(17+6*wave+2*Math.cos(x/6))
          box(x,y,1,10+x%5,'#58f1b66b')
          box(x,y+11,1,2,'#83ffce')
          const peak=Math.round(32+Math.abs(x%48-24)*1.1)
          box(x,peak,1,60,palette[4])
          box(x,peak,1,4+x%3,'#cef4ff')
          box(x,Math.round(62+6*wave),1,36,palette[5])
        }else if(x%8===0){
          const top=30+(x*7%29)
          box(x,top,9,65-top,palette[4])
          box(x+1,top-5,1,6,palette[5])
          box(x,top+3,7,67-top,palette[6])
          for(let j=top+5;j<63;j+=4)box(x+2,j,3,1,j%3?'#feaa69':'#77e4db')
        }
      }
      if(scene==='city'){
        box(0,66,160,22,'#1c2b54')
        for(let i=0;i<100;i++)box(i*43%160,67+i*7%21+i%4,1+i%6,1,i%3?'#447294':'#f59078')
      }
      for(const x of [3,11,28,139,152,158]){
        const h=12+x%15
        if(scene==='dunes'){
          box(x,79-h,3,h,palette[6])
          box(x-3,84-h,3,7,palette[6])
          box(x+3,87-h,3,6,palette[6])
        }else if(scene==='frost'){
          for(let y=0;y<h;y++)box(x-(y>>2),84-h+y,1+(y>>2)*2,1,palette[6])
        }
      }
      if(scene!=='city')box(0,79,160,9,palette[6])
      return
    }
    const colors=parent.classList.contains('gameBar')?
      ['#33266b','#713470','#bc476e','#ff8262','#ffd077']:
      ['#111431','#23215d','#42479f','#498ac0','#6bc6c9']
    colors.forEach((v,i)=>box(0,i*7,160,8,v))
    for(let y=-10;y<=10;y++){
      const w=Math.round(Math.sqrt(100-y*y))
      if(y<3||y%3)box(119-w,17+y,2*w+1,1,'#ffec93')
    }
    for(let i=0;i<32;i++)box(i*43%160,i*11%14+1,1,1,'#ffe7ac')
    for(let x=0;x<160;x++){
      const y=Math.floor(25+4*Math.sin(x*.15)+3*Math.sin(x*.32))
      box(x,y,1,24,'#733870')
      box(x,y,1,1,'#df6382')
      box(x,Math.floor(31+4*Math.sin(x*.11+1)),1,16,'#342558')
    }
    for(const x of [1,6,9,83,90,95,101,135,143,150,155,159]){
      const h=7+x%13
      for(let y=0;y<h;y++){
        const w=Math.floor(y/5)+Number(y%5===4)
        box(x-w,40-h+y,2*w+1,1,'#151430')
      }
    }
  }
  sky(dialog.querySelector('.gameBar'))
  const letters={
    М:[17,27,21,21,17,17,17],И:[17,17,19,21,25,17,17],Н:[17,17,17,31,17,17,17],
    Г:[31,16,16,16,16,16,16],Р:[30,17,17,30,16,16,16],Ы:[17,17,17,29,21,21,29],
    К:[17,18,20,24,20,18,17],Л:[15,9,9,9,9,9,17],Е:[31,16,16,30,16,16,31],
    С:[15,16,16,16,16,16,15],А:[14,17,17,31,17,17,17],П:[31,17,17,17,17,17,17],
    Ё:[10,0,31,16,30,16,31],Т:[31,4,4,4,4,4,4],В:[30,17,17,30,17,17,30],
    Я:[15,17,17,15,5,9,17],Д:[14,10,10,10,10,31,17],'-':[0,0,0,31]
  }
  function title(text){
    const heading=$('gameTitle')
    heading.textContent=text
    const c=add(heading,'canvas')
    c.setAttribute('aria-hidden','true')
    c.width=text.length*6-1
    c.height=7
    const ctx=c.getContext('2d')
    Array.from(text.toUpperCase(),(letter,i)=>letters[letter]?.forEach((row,y)=>{
      ctx.fillStyle=y<4?'#fff5b4':'#ffce61'
      for(let x=0;x<5;x++)if(row&(16>>x))ctx.fillRect(i*6+x,y,1,1)
    }))
  }
  const digits=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717']
  function number(el,n){
    el.textContent=n
    const c=add(el,'canvas')
    c.setAttribute('aria-hidden','true')
    c.width=String(n).length*4-1
    c.height=5
    const ctx=c.getContext('2d')
    ctx.fillStyle=getComputedStyle(el).color
    Array.from(String(n),(digit,x)=>{
      for(let y=0;y<5;y++)for(let j=0;j<3;j++)
        if(digits[digit][y]&(4>>j))ctx.fillRect(x*4+j,y,1,1)
    })
    animate(c,[{transform:'translateY(4px)'},{transform:'translateY(-3px)'},{transform:'none'}],210)
  }
  const keys=['arcade.best.clicker','arcade.best.mines','arcade.best.match']
  const records=[0,0,0]
  const weekMs=7*86400000
  let week, refreshRecord
  function syncWeek(){
    // The Unix epoch was a Thursday. All profiles change weeks on Monday UTC.
    const current=Math.floor((Date.now()+3*86400000)/weekMs)
    if(current!==week){
      week=current
      records.fill(0)
      if(!privateMode)try{
        if(localStorage.getItem('arcade.week')!==String(week)){
          for(const key of keys)localStorage.removeItem(key)
          localStorage.setItem('arcade.week',week)
        }
      }catch{}
    }
    return week
  }
  function tick(){
    const end=(syncWeek()+1)*weekMs-3*86400000
    const left=Math.max(0,Math.ceil((end-Date.now())/1000))
    const time=[3600,60,1].map((scale,i)=>String(Math.floor(left/scale)%(i?60:24)).padStart(2,'0')).join(':')
    $('weeklyReset').textContent='До сброса рекордов · '+Math.floor(left/86400)+' дн. '+time
    refreshRecord?.()
    tickGame?.()
  }
  document.addEventListener('visibilitychange',()=>{if(dialog.open&&!document.hidden)tick()})
  function scoreboard(i){
    const key=keys[i]
    let roundWeek=syncWeek(), previous=0, baseline=0
    const bar=add(view,'div')
    bar.className='gameStats'
    const score=add(bar,'output')
    const best=add(bar,'div','Рекорд')
    const record=add(best,'b')
    refreshRecord=()=>{
      if(roundWeek!==syncWeek()){
        roundWeek=week
        baseline=previous
      }
      if(!privateMode)try{
        const saved=Number(localStorage.getItem(key))
        if(Number.isSafeInteger(saved)&&saved>records[i])records[i]=saved
      }catch{}
      if(record.textContent!==String(records[i]))number(record,records[i])
    }
    refreshRecord()
    return (n,label,earned=0)=>{
      refreshRecord()
      score.textContent=label
      number(add(score,'b'),n)
      previous=n
      const points=i===0?Math.min(Number.MAX_SAFE_INTEGER,records[i]+earned):n-baseline
      if(points<=records[i])return
      records[i]=points
      number(record,points)
      try{if(!privateMode)localStorage.setItem(key,points)}catch{}
    }
  }
  function menu(){
    drawClicker=tickGame=refreshRecord=null
    loadProgress()
    dialog.dataset.game="menu"
    title('Мини-игры')
    $('gameControls').hidden=true
    view.replaceChildren()
    const games=[['Кликер','Копи монеты и усиливай клик',clicker],
      ['Сапёр','Найди 10 мин на поле 8 × 8',mines],
      ['Три в ряд','Собирай цепочки фишек',match]]
    games.forEach(([name,hint,play],i)=>{
      const button=add(view,'button')
      button.className='gameChoice'
      button.append(pixel(i))
      const label=add(button,'span',name)
      add(label,'small',hint)
      button.onclick=function start(){
        drawClicker=null
        loadProgress()
        $('gameReset').onclick=start
        $('gameReset').hidden=i===0
        title(name)
        $('gameControls').hidden=false
        view.replaceChildren()
        dialog.dataset.game=i
        play(scoreboard(i))
        shop()
        view.querySelector('button').focus()
      }
    })
    shop()
    $('gameReset').onclick=null
    view.firstChild.focus()
  }
  function clicker(score){
    const field=add(view,'div')
    field.className='coinField'
    const coin=add(field,'button')
    coin.className='gameCoin'
    let background, boost=1, until=0, nextDrop=Date.now()+12000, lane=0, lastSecond=0
    let token=pixel(0,progress.power), tokenPower=progress.power
    coin.append(token)
    coin.setAttribute('aria-label','Получить монеты')
    const strength=add(coin,'strong')
    const meter=add(view,'div')
    meter.className='gameMeter'
    const fill=add(meter,'div')
    const upgrade=add(view,'button')
    upgrade.className='clickUpgrade'
    const auto=add(view,'button')
    auto.className='autoUpgrade'
    const rate=add(field,'div')
    rate.className='rate'
    let clicks=[], lastTap=0, lastTick=Date.now(), lastSync=0
    const autoCost=()=>250*(progress.auto+1)**3
    const effect=add(view,'button')
    effect.className='effectUpgrade'
    const hint=add(view,'small')
    hint.setAttribute('role','status')
    const cost=()=>progress.power*(10+7*(progress.power-1)+(progress.power-1)**2)
    const price=()=>100000*2**progress.effect
    const factor=()=>effects[progress.effect]/100
    const remaining=()=>Math.max(0,Math.ceil((until-Date.now())/1000))
    function draw(earned=0){
      const {coins,power,scene}=progress
      if(background!==scene){
        coin.querySelector('.gameSky')?.remove()
        sky(coin,scene)
        coin.dataset.scene=background=scene
      }
      score(coins,'Монеты',earned)
      lastSecond=remaining()
      if(!lastSecond)boost=1
      strength.textContent='За клик +'+fmt(power*factor()*boost)
      hint.textContent=lastSecond?'Бонус ×'+boost+' · ещё '+lastSecond+' с':'Шары ×1,25–2 · 10 минут игры между эффектами'
      upgrade.textContent='Клик +1 · '+fmt(cost())
      upgrade.disabled=coins<cost()||!Number.isSafeInteger(cost())
      auto.disabled=coins<autoCost()||!Number.isSafeInteger(autoCost())
      auto.textContent='Автоклик +1/с · '+fmt(autoCost())
      clicks=clicks.filter(t=>t>Date.now()-1000)
      rate.textContent=clicks.length+' клик/с  ·  Авто '+progress.auto+'/с'
      const next=effects[progress.effect+1]
      const wait=Math.max(0,600-progress.played)
      if(field.dataset.level!==String(progress.effect)){
        field.dataset.level=progress.effect
        field.querySelectorAll('.spark').forEach(el=>el.remove())
        for(let i=0;i<progress.effect;i++){
          const star=add(field,'i')
          star.className='spark'
          star.style.setProperty('--angle',i*360/progress.effect+'deg')
          star.style.setProperty('--tone',((progress.effect*38+i*8)%360)+'deg')
        }
      }
      effect.textContent='Эффект ×'+fmt(factor())+(next?' → ×'+fmt(next/100)+' за '+fmt(price()):' · максимум')
      if(next&&wait)effect.textContent+=' · '+Math.floor(wait/60)+':'+String(wait%60).padStart(2,'0')
      effect.disabled=!next||coins<price()||wait>0
      fill.style.width=Math.min(100,coins*100/cost())+'%'
      if(tokenPower!==power){
        const next=pixel(0,power)
        token.replaceWith(next)
        token=next
        tokenPower=power
      }
    }
    function drop(){
      const roll=Math.random()
      const mult=roll<.72?1.25:roll<.95?1.5:2
      const ball=add(field,'button','×'+fmt(mult))
      ball.className='bonusBall'
      ball.dataset.mult=mult
      ball.style.left=(lane++%2?78:7)+Math.floor(Math.random()*5)+'%'
      ball.setAttribute('aria-label','Поймать шарик ×'+mult+' на 10 секунд')
      const expires=Date.now()+4800
      if(!reduced.matches)ball.animate([{top:'-20%'},{top:'100%'}],{duration:4800,easing:'linear'})
      const remove=()=>{
        if(document.activeElement===ball)coin.focus({preventScroll:true})
        ball.remove()
      }
      setTimeout(remove,4800)
      ball.onclick=()=>{
        if(!ball.isConnected||Date.now()>=expires)return
        remove()
        boost=Math.max(remaining()?boost:1,mult)
        until=Date.now()+10000
        burst(coin,'#a2f6e5',18)
        draw()
      }
    }
    tickGame=()=>{
      const now=Date.now()
      if(now-lastTick>=950){
        lastTick=now
        if(!document.hidden&&document.hasFocus()){
          loadProgress()
          const active=now-lastTap<=15000&&progress.played<600
          if(active)progress.played++
          if(progress.auto)earn(progress.auto)
          else if(active)saveProgress()
          else draw()
          if(now-lastSync>30000&&profile){lastSync=now;sync()}
        }else draw()
      }else if(lastSecond!==remaining())draw()
      if(!document.hidden&&Date.now()>=nextDrop){
        nextDrop=Date.now()+15000+Math.random()*10000
        drop()
      }
    }
    const board=add(view,'details')
    board.className='ranking'
    add(board,'summary','Рейтинг недели')
    const status=add(board,'small')
    const input=add(board,'input')
    input.placeholder='Ник · 2–18 символов'
    input.maxLength=18
    input.setAttribute('aria-label','Ник игрока')
    const join=add(board,'button','Войти')
    const leave=add(board,'button','Выйти')
    const list=add(board,'ol')
    let profile=null,busy=false
    const read=()=>{try{return privateMode?null:JSON.parse(localStorage.getItem('arcade.player'))}catch{return null}}
    function show(){
      profile=read()
      input.hidden=join.hidden=!!profile||privateMode
      leave.hidden=!profile
      status.textContent=privateMode?'В приватном окне рейтинг отключён':profile?'Игрок · '+profile.name:'Всем будет виден ваш ник и недельный рекорд. Не вводите личные данные.'
      list.replaceChildren()
    }
    show()
    async function sync(remove=false){
      if(privateMode||busy||!board.isConnected)return
      const player=read()
      if(!player&&!board.open)return
      const name=player?.name||input.value.trim()
      if(!/^[а-яёa-z0-9_-]{2,18}$/iu.test(name)){status.textContent='Введите 2–18 букв, цифр, _ или -';return}
      busy=join.disabled=leave.disabled=true
      try{
        const token=player?.token||crypto.randomUUID()
        const week=syncWeek()
        const score=Number(localStorage.getItem(keys[0]))||0
        const res=await fetch('https://gobro-arcade.suedealbatross64.chatgpt.site/scores',{
          method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
          signal:AbortSignal.timeout(10000),body:JSON.stringify({name,token,score,week,leave:remove})
        })
        if(res.status===409){status.textContent='Ник занят. Выберите другой.';return}
        if(!res.ok)throw Error()
        const data=await res.json()
        if(remove)localStorage.removeItem('arcade.player')
        else if(!player)localStorage.setItem('arcade.player',JSON.stringify({name,token}))
        show()
        if(remove||!profile)return
        status.textContent=name+' · '+fmt(data.score)+' монет · Топ 100'
        for(const row of data.rows){
          const li=add(list,'li',row.name)
          add(li,'b',fmt(row.score))
          if(row.name===name)li.className='mine'
        }
      }catch{status.textContent='Нет связи с рейтингом. Повторите позже.'}
      finally{busy=join.disabled=leave.disabled=false}
    }
    join.onclick=()=>sync()
    leave.onclick=()=>sync(true)
    board.ontoggle=()=>{if(board.open){show();if(profile)sync()}}
    input.onkeydown=e=>{if(e.key==='Enter')sync()}
    drawClicker=draw
    function earn(count){
      const cents=Math.round(count*progress.power*effects[progress.effect]*(remaining()?boost:1))+progress.cents
      const gain=Math.min(Number.MAX_SAFE_INTEGER,Math.floor(cents/100))
      progress.cents=cents%100
      progress.coins=Math.min(Number.MAX_SAFE_INTEGER,progress.coins+gain)
      progress.total=Math.min(Number.MAX_SAFE_INTEGER,progress.total+gain)
      saveProgress(gain)
      return gain
    }
    coin.onclick=()=>{
      loadProgress()
      lastTap=Date.now()
      clicks.push(lastTap)
      const gain=earn(1)
      animate(token,[{scale:'.78'},{scale:'1.1'},{scale:'1'}],220)
      burst(coin,'#ffb835',8)
      if(reduced.matches)return
      const label=add(coin,'span','+'+gain)
      label.style.left=(progress.total%2?25:68)+'%'
      animate(label,[{transform:'translateY(0)'},{transform:'translateY(-74px)',opacity:0}],610).then(()=>label.remove())
    }
    upgrade.onclick=()=>{
      loadProgress()
      if(progress.coins<cost()||!Number.isSafeInteger(cost())){draw();return}
      progress.coins-=cost()
      progress.power++
      saveProgress()
      burst(coin,'#68ffcd',24)
      animate(token,[{transform:'rotateY(0)'},{transform:'rotateY(360deg)'}],500)
    }
    auto.onclick=()=>{
      loadProgress()
      if(progress.coins<autoCost()||!Number.isSafeInteger(autoCost())){draw();return}
      progress.coins-=autoCost()
      progress.auto++
      saveProgress()
    }
    effect.onclick=()=>{
      loadProgress()
      if(progress.played<600||!effects[progress.effect+1]||progress.coins<price()){draw();return}
      progress.coins-=price()
      progress.played=0
      progress.effect++
      saveProgress()
      burst(coin,'#ffdf72',16)
    }
    draw()
  }
  function board(size){
    const grid=add(view,'div')
    grid.className='gameGrid'
    grid.style.gridTemplateColumns='repeat('+size+',1fr)'
    return Array.from({length:size*size},(_,i)=>{
      const cell=add(grid,'button')
      if(size===8)animate(cell,[{opacity:0,scale:'.3'},{opacity:1,scale:'1'}],160,(i%8+(i>>3))*20)
      return cell
    })
  }
  function mines(score){
    const cells=board(8), bombs=new Set(), flags=new Set(), opened=new Set()
    const tools=add(view,'div')
    tools.className='mineTools'
    const toggle=add(tools,'button','Флажок')
    const info=add(tools,'strong')
    toggle.setAttribute('aria-pressed','false')
    toggle.onclick=()=>toggle.setAttribute('aria-pressed',String(toggle.getAttribute('aria-pressed')!=='true'))
    add(view,'small','Ставь и снимай флажки правой кнопкой или включи «Флажок».')
    let done=false
    const near=cells.map((_,i)=>cells.map((_,j)=>j).filter(j=>i!==j&&
      Math.abs(i%8-j%8)<=1&&Math.abs((i>>3)-(j>>3))<=1))
    function status(){
      info.textContent='Флажки • '+(10-flags.size)
    }
    function mark(i){
      if(done||opened.has(i))return
      if(flags.delete(i))cells[i].replaceChildren()
      else if(flags.size<10){
        flags.add(i)
        cells[i].append(pixel(5))
        animate(cells[i].firstChild,[{scale:'.2'},{scale:'1.4'},{scale:'1'}],250)
      }
      cells[i].setAttribute('aria-pressed',String(flags.has(i)))
      status()
    }
    function reveal(i,origin){
      if(opened.has(i)||flags.has(i))return
      opened.add(i)
      const n=near[i].filter(j=>bombs.has(j)).length
      cells[i].className='revealed'
      cells[i].textContent=n||''
      cells[i].setAttribute('aria-label',n?'Мин рядом '+n:'Пусто')
      const distance=Math.hypot(i%8-origin%8,(i>>3)-(origin>>3))
      animate(cells[i],[{background:'#257975'},{background:'#94ffe0',scale:'.6'},{background:'#18233b',scale:'1'}],240,distance*44)
      if(!n)near[i].forEach(j=>reveal(j,origin))
    }
    cells.forEach((cell,i)=>{
      cell.setAttribute('aria-label','Клетка '+(i+1))
      cell.oncontextmenu=e=>{e.preventDefault();mark(i)}
      cell.onclick=()=>{
        if(done)return
        if(toggle.getAttribute('aria-pressed')==='true')return mark(i)
        if(flags.has(i))return
        while(bombs.size<10){
          const j=Math.floor(Math.random()*64)
          if(j!==i&&!near[i].includes(j))bombs.add(j)
        }
        if(!bombs.has(i))reveal(i,i)
        score(opened.size,'Открыто')
        if(bombs.has(i)||opened.size===54){
          done=true
          const lost=bombs.has(i)
          info.textContent=lost?'Взрыв!':'Победа!'
          toggle.disabled=true
          const grid=cell.parentElement
          animate(grid,lost?[{translate:'-5px'},{translate:'6px'},{translate:'-3px'},{translate:'0px'}]:[{filter:'brightness(2)'},{filter:'none'}],350)
          for(const j of bombs){
            cells[j].replaceChildren(pixel(lost?1:5))
            cells[j].className=lost?'exploded':'cleared'
            animate(cells[j].firstChild,[{scale:'0'},{scale:'1.4'},{scale:'1'}],310,Math.abs(i-j)*7)
            cells[j].setAttribute('aria-label','Мина')
          }
          burst(lost?cell:grid,lost?'#ff602b':'#65ffce',30)
          if(lost&&!reduced.matches){
            const fire=add(cell,'i')
            fire.className='blast'
            animate(fire,[{scale:'.2'},{scale:'3'},{scale:'4',opacity:0}],470).then(()=>fire.remove())
          }
        }
      }
    })
    status()
    score(0,'Открыто')
  }
  function match(score){
    const cells=board(7), tiles=[], names=['Монета','Мина','Кристалл','Лист','Сердце']
    const hint=add(view,'small','Перетащи фишку на соседнюю по горизонтали или вертикали.')
    let points=0, selected=-1, busy=false
    const random=()=>Math.floor(Math.random()*5)
    function lines(){
      const hits=new Set()
      for(let i=0;i<49;i++)for(const step of [1,7]){
        if(step===1&&i%7>4)continue
        if(tiles[i]===tiles[i+step]&&tiles[i]===tiles[i+2*step])
          hits.add(i).add(i+step).add(i+2*step)
      }
      return hits
    }
    function swap(a,b){
      const temp=tiles[a]
      tiles[a]=tiles[b]
      tiles[b]=temp
    }
    function playable(){
      for(let i=0;i<49;i++)for(const j of [i+1,i+7]){
        if(j>=49||j===i+1&&i%7===6)continue
        swap(i,j)
        const found=lines().size
        swap(i,j)
        if(found)return true
      }
      return false
    }
    function deal(){
      do{
        for(let i=0;i<49;i++){
          do{tiles[i]=random()}
          while(i%7>=2&&tiles[i]===tiles[i-1]&&tiles[i]===tiles[i-2]||
            i>=14&&tiles[i]===tiles[i-7]&&tiles[i]===tiles[i-14])
        }
      }while(!playable())
    }
    function draw(){
      cells.forEach((cell,i)=>{
        if(cell.dataset.tile!==String(tiles[i])){
          cell.dataset.tile=tiles[i]
          cell.replaceChildren(pixel(tiles[i]))
          cell.setAttribute('aria-label',names[tiles[i]])
        }
        cell.setAttribute('aria-pressed',String(selected===i))
        cell.classList.remove('hit')
      })
    }
    function slide(i,x,y,duration){
      return animate(cells[i].firstChild,[
        {transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}
      ],duration)
    }
    const step=()=>cells[1].offsetLeft-cells[0].offsetLeft
    async function exchange(a,b){
      swap(a,b)
      draw()
      const x=(b%7-a%7)*step(), y=(Math.floor(b/7)-Math.floor(a/7))*step()
      await Promise.all([slide(a,x,y,170),slide(b,-x,-y,170)])
    }
    function drop(distances){
      draw()
      const size=step()
      return Promise.all(distances.map((d,i)=>d&&slide(i,0,-d*size,160+55*d)))
    }
    let drag,dragged=false
    cells.forEach((cell,i)=>{
      cell.onpointerdown=e=>{
        if(busy||drag||!e.isPrimary||e.button!==0)return
        dragged=false
        drag={id:e.pointerId,x:e.clientX,y:e.clientY}
        cell.setPointerCapture(e.pointerId)
      }
      cell.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return
        const x=e.clientX-drag.x,y=e.clientY-drag.y
        if(Math.hypot(x,y)<5&&!dragged)return
        dragged=true
        cell.firstChild.style.translate=x+'px '+y+'px'
        cell.firstChild.style.zIndex=3
      }
      cell.onlostpointercapture=cell.onpointercancel=cell.onpointerup=e=>{
        if(drag?.id!==e.pointerId)return
        drag=null
        cell.firstChild.style.translate=cell.firstChild.style.zIndex=''
        if(!dragged||e.type!=='pointerup')return
        const j=cells.indexOf(document.elementFromPoint(e.clientX,e.clientY)?.closest('button'))
        if(j<0||Math.abs(i%7-j%7)+Math.abs(Math.floor(i/7)-Math.floor(j/7))!==1)return
        selected=i
        move(j)
      }
      cell.onclick=e=>{if(!drag&&(!e.detail||!dragged))move(i)}
    })
    async function move(i){
      const cell=cells[i]
      if(busy)return
      const active=()=>cell.isConnected&&dialog.open
      const a=selected
      selected=i===a?-1:i
      if(a<0||Math.abs(i%7-a%7)+Math.abs(Math.floor(i/7)-Math.floor(a/7))!==1)return draw()
      selected=-1
      busy=true
      await exchange(a,i)
      if(!active())return
      let hits=lines()
      if(!hits.size){
        hint.textContent='Нет ряда. Попробуй другую пару.'
        await exchange(a,i)
        busy=false
        return
      }
      let chain=0
      while(hits.size){
        points+=hits.size*10
        score(points,'Счёт')
        hint.textContent='Совпадение +'+hits.size*10+' • Каскад ×'+(++chain)
        await Promise.all(Array.from(hits,j=>{
          const tile=cells[j]
          tile.classList.add('hit')
          burst(tile,sprites[tiles[j]][0],6)
          return animate(tile.firstChild,[{scale:'1'},{scale:'1.35',filter:'brightness(3)'},{scale:'0'}],280)
        }))
        if(!active())return
        const distances=[]
        for(let x=0;x<7;x++){
          let dest=x+42
          for(let j=dest;j>=0;j-=7)if(!hits.has(j)){
            tiles[dest]=tiles[j]
            distances[dest]=(dest-j)/7
            dest-=7
          }
          const missing=(dest-x)/7+1
          for(;dest>=0;dest-=7){
            tiles[dest]=random()
            distances[dest]=missing
          }
        }
        await drop(distances)
        if(!active())return
        hits=lines()
      }
      if(!playable()){
        deal()
        hint.textContent='Ходов не осталось. Поле обновлено.'
        await drop(Array(49).fill(7))
      }
      busy=false
    }
    deal()
    score(0,'Счёт')
    busy=true
    drop(Array(49).fill(7)).then(()=>{busy=false})
  }
})()
