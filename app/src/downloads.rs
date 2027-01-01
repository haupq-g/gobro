use super::{Result,send,data};
use serde_json::{Value,json};
use std::{cell::RefCell,collections::HashMap,fs,path::{Path,PathBuf}};
use tauri::{Manager,AppHandle};
use webview2_com::{Microsoft::Web::WebView2::Win32::*,*};
use windows::{core::{Interface,PWSTR,HSTRING},Win32::{Foundation::HWND,System::Com::*,UI::Shell::*}};

struct Request{
    tab:u32,args:ICoreWebView2DownloadStartingEventArgs,wait:ICoreWebView2Deferral,ext:String
}
struct Job{
    waiting:Option<ICoreWebView2Deferral>,
    tab:u32,detached:bool,uri:String,op:ICoreWebView2DownloadOperation,target:PathBuf,temp:PathBuf
}
thread_local!{
    static NEXT:std::cell::Cell<u32>=const{std::cell::Cell::new(0)};
    static ASK:RefCell<HashMap<u32,Request>>=RefCell::new(HashMap::new());
    static JOBS:RefCell<HashMap<u32,Job>>=RefCell::new(HashMap::new());
    static DONE:RefCell<HashMap<u32,PathBuf>>=RefCell::new(HashMap::new());
}

pub use crate::paths::{destination,extension,local_path};
pub fn active()->bool{
    ASK.with_borrow(|q|!q.is_empty())||JOBS.with_borrow(|q|!q.is_empty())
}
pub fn browse(hwnd:HWND)->Result<String>{
    pick(hwnd,true)
}
pub fn pick(hwnd:HWND,folder:bool)->Result<String>{
    unsafe{
        let d:IFileOpenDialog=CoCreateInstance(&FileOpenDialog,None,CLSCTX_INPROC_SERVER)?;
        let mode=if folder{FOS_PICKFOLDERS}else{FOS_FILEMUSTEXIST};
        d.SetOptions(mode|FOS_FORCEFILESYSTEM|FOS_PATHMUSTEXIST|FOS_NOCHANGEDIR|FOS_DONTADDTORECENT)?;
        if let Err(e)=d.Show(Some(hwnd)){
            if e.code().0 as u32==0x800704c7{return Ok(String::new())}
            return Err(e.into())
        }
        Ok(take_pwstr(d.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?))
    }
}
pub fn install(view:&ICoreWebView2,app:AppHandle,tab:u32)->windows::core::Result<()>{
    unsafe{
        let mut token=0;
        view.cast::<ICoreWebView2_4>()?.add_DownloadStarting(&DownloadStartingEventHandler::create(Box::new(move|view,args|{
            let a=args.unwrap();
            a.SetCancel(true)?;
            a.SetHandled(true)?;
            let mut s=PWSTR::null();
            a.DownloadOperation()?.Uri(&mut s)?;
            let uri=take_pwstr(s);
            let reject=|message:&str|send(&app,tab,json!({"warning":message,"downloadRejected":true}));
            let Ok(url)=tauri::Url::parse(&uri) else{reject("Не удалось определить источник файла");return Ok(())};
            let source=if data::allowed(&url){url.origin().ascii_serialization()}
            else{
                view.unwrap().Source(&mut s)?;
                let page=tauri::Url::parse(&take_pwstr(s)).ok().filter(data::allowed);
                let Some(page)=page.filter(|p|generated(&url,p)) else{
                    reject("Загрузка из этого источника запрещена");return Ok(())
                };
                format!("создано на странице {} · проверьте файл",page.origin().ascii_serialization())
            };
            if ASK.with_borrow(|q|!q.is_empty()){
                reject("Сначала завершите выбор папки для предыдущего файла");return Ok(())
            }
            if url.scheme()!="data"&&let Some((id,op))=JOBS.with_borrow(|q|q.iter()
                .find(|(_,j)|j.tab==tab&&j.uri==uri).map(|(&id,j)|(id,j.op.clone()))){
                let mut reason=COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON::default();
                op.InterruptReason(&mut reason)?;
                if reason!=COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NONE && reason!=COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED{
                    terminate(&app,id,"Загрузка прервана. Скачайте файл заново");
                    reject("Загрузка прервана. Скачайте файл заново");
                }else{reject("Этот файл уже загружается. Ход загрузки — Ctrl+J")}
                return Ok(())
            }
            if detached(tab){return Ok(())}
            a.ResultFilePath(&mut s)?;
            let suggested=PathBuf::from(take_pwstr(s));
            let name=suggested.file_name().and_then(|s|s.to_str()).unwrap_or("");
            let Some(ext)=extension(name) else{
                send(&app,tab,json!({"warning":"Нельзя сохранить файл с таким именем в Windows.","downloadRejected":true}));
                return Ok(())
            };
            let id=NEXT.with(|n|{n.set(n.get()+1);n.get()});
            let wait=a.GetDeferral()?;
            ASK.with(|q|q.borrow_mut().insert(id,Request{tab,args:a.clone(),wait,ext}));
            send(&app,tab,json!({"download":id,"name":name,"caution":url.scheme()!="https"||caution(name),"dir":app.path().download_dir().ok(),"origin":source}));
            Ok(())
        })),&mut token)
    }
}
fn generated(url:&tauri::Url,page:&tauri::Url)->bool{
    data::allowed(page)&&(url.scheme()=="data"||url.scheme()=="blob"&&url.origin()==page.origin())
}
fn caution(name:&str)->bool{
    !matches!(extension(name).as_deref(),Some("txt"|"pdf"|"jpg"|"jpeg"|"png"|"webp"|"gif"|"mp3"|"mp4"|"webm"|"wav"|"json"))
}
fn cleanup(temp:&Path){
    let _=fs::remove_file(temp);
    if let Some(dir)=temp.parent(){let _=fs::remove_dir(dir);}
}
fn supports_zone(target:&Path)->Result<bool>{
    use windows::Win32::Storage::FileSystem::{GetVolumePathNameW,GetVolumeInformationW};
    let mut root=[0u16;32768];
    let mut flags=0;
    unsafe{
        GetVolumePathNameW(&HSTRING::from(target.parent().unwrap().as_os_str()),&mut root)?;
        GetVolumeInformationW(windows::core::PCWSTR(root.as_ptr()),None,None,None,Some(&mut flags),None)?;
    }
    Ok(flags&0x40000!=0) // FILE_NAMED_STREAMS
}
fn check_volume(target:&Path,v:&Value)->Result<bool>{
    let zone=supports_zone(target)?;
    if !zone&&v["unmarked"]!=true{
        return Err("Этот диск не поддерживает метку безопасности Windows. Выберите NTFS или подтвердите сохранение без метки.".into())
    }
    Ok(zone)
}
fn publish(temp:&Path,target:&Path,zone:bool)->Result<()>{
    use windows::Win32::Storage::FileSystem::{MoveFileExW,MOVEFILE_WRITE_THROUGH};
    if zone{
        let mut stream=temp.as_os_str().to_os_string();
        stream.push(":Zone.Identifier");
        let mark=b"[ZoneTransfer]\r\nZoneId=3\r\n";
        let mut existing=Vec::new();
        use std::io::Read;
        let read=fs::File::open(&stream).and_then(|f|f.take(mark.len() as u64+1).read_to_end(&mut existing));
        if read.is_err()||existing!=mark{
            fs::write(stream,mark)?;
        }
    }
    // Same volume, no replacement even if another writer won the race.
    unsafe{MoveFileExW(&HSTRING::from(temp.as_os_str()),&HSTRING::from(target.as_os_str()),MOVEFILE_WRITE_THROUGH)?};
    Ok(())
}
pub fn pdf(view:&ICoreWebView2,app:AppHandle,id:u32,v:&Value)->Result<()>{
    let target=destination(v["dir"].as_str().unwrap_or(""),v["name"].as_str().unwrap_or(""),"pdf",&app.state::<PathBuf>())?;
    let zone=check_volume(&target,v)?;
    let printer=view.cast::<ICoreWebView2_7>()?;
    let staging=target.parent().unwrap().join(format!(".gobro-pdf-{}-{id}",std::process::id()));
    fs::create_dir(&staging)?;
    let temp=staging.join("page.pdf");
    let path=temp.clone();
    let result=unsafe{printer.PrintToPdf(&HSTRING::from(temp.as_os_str()),None,
        &PrintToPdfCompletedHandler::create(Box::new(move|hr,ok|{
            let saved=hr.is_ok()&&ok&&publish(&path,&target,zone).is_ok();
            cleanup(&path);
            send(&app,id,json!({"warning":if saved{"PDF сохранён"}else{"Не удалось сохранить PDF"}}));
            Ok(())
        })))};
    if result.is_err(){cleanup(&temp)}
    Ok(result?)
}
pub fn choose(app:&AppHandle,id:u32,v:&Value)->Result<()>{
    if v.is_null(){
        if let Some(req)=ASK.with(|q|q.borrow_mut().remove(&id)){unsafe{req.wait.Complete()?}}
        return Ok(())
    }
    let target=ASK.with(|q|{
        let q=q.borrow();
        let req=q.get(&id).ok_or("Запрос завершён")?;
        destination(v["dir"].as_str().unwrap_or(""),v["name"].as_str().unwrap_or(""),&req.ext,&app.state::<PathBuf>())
    })?;
    let zone=check_volume(&target,v)?;
    let staging=target.parent().unwrap().join(format!(".gobro-{}-{id}",std::process::id()));
    fs::create_dir(&staging)?;
    let temp=staging.join(target.file_name().unwrap());
    let req=ASK.with(|q|q.borrow_mut().remove(&id)).unwrap();
    let result=begin(app,id,&req,&target,&temp,zone);
    if result.is_err(){
        JOBS.with(|q|q.borrow_mut().remove(&id));
        cleanup(&temp);
    }
    let limit=v["limit"].as_u64().unwrap_or(0).min(10);
    if result.is_ok()&&limit>0&&JOBS.with_borrow(|jobs|jobs.values().filter(|j|j.waiting.is_none()).count()>limit as usize){
        JOBS.with_borrow_mut(|jobs|jobs.get_mut(&id).unwrap().waiting=Some(req.wait));
        send(app,0,json!({"job":id,"queued":true}));
    }else{unsafe{req.wait.Complete()?}}
    result
}
fn begin(app:&AppHandle,id:u32,req:&Request,target:&Path,temp:&Path,zone:bool)->Result<()>{
    unsafe{
        let op=req.args.DownloadOperation()?;
        let mut raw=PWSTR::null();
        op.Uri(&mut raw)?;
        let mut uri=take_pwstr(raw);
        if uri.starts_with("data:"){uri=String::new()}
        req.args.SetResultFilePath(&HSTRING::from(temp.as_os_str()))?;
        let mut token=0;
        let h=app.clone();
        let mut total=0;
        op.TotalBytesToReceive(&mut total)?;
        let last=std::cell::Cell::new(None::<std::time::Instant>);
        op.add_BytesReceivedChanged(&BytesReceivedChangedEventHandler::create(Box::new(move|o,_|{
            if last.get().is_some_and(|t|t.elapsed().as_millis()<150){return Ok(())}
            last.set(Some(std::time::Instant::now()));
            let mut bytes=0;
            o.unwrap().BytesReceived(&mut bytes)?;
            send(&h,0,json!({"job":id,"bytes":bytes}));
            Ok(())
        })),&mut token)?;
        let h=app.clone();
        op.add_StateChanged(&StateChangedEventHandler::create(Box::new(move|o,_|{
            let o=o.unwrap();
            let mut state=COREWEBVIEW2_DOWNLOAD_STATE::default();
            let mut reason=COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON::default();
            let mut bytes=0;
            o.State(&mut state)?;
            if state==COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS{
                send(&h,0,json!({"job":id,"paused":false}));
                return Ok(())
            }
            o.InterruptReason(&mut reason)?;
            o.BytesReceived(&mut bytes)?;
            let mut can=windows::core::BOOL::default();
            if state==COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED && reason!=COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED
                && o.CanResume(&mut can).is_ok() && can.as_bool(){
                send(&h,0,json!({"job":id,"paused":true,"interrupted":reason!=COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED,"bytes":bytes}));
                return Ok(())
            }
            let Some(job)=JOBS.with(|q|q.borrow_mut().remove(&id)) else{return Ok(())};
            finish(&h,&job);
            if state==COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED{
                send(&h,0,json!({"job":id,"saving":true,"bytes":bytes}));
                let h=h.clone();
                let Job{temp,target,..}=job;
                // Windows may scan the file during marking or rename. Keep WebView2 on the UI thread.
                tauri::async_runtime::spawn_blocking(move||{
                    let saved=publish(&temp,&target,zone).is_ok();
                    let status=if saved{"Сохранено"}
                        else if target.exists(){"Файл уже существует. Выберите другое имя"}
                        else{"Не удалось сохранить. Проверьте диск и права на папку"};
                    cleanup(&temp);
                    let _=h.clone().run_on_main_thread(move||{
                        if saved{DONE.with(|q|q.borrow_mut().insert(id,target.parent().unwrap().to_owned()));}
                        send(&h,0,json!({"job":id,"status":status,"bytes":bytes}));
                    });
                });
                return Ok(())
            }
            cleanup(&job.temp);
            let status=if reason==COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED{"Отменено".into()}
            else{match reason{
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_FILE_NO_SPACE=>"На диске нет места".into(),
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_FILE_ACCESS_DENIED=>"Нет доступа к папке".into(),
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_FILE_TOO_LARGE=>"Файл слишком большой для этого диска".into(),
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_DISCONNECTED|COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_TIMEOUT|
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_FAILED=>"Загрузка прервана. Проверьте соединение и повторите".into(),
                _=>format!("Загрузка прервана. Код WebView2 — {}",reason.0)
            }};
            send(&h,0,json!({"job":id,"status":status,"bytes":bytes}));
            Ok(())
        })),&mut token)?;
        let retry=tauri::Url::parse(&uri).ok().filter(data::allowed).map(|u|u.to_string());
        JOBS.with(|q|q.borrow_mut().insert(id,Job{waiting:None,tab:req.tab,detached:false,uri,op,target:target.into(),temp:temp.into()}));
        req.args.SetCancel(false)?;
        send(app,0,json!({"job":id,"name":target.file_name().unwrap().to_string_lossy(),"total":total,"bytes":0,"retry":retry}));
    }
    Ok(())
}
pub fn control(id:u32,pause:bool)->Result<()>{
    let op=JOBS.with(|q|q.borrow().get(&id).map(|job|job.op.clone())).ok_or("Загрузка уже завершена")?;
    unsafe{if pause{op.Pause()?}else{op.Resume()?}}
    Ok(())
}
pub fn cancel(app:&AppHandle,id:u32)->Result<()>{
    if JOBS.with_borrow(|q|q.get(&id).is_some_and(|job|job.waiting.is_some())){
        terminate(app,id,"Отменено");
        return Ok(())
    }
    let op=JOBS.with(|q|q.borrow().get(&id).map(|job|job.op.clone()));
    if let Some(op)=op{unsafe{op.Cancel()?}}
    Ok(())
}
fn terminate(app:&AppHandle,id:u32,status:&str){
    let job=JOBS.with_borrow_mut(|q|q.remove(&id));
    if let Some(job)=job{
        unsafe{let _=job.op.Cancel();}
        cleanup(&job.temp);
        finish(app,&job);
        send(app,0,json!({"job":id,"status":status}));
    }
}
pub fn detached(tab:u32)->bool{
    JOBS.with_borrow(|jobs|jobs.values().any(|j|j.tab==tab&&j.detached))
}
pub fn running(tab:u32)->bool{
    JOBS.with_borrow(|jobs|jobs.values().any(|j|j.tab==tab))
}
fn finish(app:&AppHandle,job:&Job){
    if let Some(wait)=&job.waiting{
        unsafe{let _=wait.Complete();}
    }else{
        let next=JOBS.with_borrow_mut(|q|q.iter_mut().filter(|(_,j)|j.waiting.is_some()).min_by_key(|(id,_)|**id)
            .map(|(&id,j)|(id,j.waiting.take().unwrap())));
        if let Some((id,wait))=next{
            send(app,0,json!({"job":id,"queued":false}));
            if unsafe{wait.Complete()}.is_err(){terminate(app,id,"Не удалось начать загрузку")}
        }
    }
    if job.detached&&!running(job.tab)&&let Some(v)=app.get_webview(&format!("site{}",job.tab)){
        let _=tauri::async_runtime::spawn_blocking(move||v.close());
    }
}
pub fn detach(tab:u32)->bool{
    dismiss(tab);
    JOBS.with_borrow_mut(|jobs|{
        for j in jobs.values_mut().filter(|j|j.tab==tab){j.detached=true}
    });
    detached(tab)
}
fn dismiss(tab:u32){
    let requests=ASK.with(|q|q.borrow().iter().filter(|(_,r)|tab==0||r.tab==tab).map(|(&id,_)|id).collect::<Vec<_>>());
    for id in requests{if let Some(r)=ASK.with(|q|q.borrow_mut().remove(&id)){unsafe{let _=r.wait.Complete();}}}
}
pub fn close(app:&AppHandle,tab:u32){
    dismiss(tab);
    let jobs=JOBS.with(|q|q.borrow().iter().filter(|(_,r)|tab==0||r.tab==tab).map(|(&id,_)|id).collect::<Vec<_>>());
    for id in jobs{terminate(app,id,"Отменено");}
}
pub fn folder(id:u32)->Result<()>{
    let path=DONE.with(|q|q.borrow().get(&id).cloned()).ok_or("Папка недоступна")?;
    if !path.is_dir(){return Err("Папка недоступна".into())}
    let windows=PathBuf::from(std::env::var_os("SystemRoot").ok_or("Проводник недоступен")?);
    std::process::Command::new(windows.join("explorer.exe")).arg(path).spawn()?;
    Ok(())
}

