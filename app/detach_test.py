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
        time.sleep(.45)
        # Drag the detached window by its only tab, back onto the original strip.
        pt=c.wt.POINT()
        c.u.ClientToScreen(c.hwnd,ctypes.byref(pt))
        scale=c.js('devicePixelRatio')
        start=c.wt.POINT()
        c.u.ClientToScreen(c.u.GetForegroundWindow(),ctypes.byref(start))
        x,y=start.x+round(150*scale),start.y+round(20*scale)
        c.u.SetCursorPos(x,y)
        time.sleep(.1)
        c.u.mouse_event(2,0,0,0,0)
        try:
            for i in range(1,21):
                c.u.SetCursorPos(round(x+(pt.x+340*scale-x)*i/20),round(y+(pt.y+20*scale-y)*i/20))
                time.sleep(.025)
            # Repeatedly dock and tear off without releasing the same press.
            for _ in range(3):
                c.wait('tabs.length===2&&active.id===1')
                assert c.u.GetAsyncKeyState(1)&0x8000
                c.u.SetCursorPos(pt.x+round(340*scale),pt.y+round(150*scale))
                c.wait('tabs.length===1&&active.id===2')
                c.wait('active?.id===1','panel1')
                time.sleep(.12)
                c.u.SetCursorPos(pt.x+round(340*scale),pt.y+round(20*scale))
            c.wait('tabs.length===2&&active.id===1')
        finally:
            c.u.mouse_event(4,0,0,0,0)
        c.wait('tabs.length===2&&active.id===1')
        assert c.js("document.querySelector('input').value==='kept'&&location.hash==='#kept'",'site1')
        time.sleep(.25)
        # Repeat from the original window with an empty tab and an unsent query.
        c.js("run(async()=>{await choose(tabs.find(t=>t.id===2));moveTab(active,0);$('query').value=active.query='draft'});true")
        c.wait('active.id===2&&tabs[0].id===2')
        c.u.SetCursorPos(pt.x+round(150*scale),pt.y+round(20*scale))
        time.sleep(.1)
        c.u.mouse_event(2,0,0,0,0)
        try:
            for y in (28,40,65,125):
                c.u.SetCursorPos(pt.x+round(150*scale),pt.y+round(y*scale))
                time.sleep(.04)
            c.wait("active?.id===2&&$('query').value==='draft'",'panel1')
            c.u.SetCursorPos(pt.x+round(150*scale),pt.y+round(20*scale))
            c.wait("active.id===2&&tabs.length===2&&$('query').value==='draft'")
        finally:
            c.u.mouse_event(4,0,0,0,0)
        time.sleep(.25)
        c.js('run(()=>moveTab(tabs.find(t=>t.id===1),0));true')
        c.wait('tabs[0].id===1')
        time.sleep(.3)
        drag(180,170)
        c.wait('tabs.length===1&&active.id===2')
        c.wait('active?.id===1','panel1')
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
