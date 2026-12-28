#![cfg_attr(not(debug_assertions),windows_subsystem="windows")]
mod data;
mod store;
use store::Database;
mod native;
mod paths;
mod project;
mod downloads;
mod vault;
mod extensions;
use serde_json::{json,Value};
use std::{path::PathBuf,sync::atomic::{AtomicU32,AtomicBool,Ordering::SeqCst}};
use tauri::{Manager,AppHandle,Webview,WebviewUrl,PhysicalSize,PhysicalPosition,webview::WebviewBuilder};
use windows::core::HSTRING;
const PANEL:&str="http://tauri.localhost/index.html";
static SITE_FONT:std::sync::LazyLock<String>=std::sync::LazyLock::new(||{
    use base64::prelude::*;
    include_str!("site-font.js").replace("__MANROPE__",&BASE64_STANDARD.encode(include_bytes!("../ui/Manrope.ttf")))
});
static NEXT_TAB:AtomicU32=AtomicU32::new(1);
static SPARE:AtomicU32=AtomicU32::new(0);
static NEXT_WINDOW:AtomicU32=AtomicU32::new(1);
#[derive(Default)]
struct WindowState { active:u32, hints:u32, video:bool, prepared:bool }
thread_local! {
    static WINDOWS:std::cell::RefCell<std::collections::HashMap<String,WindowState>>=Default::default();
}
fn state<T>(w:&tauri::Window,f:impl FnOnce(&mut WindowState)->T)->T{
    WINDOWS.with_borrow_mut(|windows|f(windows.entry(w.label().to_owned()).or_default()))
}
fn panel_name(w:&tauri::Window)->String{w.label().replacen("main","panel",1)}
static PRIVATE:AtomicBool=AtomicBool::new(false);
type Result<T>=std::result::Result<T,Box<dyn std::error::Error>>;