#[test]
fn file_rules()->Result<()>{
    for name in ["..\\x.txt","CON.txt","data:bad.txt","COM1.zip","a/ok.txt","..","x.bat.","nul.txt","x\u{202e}.txt","foo ",""]{
        assert!(extension(name).is_none());
    }
    for name in ["Gobro-Setup-0.1.22.exe","gobro-0.1.22-win64.zip","x.bat","mod.jar","LICENSE",".env","component.msi","x.pdf.EXE"]{
        assert!(extension(name).is_some()&&caution(name));
    }
    assert!(!caution("photo.PNG"));
    let base=std::env::temp_dir().join(format!("gobro-files-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos()));
    fs::create_dir(&base)?;
    let profile=base.join("profile");
    fs::create_dir(&profile)?;
    assert!(destination(profile.to_str().unwrap(),"a.txt","txt",&profile).is_err());
    let path=destination(base.to_str().unwrap(),"a.txt","txt",&profile)?;
    fs::write(&path,"old")?;
    let temp=base.join("temp.txt");
    fs::write(&temp,"new")?;
    assert!(publish(&temp,&path,true).is_err());
    assert_eq!(fs::read_to_string(&path)?,"old");
    assert!(supports_zone(&path)?);
    let no_streams=base.join("portable.txt");
    publish(&temp,&no_streams,false)?;
    assert_eq!(fs::read(no_streams)?,b"new");
    let page=tauri::Url::parse("https://example.org/export")?;
    for (url,ok) in [("blob:https://example.org/id",true),("blob:https://other.test/id",false),
        ("data:text/plain,ok",true),("file:///C:/test",false),("blob:null/id",false)]{
        assert_eq!(generated(&tauri::Url::parse(url)?,&page),ok)
    }
    fs::remove_dir_all(base)?;
    Ok(())
}
