use super::{data,send};
use serde_json::json;
use tauri::{AppHandle,Manager};
use webview2_com::{Microsoft::Web::WebView2::Win32::*,*};
use windows::core::{BOOL,Interface,PWSTR,Result};
use std::cell::{Cell,RefCell};
use std::rc::Rc;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState,VK_CONTROL,VK_SHIFT,VK_MENU};

struct Pending{
    id:u32,token:u64,args:ICoreWebView2PermissionRequestedEventArgs,wait:ICoreWebView2Deferral
}
thread_local!{
    static RULES:RefCell<data::Rules>=RefCell::default();
    static REQUEST:RefCell<Option<Pending>>=const{RefCell::new(None)};
    static NEXT:Cell<u64>=const{Cell::new(0)};
}
pub fn rules(value:data::Rules){
    RULES.with(|r|r.replace(value));
}
pub fn answer(id:u32,token:u64,allow:bool)->Result<()>{
    let request=REQUEST.with(|r|r.borrow_mut().take_if(|p|p.id==id&&(token==0||token==p.token)));
    if allow&&request.is_none(){
        return Err(windows::core::Error::new(windows::Win32::Foundation::E_ABORT,"Запрос истёк"))
    }
    if let Some(p)=request{unsafe{
        let result=if allow&&token!=0{p.args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)}else{Ok(())};
        p.wait.Complete()?;
        result?;
    }}
    Ok(())
}
fn origin(uri:PWSTR)->Option<String>{
    tauri::Url::parse(&take_pwstr(uri)).ok().filter(data::allowed).map(|u|u.origin().ascii_serialization())
}
pub fn keys(c:&ICoreWebView2Controller,app:AppHandle,label:String)->Result<()>{
    unsafe{
        let mut t=0;
        c.add_AcceleratorKeyPressed(&AcceleratorKeyPressedEventHandler::create(Box::new(move|_,args|{
            let a=args.unwrap();
            let mut k=0;
            let mut event=COREWEBVIEW2_KEY_EVENT_KIND::default();
            a.VirtualKey(&mut k)?;
            a.KeyEventKind(&mut event)?;
            let ctrl=GetKeyState(VK_CONTROL.0 as i32)<0;
            if !ctrl&&super::login_picker::key(&label,k,event==COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN){
                return a.SetHandled(true)
            }
            let action=match (ctrl,k){
                (true,70)=>"find",(true,80)=>"print",
                (true,187|107)=>"larger",(true,189|109)=>"smaller",(true,48|96)=>"resetZoom",
                (false,27) if GetKeyState(VK_SHIFT.0 as i32)<0=>"tasks",
                (false,121)=>"menu",(true,77)=>"mute",
                (true,65) if GetKeyState(VK_SHIFT.0 as i32)<0=>"tabs",
                (true,78) if GetKeyState(VK_SHIFT.0 as i32)<0=>"private",
                (true,74)=>"downloads",(true,72)=>"history", (true,68)=>"bookmark",
                (true,84) if GetKeyState(VK_SHIFT.0 as i32)<0=>"restore",
                (true,33) if GetKeyState(VK_SHIFT.0 as i32)<0=>"left",
                (true,34) if GetKeyState(VK_SHIFT.0 as i32)<0=>"right",
                (true,49..=57) if GetKeyState(VK_SHIFT.0 as i32)>=0&&GetKeyState(VK_MENU.0 as i32)>=0=>
                    ["tab1","tab2","tab3","tab4","tab5","tab6","tab7","tab8","tab9"][(k-49) as usize],
                (true,33)=>"prev",(true,34)=>"next",
                (true,84)=>"new",(true,87|115)=>"close",(true,76)=>"address",
                (true,9) if GetKeyState(VK_SHIFT.0 as i32)<0=>"prev",
                (true,9)=>"next",(true,82)|(_,116)=>"reload",(_,122)=>"fullscreen",
                (_,27)=>"escape",(_,123)|(true,83|79)=>"ignore",_=>return Ok(())
            };
            if k!=27||action=="tasks"{a.SetHandled(true)?}
            if event==COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN||(k==121&&event==COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN){
                let app=app.clone();
                let label=label.clone();
                std::thread::spawn(move||{
                    if let Some(v)=app.get_webview(&label){super::send_to_window(&v,0,&json!({"key":action}));}
                });
            }
            Ok(())
        })),&mut t)
    }
}
pub fn page(c:ICoreWebView2Controller,app:AppHandle,id:u32,args:serde_json::Value)->super::Result<serde_json::Value>{
    use windows::core::HSTRING;
    unsafe{
        let v=c.CoreWebView2()?;
        let cmd=args["cmd"].as_str().ok_or("Нет команды")?;
        match cmd{
            "mute"=>{
                let audio=v.cast::<ICoreWebView2_8>()?;
                let mut muted=BOOL::default();
                audio.IsMuted(&mut muted)?;
                audio.SetIsMuted(!muted.as_bool())?;
                audio.IsMuted(&mut muted)?;
                return Ok(json!(muted.as_bool()))
            }
            "print"=>v.cast::<ICoreWebView2_16>()?.ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER)?,
            "larger"|"smaller"|"resetZoom"|"zoom"=>{
                let mut factor=1.;
                c.ZoomFactor(&mut factor)?;
                let percent=(factor*100.).round() as i32;
                let next=match cmd{"larger"=>percent+10,"smaller"=>percent-10,"resetZoom"=>100,_=>percent}.clamp(50,200);
                if cmd!="zoom"{c.SetZoomFactor(next as f64/100.)?}
                return Ok(json!(next))
            }
            "clear"|"pdf"=>{
                let mut url=PWSTR::null();
                v.Source(&mut url)?;
                let site=origin(url).ok_or("Адрес недоступен")?;
                if args["origin"]!=site{return Err("Страница изменилась".into())}
                if cmd=="pdf"{
                    super::downloads::pdf(&v,app,id,&args)?;
                    return Ok(serde_json::Value::Null)
                }
                let params=json!({"origin":site,"storageTypes":"cookies,local_storage,indexeddb,cache_storage,service_workers"});
                let cache=args["cache"]==true;
                let profile=v.clone();
                v.CallDevToolsProtocolMethod(&HSTRING::from("Storage.clearDataForOrigin"),&HSTRING::from(params.to_string()),
                    &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move|hr,_|{
                        if hr.is_ok()&&cache{
                            let h=app.clone();
                            let origin=site.clone();
                            if profile.CallDevToolsProtocolMethod(&HSTRING::from("Network.clearBrowserCache"),&HSTRING::from("{}"),
                                &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move|result,_|{
                                    send(&h,id,json!({"cleared":result.is_ok(),"origin":origin}));
                                    Ok(())
                                }))).is_ok(){return Ok(())}
                        }
                        send(&app,id,json!({"cleared":hr.is_ok()&&!cache,"origin":site}));
                        Ok(())
                    })))?;
            }
            "find"|"previous"|"next"|"stopFind"|"count"=>{
                let find=v.cast::<ICoreWebView2_28>()?.Find()?;
                match cmd{
                    "find"=>{
                        let term=args["term"].as_str().filter(|s|!s.is_empty()&&s.len()<=4096).ok_or("Проверьте текст поиска")?;
                        let opts=v.cast::<ICoreWebView2_2>()?.Environment()?.cast::<ICoreWebView2Environment15>()?.CreateFindOptions()?;
                        opts.SetFindTerm(&HSTRING::from(term))?;
                        opts.SetShouldHighlightAllMatches(true)?;
                        opts.SetSuppressDefaultFindDialog(true)?;
                        find.Start(&opts,&FindStartCompletedHandler::create(Box::new(move|hr|{
                            send(&app,id,json!({"found":hr.is_ok()}));
                            Ok(())
                        })))?;
                    }
                    "previous"=>find.FindPrevious()?,
                    "next"=>find.FindNext()?,
                    "stopFind"=>find.Stop()?,
                    _=>{
                        let (mut index,mut count)=(-1,0);
                        find.ActiveMatchIndex(&mut index)?;
                        find.MatchCount(&mut count)?;
                        return Ok(json!([index+1,count]))
                    }
                }
            }
            _=>return Err("Нет такой команды".into())
        }
    }
    Ok(serde_json::Value::Null)
}
fn state(app:&AppHandle,id:u32,v:ICoreWebView2)->Result<()>{
    unsafe{
        let mut s=PWSTR::null();
        let(mut back,mut next)=(BOOL::default(),BOOL::default());
        v.Source(&mut s)?;
        v.CanGoBack(&mut back)?;
        v.CanGoForward(&mut next)?;
        send(app,id,json!({"url":take_pwstr(s),"back":back.as_bool(),"forward":next.as_bool()}));
    }
    Ok(())
}
pub fn check_mode(v:&ICoreWebView2)->Result<()>{
    let mut private=BOOL::default();
    unsafe{v.cast::<ICoreWebView2_13>()?.Profile()?.IsInPrivateModeEnabled(&mut private)?}
    if private.as_bool()!=super::PRIVATE.load(std::sync::atomic::Ordering::SeqCst){
        return Err(windows::core::Error::from_hresult(windows::Win32::Foundation::E_FAIL))
    }
    Ok(())
}
fn audio_state(view:ICoreWebView2,app:&AppHandle,id:u32)->Result<()>{
    unsafe{
        let audio=view.cast::<ICoreWebView2_8>()?;
        let mut muted=BOOL::default();
        let mut playing=BOOL::default();
        audio.IsMuted(&mut muted)?;
        audio.IsDocumentPlayingAudio(&mut playing)?;
        send(app,id,json!({"muted":muted.as_bool(),"playing":playing.as_bool()}));
        Ok(())
    }
}
pub fn restrict(v:&ICoreWebView2,extension:Option<String>)->Result<()>{
 // SAFETY: invoked on the owning WebView thread before the first external navigation.
 unsafe{
    let mut t=0;
    let settings=v.Settings()?;
    settings.SetAreDefaultScriptDialogsEnabled(false)?;
    settings.cast::<ICoreWebView2Settings8>()?.SetIsReputationCheckingRequired(true)?;
    settings.SetAreHostObjectsAllowed(false)?;
    settings.SetIsWebMessageEnabled(false)?;
    settings.SetAreDevToolsEnabled(false)?;
    settings.cast::<ICoreWebView2Settings4>()?.SetIsPasswordAutosaveEnabled(false)?;
    settings.cast::<ICoreWebView2Settings4>()?.SetIsGeneralAutofillEnabled(false)?;
    v.cast::<ICoreWebView2_14>()?.add_ServerCertificateErrorDetected(&ServerCertificateErrorDetectedEventHandler::create(Box::new(|_,args|{
        args.unwrap().SetAction(COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL)
    })),&mut t)?;
    v.cast::<ICoreWebView2_18>()?.add_LaunchingExternalUriScheme(&LaunchingExternalUriSchemeEventHandler::create(Box::new(|_,args|args.unwrap().SetCancel(true))),&mut t)?;
    v.add_FrameNavigationStarting(&NavigationStartingEventHandler::create(Box::new(move|_,args|{
        let a=args.unwrap();
        let mut uri=PWSTR::null();
        a.Uri(&mut uri)?;
        if !crate::policy::frame_allowed(&take_pwstr(uri),extension.as_deref()){
            a.SetCancel(true)?;
        }
        Ok(())
    })),&mut t)
 }
}
pub fn install(c:ICoreWebView2Controller,app:AppHandle,id:u32)->Result<()>{
 unsafe{
    keys(&c,app.clone(),format!("site{id}"))?;
    let v=c.CoreWebView2()?;
    check_mode(&v)?;
    let mut t=0;
    let h=app.clone();
    c.add_GotFocus(&FocusChangedEventHandler::create(Box::new(move|_,_|{
        if let Some(view)=h.get_webview(&format!("site{id}"))&&super::state(&view.window(),|s|s.second==id){
            send(&h,id,json!({"paneFocus":true}));
        }
        Ok(())
    })),&mut t)?;
    super::downloads::install(&v,app.clone(),id)?;
    let h=app.clone();
    v.cast::<ICoreWebView2_15>()?.add_FaviconChanged(&FaviconChangedEventHandler::create(Box::new(move|view,_|{
        use base64::prelude::*;
        use windows::Win32::UI::Shell::{IStream_Size,IStream_Reset,IStream_Read};
        let view=view.unwrap();
        let mut uri=PWSTR::null();
        view.Source(&mut uri)?;
        let Some(origin)=origin(uri) else{return Ok(())};
        let h=h.clone();
        view.cast::<ICoreWebView2_15>()?.GetFavicon(COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG,
            &GetFaviconCompletedHandler::create(Box::new(move|hr,stream|{
                if hr.is_err(){return Ok(())}
                if let Some(stream)=stream{
                    let size=IStream_Size(&stream)?;
                    if size>0&&size<=65536{
                        let mut bytes=vec![0;size as usize];
                        IStream_Reset(&stream)?;
                        IStream_Read(&stream,bytes.as_mut_ptr().cast(),size as u32)?;
                        send(&h,id,json!({"favicon":format!("data:image/png;base64,{}",BASE64_STANDARD.encode(bytes)),"origin":origin}));
                    }
                }
                Ok(())
            })))?;
        Ok(())
    })),&mut t)?;
    let audio=v.cast::<ICoreWebView2_8>()?;
    let h=app.clone();
    audio.add_IsMutedChanged(&IsMutedChangedEventHandler::create(Box::new(move|v,_|audio_state(v.unwrap(),&h,id))),&mut t)?;
    let h=app.clone();
    audio.add_IsDocumentPlayingAudioChanged(&IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move|v,_|audio_state(v.unwrap(),&h,id))),&mut t)?;
    let env=v.cast::<ICoreWebView2_2>()?.Environment()?;
    let h=app.clone();
    let blocked=Rc::new(Cell::new(0u32));
    let counter=blocked.clone();
    v.AddWebResourceRequestedFilter(windows::core::w!("*"),COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
    v.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move|view,args|{
        let a=args.unwrap();
        let mut uri=PWSTR::null();
        a.Request()?.Uri(&mut uri)?;
        let Ok(url)=tauri::Url::parse(&take_pwstr(uri)) else{return Ok(())};
        let mut kind=COREWEBVIEW2_WEB_RESOURCE_CONTEXT::default();
        a.ResourceContext(&mut kind)?;
        // A document redirect must never inherit the previous site's exception.
        let top=if kind==COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT{
            url.origin().ascii_serialization()
        }else{
            let mut source=PWSTR::null();
            view.unwrap().Source(&mut source)?;
            origin(source).unwrap_or_default()
        };
        if RULES.with(|r|r.borrow().blocks(&url,&top)){
            a.SetResponse(&env.CreateWebResourceResponse(None,403,windows::core::w!("Blocked"),windows::core::w!("Cache-Control: no-store"))?)?;
            counter.set(counter.get().saturating_add(1));
            send(&h,id,json!({"filtered":counter.get()}));
        }
        Ok(())
    })),&mut t)?;
    let failed=app.clone();
    v.add_ProcessFailed(&ProcessFailedEventHandler::create(Box::new(move|_,args|{
        let mut kind=COREWEBVIEW2_PROCESS_FAILED_KIND::default();
        args.unwrap().ProcessFailedKind(&mut kind)?;
        send(&failed,id,json!({"processFailed":kind.0}));
        Ok(())
    })),&mut t)?;
    restrict(&v,None)?;
    v.cast::<ICoreWebView2_4>()?.add_FrameCreated(&FrameCreatedEventHandler::create(Box::new(|_,args|{
        let frame=args.unwrap().Frame()?.cast::<ICoreWebView2Frame3>()?;
        let mut t=0;
        frame.add_PermissionRequested(&FramePermissionRequestedEventHandler::create(Box::new(|_,args|{
            let a=args.unwrap();
            a.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
            a.SetHandled(true)
        })),&mut t)
    })),&mut t)?;
    let h=app.clone();
    v.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(move|v,args|{
        let a=args.unwrap();
        a.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
        a.cast::<ICoreWebView2PermissionRequestedEventArgs3>()?.SetSavesInProfile(false)?;
        let mut gesture=BOOL::default();
        a.IsUserInitiated(&mut gesture)?;
        let mut k=COREWEBVIEW2_PERMISSION_KIND::default();
        a.PermissionKind(&mut k)?;
        if k==COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS{
            send(&h,id,json!({"downloadRejected":true,"warning":"Автоматическое скачивание нескольких файлов заблокировано. Нажмите на нужную ссылку."}));
            return Ok(())
        }
        if !gesture.as_bool(){return Ok(())}
        let kind=match k{
            COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS=>"уведомления",
            COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION=>"геопозиция",
            COREWEBVIEW2_PERMISSION_KIND_CAMERA=>"камера",
            COREWEBVIEW2_PERMISSION_KIND_MICROPHONE=>"микрофон",
            _=>return Ok(())
        };
        let mut s=PWSTR::null();
        a.Uri(&mut s)?;
        let Some(site)=origin(s) else{return Ok(())};
        v.unwrap().Source(&mut s)?;
        if origin(s).as_ref()!=Some(&site)||REQUEST.with(|r|r.borrow().is_some()){return Ok(())}
        let token=NEXT.with(|n|{n.set(n.get()+1);n.get()});
        let wait=a.GetDeferral()?;
        REQUEST.with(|r|r.replace(Some(Pending{id,token,args:a,wait})));
        send(&h,id,json!({"permission":kind,"origin":site,"token":token}));
        Ok(())
    })),&mut t)?;
    let h=app.clone();
    v.add_NewWindowRequested(&NewWindowRequestedEventHandler::create(Box::new(move|_,args|{
        let a=args.unwrap();
        a.SetHandled(true)?;
        let mut gesture=BOOL::default();
        a.IsUserInitiated(&mut gesture)?;
        let mut s=PWSTR::null();
        a.Uri(&mut s)?;
        let uri=take_pwstr(s);
        if gesture.as_bool()&&tauri::Url::parse(&uri).is_ok_and(|u|data::allowed(&u)){
            send(&h,id,json!({"popup":uri}));
        }else{send(&h,id,json!({"blocked":true}))}
        Ok(())
    })),&mut t)?;
    let h=app.clone();
    v.add_ContainsFullScreenElementChanged(&ContainsFullScreenElementChangedEventHandler::create(Box::new(move|v,_|{
        let mut full=BOOL::default();
        v.unwrap().ContainsFullScreenElement(&mut full)?;
        send(&h,id,json!({"video":full.as_bool()}));
        Ok(())
    })),&mut t)?;
    let h=app.clone();
    v.add_HistoryChanged(&HistoryChangedEventHandler::create(Box::new(move|v,_|state(&h,id,v.unwrap()))),&mut t)?;
    let h=app.clone();
    v.add_SourceChanged(&SourceChangedEventHandler::create(Box::new(move|v,_|state(&h,id,v.unwrap()))),&mut t)?;
    let current=Rc::new(Cell::new(0));
    let nav=current.clone();
    let h=app.clone();
    v.add_NavigationStarting(&NavigationStartingEventHandler::create(Box::new(move|_,args|{
        let a=args.unwrap();
        let mut s=PWSTR::null();
        a.Uri(&mut s)?;
        let uri=take_pwstr(s);
        if super::downloads::detached(id){return a.SetCancel(uri!="about:blank")}
        if uri=="about:blank"{return a.SetCancel(true)}
        if !tauri::Url::parse(&uri).is_ok_and(|u|data::allowed(&u)){return a.SetCancel(true)}
        answer(id,0,false)?;
        let mut n=0;
        a.NavigationId(&mut n)?;
        blocked.set(0);
        nav.set(n);
        send(&h,id,json!({"start":uri}));
        Ok(())
    })),&mut t)?;
    let h=app.clone();
    let nav=current.clone();
    v.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move|v,args|{
        let a=args.unwrap();
        let mut n=0;
        a.NavigationId(&mut n)?;
        if n!=nav.get(){return Ok(())}
        let mut e=COREWEBVIEW2_WEB_ERROR_STATUS::default();
        a.WebErrorStatus(&mut e)?;
        let page=v.unwrap();
        state(&h,id,page.clone())?;
        let mut status=0;
        if e.0==0 && n!=0 && a.cast::<ICoreWebView2NavigationCompletedEventArgs2>()?.HttpStatusCode(&mut status).is_ok() && (200..400).contains(&status){
            nav.set(0);
            let mut url=PWSTR::null();
            let mut title=PWSTR::null();
            page.Source(&mut url)?;
            let url=take_pwstr(url);
            if let Ok(u)=tauri::Url::parse(&url){
                let origin=u.origin().ascii_serialization();
                if RULES.with_borrow(|r|r.ads&&!r.exceptions.contains(&origin)){
                    let script=format!("if(location.origin==={}){{const style=document.createElement('style');style.textContent='ins.adsbygoogle,[id^=google_ads_iframe_],[id^=div-gpt-ad-],[data-ad-slot],.ad-banner,.advertisement{{display:none!important}}';document.head?.append(style)}}",json!(origin));
                    let _=page.ExecuteScript(&windows::core::HSTRING::from(script),None);
                }
            }
            page.DocumentTitle(&mut title)?;
            let title=take_pwstr(title);
            send(&h,id,json!({"title":title.chars().take(256).collect::<String>()}));
            if let Some(db)=h.try_state::<super::Database>(){
                if db.lock().ok().is_none_or(|db|super::store::visit(&db,&url,&title).is_err()){
                    send(&h,id,json!({"warning":"Не удалось записать посещение"}));
                }
            }
        }
        send(&h,id,json!({"end":e.0,"cancel":e==COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED}));
        Ok(())
    })),&mut t)?;
    Ok(())
 }
}