fn deliver(panel:&Webview,id:u32,msg:&Value)->tauri::Result<()>{
    panel.eval(format!("window.receive?.({id},{msg})"))
}
fn send(app:&AppHandle,id:u32,msg:Value){
    if id==0{
        for p in app.webviews().values().filter(|v|v.label().starts_with("panel")){
            let _=deliver(p,id,&msg);
        }
    }else if let Some(v)=app.get_webview(&format!("site{id}")){
        send_to_window(&v,id,&msg);
    }
}
fn send_to_window(v:&Webview,id:u32,msg:&Value){
    if let Some(p)=v.get_webview(&panel_name(&v.window())){
        let _=deliver(&p,id,msg);
    }
}
fn layout(w:&tauri::Window,size:PhysicalSize<u32>)->tauri::Result<()>{
    if size.width==0||size.height==0{return Ok(())}
    if let Some(panel)=w.get_webview(&panel_name(w)){
        panel.set_size(size)?;
    }
    let id=state(&w,|s|s.active);
    if id!=0&&let Some(v)=w.get_webview(&format!("site{id}")){
        let y=if state(w,|s|s.video){0}else{((88.+state(w,|s|s.hints) as f64)*w.scale_factor()?).round() as u32};
        let edge=if y==0||w.is_maximized()?||w.is_fullscreen()?{0}else{(5.*w.scale_factor()?).round() as u32};
        v.set_bounds(tauri::Rect{
            position:PhysicalPosition::new(edge as i32,y as i32).into(),
            size:PhysicalSize::new(size.width.saturating_sub(2*edge).max(1),size.height.saturating_sub(y+edge).max(1)).into()
        })?;
    }
    Ok(())
}
fn trusted(panel:&Webview)->bool{
    panel.label()==panel_name(&panel.window())&&panel.url().is_ok_and(|url|url.as_str()==PANEL)
}
#[tauri::command]
async fn portrait(webview:Webview,hero:String)->std::result::Result<tauri::ipc::Response,String>{
    if !trusted(&webview){return Err("Нет доступа".into())}
    tauri::async_runtime::spawn_blocking(move||data::portrait(&hero))
        .await.map_err(|_|"Ошибка чтения портрета")?
        .map(tauri::ipc::Response::new).map_err(|_|"Портрет недоступен".into())
}
fn execute(panel:Webview,action:&str,id:u32,value:Value)->Result<Value>{
    if !trusted(&panel){return Err("Нет доступа".into())}
    let app=panel.app_handle();
    let dir=app.state::<PathBuf>();
    let w=panel.window();
    let label=format!("site{id}");
    let view=||app.get_webview(&label).filter(|v|v.window()==w).ok_or("Вкладка закрыта");
    let private=PRIVATE.load(SeqCst);
    let text=||value.as_str().ok_or("Нужна строка");
    match action {
        "diagnostics"=>return Ok(json!({
            "version":env!("CARGO_PKG_VERSION"),"arch":std::env::consts::ARCH,
            "runtime":tauri::webview_version().ok(),"debug":cfg!(debug_assertions),"database":app.try_state::<Database>().is_some()
        })),
        "reset" if !private=>{
            let category=text()?;
            if category=="history"{
                let db=app.try_state::<Database>().ok_or("Локальная база недоступна")?;
                db.lock().map_err(|_|"Ошибка базы")?.execute("DELETE FROM visits",[])
                    .map_err(|_|"Не удалось очистить историю")?;
            }else{
                let mut settings=data::load(&dir).map_err(|_|"Не удалось прочитать настройки")?;
                match category{
                    "hosts"=>{settings.rules.hosts.clear();settings.rules.enabled=false;}
                    "exceptions"=>settings.rules.exceptions.clear(),
                    "appearance"=>{settings.hidden.clear();settings.frequent=false;}
                    _=>return Err("Выберите категорию".into())
                }
                data::save(&dir,&settings).map_err(|_|"Не удалось сохранить настройки")?;
                native::rules(settings.rules);
            }
            send(app,0,json!({"reset":category}));
        }
        "nextTab"=>return Ok(json!(NEXT_TAB.fetch_add(1,SeqCst))),
        "prepare" if SPARE.load(SeqCst)==0=>{
            let n=NEXT_WINDOW.fetch_add(1,SeqCst);
            SPARE.store(n,SeqCst);
            if let Err(e)=browser_window(app,n,None){
                SPARE.store(0,SeqCst);
                return Err(e)
            }
        }
        "prepare"=>{}
        "prepared"=>state(&w,|s|s.prepared=true),
        "detach" if id>0=>{
            let n=SPARE.load(SeqCst);
            if n!=0&&let Some(target)=app.get_webview(&format!("panel{n}")).filter(trusted)
                &&state(&target.window(),|s|s.prepared){
                SPARE.store(0,SeqCst);
                deliver(&panel,id,&json!({"destination":target.label()}))?;
            }else{
                browser_window(app,NEXT_WINDOW.fetch_add(1,SeqCst),Some((panel.label(),id)))?;
            }
        }
        "ready" if id>0=>{
            let Some(from)=app.get_webview(text()?).filter(trusted) else{return w.close().map(|_|Value::Null).map_err(Into::into)};
            deliver(&from,id,&json!({"destination":panel.label()}))?;
        }
        "transfer" if id>0=>{
            let target=app.get_webview(value["destination"].as_str().ok_or("Нет окна")?).filter(trusted).ok_or("Окно закрыто")?;
            let dest=target.window();
            let joining=value["dropX"].is_number();
            if dest==w{return Err("Вкладка уже в этом окне".into())}
            if value["tab"].is_null(){
                if !joining&&!dest.is_visible()?{dest.close()?}
                return Ok(Value::Null)
            }
            let mut grab=0.;
            if !joining{
                let pos=app.cursor_position()?;
                let scale=dest.scale_factor()?;
                let fraction=(pos.x-w.inner_position()?.x as f64)/w.inner_size()?.width.max(1) as f64;
                let width=dest.inner_size()?.width as f64/scale;
                grab=(width*fraction).clamp(140.,(width-260.).max(140.));
                dest.set_position(PhysicalPosition::new((pos.x-grab*scale) as i32,(pos.y-20.*scale) as i32))?;
            }
            let site=view().ok();
            if let Some(v)=&site{
                v.reparent(&dest)?;
            }
            if let Err(e)=deliver(&target,id,&json!({"tab":value["tab"],"dropX":value["dropX"],"grab":grab,"held":value["held"]})){
                if let Some(v)=site{v.reparent(&w)?;}
                if !joining{dest.close()?}
                return Err(e.into())
            }
            state(&w,|s|if s.active==id{s.active=0});
            dest.show()?;
            dest.set_focus()?;
            // Reuse the floating window if the same gesture pulls the tab out again.
            if joining&&value["held"]==true&&value["only"]==true
                &&let Some(n)=panel.label().strip_prefix("panel").and_then(|s|s.parse::<u32>().ok())
                &&SPARE.compare_exchange(0,n,SeqCst,SeqCst).is_ok(){
                state(&w,|s|s.prepared=true);
                w.hide()?;
                return Ok(json!(true))
            }
        }
        "portraits"=>return Ok(json!(data::portraits())),
        "private"=>return Ok(json!(private)),
        "newPrivate"=>{
            std::process::Command::new(std::env::current_exe()?).arg("--private").spawn()?;
        }
        "startup" if private=>{
            let mut args=std::env::args().skip_while(|a|a!="--private");
            if let Some(url)=args.nth(1).and_then(|s|tauri::Url::parse(&s).ok())
                &&url.scheme()=="https"&&data::allowed(&url){
                return Ok(json!({"options":{"mode":"pages","pages":{"tabs":[url.as_str()],"active":0}}}))
            }
            return Ok(json!({"options":{"mode":"new"}}))
        }
        "history"|"frequent" if private=>return Ok(json!([])),
        "session" if private=>{},
        "load" if private=>return Ok(json!(data::Settings::default())),
        "quickSearch"=>return Ok(json!(data::quick_search(&value)?)),
        "resolve" if private=>return Ok(json!(data::resolve(text()?,data::BRAVE)?)),
        "save" if private=>return Err("В приватном окне настройки не сохраняются".into()),
        "startup"|"options"|"session"|"history"|"frequent"|"forget"|"items"|"put"|"delete"|"toggle"=>{
            let db=app.try_state::<Database>().ok_or("Локальная база недоступна")?;
            let db=db.lock().map_err(|_|"Ошибка базы")?;
            return store::command(&db,action,id,&value)
        }
        "load"=>return Ok(json!(data::load(&dir)?)),
        "link"=>return Ok(json!(data::resolve(text()?,"")?)),
        "save"=>{
            let settings:data::Settings=serde_json::from_value(value)?;
            data::save(&dir,&settings)?;
            native::rules(settings.rules);
        }
        "privateRules" if private=>{
            let rules:data::Rules=serde_json::from_value(value)?;
            if !rules.valid(){return Err("Проверьте список доменов и исключений".into())}
            native::rules(rules);
        }
        "resolve"=>return Ok(json!(data::resolve(text()?,&data::load(&dir).unwrap_or_default().search)?)),
        "open" if id>0=>{
            let url=tauri::Url::parse(text()?)?;
            if !data::allowed(&url){return Err("Переход запрещён".into())}
            let existing=view();
            let first=existing.is_err();
            let v=if let Ok(v)=existing{v}else{
                let b=WebviewBuilder::new(&label,WebviewUrl::External("about:blank".parse()?))
                    .data_directory(dir.join(if private{"PrivateSites"}else{"Sites"}))
                    .browser_extensions_enabled(!private)
                    .initialization_script(SITE_FONT.as_str())
                    .incognito(private)
                    .on_navigation(|u|u.as_str()=="about:blank"||data::allowed(u))
                    .on_document_title_changed(move|v,title|send(v.app_handle(),id,json!({"title":title.chars().take(256).collect::<String>()})));
                w.add_child(b,PhysicalPosition::new(-5,-5),PhysicalSize::new(1,1))?
            };
            let h=app.clone();
            let (tx,rx)=std::sync::mpsc::channel();
            v.with_webview(move|wv|{
                let result=(||unsafe{
                    let c=wv.controller();
                    let core=c.CoreWebView2()?;
                    if first{native::install(c,h,id)?;}
                    core.Navigate(&HSTRING::from(url.as_str()))
                })();
                let _=tx.send(result);
            })?;
            if let Err(e)=rx.recv()?{
                if first{v.close()?;}
                return Err(e.into())
            }
        }
        "download"=>downloads::choose(app,id,&value)?,
        "cancelDownload"=>downloads::cancel(id)?,
        "folder"=>downloads::folder(id)?,
        "downloadFolders"=>return Ok(json!([
            ("Загрузки",app.path().download_dir().ok()),
            ("Рабочий стол",app.path().desktop_dir().ok()),
            ("Документы",app.path().document_dir().ok())
        ])),
        "browse"=>return Ok(json!(downloads::browse(w.hwnd()?)?)),
        "pickCsv" if !private=>return Ok(json!(downloads::pick(w.hwnd()?,false)?)),
        "extensionProfile" if !private=>{
            let name=format!("extensions-{}",w.label());
            if app.get_webview(&name).is_none(){
                let b=WebviewBuilder::new(&name,WebviewUrl::External("about:blank".parse()?))
                    .data_directory(dir.join("Sites")).browser_extensions_enabled(true)
                    .on_navigation(|u|u.as_str()=="about:blank")
                    .on_download(|_,_|false).on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny);
                w.add_child(b,PhysicalPosition::new(-5,-5),PhysicalSize::new(1,1))?.hide()?;
            }
        }
        "show"=>{
            let target=if id==0{None}else{Some(view()?)};
            let old=state(&w,|s|std::mem::replace(&mut s.active,id));
            if old!=id&&old!=0{
                native::answer(old,0,false)?;
                if let Some(v)=app.get_webview(&format!("site{old}")).filter(|v|v.window()==w){v.hide()?}
            }
            layout(&w,w.inner_size()?)?;
            if let Some(v)=target{
                v.show()?;
                if value!=false{v.set_focus()?}
            }else if value!=false{panel.set_focus()?}
        }
        "hintHeight"=>{
            state(&w,|s|s.hints=id.min(420));
            layout(&w,w.inner_size()?)?;
        }
        "overlay"=>{
            if let Some(v)=app.get_webview(&format!("site{}",state(&w,|s|s.active))){v.hide()?}
            panel.set_focus()?
        }
        "focus"=>panel.set_focus()?,
        "close"=>{
            downloads::close(app,id);
            native::answer(id,0,false)?;
            if let Ok(v)=view(){v.close()?}
        }
        "permission"=>native::answer(id,value["token"].as_u64().ok_or("Запрос истёк")?,value["allow"]==true)?,
        "fillLogin"|"probeLogin" if !private&&id!=0&&id==state(&w,|s|s.active)=>{
            let target=view()?;
            let origin=target.url()?;
            if origin.scheme()!="https"||!data::allowed(&origin)||value["origin"]!=origin.origin().ascii_serialization(){
                return Err("Для заполнения откройте исходный сайт по HTTPS".into())
            }
            let script=format!("({})({})",include_str!("fill-login.js"),value);
            if action=="probeLogin"{
                target.eval_with_callback(script,move|result|{
                    let stage=serde_json::from_str::<u8>(&result).unwrap_or_default();
                    let _=deliver(&panel,id,&json!({"loginStage":stage,"origin":value["origin"]}));
                })?;
            }else{target.eval(script)?}
        }
        "media" if id!=0=>{
            let action=match text()?{
                "previousTrack"=>"previous","toggleTrack"=>"toggle","nextTrack"=>"next",
                _=>return Err("Неизвестная команда плеера".into())
            };
            view()?.eval(format!("({})('{action}')",include_str!("media.js")))?;
        }
        "page" if id!=0&&id==state(&w,|s|s.active)=>{
            let h=app.clone();
            let (tx,rx)=std::sync::mpsc::channel();
            view()?.with_webview(move|wv|{
                let _=tx.send(native::page(wv.controller(),h,id,value).map_err(|e|e.to_string()));
            })?;
            return Ok(rx.recv()??)
        }
        "trackTab" if id>0=>{
            use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState,VK_LBUTTON,VK_ESCAPE};
            use windows::Win32::UI::WindowsAndMessaging::{GetWindow,GW_HWNDNEXT};
            if unsafe{GetAsyncKeyState(VK_ESCAPE.0 as i32)}<0{return Ok(Value::Null)}
            let held=unsafe{GetAsyncKeyState(VK_LBUTTON.0 as i32)}<0;
            let pos=app.cursor_position()?;
            let scale=w.scale_factor()?;
            let origin=w.inner_position()?;
            let Some(grab)=value.as_f64() else{
                return Ok(json!({"held":held,"x":(pos.x-origin.x as f64)/scale,"y":(pos.y-origin.y as f64)/scale}))
            };
            if held{
                if w.is_maximized()?{w.unmaximize()?}
                let next=PhysicalPosition::new((pos.x-grab*scale).round() as i32,(pos.y-20.*scale).round() as i32);
                if next!=origin{w.set_position(next)?}
            }
            let windows=app.windows();
            let mut handle=w.hwnd()?;
            while let Ok(next)=unsafe{GetWindow(handle,GW_HWNDNEXT)}{
                handle=next;
                let Some(dest)=windows.values().find(|d|d.hwnd().ok()==Some(handle)) else{continue};
                if !dest.is_visible()?||dest.is_minimized()?||state(dest,|s|s.video){continue}
                let origin=dest.inner_position()?;
                let size=dest.inner_size()?;
                let (x,y)=(pos.x-origin.x as f64,pos.y-origin.y as f64);
                if x<0.||x>=size.width as f64||y<0.||y>=size.height as f64{continue}
                let scale=dest.scale_factor()?;
                if y<40.*scale&&x< size.width as f64-126.*scale{
                    return Ok(json!({"destination":panel_name(dest),"dropX":x/scale,"held":held}))
                }
                break
            }
            return Ok(json!({"held":held}))
        }
        "resizeWindow" if !w.is_maximized()?&&!w.is_fullscreen()?=>{
            w.start_resize_dragging(serde_json::from_value(value.clone())?)?;
        }
        "dragWindow"=>w.start_dragging()?,
        "minimize"=>w.minimize()?,
        "maximize"=>{
            if w.is_maximized()?{w.unmaximize()?}else{w.maximize()?}
        }
        "maximized"=>return Ok(json!(w.is_maximized()?)),
        "closeWindow"=>w.close()?,
        "fullscreen"=>{
            state(&w,|s|s.video=value["video"]==true);
            w.set_fullscreen(value["full"]==true)?;
            layout(&w,w.inner_size()?)?;
        }
        "back"|"forward"|"reload"|"stop"=>{
            let cmd=action.to_owned();
            view()?.with_webview(move|wv|unsafe{
                if let Ok(v)=wv.controller().CoreWebView2(){
                    let _=match cmd.as_str(){"back"=>v.GoBack(),"forward"=>v.GoForward(),"reload"=>v.Reload(),_=>v.Stop()};
                }
            })?
        }
        _=>return Err("Неизвестная команда".into())
    }
    Ok(Value::Null)
}
// Keep the site visible behind the menu while the separate site webview is hidden.
#[tauri::command]
async fn menu_preview(webview:Webview,id:u32)->std::result::Result<tauri::ipc::Response,String>{
    use webview2_com::{CapturePreviewCompletedHandler,Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG};
    use windows::Win32::UI::Shell::{SHCreateMemStream,IStream_Size,IStream_Reset,IStream_Read};
    let w=webview.window();
    if !trusted(&webview){return Err("Нет доступа".into())}
    let site=w.get_webview(&format!("site{id}")).filter(|v|v.window()==w).ok_or("Нет страницы")?;
    let (tx,rx)=std::sync::mpsc::channel();
    site.with_webview(move|wv|unsafe{
        let Some(stream)=SHCreateMemStream(None) else{return};
        let Ok(core)=wv.controller().CoreWebView2() else{return};
        let data=stream.clone();
        let _=core.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,&stream,
            &CapturePreviewCompletedHandler::create(Box::new(move|hr|{
                hr?;
                let size=IStream_Size(&data)?;
                if size>0&&size<=16*1024*1024{
                    let mut bytes=vec![0u8;size as usize];
                    IStream_Reset(&data)?;
                    IStream_Read(&data,bytes.as_mut_ptr().cast(),size as u32)?;
                    let _=tx.send(bytes);
                }
                Ok(())
            })));
    }).map_err(|e|e.to_string())?;
    rx.recv_timeout(std::time::Duration::from_millis(350)).map(tauri::ipc::Response::new).map_err(|_|"Нет кадра".into())
}
fn available_update(releases:&[Value],current:[u32;3])->Option<Value>{
    releases.iter().filter_map(|release|{
        if release["draft"]!=false{return None}
        let version=release["tag_name"].as_str()?.strip_prefix('v')?;
        let mut parts=version.split('.');
        let key:[u32;3]=[parts.next()?.parse().ok()?,parts.next()?.parse().ok()?,parts.next()?.parse().ok()?];
        if key<=current||format!("{}.{}.{}",key[0],key[1],key[2])!=version{return None}
        let name=format!("Gobro-Setup-{version}.exe");
        let url=format!("https://github.com/haupq-g/gobro/releases/download/v{version}/{name}");
        release["assets"].as_array()?.iter().find(|a|a["name"]==name&&a["state"]=="uploaded"&&a["browser_download_url"]==url)?;
        Some((key,json!({"version":version,"url":url,"preview":release["prerelease"]==true})))
    }).max_by_key(|r|r.0).map(|r|r.1)
}
fn check_update()->Result<Value>{
    use std::time::{Instant,Duration};
    static CACHE:std::sync::Mutex<Option<(Instant,Value)>>=std::sync::Mutex::new(None);
    let mut cache=CACHE.lock().map_err(|_|"Ошибка проверки обновлений")?;
    if let Some((at,value))=cache.as_ref() && at.elapsed()<Duration::from_secs(65){
        return Ok(value.clone())
    }
    let agent:ureq::Agent=ureq::Agent::config_builder().https_only(true)
        .timeout_global(Some(std::time::Duration::from_secs(12))).build().into();
    let bytes=agent.get("https://api.github.com/repos/haupq-g/gobro/releases?per_page=10")
        .header("User-Agent",concat!("Gobro/",env!("CARGO_PKG_VERSION"))).call()?
        .body_mut().with_config().limit(2*1024*1024).read_to_vec()?;
    let releases:Vec<Value>=serde_json::from_slice(&bytes)?;
    let current=[env!("CARGO_PKG_VERSION_MAJOR").parse()?,env!("CARGO_PKG_VERSION_MINOR").parse()?,env!("CARGO_PKG_VERSION_PATCH").parse()?];
    let result=available_update(&releases,current).unwrap_or(Value::Null);
    *cache=Some((Instant::now(),result.clone()));
    Ok(result)
}
#[test]
fn update_selection(){
    let mut list=[json!({"tag_name":"v0.1.30","draft":false,"prerelease":true,"assets":[{
        "state":"uploaded","name":"Gobro-Setup-0.1.30.exe",
        "browser_download_url":"https://github.com/haupq-g/gobro/releases/download/v0.1.30/Gobro-Setup-0.1.30.exe"}]})];
    assert_eq!(available_update(&list,[0,1,9]).unwrap()["preview"],true);
    assert!(available_update(&list,[0,1,30]).is_none());
    list[0]["assets"][0]["browser_download_url"]=json!("https://example.org/setup.exe");
    assert!(available_update(&list,[0,1,9]).is_none());
}
fn completions(query:&str)->Result<Value>{
    if !(2..=100).contains(&query.chars().count())||!query.chars().all(|c|c.is_alphabetic()||c==' '||c=='-'){
        return Ok(json!([]))
    }
    let mut url=url::Url::parse("https://suggestqueries.google.com/complete/search?client=firefox&hl=ru&ie=utf-8&oe=utf-8")?;
    url.query_pairs_mut().append_pair("q",query);
    let agent:ureq::Agent=ureq::Agent::config_builder().https_only(true).max_redirects(0)
        .timeout_global(Some(std::time::Duration::from_secs(3))).build().into();
    let bytes=agent.get(url.as_str()).call()?.body_mut().with_config().limit(65536).read_to_vec()?;
    let data:Value=serde_json::from_slice(&bytes)?;
    let rows=data[1].as_array().into_iter().flatten().filter_map(Value::as_str)
        .filter(|s|s.len()<400&&s.chars().all(|c|c.is_alphanumeric()||" -".contains(c)))
        .take(5).collect::<Vec<_>>();
    Ok(json!(rows))
}
fn confirm_export(webview:&Webview)->Result<()>{
    use windows::Security::Credentials::UI::{UserConsentVerifier as Hello,UserConsentVerifierAvailability as Status,UserConsentVerificationResult};
    use windows::Win32::System::WinRT::{IUserConsentVerifierInterop,RoInitialize,RoUninitialize,RO_INIT_MULTITHREADED};
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW,MB_YESNO,MB_DEFBUTTON2,MB_ICONWARNING,IDYES};
    let hwnd=webview.window().hwnd()?;
    let message=HSTRING::from("Экспортировать все пароли Gobro в незашифрованный CSV?");
    unsafe{RoInitialize(RO_INIT_MULTITHREADED)?}
    struct Apartment;
    impl Drop for Apartment{fn drop(&mut self){unsafe{RoUninitialize()}}}
    let _apartment=Apartment;
    let status=Hello::CheckAvailabilityAsync()?.join()?;
    if status==Status::Available{
        let verifier=windows::core::factory::<Hello,IUserConsentVerifierInterop>()?;
        let request:windows_future::IAsyncOperation<UserConsentVerificationResult>=unsafe{verifier.RequestVerificationForWindowAsync(hwnd,&message)?};
        if request.join()?==UserConsentVerificationResult::Verified{return Ok(())}
    }else if status==Status::NotConfiguredForUser||status==Status::DeviceNotPresent{
        if unsafe{MessageBoxW(Some(hwnd),&message,&HSTRING::from("Gobro · Windows Hello не настроен"),MB_YESNO|MB_DEFBUTTON2|MB_ICONWARNING)}==IDYES{return Ok(())}
    }
    Err("Действие не подтверждено. Проверьте Windows Hello.".into())
}
#[tauri::command]
async fn control(webview:Webview,action:String,id:u32,value:Value)->std::result::Result<Value,String>{
    if action=="complete"{
        if PRIVATE.load(SeqCst)||!trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(move||completions(value.as_str().unwrap_or("")).unwrap_or(json!([])))
            .await.map_err(|_|"Ошибка подсказок".to_owned())
    }
    if action=="checkUpdate"{
        if PRIVATE.load(SeqCst)||!trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(||check_update().map_err(|e|e.to_string()))
            .await.map_err(|_|"Не удалось проверить обновления")?
    }
    if action.starts_with("vault")||action.starts_with("addon"){
        if PRIVATE.load(SeqCst)||!trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(move||{
            let dir=webview.state::<PathBuf>();
            if action=="vaultExport"{
                confirm_export(&webview).map_err(|e|e.to_string())?;
            }
            let result=if action.starts_with("vault"){vault::command(&dir,webview.label(),&action,value)}
                else{extensions::command(&webview,&action,value)};
            result.map_err(|e|e.to_string())
        }).await.map_err(|_|"Не удалось выполнить команду")?
    }
    let (tx,rx)=std::sync::mpsc::channel();
    webview.clone().run_on_main_thread(move||{
        let _=tx.send(execute(webview,&action,id,value).map_err(|e|e.to_string()));
    }).map_err(|e|e.to_string())?;
    rx.recv().map_err(|e|e.to_string())?
}
fn browser_window(app:&AppHandle,n:u32,source:Option<(&str,u32)>)->Result<tauri::Window>{
    let dir=app.state::<PathBuf>();
    let private=PRIVATE.load(SeqCst);
    let suffix=if n==0{String::new()}else{n.to_string()};
    let w=tauri::window::WindowBuilder::new(app,format!("main{suffix}")).visible(n==0).focused(n==0).title(if private{"gobro · Приватное окно"}else{"gobro"}).decorations(false).inner_size(1140.,740.).min_inner_size(500.,390.).build()?;
    let b=WebviewBuilder::new(panel_name(&w),WebviewUrl::External(PANEL.parse()?))
        .data_directory(dir.join("Panel"))
        .incognito(private)
        .disable_drag_drop_handler()
        .on_navigation(|u|u.as_str()==PANEL)
        .on_download(|_,_|false)
        .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny);
    let b=if let Some((from,id))=source{
        b.initialization_script(format!("window.detachedFrom={};window.detachedTab={id}",json!(from)))
    }else if n!=0{b.initialization_script("window.spare=true")}else{b};
    let panel=w.add_child(b,PhysicalPosition::new(0,0),w.inner_size()?)?;
    let h=app.clone();
    let key_view=panel_name(&w);
    panel.with_webview(move|wv|unsafe{
        let c=wv.controller();
        native::check_mode(&c.CoreWebView2().unwrap()).unwrap();
        native::keys(&c,h,key_view).unwrap();
        let s=c.CoreWebView2().unwrap().Settings().unwrap();
        use windows::core::Interface;
        let forms=s.cast::<webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4>().unwrap();
        forms.SetIsPasswordAutosaveEnabled(false).unwrap();
        forms.SetIsGeneralAutofillEnabled(false).unwrap();
        s.SetAreHostObjectsAllowed(false).unwrap();
        s.SetAreDefaultContextMenusEnabled(false).unwrap();
        s.SetAreDevToolsEnabled(false).unwrap();
        s.SetIsZoomControlEnabled(false).unwrap();
    })?;
    let win=w.clone();
    w.on_window_event(move|event|match event{
        tauri::WindowEvent::Resized(size)=>{let _=layout(&win,*size);}
        tauri::WindowEvent::CloseRequested{..}=>{
            for v in win.webviews(){
                if let Some(id)=v.label().strip_prefix("site").and_then(|n|n.parse().ok()){
                    downloads::close(win.app_handle(),id);
                    let _=native::answer(id,0,false);
                }
            }
        }
        tauri::WindowEvent::Destroyed=>{
            vault::lock(&panel_name(&win));
            WINDOWS.with_borrow_mut(|m|{m.remove(win.label());});
            // A pending transfer or preloaded panel must never keep the profile locked.
            let others=win.windows();
            if !others.values().any(|other|other.label()!=win.label()&&other.is_visible().unwrap_or(true)){
                if let Some(db)=win.try_state::<Database>()&&let Ok(db)=db.lock(){
                    let _=store::save(&db,"dirty",&json!(false));
                }
                for other in others.values().filter(|other|other.label()!=win.label()){
                    let _=other.destroy();
                }
            }
        }
        _=>{}
    });
    Ok(w)
}

