// Run from ~/.local/unslop-tools: node <absolute path to app/home_test.cjs>.
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {createRequire}=require('node:module')
const {chromium}=createRequire(path.join(process.cwd(),'package.json'))('playwright')

;(async()=>{
  const browser=await chromium.launch({headless:true})
  try{
    const context=await browser.newContext({viewport:{width:1140,height:800},colorScheme:'dark',reducedMotion:'reduce'})
    const errors=[]
    context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)))
    await context.route('https://gobro.test/**',async route=>{
      const name=new URL(route.request().url()).pathname.slice(1)||'index.html'
      if(name.includes('/')||name.includes('..'))return route.abort()
      const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf'}
      await route.fulfill({body:await fs.readFile(path.join(__dirname,'ui',name)),contentType:types[path.extname(name)]})
    })
    await context.addInitScript(()=>{
      let next=0
      window.__TAURI_INTERNALS__={invoke:async(command,args)=>{
        if(command==='portrait')throw Error('No fixture video')
        switch(args.action){
          case 'media':window.mediaCommand=[args.id,args.value];return
          case 'resolve':window.resolved=args.value;return 'https://'+args.value+'/'
          case 'quickSearch':window.lastSearch=args.value;return args.value.input==='soundcloud.com'?'https://soundcloud.com/':'https://example.com/'
          case 'load':return {hidden:[],links:[['YouTube','https://youtube.com/'],['SoundCloud','https://soundcloud.com/']],search:'',rules:{enabled:false,hosts:[],exceptions:[]}}
          case 'startup':return {options:{mode:'new'}}
          case 'nextTab':return ++next
          case 'private':case 'maximized':return false
          case 'portraits':window.scanned=true;await new Promise(r=>setTimeout(r,300));return ['nevermore','nevermore','antimage_persona1','furion','skeleton_king','sylph','dark_willow','armadillo']
          case 'history':return [{title:'погода из истории',url:'https://example.org/'},
            {url:'https://www.google.com/search?q=космический+корабль'},
            {url:'https://search.brave.com/search?q=КОСМИЧЕСКИЙ+КОРАБЛЬ'},
            {url:'https://example.org/search?q=космический+мусор'}]
          case 'frequent':return []
          default:return null
        }
      }}
    })
    const page=await context.newPage();page.setDefaultTimeout(3000);page.on('pageerror',console.log)
    await page.goto('https://gobro.test/')
    await page.waitForFunction(()=>document.querySelector('.tab.active'))
    await page.evaluate(()=>offerUpdate({version:'1.2.3',preview:true,size:1000}))
    const update=page.locator('#updateBanner')
    assert.equal(await update.locator('#updateGet').textContent(),'Обновить')
    await update.getByText('Позже').click()
    assert(await update.isHidden())
    await page.evaluate(()=>{
      offerUpdate({version:'1.2.4',size:1000})
      updateProgress('download',370,1000)
    })
    assert.equal(await page.locator('#updateMeter').evaluate(m=>m.position),.37)
    assert.equal(await page.locator('#updateTitle').textContent(),'Загрузка · 37%')
    await page.evaluate(()=>updateResult('Обновлено до Gobro 1.2.4'))
    await update.getByText('Закрыть').click()
    const nav=page.locator('#navigation')
    const query=page.locator('#query')
    assert(await nav.isHidden())
    assert.equal(await page.locator('#shortcuts .link').count(),3)
    await page.waitForFunction(()=>palette.length>0)
    const snapshot=()=>page.evaluate(()=>shade.toDataURL())
    const rim=await page.evaluate(()=>mask.getImageData(Math.floor(shade.width*.88),0,1,shade.height).data.join())
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.waitForFunction(before=>mask.getImageData(Math.floor(shade.width*.88),0,1,shade.height).data.join()!==before,rim)
    assert(await page.evaluate(()=>{
      const {width:w,height:h}=shade
      const alpha=x=>mask.getImageData(x,0,1,h).data.filter((_,i)=>i%4===3)
      return alpha(Math.floor(w*.44)).every(a=>a===0)&&alpha(w-1).every(a=>a===255)
    }))
    assert(await page.evaluate(()=>{
      const sizes=columns.slice(0,-1).map(c=>c.width)
      return sizes[0]===1&&sizes.at(-1)>1.5&&sizes.every((s,i)=>!i||s>=sizes[i-1]&&s-sizes[i-1]<.25)
    }),'Portrait pixels grow gradually towards the shadow')
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.waitForFunction(()=>!animateShade)
    const pausedShade=await snapshot()
    await page.waitForTimeout(150)
    assert(await snapshot()===pausedShade,'Shading must stop with reduced motion')
    const search=await context.newPage()
    await search.goto('https://gobro.test/')
    for(const id of ['query','address']){
      await search.waitForFunction(()=>!!active)
      await search.evaluate(id=>{$('field').hidden=id==='address'},id)
      const input=search.locator('#'+id)
      for(const [text,first] of [['пог','погода'],['gjujlf','погода'],['youtube','youtube music'],['example.org',undefined]]){
        await input.fill(text)
        const values=await search.evaluate(()=>Array.from(hintList.children,r=>r.value))
        assert.equal(values[0],first)
        assert.equal(new Set(values.map(v=>v.toLowerCase())).size,values.length)
        assert(values.every(v=>!/[.:/]/.test(v)&&!v.includes('истории')))
        if(first){
          const box=await search.locator('#suggestions').boundingBox()
          const form=await search.locator(id==='address'?'#bar':'#field').boundingBox()
          assert(Math.abs(form.y-box.y-box.height-4)<2,JSON.stringify({box,form}))
        }
      }
      await input.fill('кораб')
      await search.waitForFunction(()=>hintList.firstChild?.value==='космический корабль')
      await input.fill('космич')
      assert.equal(await search.locator('#suggestions').innerText().then(s=>s.toLowerCase().split('космический корабль').length),2)
      assert(!await search.locator('#suggestions').innerText().then(s=>s.includes('мусор')))
      await input.fill('новая библио')
      assert((await search.locator('#suggestions').innerText()).includes('новая библиотека'))
      await input.fill('YouTube')
      await input.press('ArrowDown')
      assert.equal(await search.locator('#suggestions [aria-selected=true]').textContent(),'youtube music')
      await input.press('Escape')
      assert(await search.locator('#suggestions').isHidden())
      await input.fill('gjujlf')
      if(id==='query'){
        await search.locator('#hint-0').click()
        await search.waitForFunction(()=>window.lastSearch?.input==='погода'&&window.lastSearch.engine===quick.value)
      }else{
        await input.press('ArrowDown')
        await input.press('Enter')
        await search.waitForFunction(()=>window.resolved==='погода')
      }
      await search.reload()
    }
    await search.setViewportSize({width:540,height:430})
    await search.emulateMedia({reducedMotion:'no-preference'})
    await search.fill('#query','пог')
    for(const mode of ['snow','rain','leaves','stars']){
      await search.evaluate(mode=>changeWeather(mode),mode)
      await search.waitForFunction(()=>!sky.hidden&&flakes.length>0&&hintList.childElementCount>0)
      assert(await search.evaluate(()=>flakes.every(p=>p.x>=innerWidth/2)&&
        !air.getImageData(0,0,Math.floor(innerWidth/2),innerHeight).data.some(Boolean)))
      assert(await search.evaluate(mode=>{
        const edge=$('field').getBoundingClientRect()
        const p={x:edge.right+2,y:edge.top-10,vx:-120,vy:200,phase:0,rest:0}
        advanceParticle(p,1,edge,mode)
        return p.rest>0&&p.y===edge.top&&getComputedStyle(sky).pointerEvents==='none'
      },mode))
    }
    await search.emulateMedia({reducedMotion:'reduce'})
    await search.waitForFunction(()=>sky.hidden&&!weatherFrame)
    await search.setViewportSize({width:1140,height:800})
    await search.reload()
    console.log('PASS both search inputs, local results, keyboard, click, above-field placement and four weather modes')
    const choose=async name=>{
      await search.click('#chooser')
      await search.click('#changeEngine')
      await search.locator('#engineOptions').getByText(name,{exact:true}).click()
    }
    await search.evaluate(()=>localStorage.setItem('quickEngine','YouTube'))
    await search.reload()
    await search.waitForFunction(()=>quick.value==='Brave')
    await choose('DuckDuckGo')
    await search.reload()
    await search.click('#chooser')
    assert.equal(await search.textContent('#currentEngine'),'DuckDuckGo')
    await search.click('#changeEngine')
    assert.deepEqual(await search.evaluate(()=>Array.from(optionsList.children,b=>b.textContent)),
      ['Brave','Яндекс','Google','Startpage'])
    await search.locator('#engineOptions').getByText('Яндекс',{exact:true}).click()
    await search.fill('#query','a & b')
    await search.click('#goSearch')
    assert.deepEqual(await search.evaluate(()=>window.lastSearch),{engine:'Яндекс',input:'a & b'})
    await search.evaluate(()=>localStorage.removeItem('quickEngine'))
    await search.close()
    await context.setOffline(true)
    const rune=page.locator('#crest'), arcade=page.locator('#arcade')
    await rune.click()
    assert.equal(await page.locator('#crest').getAttribute('aria-pressed'),'true')
    assert(await arcade.isHidden())
    await page.waitForTimeout(500)
    await rune.click({clickCount:4})
    assert(await arcade.isHidden())
    await rune.click()
    await arcade.waitFor()
    await page.emulateMedia({reducedMotion:'no-preference'})
    const score=arcade.locator('output'), cells=arcade.locator('.gameGrid button')
    const best=arcade.locator('.gameStats div b')
    const reset=page.locator('#gameReset'), back=page.locator('#gameBack')
    await arcade.locator('.gameChoice').filter({hasText:'Кликер'}).click()
    await arcade.locator('.gameCoin').click({clickCount:10})
    await arcade.locator('.clickUpgrade').click()
    await arcade.locator('.gameCoin').click()
    assert.equal(await score.textContent(),'Монеты2')
    assert.equal(await best.textContent(),'12')
    assert(await reset.isHidden())
    await back.click()
    await arcade.locator('.gameChoice').filter({hasText:'Кликер'}).click()
    assert.equal(await score.textContent(),'Монеты2')
    assert.equal(await best.textContent(),'12')
    await back.click()
    await arcade.getByText('Сапёр').click()
    await cells.first().click({button:'right'})
    assert.match(await arcade.locator('.mineTools').innerText(),/9$/)
    await cells.first().click({button:'right'})
    const firstMove=()=>cells.nth(27).evaluate(cell=>{
      const random=Math.random
      let n=0
      Math.random=()=>n++/64
      try{cell.click()}finally{Math.random=random}
    })
    await firstMove()
    assert(Number(await best.textContent())>=9)
    assert.equal(await cells.nth(27).getAttribute('aria-label'),'Пусто')
    await reset.click()
    assert.equal(await arcade.locator('.revealed').count(),0)
    await cells.last().click({button:'right'})
    await firstMove()
    await cells.first().click()
    assert.equal(await arcade.locator('.exploded').count(),10)
    assert.equal(await best.textContent(),'54')
    await back.click()
    // Two guaranteed rows, one from the swap and one from the refill.
    await arcade.locator('.gameChoice').last().evaluate(button=>{
      const original=Math.random
      const tiles=Array.from({length:49},(_,i)=>(i%7+Math.floor(i/7))%5)
      tiles[2]=tiles[8]=0
      tiles.push(2,2,2,0,1,2)
      Math.random=()=>{
        const n=tiles.shift()
        if(!tiles.length)Math.random=original
        return n/5
      }
      button.click()
    })
    await page.waitForFunction(()=>!document.querySelector('.gameGrid canvas').getAnimations().length)
    await cells.first().click()
    await cells.nth(8).click()
    assert.equal(await cells.nth(8).getAttribute('aria-pressed'),'true')
    await cells.nth(8).click()
    await cells.nth(1).dragTo(cells.nth(9))
    assert.equal(await score.textContent(),'Счёт0')
    await cells.nth(1).dragTo(cells.nth(8))
    await page.waitForFunction(()=>document.querySelector('#arcade output').textContent==='Счёт60')
    await arcade.locator('.hit').first().waitFor({state:'hidden'})
    assert.equal(await score.textContent(),'Счёт60')
    await reset.click()
    assert.equal(await score.textContent(),'Счёт0')
    assert.equal(await best.textContent(),'60')
    assert.deepEqual(await page.evaluate(()=>['clicker','mines','match'].map(id=>Number(localStorage.getItem('arcade.best.'+id)))),[12,54,60])
    await back.click()
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(()=>localStorage.removeItem('arcade.progress'))
    await arcade.locator('.gameChoice').filter({hasText:'Кликер'}).click()
    const levels=await arcade.evaluate(el=>{
      const coin=el.querySelector('.gameCoin'),buy=el.querySelector('.gameMeter + button')
      const image=()=>coin.querySelector('canvas:not(.gameSky)').toDataURL()
      return Array.from({length:10},()=>{
        let hits=0
        const before=image()
        while(buy.disabled&&hits<200){coin.click();hits++}
        buy.click()
        return before!==image()?hits:0
      })
    })
    assert.deepEqual(levels,Array.from({length:10},(_,i)=>10+7*i+i*i))
    const progress=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('arcade.progress')))
    await arcade.locator('.gameCoin').click({clickCount:10})
    const beforeSeries=(await progress()).coins
    assert.equal(await arcade.locator('.comboUpgrade').count(),0)
    await arcade.locator('.gameCoin').click({clickCount:10})
    assert.equal((await progress()).coins,beforeSeries+110)
    assert.match(await arcade.locator('#weeklyReset').textContent(),/\d дн\. \d\d:\d\d:\d\d/)
    await arcade.locator('.gameShop summary').click()
    const skin=id=>arcade.locator('.gameSkins button[data-skin='+id+']')
    assert(await skin('amber').isDisabled())
    assert(await skin('graphite').isDisabled())
    await arcade.locator('.gameCoin').evaluate(coin=>{for(let i=0;i<500;i++)coin.click()})
    const beforeSkin=(await progress()).coins
    await skin('graphite').click()
    assert.equal((await progress()).coins,beforeSkin-5000)
    assert.equal(await arcade.getAttribute('data-skin'),'graphite')
    await skin('classic').click()
    await skin('graphite').click()
    assert.equal((await progress()).coins,beforeSkin-5000,'Owned themes are free to apply again')
    await skin('amber').evaluate(button=>button.onclick())
    assert.equal((await progress()).coins,beforeSkin-5000,'Unaffordable purchases cannot debit the wallet')
    if(process.env.GOBRO_UI_SHOTS)await page.screenshot({path:path.join(__dirname,'../probe/arcade-after.png')})
    for(const name of ['Сапёр','Три в ряд']){
      await back.click()
      await arcade.locator('.gameChoice').filter({hasText:name}).click()
      assert.equal(await arcade.getAttribute('data-skin'),'graphite')
    }
    const savedProgress=await progress()
    await page.reload()
    await page.waitForFunction(()=>document.querySelector('.tab.active'))
    await rune.click({clickCount:5})
    await arcade.locator('.gameChoice').filter({hasText:'Кликер'}).click()
    assert.deepEqual(await progress(),savedProgress)
    assert.equal(await score.textContent(),'Монеты'+savedProgress.coins)
    assert.match(await arcade.locator('.gameCoin strong').textContent(),/За клик \+11/)
    const peer=await context.newPage()
    await peer.goto('https://gobro.test/')
    await peer.evaluate(()=>{
      const saved=JSON.parse(localStorage.getItem('arcade.progress'))
      saved.coins=0
      localStorage.setItem('arcade.progress',JSON.stringify(saved))
    })
    await page.waitForFunction(()=>document.querySelector('#arcade output').textContent==='Монеты0')
    await arcade.locator('.clickUpgrade').evaluate(button=>button.onclick())
    assert.equal((await progress()).coins,0,'A purchase rechecks funds changed in another tab')
    await peer.evaluate(saved=>localStorage.setItem('arcade.progress',JSON.stringify(saved)),savedProgress)
    await page.waitForFunction(coins=>document.querySelector('#arcade output').textContent==='Монеты'+coins,savedProgress.coins)
    await peer.close()
    await page.evaluate(()=>{
      const old={power:1,coins:60000000,total:60000300,combo:2,taps:9,owned:['classic'],skin:'classic'}
      localStorage.setItem('arcade.progress',JSON.stringify(old))
    })
    await back.click()
    await arcade.locator('.gameChoice').first().click()
    assert.equal((await progress()).coins,60000300)
    const effect=arcade.locator('.effectUpgrade')
    for(let i=0;i<9;i++){
      assert(await effect.isDisabled())
      await page.evaluate(()=>{
        const saved=JSON.parse(localStorage.getItem('arcade.progress'))
        saved.played=600
        localStorage.setItem('arcade.progress',JSON.stringify(saved))
        dispatchEvent(new StorageEvent('storage',{key:'arcade.progress'}))
      })
      const before=(await progress()).coins
      await effect.click()
      assert.equal(await arcade.locator('.spark').count(),i+1)
      assert.equal((await progress()).coins,before-100000*2**i)
      if(!i){
        await arcade.locator('.gameCoin').evaluate(el=>{for(let n=0;n<50;n++)el.click()})
        assert.equal((await progress()).coins,before-100000+51)
      }
    }
    assert(await effect.isDisabled())
    const ball=arcade.locator('.bonusBall').first()
    await ball.waitFor({timeout:16000})
    const factor=Number(await ball.getAttribute('data-mult'))
    assert([1.25,1.5,2].includes(factor))
    const coins=(await progress()).coins
    await ball.click()
    await arcade.locator('.gameCoin').click()
    assert.equal((await progress()).coins,coins+Math.floor(2*factor))
    await arcade.locator('.gameShop summary').click()
    for(const scene of ['dunes','city','frost']){
      await arcade.locator('button[data-scene='+scene+']').click()
      assert.equal((await progress()).scene,scene)
    }
    await arcade.locator('.gameShop summary').click()
    if(process.env.GOBRO_UI_SHOTS)await arcade.screenshot({path:path.join(__dirname,'../probe/clicker44.png')})
    const beforeReset=await progress()
    await page.evaluate(()=>{
      window.oldNow=Date.now
      const monday=(Number(localStorage.getItem('arcade.week'))+1)*604800000-259200000
      Date.now=()=>monday
      document.dispatchEvent(new Event('visibilitychange'))
    })
    assert.equal(await best.textContent(),'0')
    assert.deepEqual(await progress(),beforeReset)
    assert.deepEqual(await page.evaluate(()=>['clicker','mines','match'].map(id=>Number(localStorage.getItem('arcade.best.'+id)))),[0,0,0])
    await page.evaluate(saved=>{
      Date.now=window.oldNow
      document.dispatchEvent(new Event('visibilitychange'))
      localStorage.setItem('arcade.progress',JSON.stringify(saved))
    },savedProgress)
    console.log('PASS weekly timer, refunds, effects, balloon and scenes')
    await page.keyboard.press('Escape')
    await page.evaluate(()=>privateMode=true)
    await rune.click({clickCount:5})
    await arcade.locator('.gameChoice').filter({hasText:'Кликер'}).click()
    assert.equal(await score.textContent(),'Монеты0')
    await arcade.locator('.gameCoin').click({clickCount:10})
    await arcade.locator('.clickUpgrade').click()
    assert.deepEqual(await progress(),savedProgress,'Private games do not overwrite normal progress')
    await page.keyboard.press('Escape')
    await page.evaluate(()=>{privateMode=false;localStorage.setItem('arcade.progress','{"coins":-1}')})
    await rune.click({clickCount:5})
    await arcade.locator('.gameChoice').filter({hasText:'Кликер'}).click()
    assert.equal(await score.textContent(),'Монеты0','Invalid stored progress falls back safely')
    await page.evaluate(saved=>localStorage.setItem('arcade.progress',JSON.stringify(saved)),savedProgress)
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>document.activeElement.id==='query')
    await page.keyboard.type('offline')
    assert.equal(await query.inputValue(),'offline')
    await query.fill('')
    await rune.click({clickCount:5})
    await arcade.waitFor()
    await page.evaluate(()=>window.receive(0,{key:'escape'}))
    await page.waitForFunction(()=>document.activeElement.id==='query')
    await context.setOffline(false)
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(()=>window.receive(0,{key:'address'}))
    await page.waitForFunction(()=>document.activeElement.id==='query')
    await query.fill('soundcloud.com')
    await query.press('Enter')
    await nav.waitFor()
    assert.equal(await page.locator('#address').inputValue(),'https://soundcloud.com/')
    await page.locator('#plus').click()
    await nav.waitFor({state:'hidden'})
    await page.evaluate(()=>window.receive(1,{playing:true,muted:false,title:'Track'}))
    await page.locator('#player').waitFor()
    assert.equal(await page.locator('#musicSource span').textContent(),'Track')
    assert(await page.locator('#musicSource [data-icon=SoundCloud]').isVisible())
    await page.locator('#nextTrack').click()
    assert.deepEqual(await page.evaluate(()=>window.mediaCommand),[1,'nextTrack'])
    await page.evaluate(()=>window.receive(1,{playing:false,muted:false}))
    await page.waitForFunction(()=>document.querySelector('#toggleTrack').title==='Продолжить')
    await page.locator('#toggleTrack').click()
    assert.deepEqual(await page.evaluate(()=>window.mediaCommand),[1,'toggleTrack'])
    const width=async()=> (await page.locator('#wordmark').boundingBox()).width
    const initial=await width()
    await page.locator('#custom').click()
    assert(!await page.evaluate(()=>window.scanned))
    await page.locator('#showHeroes').click()
    await page.waitForFunction(()=>gallery.querySelectorAll('button').length===5)
    const portraits=()=>page.evaluate(()=>Array.from(document.querySelectorAll('#gallery button'),tile=>[tile.dataset.id,tile.textContent]))
    assert.equal((await portraits()).length,5)
    for(const [term,id,title] of [
      ['shadow fiend','nevermore','Shadow Fiend'],['Nevermore','nevermore','Shadow Fiend'],
      ['Anti-Mage','antimage_persona1','Anti-Mage · Persona 1'],
      ['antimage_persona1','antimage_persona1','Anti-Mage · Persona 1'],
      ['Nature’s Prophet','furion',"Nature's Prophet"],['skeleton king','skeleton_king','Wraith King'],
      ['sylph','dark_willow','Dark Willow'],['Dark Willow','dark_willow','Dark Willow']
    ]){
      await page.locator('#heroSearch').fill(term)
      assert.deepEqual(await portraits(),[[id,title]])
    }
    await page.locator('#showScenes').click()
    const scenes=await portraits()
    assert.equal(scenes.length,18)
    assert(scenes.every(([,title])=>/^[A-Za-z ’]+$/.test(title)))
    await page.locator('#darkRight').check()
    assert(await page.evaluate(()=>pixels.getImageData(canvas.width-1,0,1,canvas.height).data
      .every((v,i)=>v===[9,10,12,255][i%4])),'The last column must match the dark background')
    for(const selector of ['#home','.top']){
      assert.equal(await page.locator(selector).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(9, 10, 12)')
    }
    const backgroundPage=await context.newPage()
    await backgroundPage.goto('https://gobro.test/')
    await backgroundPage.waitForFunction(()=>document.querySelector('.tab.active'))
    await backgroundPage.locator('#custom').click()
    await backgroundPage.locator('#showMine').click()
    await backgroundPage.evaluate(async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=64
      canvas.getContext('2d').fillRect(0,0,64,64)
      const photo=await new Promise(resolve=>canvas.toBlob(resolve))
      await addBackground(new File([photo],'Моё фото.png',{type:'image/png'}),false)
      const stream=canvas.captureStream(10), recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'})
      const parts=[]
      const done=new Promise(resolve=>{
        recorder.ondataavailable=e=>parts.push(e.data)
        recorder.onstop=()=>resolve(new Blob(parts,{type:'video/webm'}))
      })
      recorder.start()
      canvas.getContext('2d').fillStyle='#748'
      canvas.getContext('2d').fillRect(0,0,64,64)
      stream.getVideoTracks()[0].requestFrame()
      await new Promise(resolve=>setTimeout(resolve,300))
      recorder.stop()
      const video=await done
      stream.getTracks().forEach(track=>track.stop())
      await addBackground(new File([video],'Моё видео.webm',{type:'video/webm'}),true)
    })
    const backgrounds=backgroundPage.locator('#gallery .backgroundTile')
    assert.equal(await backgrounds.count(),2)
    const selectedVideo=await backgroundPage.evaluate(()=>currentHero)
    await backgrounds.filter({hasText:'Моё фото.png'}).locator('.more').click()
    assert.equal(await backgroundPage.evaluate(()=>currentHero),selectedVideo,'Opening the menu does not select the background')
    if(process.env.GOBRO_UI_SHOTS)await backgroundPage.screenshot({path:path.join(__dirname,'../probe/background-after.png')})
    await backgroundPage.locator('#deleteBackground').click()
    await backgroundPage.waitForFunction(()=>gallery.querySelectorAll('.backgroundTile').length===1)
    assert.equal(await backgroundPage.evaluate(()=>currentHero),selectedVideo,'Removing an inactive photo keeps the current video')
    await backgroundPage.reload()
    await backgroundPage.waitForFunction(()=>personal?.media.tagName==='VIDEO')
    await backgroundPage.locator('#custom').click()
    await backgroundPage.locator('#showMine').click()
    await backgrounds.locator('.more').click()
    await backgroundPage.keyboard.press('Escape')
    assert(await backgroundPage.locator('#backgroundActions').isHidden())
    assert(await backgroundPage.locator('#sheet').isVisible())
    await backgrounds.locator('.more').focus()
    await backgroundPage.keyboard.press('Enter')
    await backgroundPage.locator('#deleteBackground').click()
    await backgroundPage.waitForFunction(()=>!personal&&currentHero==='@dawn')
    assert.equal(await backgroundPage.evaluate(async()=>(await backgroundStore('getAll')).length),0)
    assert.equal(await backgrounds.count(),0)
    await backgroundPage.close()
    console.log('PASS saved clicker upgrades, shop, themes across games, private progress, photo/video overflow deletion')
    await page.locator('#appearance input[value=clock]').uncheck()
    await page.evaluate(()=>window.receive(0,{key:'escape'}))
    await page.locator('#sheet').waitFor({state:'hidden'})
    assert(await width()>initial)
    assert.equal(await page.locator('#theme,#ultraDark,#headerTint').count(),0)
    assert.equal(await page.locator('.tab.active').evaluate(el=>getComputedStyle(el,'::before').boxShadow),'none')
    await page.setViewportSize({width:540,height:430})
    assert(await page.locator('.top').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await page.locator('#musicSource').click()
    await nav.waitFor()
    assert(await page.locator('#player').isVisible())
    await page.evaluate(()=>window.receive(1,{playing:true,muted:true}))
    await page.locator('#player').waitFor({state:'hidden'})
    await page.setViewportSize({width:1280,height:800})
    await page.evaluate(()=>window.receive(1,{playing:true,muted:false}))
    await page.locator('#musicSource span').waitFor()
    await page.locator('#plus').click()
    const first=page.locator('.tab').first()
    assert.equal((await first.boundingBox()).width,224)
    await page.locator('#plus').click()
    assert(await page.locator('#musicSource span').isHidden())
    assert(await page.locator('#toggleTrack').isVisible())
    assert((await first.boundingBox()).width<224)
    await page.evaluate(async()=>{while(tabs.length<20)await create()})
    const row=page.locator('#tabs')
    assert(await row.evaluate(el=>el.scrollWidth===el.clientWidth))
    assert(await page.locator('#tabPortrait').evaluate(el=>el.width>1&&el.height>1))
    await page.evaluate(async()=>{while(tabs.length<36)await create()})
    assert(await row.evaluate(el=>el.scrollLeft>0))
    await row.hover()
    await page.mouse.wheel(0,-2000)
    await page.waitForFunction(()=>document.querySelector('#tabs').scrollLeft===0)
    await first.click()
    await nav.waitFor()
    assert(await first.evaluate(el=>el.classList.contains('active')))
    await page.locator('.tab').nth(1).click({button:'middle'})
    await page.waitForFunction(()=>document.querySelectorAll('.tab').length===35)
    await page.locator('.tab').nth(1).hover()
    await page.locator('.tab').nth(1).locator('.closeTab').click()
    await page.waitForFunction(()=>document.querySelectorAll('.tab').length===34)
    await page.setViewportSize({width:2450,height:800})
    await page.locator('.tab').nth(1).hover()
    const closeBox=await page.locator('.tab').nth(1).locator('.closeTab').boundingBox()
    await page.mouse.move(closeBox.x+10,closeBox.y+10)
    for(const count of [33,32,31]){
      await page.mouse.click(closeBox.x+10,closeBox.y+10)
      await page.waitForFunction(n=>document.querySelectorAll('.tab').length===n,count)
      assert(await first.evaluate(el=>el.classList.contains('active')))
    }
    await first.locator('.closeTab').click()
    await nav.waitFor({state:'hidden'})
    assert.equal(await page.locator('.tab').count(),30)
    await page.mouse.move(400,200)
    await page.evaluate(()=>window.receive(0,{key:'tab9'}))
    await page.waitForFunction(()=>document.querySelector('.tab:last-child.active'))
    await page.locator('.tab').nth(2).click({button:'right'})
    await page.locator('#closeRight').click()
    await page.waitForFunction(()=>document.querySelectorAll('.tab').length===3)
    await page.locator('.tab').last().click({button:'right'})
    await page.locator('#closeOthers').click()
    await page.waitForFunction(()=>document.querySelectorAll('.tab').length===1)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.reload()
    await page.waitForFunction(()=>document.querySelector('.tab.active'))
    assert(await page.locator('#home[data-dark-right]').isVisible())
    await page.locator('#plus').click()
    const opening=await page.evaluate(()=>document.querySelector('.tab:last-child').offsetWidth)
    await page.waitForFunction(()=>document.querySelector('.tab:last-child').offsetWidth===224)
    assert(opening<224)
    await page.locator('.tab.active .closeTab').click()
    await page.waitForFunction(()=>document.querySelector('.tab[inert]')?.offsetWidth<220)
    await page.waitForFunction(()=>document.querySelectorAll('.tab').length===1)
    await page.setViewportSize({width:1280,height:800})
    await page.evaluate(async()=>{while(tabs.length<10)await create()})
    await page.waitForFunction(()=>document.querySelectorAll('.tab').length===10&&!document.querySelector('#tabs').getAnimations({subtree:true}).length)
    const second=page.locator('.tab').nth(1)
    await second.hover()
    const box=await second.locator('.closeTab').boundingBox()
    for(const n of [9,8]){
      await page.mouse.click(box.x+10,box.y+10)
      await page.waitForFunction(n=>document.querySelectorAll('.tab').length===n,n)
      assert(Math.abs((await second.locator('.closeTab').boundingBox()).x-box.x)<1)
    }
    await page.mouse.move(400,200)
    await page.waitForFunction(()=>document.querySelector('.tab').offsetWidth>100)
    const firstBox=await first.boundingBox()
    await page.mouse.move(firstBox.x+30,20)
    await page.mouse.down()
    await page.mouse.move(firstBox.x+firstBox.width*1.6,20,{steps:10})
    assert(await second.evaluate(el=>el.style.transform.startsWith('translateX(-')&&getComputedStyle(el).transitionProperty==='transform'))
    await page.mouse.up()
    assert(await row.evaluate(el=>!el.classList.contains('reordering')))
    const media=await fs.readFile(path.join(__dirname,'src/media.js'),'utf8')
    const fixture=await context.newPage()
    await fixture.route('https://soundcloud.com/**',r=>r.fulfill({contentType:'text/html',body:'<button class="skipControl__previous"></button><button class="playControl"></button><button class="skipControl__next"></button>'}))
    await fixture.goto('https://soundcloud.com/')
    await fixture.evaluate(()=>document.addEventListener('click',e=>document.title=e.target.className))
    for(const [command,label] of [['previous','skipControl__previous'],['toggle','playControl'],['next','skipControl__next']]){
      await fixture.evaluate('('+media+')("'+command+'")')
      assert.equal(await fixture.title(),label)
    }
    assert.deepEqual(errors,[])
    console.log('PASS home, animated shade, reduced motion, address, tabs, media, compact layout, clock')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
