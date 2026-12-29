use serde_json::{Value,json};
use std::cell::RefCell;
use windows::{core::{HSTRING,w},Win32::{
    Foundation::{HWND,LPARAM,LRESULT,WPARAM},
    Graphics::Gdi::*,
    UI::{Shell::{SetWindowSubclass,DefSubclassProc},WindowsAndMessaging::*},
}};

struct Picker {
    list:HWND, panel:tauri::Webview, site:tauri::Webview, tab:u32, token:u32, font:HFONT,
}
// Only the foreground window can own the non-activating list.
thread_local!{static PICKER:RefCell<Option<Picker>>=const{RefCell::new(None)};}

pub fn hide(owner:&str){
    let picker=PICKER.with_borrow_mut(|p|p.take_if(|p|p.panel.label()==owner));
    if let Some(p)=picker{unsafe{
        let _=p.site.eval("window.gobroPicker=false");
        let _=DestroyWindow(p.list);
        let _=DeleteObject(p.font.into());
    }}
}

fn pick(p:&Picker,index:isize){
    let (panel,tab,token)=(p.panel.clone(),p.tab,p.token);
    // WebView2 blocks synchronous calls during AcceleratorKeyPressed.
    std::thread::spawn(move||{
        let _=super::deliver(&panel,tab,&json!({"loginPick":index,"token":token}));
    });
}

unsafe extern "system" fn mouse(hwnd:HWND,msg:u32,w:WPARAM,l:LPARAM,_:usize,_:usize)->LRESULT{
    unsafe{
        if msg==WM_LBUTTONDOWN||msg==WM_LBUTTONDBLCLK{
            let hit=SendMessageW(hwnd,LB_ITEMFROMPOINT,None,Some(l)).0;
            if hit>>16==0{
                PICKER.with_borrow(|p|{
                    if let Some(p)=p && p.list==hwnd{pick(p,hit)}
                });
            }
            return LRESULT(0)
        }
        DefSubclassProc(hwnd,msg,w,l)
    }
}

pub fn key(label:&str,k:u32,down:bool)->bool{
    if !matches!(k,13|27|38|40){return false}
    PICKER.with_borrow(|p|unsafe{
        let Some(p)=p else{return false};
        if label!=format!("site{}",p.tab){return false}
        if down{
            let index=SendMessageW(p.list,LB_GETCURSEL,None,None).0;
            if k==13||k==27{
                pick(p,if k==13{index}else{-1});
            }else{
                let count=SendMessageW(p.list,LB_GETCOUNT,None,None).0;
                if count>0{
                    let next=(index+if k==40{1}else{-1}).rem_euclid(count);
                    SendMessageW(p.list,LB_SETCURSEL,Some(WPARAM(next as usize)),None);
                }
            }
        }
        true
    })
}

pub fn show(panel:&tauri::Webview,site:&tauri::Webview,tab:u32,value:&Value)->super::Result<()>{
    let window=panel.window();
    let parent=window.hwnd()?;
    if unsafe{GetForegroundWindow()}!=parent{return Ok(())}
    let rows=value["rows"].as_array().filter(|v|!v.is_empty()).ok_or("Нет логинов")?;
    let scale=window.scale_factor()?;
    let px=|n:f64|(n*scale).round() as i32;
    let pos=site.position()?;
    let size=site.size()?;
    let rect=&value["rect"];
    let coord=|i:usize|rect[i].as_i64().unwrap_or(-1).clamp(-100000,100000) as i32;
    let width=px(320.).min(size.width as i32);
    let line=px(32.);
    let left=coord(0).clamp(0,size.width as i32-width);
    let below=coord(2)+px(4.);
    let above=coord(1)-px(4.);
    let space=above.max(size.height as i32-below);
    if space<line+2{return Ok(())}
    let height=line*(rows.len().min(5) as i32).min((space-2)/line)+2;
    let top=if below+height<=size.height as i32{below}else{above-height};
    if top<0||top+height>size.height as i32{return Ok(())}
    if let Some(owner)=PICKER.with_borrow(|p|p.as_ref().map(|p|p.panel.label().to_owned())){hide(&owner)}
    unsafe{
        let list=CreateWindowExW(WS_EX_NOACTIVATE,w!("LISTBOX"),w!("Сохранённые логины"),
            WS_CHILD|WS_BORDER|WS_VSCROLL|WINDOW_STYLE(LBS_NOINTEGRALHEIGHT as u32),
            pos.x+left,pos.y+top,width,height,Some(parent),None,None,None)?;
        let font=CreateFontW(-px(14.),0,0,0,400,0,0,0,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,
            CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,0,w!("Segoe UI"));
        PICKER.with_borrow_mut(|p|*p=Some(Picker{list,panel:panel.clone(),site:site.clone(),tab,
            token:value["token"].as_u64().unwrap_or_default() as u32,font}));
        SetWindowSubclass(list,Some(mouse),1,0).ok()?;
        SendMessageW(list,WM_SETFONT,Some(WPARAM(font.0 as usize)),None);
        SendMessageW(list,LB_SETITEMHEIGHT,None,Some(LPARAM(line as isize)));
        for row in rows{
            let name:String=row.as_str().unwrap_or_default().chars().filter(|c|!c.is_control()).take(128).collect();
            let text=HSTRING::from(format!("  ••••••••    {name}"));
            if SendMessageW(list,LB_ADDSTRING,None,Some(LPARAM(text.as_ptr() as isize))).0<0{
                return Err("Не удалось показать список логинов".into())
            }
        }
        let selected=value["selected"].as_u64().unwrap_or_default() as usize;
        SendMessageW(list,LB_SETCURSEL,Some(WPARAM(selected.min(rows.len()-1))),None);
        SetWindowPos(list,Some(HWND_TOP),0,0,0,0,SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE|SWP_SHOWWINDOW)?;
        site.eval("window.gobroPicker=true")?;
    }
    Ok(())
}
