const pixelScenes=new Map([
  ['@beacon','Seaside Lighthouse'],
  ['@neon','Neon Rain'],
  ['@petals','Cherry Blossoms in the Wind'],
  ['@sand','Singing Dunes'],
  ['@orbit','Saturn’s Rings'],
  ['@grove','Firefly Forest'],
  ['@flight','Above the Clouds'],
  ['@cabin','Snow Outside the Window'],
  ['@rail','The Last Train'],
  ['@reef','Jellyfish in the Deep'],
  ['@midnight','Midnight'],
  ['@lift','Cable Car'],
  ['@globe','Snow Globe'],
  ['@mill','Sunflowers'],
])
function paintScene(c,id,t){
  const {sin,cos,round,sqrt}=Math
  const wrap=(v,n)=>((v%n)+n)%n
  function box(x,y,w,h,color){
    c.fillStyle=color
    c.fillRect(round(x),round(y),round(w),round(h))
  }
  function disc(x,y,r,color){
    for(let i=-r;i<=r;i++){
      const d=round(sqrt(r*r-i*i))
      box(x-d,y+i,2*d+1,1,color)
    }
  }
  function sky(a,b,d){
    const g=c.createLinearGradient(0,0,0,155)
    g.addColorStop(0,a);g.addColorStop(.68,b);g.addColorStop(1,d)
    box(0,0,160,192,g)
  }
  function stars(color){
    for(let i=1;i<96;i++){
      c.globalAlpha=.58+.4*sin(i*7+1.7*t)
      box(i*73%160,i*i*17%119+i%13,i%19===0?2:1,1,color)
    }
    c.globalAlpha=1
  }
  function ridge(y,h,k,color){
    for(let x=0;x<160;x++){
      const top=y+h*(.62*sin(x*.053+k)+.29*sin(x*.129+k*3)+.09*sin(x*.31))
      box(x,top,1,194-top,color)
    }
  }
  function water(y,a,b,glow){
    box(0,y,160,192-y,a)
    for(let i=0;i<100;i++){
      const row=y+i*19%(192-y),d=sin(i*12+t*1.7)
      box(wrap(i*47+6*d,175)-15,row,5+i%14,1,b)
      if(i%3===0)box(68+10*d+i%11,row,4+4*sin(t+i),1,glow)
    }
  }
  function pine(x,y,h,color){
    box(x-1,y-h,3,h,color)
    for(let j=1;j<h*.88;j++){
      const w=j*.24*(1-(j%10)*.055)
      box(x-w,y-h+j,2*w+1,1,color)
    }
  }
  function clouds(color){
    for(let i=0;i<12;i++){
      const x=wrap(i*73+t*(2+i%4),230)-47,y=42+i*31%107
      box(x,y,38,2,color);box(x+7,y-3,24,3,color);box(x+12,y-6,11,3,color)
    }
  }
  const dark='#101427',cream='#ffefbc'
  function sparkle(x,y,r,color){
    box(x-r,y,r*2+1,1,color);box(x,y-r,1,r*2+1,color)
    box(x-1,y-1,3,3,color);box(x,y,1,1,'#ffffff')
  }
  function snow(n=97){
    for(let i=1;i<=n;i++){
      const speed=6+i%15
      const y=wrap(i*29+t*speed,196)-2
      const x=wrap(i*67+4*sin(i+t*.8)+y*.14,163)-2
      box(x,y,i%4?1:2,i%4?1:2,i%3?'#effbffb5':'#ffffff')
    }
  }
  function bulb(x,y,k){
    const color=['#ff716e','#ffdf81','#8ff9ed','#ffa3ce'][k%4]
    c.globalAlpha=.73+.27*cos(k*8+t*3)
    disc(x,y,4,color+'30');disc(x,y,2,color+'80')
    box(x,y,1,2,cream)
    c.globalAlpha=1
  }
  function fir(x,y,h){
    box(x-2,y-h,5,h,'#442d3a')
    for(let k=0;k<5;k++){
      const len=round(h*(.24+k*.026)),base=y-h+round(h*k*.15)
      for(let j=0;j<len;j++){
        const w=round(j*(.44+k*.1)+sin(j*3)*.65)
        box(x-w,base+j,w*2+1,1,'#0e243e')
        box(x-w,base+j,w+1,1,'#45698c')
        if(j<len*.76)box(x+1,base+j,w,1,'#234364')
        if(j<len*.62)box(x-w,base+j,1+round(w*.56),1,'#c6ebff')
        if(j<len*.37)box(x,base+j,w,1,'#85b9da')
      }
    }
  }
  function chalet(x,y,size){
    const w=size,h=round(w*.58)
    box(x-w,y-h,w*2,h,'#69394c')
    box(x-w+2,y-h,w-3,h,'#99505b')
    box(x+w*.5,y-h*2,4,h,'#67384a')
    for(let j=0;j<=w+2;j++){
      box(x-j,y-h*2+j*.64,2*j+1,4,'#352749')
      box(x-j,y-h*2+j*.64-2,2*j+1,3,'#ecf5ff')
    }
    for(const k of [-.6,.38]){
      box(x+k*w,y-h*.55,w*.24,h*.47,'#f7984a')
      box(x+k*w+1,y-h*.55,1,h*.35,cream)
    }
    box(x-2,y-h*.53,4,h*.53,'#392c44')
  }
  if(id==='@midnight'){
    sky('#100d29','#492971','#ff815e');stars('#eadcff')
    for(let k=0;k<4;k++){
      const p=wrap(t*.29+k*.27,1),x=[34,102,67,132][k],y=[64,82,38,47][k]
      const color=['#ffca73','#ee76ca','#89f5fc','#ff8186'][k]
      if(p<.24){box(x,128+(y-128)*p/.24,1,7,cream);continue}
      const u=(p-.24)/.76
      for(let j=0;j<26;j++){
        const a=j*Math.PI/13,r=(23+j%3*5)*(1-(1-u)**3)
        for(let l=0;l<4;l++){
          c.globalAlpha=(1-u)*(1-l*.22)
          const d=r*(1-l*.07)
          box(x+cos(a)*d,y+sin(a)*d+19*u*u,j%2?1:2,2,l?color:cream)
        }
      }
      c.globalAlpha=1
    }
    for(let i=0;i<19;i++){
      const h=12+i*13%36
      box(i*9,153-h,9,h,'#221b40')
      for(let j=0;j<h-5;j+=5)box(i*9+2,156-h+j,2,2,j%3?cream:'#b87bb3')
    }
    box(52,103,30,51,'#341d39');box(56,101,22,55,'#863d46')
    for(let j=0;j<34;j++)box(67-j*.52,72+j,j+1,1,'#192141')
    sparkle(67,74,3,cream)
    for(let j=0;j<4;j++)box(57+j*6,134,3,14,cream)
    disc(67,117,13,'#401837');disc(67,117,11,'#ffecab')
    for(let i=0;i<12;i++)box(67+9*cos(i*Math.PI/6),117+9*sin(i*Math.PI/6),1,1,dark)
    box(67,109,1,9,dark);box(65,111,2,6,dark)
    water(152,'#201432','#663263','#fcbc79');snow(40)
  }else if(id==='@lift'){
    sky('#324980','#f8a395','#ffe7b0');disc(84,75,24,cream);clouds('#ffc4b585')
    for(let i=0;i<3;i++)for(let x=0;x<160;x++){
      const q=wrap(x+24*i,78)-39
      const y=84+i*26+Math.abs(q)*1.13+sin(x*.5)*2
      box(x,y,1,192-y,q>0?['#957599','#535782','#263b60'][i]:['#ffe7df','#f3cce4','#809cc5'][i])
      if(q>0)box(x,y,1,4+12*Math.abs(sin(x*.35)),'#ffdfd8')
    }
    for(let i=0;i<26;i++)pine(i*7,197,28+sin(i*4)*12,'#132943')
    for(let x=0;x<160;x++)box(x,43+x*.36,1,2,dark)
    for(let i=0;i<3;i++){
      const x=wrap(i*83+t*9,249)-33,y=43+x*.36
      box(x,y,2,13,dark);box(x-5,y,11,2,dark)
      box(x-13,y+11,27,22,'#551c40');box(x-12,y+12,25,18,'#d43540')
      box(x-14,y+10,29,3,'#ffe8df')
      for(let j=0;j<3;j++){box(x-10+7*j,y+14,6,9,dark);box(x-10+7*j,y+14,2,8,'#718bbc')}
      box(x-11,y+25,23,1,cream)
    }
    snow(55)
  }else if(id==='@globe'){
    sky('#291633','#8d3540','#441e30')
    for(let i=0;i<32;i++)disc(i*47%160,i*73%137,3+i%7,'#ffcc6c30')
    box(0,152,160,40,'#58242a')
    for(let i=0;i<70;i++)box(i*31%160,154+i*17%40,12,1,'#a04a3044')
    disc(68,94,58,'#bde6ec');disc(68,94,56,'#244974')
    disc(80,76,15,'#f8eabd')
    for(let y=30;y<=55;y++){
      const x=round(sqrt(3025-y*y))
      box(68-x,94+y,2*x+1,1,'#d5e8ff')
    }
    for(let i=0;i<4;i++)fir(32+i*21,121,37+13*sin(i))
    chalet(68,128,22)
    for(let i=1;i<96;i++){
      const y=wrap(i*13+t*(8+i%6),108)-54,x=i*23%107-53+3*sin(i+t)
      if(x*x+y*y<2800)box(68+x,94+y,1,2,'#ffffffd9')
    }
    for(let y=-46;y<0;y++){
      const x=sqrt(2601-y*y)
      box(68-x,94+y,4,1,'#ffffff88');box(68+x,94+y,2,1,'#ffffff55')
    }
    sparkle(31,59,5,'#fffbed');box(28,139,80,17,'#301c2c');box(24,153,88,7,'#231727')
    box(27,140,82,3,'#ffbf68');box(40,146,56,4,'#a55433')
    for(let i=0;i<11;i++)bulb(i*15,171+5*cos(i),i)
  }else if(id==='@mill'){
    sky('#2279a2','#f8cc85','#f8e48f');clouds('#fff8d8')
    ridge(119,18,3,'#62915d');ridge(137,15,5,'#a6b63e')
    for(let i=0;i<47;i++)box(55-i*.18,82+i,24+i*.36,1,'#ffe4b2')
    box(65,116,7,13,'#673939')
    for(let j=0;j<20;j++)box(67-j,66+j,j*2+1,1,'#aa4030')
    for(let k=0;k<4;k++){
      const a=t*.45+k*Math.PI/2
      for(let j=1;j<43;j++)for(let l=0;l<(j>12?8:2);l++)
        box(67+j*cos(a)-l*sin(a),86+j*sin(a)+l*cos(a),2,2,l===0||j%7===0?'#683b36':'#fff7dd')
    }
    disc(67,86,4,'#452e2a')
    ridge(153,12,1,'#4b7028')
    for(let j=0;j<42;j++){
      const x=j*43%164+sin(j+t*2)*2,y=143+j*67%47
      box(x,y,2,20,'#284d22');disc(x,y,3+j%5,'#ffbc23');disc(x,y,2+j%3,'#693319')
    }
  }else if(id==='@beacon'){
    sky('#263461','#f77a64','#ffd081')
    disc(78,98,22,cream);clouds('#ffe9bc57')
    ridge(130,9,3,'#965277')
    water(129,'#443e6a','#8e5774','#ffbc75')
    for(let x=0;x<78;x++)box(x,122+Math.max(0,x-45)*1.3+3*sin(x*.4),1,80,dark)
    for(let i=0;i<44;i++)box(39-i*.08,81+i,10+i*.16,1,i%20<10?'#f6dcc0':'#b24247')
    for(let i=0;i<3;i++){box(42,86+i*12,3,5,dark);box(43,87+i*12,1,3,cream)}
    for(let x=36;x<=52;x+=4)box(x,76,1,5,dark)
    box(36,76,17,1,dark)
    box(36,80,16,3,dark);box(38,70,12,10,dark);box(40,72,8,7,cream)
    for(let i=0;i<7;i++)box(44-i,64+i,2*i+1,1,dark)
    const sweep=cos(t*.84)
    for(let i=0;i<108;i++)box(44+i,75+sweep*i*.32-i*.09,1,2+i*.18,'#fff5b735')
    disc(44,75,3,'#fffddf')
  }else if(id==='@neon'){
    sky('#0e0e35','#992783','#ff8876')
    disc(74,76,25,'#ffb48e')
    for(let i=0;i<7;i++)box(48,76+i*4,52,1+i/5,'#982377')
    for(let k=0;k<3;k++)for(let i=0;i<12;i++){
      const x=i*16-7*k,y=99+18*k-((i*37+k*13)%49)
      box(x,y,15,170-y,['#58326a','#272553','#13132e'][k])
      box(x+6,y-9,1,10,'#33204e')
      for(let j=0;j<20;j++)if((j*7+i)%9<4)box(x+2+j%3*4,y+4+5*Math.floor(j/3),2,2,(i+j)%3?'#fab081':'#54dfff')
    }
    water(154,'#171735','#573572','#ff78bb')
    for(let i=0;i<48;i++){
      const x=27+i%6*19+3*cos(t*2+i)
      box(x,155+i*7%36,3+i%5,1,i%3?'#49dcff70':'#f941a7aa')
    }
    box(17,42,19,110,dark);box(25,49,13,51,'#f941a7');box(27,51,9,47,'#481c54')
    for(let i=0;i<4;i++){box(29,55+i*11,5,1,'#ffbfed');box(30,53+i*11,1,8,'#ffbfed');box(29,58+i*11,5,1,'#ffbfed')}
    for(let i=0;i<92;i++){
      const y=wrap(i*71+t*(82+i%7*9),209)-12
      box(i*43%164-y*.04,y,1,3+i%7,'#adceff66')
    }
  }else if(id==='@petals'){
    sky('#8e6199','#ffb8ac','#fff0bc')
    disc(77,84,24,'#fff7d1')
    ridge(114,17,0,'#aa6789');ridge(127,10,3,'#713c60')
    water(135,'#803959','#bb6a79','#ffd4ad')
    for(const x of [44,90]){box(x,91,6,57,'#381832');box(x,96,3,44,'#be3d3b')}
    box(32,90,75,5,'#9b2936');box(37,103,64,4,'#712039');box(66,94,6,10,'#712039')
    for(let x=-42;x<=42;x++)box(69+x,88-x*x*.003,1,4,'#381832')
    for(const x of [55,83]){
      box(x,107,1,14,dark);disc(x,115,5,'#c53038');disc(x,115,3,'#ffb353')
      box(x-1,113,2,5,cream);box(x-2,120,5,1,dark)
    }
    for(let i=0;i<90;i++)box(i,66-i*.44+4*sin(i*.08),2,10-i*.1,'#391a36')
    for(let i=0;i<67;i++)disc(i*37%102-11,44-i*37%102*.32+13*sin(i*12),5+i%7,['#ac4269','#e77991','#ffb3bb'][i%3])
    for(let i=0;i<51;i++){
      const y=wrap(i*43+t*(7+i%9),196)
      box(wrap(i*71+y*.45+6*sin(i+t),160),y,2,1.5+sin(i+3*t),'#ffe3df')
    }
  }else if(id==='@sand'){
    sky('#531d54','#eb6043','#ffc54d')
    disc(61,89,32,'#ffda79')
    for(let i=0;i<4;i++){
      const x=9+i*36,h=24+i%2*14
      for(let j=0;j<h;j++){box(x-j,129-h+j,j,1,'#b74531');box(x,129-h+j,j*.65+1,1,'#672238')}
    }
    for(let i=0;i<4;i++)for(let x=0;x<160;x++){
      const y=128+i*20+sin(x*.037+i*3+t*.12)*12
      box(x,y,1,90,['#f6a442','#d7612d','#913232','#431d35'][i])
      box(x,y,1,2+2*cos(x*.037+i*3+t*.12),'#ffdf8960')
    }
    for(let i=0;i<67;i++)box(wrap(i*43+t*(10+i%15),164),125+i*13%65+3*sin(i+t),2+i%4,1,'#ffdb814f')
    for(let i=0;i<5;i++){
      const x=wrap(i*15+t*4,202)-20,y=52+9*sin(i)+5*cos(t*.5)
      box(x,y,2,1,dark);box(x-2,y+sin(t*4+i)*2,2,1,dark);box(x+2,y+sin(t*4+i)*2,2,1,dark)
    }
  }else if(id==='@orbit'){
    sky('#080e29','#442668','#e16f8a');stars('#ffe3f9')
    for(let layer=0;layer<2;layer++){
      if(layer)for(let y=-34;y<=34;y++){
        const d=round(sqrt(1156-y*y))
        const j=round(13+3*sin(y*.4+t*.22)+y*.3)
        box(66-d,83+y,2*d+1,1,['#ffa789','#ffcc9e','#f09088','#bf6185'][j%4])
        box(66+d*.44,83+y,d*.56,1,'#652e7099')
      }
      for(let i=0;i<240;i++){
        const a=i*Math.PI/240,r=layer?1:-1
        for(const [w,color] of [[62,'#ffc397'],[58,'#fac7c6'],[54,'#bc81b9']]){
          const x=w*cos(a)
          box(66+x,83-x*.32+r*w*.21*sin(a),1,2,color)
        }
      }
    }
    const mx=66+53*cos(t*.35),my=83+25*sin(t*.35)-16*cos(t*.35)
    disc(mx,my,5,'#a55883');disc(mx-1,my-1,4,cream)
    disc(mx-2,my,1,'#e3a58b');box(mx,my-3,2,1,'#e3a58b')
    for(let i=0;i<3;i++){
      const x=190-wrap(t*45+i*81,300)
      box(x,28+i*23-x*.25,10,1,'#ffeede88');box(x,28+i*23-x*.25,2,2,cream)
    }
    ridge(153,17,3,'#562d64');ridge(165,20,1,dark)
  }else if(id==='@grove'){
    sky('#062133','#398e81','#9ecc74')
    disc(68,76,18,'#dbffc8')
    for(let k=0;k<3;k++)for(let i=0;i<15;i++){
      const x=i*13+k*7
      pine(x,145+k*15,38+Math.abs(x-66)*1.3+sin(i*5)*17,['#286560','#17414a','#0d2937'][k])
    }
    ridge(154,13,1,'#09242d')
    for(let i=0;i<9;i++){
      const x=13+15*i,y=159+10*sin(i*7)
      box(x,y,2,7,'#77c8af');disc(x,y,3,'#ec8260')
      box(x-4,y,9,2,'#ffbd79');box(x-1,y-2,2,1,cream)
    }
    for(let i=0;i<56;i++){
      const x=wrap(i*41+sin(t*.72+i)*9,160),y=78+i*17%99+7*cos(i*8+t)
      c.globalAlpha=.55+.45*sin(i+t*2)
      disc(x,y,4,'#ebff5626');disc(x,y,2,'#eeff773f');box(x,y,1+i%2,2,'#f7ff96')
    }
    c.globalAlpha=1
  }else if(id==='@flight'){
    sky('#29558f','#f7a792','#ffe3b2')
    disc(99,103,19,cream);clouds('#fff8d891')
    for(let j=0;j<3;j++)for(let i=0;i<17;i++)disc(wrap(i*17+t*(j+1),208)-24,150+17*j+11*sin(i),21,['#ffe3bc','#f9af99','#b77191'][j])
    for(const [x,y,r] of [[95,61,9],[24,110,7],[56,84,24]]){
      const cy=y+5*sin(t*.46+x),cx=x+3*cos(t*.35+y)
      for(let j=-r;j<=r;j++){
        const d=round(sqrt(r*r-j*j)*(j>0?1-j/r*.4:1))
        box(cx-d,cy+j,2*d+1,1,'#ad324d');box(cx-d*.72,cy+j,d*1.32,1,cream);box(cx-d*.34,cy+j,d*.65,1,'#ff7146')
      }
      for(const side of [-1,1])box(cx+side*r*.16,cy+r,1,6,dark)
      box(cx-r*.18,cy+r-2,r*.36,4,dark);box(cx-r*.12,cy+r+2,r*.24,3,'#ffa54d');box(cx-r*.17,cy+r+5,r*.34,5,'#63354a')
      box(cx-r*.17,cy+r+5,r*.34,1,'#ffc586')
    }
  }else if(id==='@cabin'){
    sky('#192140','#6a7bac','#ffc8ae')
    disc(87,58,16,'#fff5e3');ridge(99,24,2,'#465780')
    for(let i=0;i<12;i++)pine(i*15,146,56+25*sin(i*6.8),'#233055')
    ridge(146,7,1,'#d7e4f5')
    box(37,117,51,29,'#442d46');box(43,96,7,24,'#432d44')
    for(let i=0;i<26;i++){box(32+i,120-i,61-2*i,4,'#60374b');box(30+i,116-i,64-2*i,4,'#ffefdf')}
    for(const x of [43,71]){box(x,126,11,12,'#fc9942');box(x+2,127,7,10,cream);box(x+5,126,1,12,dark);box(x,131,11,1,dark)}
    box(58,126,9,20,dark)
    for(let i=0;i<11;i++)bulb(32+i*6,97+5*Math.abs(i-5),i)
    fir(108,158,66);fir(20,163,43)
    for(let i=0;i<49;i++)box(58+i*.5+7*sin(i*.13),146+i,9+i*.7,1,'#b9bfe1')
    for(let i=0;i<9;i++){const h=wrap(i*7+t*6,63);disc(46+h*.32+4*sin(h*.16-t),94-h,2+round(h/12),'#ffe6df4a')}
    for(let i=0;i<118;i++)box(wrap(i*71+5*sin(i+t),160),wrap(i*29+t*(7+i%14),192),1+i%2,1+i%2,'#fff9eecc')
  }else if(id==='@rail'){
    sky('#392a62','#f17465','#ffc078');disc(69,95,28,cream);clouds('#80385b55')
    ridge(129,13,3,'#843751');ridge(149,17,1,'#4e2948')
    box(0,127,160,5,dark)
    for(let x=0;x<160;x+=32){box(x,130,5,58,dark);for(let j=0;j<13;j++){box(x+j,144-j,3,2,dark);box(x-j,144-j,3,2,dark)}}
    for(let i=0;i<5;i++){
      const x=wrap(t*19-i*39,390)-40
      box(x,111,37,15,dark);box(x+1,109,33,3,'#58304d');box(x,120,37,2,'#e84044')
      for(let j=0;j<5;j++)box(x+3+6*j,113,4,5,cream)
      if(!i)box(x+34,114,4,5,'#fff9d8')
    }
    ridge(175,9,2,dark)
    for(const x of [18,116]){
      box(x,75,3,112,dark);box(x-6,80,15,2,dark)
      for(const j of [-5,6]){box(x+j,77,2,4,dark);box(x+j,77,2,1,'#ffc078')}
    }
    for(let x=0;x<160;x++)box(x,81+9*sin(wrap(x-18,98)*Math.PI/98),1,1,dark)
  }else{
    sky('#158599','#12396c','#101334')
    for(let i=0;i<6;i++)for(let y=0;y<125;y++)box(i*36+sin(t*.5+i)*6-y*.38,y,7+y*.08,1,'#a8fff411')
    for(let i=0;i<70;i++)box(i*43%160+3*sin(t+i),191-wrap(i*37+t*(2+i%6),192),1,2,'#a5efffa6')
    for(const [x,y,r] of [[28,117,10],[102,59,12],[66,83,23]]){
      const phase=t*1.7+x,cy=y+7*sin(phase*.5),cx=x+4*cos(phase*.35)
      for(let j=-3;j<=3;j++)for(let k=0;k<r*(2.3+.6*cos(j));k++)box(cx+j*r*.23+sin(k*.15+phase+j)*3,cy+k,1,1,j%2?'#fa96e0aa':'#6fe8ffbb')
      for(let j=0;j<r;j++){
        const w=sqrt(r*r-j*j)*(1+.09*sin(phase))
        box(cx-w,cy-j,w*2,1,j>r*.7?'#ffc9ef':j<3?'#ff8fd8':'#e57cddcc')
      }
      for(let i=-2;i<=2;i++)disc(cx+i*r*.35,cy,round(r*.14),'#ffbcec')
    }
    ridge(175,12,1,'#0c1530')
    for(let i=0;i<21;i++)for(let j=0;j<20+i*17%32;j++){
      const x=i*8+sin(t+i+j*.17)*j*.12
      box(x,192-j,2,2,'#091734')
      if(j%6===0)box(x-(j%12?3:0),190-j,5,3,'#112752')
    }
  }
}