pub fn resources()->Result<serde_json::Value>{
    use windows::Win32::{System::{Diagnostics::ToolHelp::*,Threading::*,ProcessStatus::*},Foundation::{CloseHandle,FILETIME}};
    let mut ids=vec![std::process::id()];
    let mut children=Vec::new();
    let mut bytes=0usize;
    let mut ticks=0u64;
    let time=|t:FILETIME|((t.dwHighDateTime as u64)<<32)+t.dwLowDateTime as u64;
    // SAFETY: process handles are read-only and closed after sampling.
    unsafe{
        let snap=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0)?;
        let mut item=PROCESSENTRY32W{dwSize:size_of::<PROCESSENTRY32W>() as u32,..Default::default()};
        let mut next=Process32FirstW(snap,&mut item);
        while next.is_ok(){
            let name=String::from_utf16_lossy(item.szExeFile.split(|c|*c==0).next().unwrap_or_default());
            if name.eq_ignore_ascii_case("msedgewebview2.exe"){children.push((item.th32ParentProcessID,item.th32ProcessID));}
            next=Process32NextW(snap,&mut item);
        }
        CloseHandle(snap)?;
        let mut i=0;
        while i<ids.len(){
            let pid=ids[i];i+=1;
            for &(parent,child) in &children{if parent==pid&&!ids.contains(&child){ids.push(child)}}
            let Ok(h)=OpenProcess(PROCESS_QUERY_INFORMATION|PROCESS_VM_READ,false,pid) else{continue};
            let mut counters=PROCESS_MEMORY_COUNTERS::default();
            if K32GetProcessMemoryInfo(h,&mut counters,size_of::<PROCESS_MEMORY_COUNTERS>() as u32).as_bool(){bytes+=counters.WorkingSetSize;}
            let [mut start,mut end,mut kernel,mut user]=[FILETIME::default();4];
            if GetProcessTimes(h,&mut start,&mut end,&mut kernel,&mut user).is_ok(){ticks+=time(kernel)+time(user);}
            CloseHandle(h)?;
        }
    }
    Ok(json!({"bytes":bytes,"ticks":ticks,"processes":ids.len()}))
}
pub fn game_running(custom:&serde_json::Value)->Result<bool>{
    use windows::Win32::{System::Diagnostics::ToolHelp::*,Foundation::CloseHandle};
    let games=["dota2.exe","cs2.exe","valorant-win64-shipping.exe","fortniteclient-win64-shipping.exe",
        "league of legends.exe","gta5.exe","gta5_enhanced.exe","r5apex.exe","tslgame.exe","rustclient.exe","overwatch.exe"];
    // Only the yes/no result leaves this function.
    unsafe{
        let snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0)?;
        let mut item=PROCESSENTRY32W{dwSize:std::mem::size_of::<PROCESSENTRY32W>() as u32,..Default::default()};
        let mut next=Process32FirstW(snapshot,&mut item);
        let mut found=false;
        while next.is_ok(){
            let name=String::from_utf16_lossy(item.szExeFile.split(|c|*c==0).next().unwrap_or_default());
            if games.iter().any(|g|name.eq_ignore_ascii_case(g))||custom.as_array().into_iter().flatten().take(100)
                .any(|v|v.as_str().is_some_and(|s|name.eq_ignore_ascii_case(s))){found=true;break}
            next=Process32NextW(snapshot,&mut item);
        }
        CloseHandle(snapshot)?;
        Ok(found)
    }
}
pub fn performance(c:ICoreWebView2Controller,app:AppHandle,id:u32,cmd:&str)->Result<bool>{
    unsafe{
        let v=c.CoreWebView2()?;
        if cmd=="taskManager"{
            v.cast::<ICoreWebView2_6>()?.OpenTaskManagerWindow()?;
            return Ok(true)
        }
        let page=v.cast::<ICoreWebView2_3>()?;
        if cmd=="wakeTab"{
            if let Ok(memory)=v.cast::<ICoreWebView2_19>(){
                let _=memory.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
            }
            page.Resume()?;
            return Ok(true)
        }
        let mut visible=BOOL::default();
        c.IsVisible(&mut visible)?;
        let mut audio=BOOL::default();
        v.cast::<ICoreWebView2_8>()?.IsDocumentPlayingAudio(&mut audio)?;
        if visible.as_bool()||audio.as_bool(){return Ok(false)}
        let core=v.clone();
        v.ExecuteScript(windows::core::w!("document.hidden && document.readyState==='complete' && !window.gobroEdited && ![...document.querySelectorAll('audio,video')].some(m=>!m.paused)"),
            &ExecuteScriptCompletedHandler::create(Box::new(move|hr,result|{
                let mut visible=BOOL::default();
                if hr.is_err()||result!="true"||c.IsVisible(&mut visible).is_err()||visible.as_bool()||super::downloads::running(id){
                    send(&app,id,json!({"asleep":false}));
                    return Ok(())
                }
                let h=app.clone();
                let memory=core.cast::<ICoreWebView2_19>().ok();
                if page.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(move|hr,ok|{
                    let asleep=hr.is_ok()&&ok&&c.IsVisible(&mut visible).is_ok()&&!visible.as_bool();
                    if asleep&&let Some(m)=memory{
                        let _=m.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
                    }
                    send(&h,id,json!({"asleep":asleep}));
                    Ok(())
                }))).is_err(){send(&app,id,json!({"asleep":false}))}
                Ok(())
            })))?;
        Ok(true)
    }
}