fn startup_error(message:&str)->!{
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW,MB_ICONERROR};
    unsafe{let _=MessageBoxW(None,&HSTRING::from(message),&HSTRING::from("gobro"),MB_ICONERROR);}
    std::process::exit(1)
}
fn main(){
    if tauri::webview_version().is_err(){
        startup_error("Не удалось найти WebView2. Установите или восстановите Microsoft Edge WebView2 Runtime (Evergreen x64) с сайта Microsoft и запустите gobro снова. Без сети используйте автономный установщик.")
    }
    tauri::Builder::default().invoke_handler(tauri::generate_handler![control,portrait,menu_preview]).setup(|app|{
        let test=cfg!(debug_assertions)&&std::env::args().any(|a|a=="--test");
        let dir=if test{
            std::env::temp_dir().join("gobro-demo-test")
        }else if let Some(id)=std::env::var_os("GOBRO_QA_ID"){
            let id=id.to_str().ok_or("Invalid QA profile")?;
            if id.len()!=32 || !id.bytes().all(|b|b.is_ascii_hexdigit()){
                return Err("Invalid QA profile".into())
            }
            app.path().app_local_data_dir()?.with_file_name(format!("local.gobro.qa-{id}"))
        }else{app.path().app_local_data_dir()?};
        let private=std::env::args().any(|a|a=="--private");
        PRIVATE.store(private,SeqCst);
        std::fs::create_dir_all(&dir)?;
        if !private{
            let lock=std::fs::File::options().create(true).write(true).truncate(false).open(dir.join("profile.lock"))?;
            lock.try_lock()?;
            app.manage(lock);
            native::rules(data::load(&dir).unwrap_or_default().rules);
            if let Ok(db)=store::open(&dir){app.manage(Database::new(db));}
        }
        app.manage(dir.clone());
        let w=browser_window(app.handle(),0,None)?;
        #[cfg(not(debug_assertions))]
        let _=w;
        #[cfg(debug_assertions)]
        if test{
            println!("HWND {}",w.hwnd()?.0 as usize);
            std::thread::spawn(move||{
                for line in std::io::stdin().lines().map_while(|r|r.ok()){
                    if let Some((id,js))=line.split_once(' ')&&let Some(v)=w.get_webview(id){
                        if let Some((method,params))=js.strip_prefix("probe:").and_then(|s|s.split_once(' ')){
                            let (method,params)=(HSTRING::from(method),HSTRING::from(params));
                            v.with_webview(move|wv|unsafe{
                                wv.controller().CoreWebView2().unwrap().CallDevToolsProtocolMethod(&method,&params,
                                    &webview2_com::CallDevToolsProtocolMethodCompletedHandler::create(Box::new(|hr,text|{
                                        if hr.is_ok(){println!("JS {text}")}else{println!("JS null")}
                                        Ok(())
                                    }))).unwrap()
                            }).unwrap();
                            continue
                        }
                        let _=v.eval_with_callback(js,|s|println!("JS {s}"));
                    }else{println!("MISSING")}
                }
            });
        }
        Ok(())
    }).run(tauri::generate_context!()).unwrap_or_else(|_|startup_error("Не удалось запустить gobro. Проверьте, не открыт ли профиль в другом окне."));
}
