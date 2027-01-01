'use strict'
const weather=$('weather'),sky=$('weatherLayer'),air=sky.getContext('2d')
const seasons={
  snow:[64,43,['#d3dce6','#eae5da']],
  rain:[98,320,['#84abc9','#b3c6d6']],
  leaves:[26,49,['#c98e55','#c1a55d','#b36948']],
  stars:[14,142,['#f2d69e','#adc6e0']]
}
let flakes=[],weatherFrame=0,lastWeather=0
function syncWeather(){
  const enabled=!gaming&&weather.value&&!document.hidden&&!$('home').hidden&&!motion.matches&&!contrast.matches
  sky.hidden=!enabled
  if(!enabled){
    cancelAnimationFrame(weatherFrame)
    weatherFrame=lastWeather=0
  }else if(!weatherFrame)weatherFrame=requestAnimationFrame(drawWeather)
}
function changeWeather(mode){
  weather.value=mode||''
  flakes=[]
  syncWeather()
}
weather.onchange=()=>{
  if(!privateMode)localStorage.setItem('weather',weather.value)
  changeWeather(weather.value)
}
window.addEventListener('storage',e=>{if(e.key==='weather'&&!privateMode)changeWeather(e.newValue)})

function advanceParticle(p,dt,edge,mode){
  if(p.rest>0){
    p.rest-=dt
    if(!edge||p.rest<=0||p.x<edge.left||p.x>edge.right)return false
    p.y=edge.top
    return true
  }
  p.phase+=dt*2
  const dx=(p.vx+(mode==='leaves'?24:mode==='snow'?9:0)*Math.sin(p.phase))*dt
  const dy=p.vy*dt
  // Intersect the whole step with the top edge, including frames that skip the field.
  if(edge&&p.y<=edge.top&&p.y+dy>=edge.top&&dy>0){
    const hit=p.x+dx*(edge.top-p.y)/dy
    if(hit>=edge.left&&hit<=edge.right){
      p.x=hit
      p.y=edge.top
      p.rest=mode==='rain' ? .22 : mode==='stars' ? .15 : 1.35
      return true
    }
  }
  p.x+=dx
  p.y+=dy
  return p.y<innerHeight+16&&p.x>-24&&p.x<innerWidth+24
}
function drawWeather(now){
  if(now-lastWeather<1000/frameRate-2){weatherFrame=requestAnimationFrame(drawWeather);return}
  const mode=weather.value,[density,speed,colors]=seasons[mode]
  const dt=lastWeather?(now-lastWeather)/1000:0
  lastWeather=now
  if(sky.width!==innerWidth||sky.height!==innerHeight){
    sky.width=innerWidth
    sky.height=innerHeight
    flakes=[]
  }
  const top=$('home').getBoundingClientRect().top
  const field=$('field'),edge=field.hidden?null:field.getBoundingClientRect()
  air.clearRect(0,0,innerWidth,innerHeight)
  air.save()
  const left=Math.ceil(innerWidth/2)
  air.beginPath()
  air.rect(left,top,innerWidth-left,innerHeight)
  air.clip()
  air.beginPath()
  air.rect(0,top,innerWidth,innerHeight)
  if(edge)air.rect(edge.left,edge.top,edge.width,edge.height)
  air.clip('evenodd')
  const count=Math.ceil(density*weatherStrength*Math.min(2,(innerWidth-left)*innerHeight/900000))
  const initial=!flakes.length
  while(flakes.length<count){
    const x=left+Math.random()*(innerWidth-left)
    const limit=edge&&x>=edge.left&&x<=edge.right?edge.top:innerHeight
    flakes.push({x,y:initial?top+Math.random()*(limit-top):top-Math.random()*50,
      vx:mode==='stars'?-88:mode==='rain'?-24:4,vy:speed*(.7+Math.random()*.55),
      phase:Math.random()*6.28,rest:0,color:colors[Math.floor(Math.random()*colors.length)]})
  }
  flakes=flakes.filter(p=>advanceParticle(p,dt,edge,mode)&&p.x>=left)
  for(const p of flakes){
    const x=Math.round(p.x),y=Math.floor(p.y)
    air.fillStyle=p.color
    air.globalAlpha=mode==='rain' ? .38 : .66
    if(p.rest)air.globalAlpha*=Math.min(1,p.rest/(mode==='rain' ? .22 : mode==='stars' ? .15 : .7))
    if(mode==='rain'){
      if(!p.rest)air.fillRect(x,y-9,1,9)
      else{
        const t=1-p.rest/.22
        for(const side of [-1,1])air.fillRect(x+side*Math.round(2+7*t),y-2-Math.round(18*t*(1-t)),2,2)
      }
    }else if(mode==='stars'){
      air.fillRect(x-2,y-3,5,1)
      air.fillRect(x,y-5,1,5)
      for(let i=1;i<=5;i++){air.globalAlpha*=.72;air.fillRect(x+i*2,y-3-i*3,2,2)}
    }else if(mode==='leaves'){
      const d=Math.sin(p.phase)>0?2:-2
      air.fillRect(x-2,y-4,5,3)
      air.fillRect(x+d,y-6,2,2)
      air.fillRect(x-d,y-1,2,1)
    }else{
      const size=p.vy>42?3:2
      air.fillRect(x,y-size,size,size)
    }
  }
  air.restore()
  weatherFrame=requestAnimationFrame(drawWeather)
}
