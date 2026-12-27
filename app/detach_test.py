import ctypes, time
import check as c

def drag(x,y):
    c.front()
    scale=c.js('devicePixelRatio')
    pt=c.wt.POINT()
    c.u.ClientToScreen(c.hwnd,ctypes.byref(pt))
    def move(a,b):
        c.u.SetCursorPos(pt.x+round(a*scale),pt.y+round(b*scale))
        time.sleep(.025)
    move(140,20)
    c.u.mouse_event(2,0,0,0,0)
    try:
        positions=[]
        for i in range(1,21):
            move(140+(x-140)*i/20,20+(y-20)*i/20)
            if y>100 and i in (12,19):
                target=c.u.GetForegroundWindow()
                rect=c.wt.RECT()
                assert target!=c.hwnd and c.u.IsWindowVisible(target)
                c.u.GetWindowRect(target,ctypes.byref(rect))
                positions.append(rect.top)
        if positions:assert positions[1]>positions[0]
    finally:
        c.u.mouse_event(4,0,0,0,0)

if __name__=='__main__':
    try:
        c.start('--private')
        c.visit('/a')
        c.js("history.pushState(null,'','#kept');document.body.innerHTML='<input>';document.querySelector('input').value='kept';true",'site1')
        c.js("run(create);true")
        c.wait('tabs.length===2')
        drag(380,20)
        c.wait('tabs[0].id===2')
        drag(380,20)
        c.wait('tabs[0].id===1')
        c.js('run(()=>choose(tabs[0]));true')
        c.wait('active.id===1')
        drag(180,170)
        c.wait('tabs.length===1&&active.id===2')
        c.wait('tabs.length===1&&active.id===1&&privateMode','panel1')
        assert c.js("document.querySelector('input').value==='kept'&&location.hash==='#kept'",'site1')
        c.js("run(create);true",'panel1')
        c.wait('active.id===3','panel1')
        assert c.js('active.id===2')
        c.js("run(async()=>{await closeTab(active);await closeTab(active)});true",'panel1')
        time.sleep(.4)
        c.click(260,60)
        c.ctrl(87)
        assert c.p.wait(timeout=6)==0
        print('PASS')
    finally:
        if hasattr(c,'p') and c.p.poll() is None:c.p.kill()
