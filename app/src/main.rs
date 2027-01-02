#![cfg_attr(not(debug_assertions),windows_subsystem="windows")]
mod data;
mod filters;
mod policy;
mod links;
mod store;
use store::Database;
mod native;
mod paths;
mod project;
mod downloads;
mod vault;
mod consent;
mod login_picker;
mod extensions;
mod update;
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
struct WindowState { active:u32, second:u32, right:bool, rail:bool, hints:u32, video:bool, prepared:bool,
    session:Option<Value>, locked:bool, dock:u32, vertical:bool }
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
    let (active,second,right,rail,hints,video)=state(w,|s|(s.active,s.second,s.right,s.rail,s.hints,s.video));
    let scale=w.scale_factor()?;
    let px=|n:u32|(n as f64*scale).round() as u32;
    let y=if video{0}else{px(88+hints+if second!=0{32}else{0})};
    let edge=if video||w.is_maximized()?||w.is_fullscreen()?{0}else{px(5)};
    let start=if !video&&state(w,|s|s.vertical){px(if rail{232}else{180})}else if rail&&!video{px(52)}else{edge};
    let end=size.width.saturating_sub(edge);
    let dock=state(w,|s|s.dock);
    let mid=if dock==0{(start+end)/2}else{(start+px(dock+2)).min(end.saturating_sub(px(202))).max(start)};
    for id in [active,second]{
        if id==0{continue}
        let Some(v)=w.get_webview(&format!("site{id}")).filter(|v|v.window()==*w) else{continue};
        let (x,limit)=if second==0{(start,end)}
            else if (active==id)==right{(mid+px(2),end)}else{(start,mid.saturating_sub(px(2)))};
        v.set_bounds(tauri::Rect{
            position:PhysicalPosition::new(x as i32,y as i32).into(),
            size:PhysicalSize::new(limit.saturating_sub(x).max(1),size.height.saturating_sub(y+edge).max(1)).into()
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
        "externalLink" if !private=>{
            if let Some(url)=links::take(&dir)?{
                w.unminimize()?;
                let _=w.set_focus();
                return Ok(json!(url))
            }
            return Ok(Value::Null)
        }
        "updateResume" if !private=>return update::resume(&dir),
        "updateReady" if !private=>update::ready(&dir)?,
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
                    "hosts"=>{settings.rules=data::Rules{exceptions:settings.rules.exceptions,..Default::default()};}
                    "exceptions"=>settings.rules.exceptions.clear(),
                    "appearance"=>{settings.hidden.clear();settings.frequent=false;}
                    _=>return Err("Выберите категорию".into())
                }
                data::save(&dir,&settings).map_err(|_|"Не удалось сохранить настройки")?;
                native::rules(settings.rules);
            }
            send(app,0,json!({"reset":category}));
        }
        "nextTab"=>return Ok(json!(NEXT_TAB.fetch_add(id.clamp(1,100),SeqCst))),
        "protect"=>state(&w,|s|s.locked=value==true),
        "restoreWindow" if !private=>{
            let snapshot=store::snapshot(&value)?;
            let dest=browser_window(app,NEXT_WINDOW.fetch_add(1,SeqCst),None,Some(snapshot))?;
            dest.show()?;
        }
        "prepare" if SPARE.load(SeqCst)==0=>{
            let n=NEXT_WINDOW.fetch_add(1,SeqCst);
            SPARE.store(n,SeqCst);
            if let Err(e)=browser_window(app,n,None,None){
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
                browser_window(app,NEXT_WINDOW.fetch_add(1,SeqCst),Some((panel.label(),id)),None)?;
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
                state(&w,|s|{s.prepared=true;s.session=None;s.locked=false});
                w.hide()?;
                return Ok(json!(true))
            }
        }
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
        "session"|"saveSet"|"removeSet"|"listSets" if !private=>{
            let mut input=value;
            if action=="session"||action=="saveSet"{
                let mut snapshot=store::snapshot(if action=="session"{&input}else{&input["session"]})?;
                state(&w,|s|s.session=Some(snapshot.clone()));
                let mut windows=app.windows().into_values().filter(|v|v==&w||v.is_visible().unwrap_or(false)).collect::<Vec<_>>();
                windows.sort_by_key(|v|v.label().trim_start_matches("main").parse::<u32>().unwrap_or(0));
                if action=="session"||input["single"]!=true{
                    let mut snapshots=windows.iter().filter_map(|v|state(v,|s|s.session.clone()));
                    if let Some(first)=snapshots.next(){snapshot=first}
                    let extra=snapshots.collect::<Vec<_>>();
                    if !extra.is_empty(){snapshot["extra"]=Value::Array(extra);}
                }
                if action=="session"{input=snapshot}else{input["session"]=snapshot}
            }
            let db=app.try_state::<Database>().ok_or("Локальная база недоступна")?;
            let db=db.lock().map_err(|_|"Ошибка базы")?;
            return store::command(&db,action,id,&input)
        }
        "startup"|"options"|"history"|"frequent"|"forget"|"items"|"put"|"delete"|"toggle"=>{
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
                let b=webview(&label,"about:blank".parse()?)
                    .data_directory(dir.join(if private{"PrivateSites"}else{"Sites"}))
                    .browser_extensions_enabled(!private)
                    .initialization_script(SITE_FONT.as_str())
                    .initialization_script("window.gobroEdited=false; for(const event of ['input','change']) addEventListener(event,()=>window.gobroEdited=true,true)")
                    .incognito(private)
                    .on_navigation(|u|u.as_str()=="about:blank"||data::allowed(u))
                    .on_document_title_changed(move|v,title|send(v.app_handle(),id,json!({"title":title.chars().take(256).collect::<String>()})));
                let b=if private{b}else{b.initialization_script(include_str!("login-fields.js"))};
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
        "pauseDownload"|"resumeDownload"=>downloads::control(id,action=="pauseDownload")?,
        "cancelDownload"=>downloads::cancel(app,id)?,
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
                let b=webview(&name,"about:blank".parse()?)
                    .data_directory(dir.join("Sites")).browser_extensions_enabled(true)
                    .on_navigation(|u|u.as_str()=="about:blank")
                    .on_download(|_,_|false).on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny);
                w.add_child(b,PhysicalPosition::new(-5,-5),PhysicalSize::new(1,1))?.hide()?;
            }
        }
        "gameRunning"=>return Ok(json!(native::game_running(&value)?)),
        "resources"=>return native::resources().map_err(Into::into),
        "historyOwner"=>return Ok(json!(app.windows().into_values().filter(|v|v.label().starts_with("main")&&v.is_visible().unwrap_or(false)).min_by_key(|v|v.label().to_string()).is_some_and(|v|v==w))),
        "siteStyle"=>{
            let origin=value["origin"].as_str().ok_or("Не указан сайт")?;
            let script=format!("({})({}, {}, {}, {})",include_str!("reading.js"),json!(origin),value["reader"]==true,value["dark"]==true,value["size"].as_u64().unwrap_or(100).clamp(70,200));
            view()?.eval(script)?;
        }
        "taskManager"|"sleepTab"|"wakeTab"=>{
            if action=="sleepTab"&&(downloads::running(id)||state(&w,|s|id==s.active||id==s.second)){
                return Ok(json!(false))
            }
            let target=if id==0&&action=="taskManager"{panel.clone()}else{view()?};
            let h=app.clone();
            let command=action.to_owned();
            let (tx,rx)=std::sync::mpsc::channel();
            target.with_webview(move|wv|{
                let result=native::performance(wv.controller(),h,id,&command);
                let _=tx.send(match result{
                    Err(e) if command=="sleepTab"&&e.code().0 as u32==0x8007139F=>Ok(false),
                    other=>other
                });
            })?;
            return Ok(json!(rx.recv()??))
        }
        "show"=>{
            let target=if id==0{None}else{Some(view()?)};
            let second=value["second"].as_u64().unwrap_or(0) as u32;
            let other=if second!=0&&second!=id&&(id!=0||value["dock"].as_u64().unwrap_or(0)>0){
                Some(app.get_webview(&format!("site{second}")).filter(|v|v.window()==w).ok_or("Вкладка закрыта")?)
            }else{None};
            let second=if other.is_some(){second}else{0};
            let old=state(&w,|s|{
                let old=[s.active,s.second];
                s.active=id;
                s.second=second;
                s.right=value["right"]==true;
                s.rail=value["rail"]==true;
                s.vertical=value["vertical"]==true;
                s.dock=value["dock"].as_u64().unwrap_or(0).min(720) as u32;
                old
            });
            if old[0]!=id{login_picker::hide(panel.label())}
            for prev in old{
                if prev!=0&&prev!=id&&prev!=second{
                    native::answer(prev,0,false)?;
                    if let Some(v)=app.get_webview(&format!("site{prev}")).filter(|v|v.window()==w){v.hide()?}
                }
            }
            layout(&w,w.inner_size()?)?;
            let focus=value["focus"]!=false&&value!=false&&!w.is_minimized()?
                &&unsafe{windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow()}==w.hwnd()?;
            if let Some(v)=other{v.show()?}
            if let Some(v)=target{
                v.show()?;
                if focus{v.set_focus()?}
            }else if focus{panel.set_focus()?}
        }
        "dockWidth"=>{
            state(&w,|s|s.dock=id.clamp(180,720));
            layout(&w,w.inner_size()?)?;
        }
        "peek"=>{
            let name=format!("peek{}",w.label());
            if let Some(old)=app.get_webview(&name){old.close()?}
            if id==0{return Ok(Value::Null)}
            let x=value["x"].as_f64().unwrap_or_default();
            let mut url=tauri::Url::parse(PANEL)?;
            url.set_path("/peek.html");
            let b=webview(name,url.clone())
                .data_directory(dir.join(if private{"PrivatePanel"}else{"Panel"}))
                .incognito(private)
                .on_navigation(move|u|u==&url)
                .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny)
                .initialization_script(format!("window.preview={value};window.gobroEdited=false"));
            w.add_child(b,tauri::LogicalPosition::new(x,41.),tauri::LogicalSize::new(252.,if value["image"].is_string(){185.}else{58.}))?;
        }
        "hintHeight"=>{
            state(&w,|s|s.hints=id.min(454));
            layout(&w,w.inner_size()?)?;
        }
        "overlay"=>{
            login_picker::hide(panel.label());
            for site in state(&w,|s|[s.active,s.second]){
                if site!=0&&let Some(v)=app.get_webview(&format!("site{site}")).filter(|v|v.window()==w){v.hide()?}
            }
            panel.set_focus()?
        }
        "focus"=>panel.set_focus()?,
        "close"=>{
            native::answer(id,0,false)?;
            if let Ok(v)=view(){
                if downloads::detach(id){
                    // WebView2 stops sending progress if its controller is destroyed.
                    v.hide()?;
                    v.navigate("about:blank".parse()?)?;
                }else{v.close()?}
            }
        }
        "permission"=>native::answer(id,value["token"].as_u64().ok_or("Запрос истёк")?,value["allow"]==true)?,
        "hideLogins"=>login_picker::hide(panel.label()),
        "readLogin"|"fillLogin"|"probeLogin"|"showLogins" if !private&&id!=0&&id==state(&w,|s|s.active)=>{
            let target=view()?;
            let origin=target.url()?;
            if origin.scheme()!="https"||!data::allowed(&origin)||value["origin"]!=origin.origin().ascii_serialization(){
                return Err("Для заполнения откройте исходный сайт по HTTPS".into())
            }
            if action=="showLogins"{
                if let Err(e)=login_picker::show(&panel,&target,id,&value){
                    login_picker::hide(panel.label());
                    return Err(e)
                }
                return Ok(Value::Null)
            }
            let script=format!("({})({})",include_str!("fill-login.js"),value);
            if action=="readLogin"{
                target.eval_with_callback(script,move|result|{
                    let entry=serde_json::from_str::<Value>(&result).unwrap_or_default();
                    if entry["username"].as_str().is_some_and(|s|s.len()<=4096)
                        &&entry["password"].as_str().is_some_and(|s|(1..=16384).contains(&s.len())){
                        let _=deliver(&panel,id,&json!({"loginDraft":entry,"origin":value["origin"],"request":value["request"]}));
                    }
                })?;
            }else if action=="probeLogin"{
                target.eval_with_callback(format!("[window.gobroPicker,{script}]"),move|result|{
                    let result=serde_json::from_str::<Value>(&result).unwrap_or_default();
                    let form=&result[1];
                    if result[0]==true&&form["rect"].is_array(){login_picker::key(&label,13,true);}
                    let _=deliver(&panel,id,&json!({"loginForm":form,"origin":value["origin"],"revision":value["revision"]}));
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
#[tauri::command]
async fn control(webview:Webview,action:String,id:u32,value:Value)->std::result::Result<Value,String>{
    if matches!(action.as_str(),"importPages"|"capturePage"|"savePicture"){
        if !trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(move||->std::result::Result<Value,String>{
            if action=="importPages"{
                if PRIVATE.load(SeqCst){return Err("Недоступно в приватном окне".into())}
                let db=webview.try_state::<Database>().ok_or("База недоступна")?;
                let db=db.lock().map_err(|_|"Ошибка базы")?;
                return store::command(&db,&action,id,&value).map_err(|e|e.to_string())
            }
            if action=="savePicture"{
                use base64::prelude::*;
                use std::io::Write;
                let bytes=BASE64_STANDARD.decode(value["data"].as_str().unwrap_or_default()).map_err(|_|"Ошибка PNG")?;
                if !bytes.starts_with(b"\x89PNG\r\n\x1a\n")||bytes.len()>48000000{return Err("Проверьте размер PNG".into())}
                let name=format!("Gobro-{}.png",std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis());
                let path=downloads::destination(value["dir"].as_str().unwrap_or_default(),&name,"png",&webview.state::<PathBuf>()).map_err(|e|e.to_string())?;
                std::fs::File::create_new(&path).and_then(|mut f|f.write_all(&bytes)).map_err(|e|e.to_string())?;
                return Ok(json!(name))
            }
            let w=webview.window();
            let site=w.get_webview(&format!("site{id}")).filter(|v|v.window()==w).ok_or("Нет страницы")?;
            let (tx,rx)=std::sync::mpsc::channel();
            site.with_webview(move|wv|unsafe{
                if let Ok(core)=wv.controller().CoreWebView2(){
                    let params=json!({"format":"png","captureBeyondViewport":value==true,"fromSurface":true});
                    let _=core.CallDevToolsProtocolMethod(&HSTRING::from("Page.captureScreenshot"),&HSTRING::from(params.to_string()),
                        &webview2_com::CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move|hr,result|{
                            if hr.is_ok()&&result.len()<64000000&&let Ok(mut v)=serde_json::from_str::<Value>(&result){let _=tx.send(v["data"].take());}
                            Ok(())
                        })));
                }
            }).map_err(|e|e.to_string())?;
            rx.recv_timeout(std::time::Duration::from_secs(12)).map_err(|_|"Не удалось получить снимок".into())
        }).await.map_err(|_|"Ошибка обработки")?
    }
    if action=="refreshFilters"{
        if PRIVATE.load(SeqCst)||!trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(move||{
            let dir=webview.state::<PathBuf>();
            if !data::load(&dir).is_ok_and(|s|s.rules.automatic){return Err("Обновление выключено".into())}
            filters::refresh(&dir).map_err(|e|e.to_string())
        }).await.map_err(|_|"Не удалось обновить фильтры")?
    }
    if matches!(action.as_str(),"selection"|"translateHere"|"translationState"|"language"|"canDiscard"|"levels"|"pip"|"adjust"){
        if !trusted(&webview)||id==0{return Err("Нет доступа".into())}
        let w=webview.window();
        let site=w.get_webview(&format!("site{id}")).filter(|v|v.window()==w).ok_or("Вкладка закрыта")?;
        let script=match action.as_str(){
            "canDiscard"=>{
                if downloads::running(id){return Ok(json!(false))}
                "window.gobroEdited===false&&!document.querySelector('iframe,frame')&&![...document.querySelectorAll('audio,video')].some(m=>!m.paused)".to_string()
            }
            "selection"=>"getSelection()?.toString().slice(0,4000)||''".to_string(),
            "language"=>include_str!("language.js").to_string(),
            "translationState"=>"window.gobroTranslation?.state||'original'".to_string(),
            "translateHere"=>{
                if !value.as_str().is_some_and(|s|s=="restore"||(2..=3).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_lowercase())){
                    return Err("Неизвестный язык".into())
                }
                format!("({})({value})",include_str!("translate.js"))
            }
            "levels"=>"(()=>{const a=[...document.querySelectorAll('audio,video')],m=a.find(m=>!m.paused)||a[0];return m?[m.volume,m.playbackRate,!!document.pictureInPictureElement]:null})()".to_string(),
            "adjust"=>{
                let key=match value["key"].as_str(){Some("volume")=>"volume",Some("rate")=>"playbackRate",_=>return Err("Проверьте параметр".into())};
                let n=value["n"].as_f64().ok_or("Не задано значение")?;
                if !(if key=="volume"{0.0..=1.0}else{0.25..=4.0}).contains(&n){return Err("Значение вне диапазона".into())}
                format!("({})('{key}',{n})",include_str!("adjust.js"))
            }
            _=>{
                use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
                let (tx,rx)=std::sync::mpsc::channel();
                site.with_webview(move|wv|unsafe{
                    let params=json!({"expression":include_str!("pip.js"),"userGesture":true,"awaitPromise":true,"returnByValue":true});
                    if let Ok(core)=wv.controller().CoreWebView2(){
                        let _=core.CallDevToolsProtocolMethod(&HSTRING::from("Runtime.evaluate"),&HSTRING::from(params.to_string()),
                            &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move|hr,result|{
                                let v=serde_json::from_str::<Value>(&result).unwrap_or_default();
                                let _=tx.send(hr.is_ok()&&v["result"]["value"]==true);
                                Ok(())
                            })));
                    }
                }).map_err(|e|e.to_string())?;
                return Ok(json!(rx.recv_timeout(std::time::Duration::from_secs(3)).unwrap_or(false)))
            }
        };
        let (tx,rx)=std::sync::mpsc::channel();
        site.eval_with_callback(script,move|result|{let _=tx.send(result);}).map_err(|e|e.to_string())?;
        let result=rx.recv_timeout(std::time::Duration::from_secs(2)).map_err(|_|"Страница не ответила")?;
        return serde_json::from_str(&result).map_err(|_|"Страница не ответила".into())
    }
    if action=="portraits"{
        if !trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(||json!(data::portraits()))
            .await.map_err(|_|"Не удалось прочитать список героев".to_owned())
    }
    if matches!(action.as_str(),"checkUpdate"|"downloadUpdate"|"installUpdate"){
        if PRIVATE.load(SeqCst)||!trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(move||{
            let version=value.as_str().unwrap_or_default();
            match action.as_str(){
                "downloadUpdate"=>update::download(&webview,version),
                "installUpdate"=>update::install(&webview,version,id.into()),
                _=>update::check(),
            }.map_err(|e|e.to_string())
        })
            .await.map_err(|_|"Не удалось проверить обновления")?
    }
    if action.starts_with("vault")||action.starts_with("addon"){
        if PRIVATE.load(SeqCst)||!trusted(&webview){return Err("Нет доступа".into())}
        return tauri::async_runtime::spawn_blocking(move||{
            let dir=webview.state::<PathBuf>();
            if matches!(action.as_str(),"vaultExport"|"vaultShow"){
                let hwnd=webview.window().hwnd().map_err(|e|e.to_string())?;
                consent::confirm(hwnd,action=="vaultExport").map_err(|e|e.to_string())?;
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
fn browser_window(app:&AppHandle,n:u32,source:Option<(&str,u32)>,snapshot:Option<Value>)->Result<tauri::Window>{
    let dir=app.state::<PathBuf>();
    let private=PRIVATE.load(SeqCst);
    let suffix=if n==0{String::new()}else{n.to_string()};
    let w=tauri::window::WindowBuilder::new(app,format!("main{suffix}")).visible(n==0).focused(n==0).title(if private{"gobro · Приватное окно"}else{"gobro"}).decorations(false).inner_size(1140.,740.).min_inner_size(500.,390.).build()?;
    use windows::Win32::Globalization::{GetUserDefaultUILanguage,LCIDToLocaleName};
    let mut locale=[0u16;85];
    // SAFETY: LCIDToLocaleName receives the length of the writable buffer.
    let len=unsafe{LCIDToLocaleName(GetUserDefaultUILanguage().into(),Some(&mut locale),0)};
    let language=String::from_utf16_lossy(&locale[..len.saturating_sub(1).max(0) as usize]);
    let b=webview(panel_name(&w),PANEL.parse()?)
        .initialization_script(format!("window.systemLanguage={}",json!(language)))
        .data_directory(dir.join(if private{"PrivatePanel"}else{"Panel"}))
        .incognito(private)
        .disable_drag_drop_handler()
        .on_navigation(|u|u.as_str()==PANEL)
        .on_download(|_,_|false)
        .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny);
    let b=if let Some(snapshot)=snapshot{
        state(&w,|s|s.session=Some(snapshot.clone()));
        b.initialization_script(format!("window.restored={snapshot}"))
    }else if let Some((from,id))=source{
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
        s.SetAreDefaultScriptDialogsEnabled(false).unwrap();
        s.SetAreDefaultContextMenusEnabled(true).unwrap();
        s.SetAreDevToolsEnabled(false).unwrap();
        s.SetIsZoomControlEnabled(false).unwrap();
    })?;
    let win=w.clone();
    w.on_window_event(move|event|match event{
        tauri::WindowEvent::Resized(size)=>{let _=layout(&win,*size);}
        tauri::WindowEvent::CloseRequested{api,..}=>{
            if state(&win,|s|s.locked){
                use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW,MB_YESNO,MB_DEFBUTTON2,MB_ICONWARNING,IDYES};
                if unsafe{MessageBoxW(win.hwnd().ok(),&HSTRING::from("В окне есть защищённые вкладки. Закрыть окно?"),&HSTRING::from("Gobro"),MB_YESNO|MB_DEFBUTTON2|MB_ICONWARNING)}!=IDYES{
                    api.prevent_close();
                    return
                }
            }
            let views=win.webviews();
            if views.iter().any(|v|v.label().strip_prefix("site").and_then(|n|n.parse().ok()).is_some_and(downloads::running)){
                use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW,MB_YESNO,MB_DEFBUTTON2,MB_ICONWARNING,IDYES};
                if unsafe{MessageBoxW(win.hwnd().ok(),&HSTRING::from("Закрыть окно и отменить его незавершённые загрузки?"),&HSTRING::from("Gobro"),MB_YESNO|MB_DEFBUTTON2|MB_ICONWARNING)}!=IDYES{
                    api.prevent_close();
                    return
                }
            }
            for v in views{
                if let Some(id)=v.label().strip_prefix("site").and_then(|n|n.parse().ok()){
                    downloads::close(win.app_handle(),id);
                    let _=native::answer(id,0,false);
                }
            }
        }
        tauri::WindowEvent::Destroyed=>{
            login_picker::hide(&panel_name(&win));
            vault::lock(&panel_name(&win));
            WINDOWS.with_borrow_mut(|m|{m.remove(win.label());});
            // A pending transfer or preloaded panel must never keep the profile locked.
            let others=win.windows();
            if !others.values().any(|other|other.label()!=win.label()&&other.label().starts_with("main")&&other.is_visible().unwrap_or(true)){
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
fn webview(label:impl Into<String>,url:tauri::Url)->WebviewBuilder<tauri::Wry>{
    let b=WebviewBuilder::new(label,WebviewUrl::External(url));
    if *update::LEGACY_HANDOFF{b}else{b.additional_browser_args(browser_args())}
}

// Keep SmartScreen enabled when creating a fresh WebView2 environment.
fn browser_args()->&'static str{
    if std::env::var_os("GOBRO_JITLESS").as_deref()==Some(std::ffi::OsStr::new("1")){
        "--site-per-process --js-flags=--jitless"
    }else{
        "--site-per-process"
    }
}

fn main(){
    use windows::Win32::System::LibraryLoader::{SetDefaultDllDirectories,LOAD_LIBRARY_SEARCH_DEFAULT_DIRS};
    // SAFETY: set the process search path once, before starting WebView2 or worker threads.
    if let Err(e)=unsafe{SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_DEFAULT_DIRS)}{
        startup_error(&e.to_string())
    }
    if std::env::args().nth(1).as_deref()==Some("--register-browser"){
        if let Err(e)=links::register(){startup_error(&e.to_string())}
        return
    }
    let updating=std::env::args().nth(1).as_deref()==Some("--gobro-update");

    if tauri::webview_version().is_err(){
        startup_error("Не удалось найти WebView2. Установите или восстановите Microsoft Edge WebView2 Runtime (Evergreen x64) с сайта Microsoft и запустите gobro снова. Без сети используйте автономный установщик.")
    }
    let app=tauri::Builder::default().invoke_handler(tauri::generate_handler![control,portrait,menu_preview]).setup(move|app|{
        let test=cfg!(debug_assertions)&&std::env::args().any(|a|a=="--test");
        let dir=if test&&std::env::var_os("GOBRO_QA_ID").is_none(){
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
        if private{
            let lock=update::private_lock(&dir)?;
            lock.try_lock_shared()?;
            app.manage(lock);
        }else{
            let lock=std::fs::File::options().create(true).write(true).truncate(false).open(dir.join("profile.lock"))?;
            let queued=if let Some(raw)=std::env::args().nth(1){
                links::enqueue(&dir,&raw)?
            }else{false};
            match lock.try_lock(){
                Err(std::fs::TryLockError::WouldBlock) if queued=>std::process::exit(0),
                other=>other?,
            }
            app.manage(lock);
            if !cfg!(debug_assertions) && std::env::var_os("GOBRO_QA_ID").is_none()
                && std::env::current_exe().is_ok_and(|p|p.with_file_name("unins000.exe").exists()){
                if let Err(e)=links::register(){eprintln!("Gobro registration: {e}")}
            }
            native::rules(data::load(&dir).unwrap_or_default().rules);
            if let Ok(db)=store::open(&dir){app.manage(Database::new(db));}
        }
        app.manage(dir.clone());
        let w=browser_window(app.handle(),0,None,None)?;
        if !cfg!(debug_assertions) && !private && !updating && std::env::var_os("GOBRO_QA_ID").is_none(){
            if let Err(e)=links::offer_default(w.hwnd()?,&dir){eprintln!("Gobro default browser: {e}")}
        }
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
    }).build(tauri::generate_context!()).unwrap_or_else(|_|startup_error("Не удалось запустить gobro. Проверьте, не открыт ли профиль в другом окне."));
    let code=app.run_return(|app,event|{
        if matches!(event,tauri::RunEvent::Exit){
            if let Some(lock)=app.try_state::<std::fs::File>(){let _=lock.unlock();}
        }
    });
    update::finish();
    std::process::exit(code);
}
