"""Local favicon loading, native discovery, persistence and private isolation."""
import struct, tempfile, time, zlib
from pathlib import Path
import check as c
import stage6 as s
from check import js, wait

def chunk(kind,data):
    return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data))

PNG=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',32,32,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+b'\xff\x80\0'*32)*32))+chunk(b'IEND',b'')
handler=c.Local.do_GET

def serve(self):
    if self.path in ('/favicon.ico','/custom-icon.png'):
        self.seen.append(self.path)
        self.send_response(200)
        self.send_header('Content-Type','image/png')
        self.end_headers()
        self.wfile.write(PNG)
    elif self.path=='/icons':
        self.send_response(200)
        self.send_header('Content-Type','text/html')
        self.end_headers()
        self.wfile.write(b'<title>Icons</title><link rel="icon" href="/custom-icon.png">')
    else:handler(self)

c.Local.do_GET=serve

if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='gobro-icons-',ignore_cleanup_errors=True) as tmp:
        s.root=Path(tmp)
        try:
            s.boot()
            assert js("active.icon.dataset.icon==='home'&&getComputedStyle(active.icon).backgroundImage==='none'")
            js("$('links').append(siteButton("+repr(c.base)+",'Fixture'));true")
            wait("!!$('links').lastChild.querySelector('svg')")
            assert '/favicon.ico' not in c.Local.seen
            assert js("!$('links').lastChild.querySelector('i').textContent")
            js("$('links').append(siteButton('http://127.0.0.1:1','Missing'));true")
            wait("!!$('links').lastChild.querySelector('svg')")
            assert js("!$('links').lastChild.querySelector('i').textContent")
            print('PASS local placeholders without background requests')
            js("run(()=>navigate("+repr(c.base+'/icons')+"));true")
            wait("active.title==='Icons'&&!active.busy")
            wait("!!favicons["+repr(c.base)+"]")
            assert '/custom-icon.png' in c.Local.seen
            saved=js("favicons["+repr(c.base)+"]")
            wait("active.icon.querySelector('img')?.src==="+repr(saved))
            assert js("active.icon.querySelector('img').getBoundingClientRect().width===16")
            assert not js("active.icon.querySelector('img').draggable")
            js("active.pinned=true;draw(active);true")
            assert js("active.icon.querySelector('img').src")==saved
            js("run(()=>create());true")
            wait("!active.url&&active.icon.dataset.icon==='home'")
            assert js("!active.icon.querySelector('img')&&tabs[0].icon.querySelector('img').src")==saved
            assert js("JSON.parse(localStorage.getItem('favicons'))["+repr(c.base)+"]")==saved
            s.close()
            s.boot()
            assert js("favicons["+repr(c.base)+"]")==saved
            js("$('links').append(siteButton("+repr(c.base)+"));true")
            wait("!!$('links').lastChild.querySelector('img')")
            assert js("$('links').lastChild.querySelector('img').src")==saved
            js("run(()=>navigate("+repr(c.base+'/icons')+"));true")
            wait("active.title==='Icons'&&!active.busy&&!!active.icon.querySelector('img')")
            assert js("active.icon.querySelector('img').src")==saved
            js("rememberFavicon('https://invalid.test','javascript:alert(1)');true")
            assert not js("!!favicons['https://invalid.test']")
            js("for(let i=0;i<110;i++)rememberFavicon('https://'+i+'.test',"+repr(saved)+");true")
            assert js('Object.keys(favicons).length')==100
            print('PASS native favicon, restart cache, invalid data rejection and cache limit')
            s.close()
            s.boot('P',True)
            js("rememberFavicon("+repr(c.base)+","+repr(saved)+");true")
            assert js("localStorage.getItem('favicons')") is None
            assert js("favicons["+repr(c.base)+"]")==saved
            s.close('P')
            s.boot('P',True)
            assert not js("!!favicons["+repr(c.base)+"]")
            print('PASS tab icons, pinned and new tabs, restart cache and private isolation')
            s.close('P')
        finally:
            for name in list(s.windows):s.close(name)
            time.sleep(1)
