;(()=>{
  const dialog=$('arcade'), view=$('gameView')
  let last=0, taps=0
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
  function pixel(id){
    const [color,...rows]=sprites[id]
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=8
    canvas.setAttribute('aria-hidden','true')
    const ctx=canvas.getContext('2d')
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
  function menu(){
    $('gameTitle').textContent='Мини-игры'
    $('gameControls').hidden=true
    view.replaceChildren()
    const games=[['Кликер','Копи монеты и усиливай клик',clicker],
      ['Сапёр','Найди 10 мин на поле 8 × 8',mines],
      ['Три в ряд','Собирай цепочки фишек',match]]
    games.forEach(([title,hint,play],i)=>{
      const button=add(view,'button')
      button.className='gameChoice'
      button.append(pixel(i))
      const label=add(button,'span',title)
      add(label,'small',hint)
      button.onclick=function start(){
        $('gameReset').onclick=start
        $('gameTitle').textContent=title
        $('gameControls').hidden=false
        view.replaceChildren()
        const score=add(view,'output')
        play(score)
        view.querySelector('button').focus()
      }
    })
    $('gameReset').onclick=null
    view.firstChild.focus()
  }
  function clicker(score){
    let coins=0, power=1
    const coin=add(view,'button')
    coin.className='gameCoin'
    coin.append(pixel(0))
    coin.setAttribute('aria-label','Получить монеты')
    const upgrade=add(view,'button')
    function draw(){
      score.textContent='Монеты • '+coins+'   /   За клик +'+power
      upgrade.textContent='Усилить клик на 1 за '+power*10
      upgrade.disabled=coins<power*10
    }
    coin.onclick=()=>{coins+=power;draw()}
    upgrade.onclick=()=>{coins-=power*10;power++;draw()}
    draw()
  }
  function board(size){
    const grid=add(view,'div')
    grid.className='gameGrid'
    grid.style.gridTemplateColumns='repeat('+size+',1fr)'
    return Array.from({length:size*size},()=>add(grid,'button'))
  }
  function mines(score){
    const cells=board(8), bombs=new Set(), flags=new Set(), opened=new Set()
    const toggle=add(view,'button','Флажок')
    toggle.setAttribute('aria-pressed','false')
    toggle.onclick=()=>toggle.setAttribute('aria-pressed',String(toggle.getAttribute('aria-pressed')!=='true'))
    add(view,'small','Ставь и снимай флажки правой кнопкой или включи «Флажок».')
    let done=false
    const near=cells.map((_,i)=>cells.map((_,j)=>j).filter(j=>i!==j&&
      Math.abs(i%8-j%8)<=1&&Math.abs((i>>3)-(j>>3))<=1))
    function status(){
      score.textContent='Осталось флажков • '+(10-flags.size)
    }
    function mark(i){
      if(done||opened.has(i))return
      if(flags.delete(i))cells[i].replaceChildren()
      else if(flags.size<10){
        flags.add(i)
        cells[i].append(pixel(5))
      }
      cells[i].setAttribute('aria-pressed',String(flags.has(i)))
      status()
    }
    function reveal(i){
      if(opened.has(i)||flags.has(i))return
      opened.add(i)
      const n=near[i].filter(j=>bombs.has(j)).length
      cells[i].className='revealed'
      cells[i].textContent=n||''
      cells[i].setAttribute('aria-label',n?'Мин рядом '+n:'Пусто')
      if(!n)near[i].forEach(reveal)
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
        if(!bombs.has(i))reveal(i)
        if(bombs.has(i)||opened.size===54){
          done=true
          score.textContent=bombs.has(i)?'Взрыв!':'Победа!'
          for(const j of bombs){
            cells[j].replaceChildren(pixel(1))
            cells[j].setAttribute('aria-label','Мина')
          }
        }
      }
    })
    status()
  }
  function match(score){
    const cells=board(7), tiles=[], names=['Монета','Мина','Кристалл','Лист','Сердце']
    const hint=add(view,'small','Выбери две соседние фишки по горизонтали или вертикали.')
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
    function draw(hits=new Set()){
      score.textContent='Счёт • '+points
      cells.forEach((cell,i)=>{
        cell.replaceChildren(pixel(tiles[i]))
        cell.setAttribute('aria-label',names[tiles[i]])
        cell.setAttribute('aria-pressed',String(selected===i))
        cell.classList.toggle('hit',hits.has(i))
      })
    }
    cells.forEach((cell,i)=>cell.onclick=async()=>{
      if(busy)return
      const a=selected
      selected=i===a?-1:i
      if(a<0||Math.abs(i%7-a%7)+Math.abs(Math.floor(i/7)-Math.floor(a/7))!==1)return draw()
      selected=-1
      swap(a,i)
      let hits=lines()
      if(!hits.size){
        swap(a,i)
        hint.textContent='Нет ряда. Попробуй другую пару.'
        return draw()
      }
      busy=true
      let chain=0
      while(hits.size){
        points+=hits.size*10
        hint.textContent='Совпадение +'+hits.size*10+' • Каскад ×'+(++chain)
        draw(hits)
        await new Promise(resolve=>setTimeout(resolve,240))
        if(!cell.isConnected||!dialog.open)return
        for(let x=0;x<7;x++){
          let dest=x+42
          for(let j=dest;j>=0;j-=7)if(!hits.has(j)){
            tiles[dest]=tiles[j]
            dest-=7
          }
          for(;dest>=0;dest-=7)tiles[dest]=random()
        }
        hits=lines()
      }
      if(!playable()){
        deal()
        hint.textContent='Ходов не осталось. Поле обновлено.'
      }
      draw()
      busy=false
    })
    deal()
    draw()
  }
})()
