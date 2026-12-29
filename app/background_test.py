"""Debug WebView2, synthetic media in a disposable profile. Requires ffmpeg."""
import json, subprocess, sys, time
import stage6 as s
from check import js, wait

def probe(method, **params):
    return js('probe:'+method+' '+json.dumps(params))

def select_file(selector, path):
    root=probe('DOM.getDocument')['root']['nodeId']
    node=probe('DOM.querySelector', nodeId=root, selector=selector)['nodeId']
    probe('DOM.setFileInputFiles',nodeId=node,files=[str(path)])

def backgrounds():
    photo=s.root/'portrait.png'
    movie=s.root/'wide.webm'
    bad=s.root/'broken.png'
    bad.write_bytes(b'bad image')
    for path,size,options in [(photo,'240x480',['-frames:v','1']),(movie,'640x240',['-t','1','-c:v','libvpx'])]:
        subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size='+size+':rate=12',*options,str(path)],check=True)
    s.boot()
    s.click('custom')
    wait('sheet.open')
    s.click('showMine')
    wait("!$('importBackground').hidden")
    s.c.front()
    time.sleep(.4)
    x,y=js("(()=>{const r=$('addPhoto').getBoundingClientRect();return [(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio]})()")
    s.c.click(x,y)
    for _ in range(160):
        popup=s.c.u.GetForegroundWindow()
        if popup!=s.c.hwnd and s.c.u.GetAncestor(popup,3)==s.c.hwnd and s.c.u.IsWindowVisible(popup):break
        time.sleep(.05)
    assert popup!=s.c.hwnd and s.c.u.GetAncestor(popup,3)==s.c.hwnd
    s.c.u.PostMessageW(popup,16,0,0)
    time.sleep(.4)
    assert js("!personal&&!gallery.querySelector('button')")
    select_file('#photoFile',photo)
    wait("personal?.height===480&&gallery.querySelector('img')?.naturalWidth>0")
    assert js("canvas.width===shade.width*subdivisions&&columns.length>0&&shadow.data[3]===0&&shadow.data[shade.width*4-1]===255")
    js("cropInputs[0].value=150;cropInputs[2].value=70;cropInputs[0].oninput();true")
    first=js('currentHero')
    select_file('#photoFile',bad)
    wait("!!$('problem').textContent")
    assert js('currentHero')==first
    print('PASS native picker cancel, vertical photo, crop, corrupt file')
    select_file('#videoFile',movie)
    wait("personal?.width===640&&gallery.children.length===2&&!personal.media.paused")
    assert js("personal.media.muted&&personal.media.loop")
    assert js("canvas.width===shade.width*subdivisions&&shadow.data[shade.width*4-1]===255")
    js("weather.value='leaves';weather.onchange();true")
    s.click('applyHero')
    wait("!sheet.open")
    js("run(()=>navigate('"+s.base+"/'));true")
    wait("$('home').hidden&&personal.media.paused&&sky.hidden")
    js("run(()=>create());true")
    wait("!$('home').hidden&&!personal.media.paused&&!sky.hidden")
    s.close()
    movie.rename(s.root/'moved.webm')
    s.boot()
    wait("personal?.width===640&&weather.value==='leaves'")
    s.click('custom')
    wait("sheet.open&&gallery.children.length===2&&!$('cropControls').hidden")
    s.click('removeBackground')
    wait("!personal&&currentHero==='@dawn'&&gallery.children.length===1")
    js("gallery.querySelector('button').click();true")
    wait("personal?.height===480")
    assert js("personal.crop")==[150,50,70]
    s.click('removeBackground')
    wait("!personal&&!gallery.querySelector('button')")
    assert photo.is_file() and (s.root/'moved.webm').is_file()
    print('PASS muted video, visibility, restart without original, weather, removal and preserved originals')
    s.close()
    time.sleep(2)

s.backgrounds=backgrounds
sys.argv=['stage6','backgrounds']
s.main()
