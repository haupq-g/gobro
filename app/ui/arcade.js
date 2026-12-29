;(()=>{
  const dialog=$('arcade'), view=$('gameView')
  let last=0, taps=0
  const skins=[['classic','Аркада',0],['graphite','Графит',5000],['amber','Янтарь',10000],['terminal','Терминал',20000]]
  const freshProgress=()=>({coins:0,power:1,total:0,combo:0,taps:0,owned:['classic'],skin:'classic'})
  let progress=freshProgress(), privateProgress=freshProgress(), drawClicker
  function loadProgress(){
    progress=privateMode?privateProgress:freshProgress()
    if(!privateMode)try{
      const saved=JSON.parse(localStorage.getItem('arcade.progress'))
      if(saved&&['coins','power','total','combo','taps'].every(k=>Number.isSafeInteger(saved[k])&&saved[k]>=0)&&
        saved.power>=1&&saved.total>=saved.coins&&saved.taps<10&&Array.isArray(saved.owned)&&
        saved.owned.includes('classic')&&saved.owned.every(id=>skins.some(s=>s[0]===id))&&saved.owned.includes(saved.skin))progress=saved
    }catch{}
    dialog.dataset.skin=progress.skin
  }
  function saveProgress(){
    if(privateMode)privateProgress=progress
    else try{localStorage.setItem('arcade.progress',JSON.stringify(progress))}
    catch{say('Не удалось сохранить прогресс игры. Проверьте свободное место в профиле.')}
    dialog.dataset.skin=progress.skin
    drawClicker?.()
    updateShop()
  }
  function updateShop(){
    const balance=view.querySelector('.shopBalance')
    if(!balance)return
    balance.textContent=progress.coins+' монет'
    for(const button of view.querySelectorAll('.gameShop button')){
      const [id,,price]=skins.find(s=>s[0]===button.dataset.skin)
      const owned=progress.owned.includes(id), selected=progress.skin===id
      button.setAttribute('aria-pressed',String(selected))
      button.querySelector('small').textContent=selected?'Выбрано':owned?'Применить':price+' монет'
      button.disabled=!owned&&progress.coins<price
    }
  }
  function shop(){
    const details=add(view,'details')
    details.className='gameShop'
    const summary=add(details,'summary','Магазин')
    add(summary,'span').className='shopBalance'
    add(details,'p','Оформление окна для всех трёх игр · монеты из кликера')
    const list=add(details,'div')
    list.className='gameSkins'
    for(const [id,name,price] of skins){
      const button=add(list,'button')
      button.dataset.skin=id
      add(button,'i').setAttribute('aria-hidden','true')
      add(button,'span',name)
      add(button,'small')
      button.onclick=()=>{
        loadProgress()
        if(!progress.owned.includes(id)){
          if(progress.coins<price){updateShop();drawClicker?.();return}
          progress.coins-=price
          progress.owned.push(id)
        }
        progress.skin=id
        saveProgress()
      }
    }
    updateShop()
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
  })
  $('gameClose').onclick=()=>dialog.close()
  dialog.onclose=()=>{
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
  function sky(parent){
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
  const records=[0,0,0]
  function scoreboard(i){
    const key='arcade.best.'+['clicker','mines','match'][i]
    const bar=add(view,'div')
    bar.className='gameStats'
    const score=add(bar,'output')
    const best=add(bar,'div','Рекорд')
    const record=add(best,'b')
    try{
      const saved=privateMode?0:Number(localStorage.getItem(key))
      if(Number.isSafeInteger(saved))records[i]=Math.max(records[i],saved)
    }catch{}
    number(record,records[i])
    return (n,label,points=n)=>{
      score.textContent=label
      number(add(score,'b'),n)
      if(points<=records[i])return
      records[i]=points
      number(record,points)
      try{
        if(!privateMode&&!(Number(localStorage.getItem(key))>=points))localStorage.setItem(key,points)
      }catch{}
    }
  }
  function menu(){
    drawClicker=null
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
    const coin=add(view,'button')
    coin.className='gameCoin'
    sky(coin)
    let token=pixel(0,progress.power), tokenPower=progress.power
    coin.append(token)
    coin.setAttribute('aria-label','Получить монеты')
    const strength=add(coin,'strong')
    const meter=add(view,'div')
    meter.className='gameMeter'
    const fill=add(meter,'div')
    const upgrade=add(view,'button')
    upgrade.className='clickUpgrade'
    const combo=add(view,'button')
    combo.className='comboUpgrade'
    const cost=()=>progress.power*(10+5*Math.min(progress.power-1,7))
    const comboCost=()=>100*(progress.combo+1)
    function draw(){
      const {coins,power,total}=progress
      score(coins,'Монеты',total)
      strength.textContent='За клик +'+power+'  •  Всего '+total
      upgrade.textContent='Усилить клик на 1 за '+cost()
      upgrade.disabled=coins<cost()||!Number.isSafeInteger(cost())
      combo.textContent='Серия +'+(progress.combo+1)+'× за '+comboCost()
      combo.title='Каждый 10-й клик: дополнительно '+(progress.combo+1)+'× монет за клик'
      combo.disabled=coins<comboCost()||!Number.isSafeInteger(comboCost())
      fill.style.width=Math.min(100,coins*100/cost())+'%'
      if(tokenPower!==power){
        const next=pixel(0,power)
        token.replaceWith(next)
        token=next
        tokenPower=power
      }
    }
    add(view,'small','Серия даёт бонус каждый 10-й клик · покупки и монеты сохраняются')
    drawClicker=draw
    coin.onclick=()=>{
      loadProgress()
      progress.taps=(progress.taps+1)%10
      const gain=Math.min(Number.MAX_SAFE_INTEGER,progress.power*(progress.taps===0?1+progress.combo:1))
      progress.coins=Math.min(Number.MAX_SAFE_INTEGER,progress.coins+gain)
      progress.total=Math.min(Number.MAX_SAFE_INTEGER,progress.total+gain)
      saveProgress()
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
    combo.onclick=()=>{
      loadProgress()
      if(progress.coins<comboCost()||!Number.isSafeInteger(comboCost())){draw();return}
      progress.coins-=comboCost()
      progress.combo++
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
