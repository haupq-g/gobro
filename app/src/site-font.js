if (window === window.top && /^https?:$/.test(location.protocol)) {
  document.addEventListener('DOMContentLoaded', () => {
    if (document.contentType !== 'text/html' || !document.head) return
    const style = document.createElement('style')
    style.textContent = `
      @font-face {
        font-family: "Gobro Manrope";
        src: local("Manrope"),url("data:font/ttf;base64,__MANROPE__") format("truetype");
        font-weight: 200 800;
        font-display: swap;
      }
      :is(body,main,article,section,header,footer,nav,aside,div,p,span,a,li,blockquote,
          h1,h2,h3,h4,h5,h6,td,th,label,button,select,textarea,input:not([type=password])):not(
          :is(pre,code,kbd,samp,[class*="icon" i],[class*="monaco"],[class*="CodeMirror"],[class*="fa-"]) *,
          [class*="icon" i],[class*="fa-"],[aria-hidden=true],[contenteditable]) {
        font-family: "Gobro Manrope", sans-serif !important;
      }`
    document.head.append(style)
  }, {once:true})
}
