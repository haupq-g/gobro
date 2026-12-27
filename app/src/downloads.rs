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
    tab:u32,uri:String,op:ICoreWebView2DownloadOperation,target:PathBuf,temp:PathBuf
}
thread_local!{
    static NEXT:std::cell::Cell<u32>=const{std::cell::Cell::new(0)};
    static ASK:RefCell<HashMap<u32,Request>>=RefCell::new(HashMap::new());
    static JOBS:RefCell<HashMap<u32,Job>>=RefCell::new(HashMap::new());
    static DONE:RefCell<HashMap<u32,PathBuf>>=RefCell::new(HashMap::new());
}

fn extension(name:&str)->Option<String>{
    let (stem,ext)=name.rsplit_once('.')?;
    let base=stem.split('.').next()?.trim().to_uppercase();
    let ext=ext.to_ascii_lowercase();
    if name.chars().count()>170||name.contains(['\\','/',':','*','?','"','<','>','|'])||
        name.chars().any(|c|c.is_control()||matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))||
        base.is_empty()||matches!(base.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"CONIN$"|"CONOUT$")||
        base.starts_with("COM")||base.starts_with("LPT")||
        !matches!(ext.as_str(),"txt"|"pdf"|"jpg"|"jpeg"|"png"|"webp"|"gif"|"mp3"|"mp4"|"webm"|"wav"|"csv"|"json"){
        return None
    }
    Some(ext)
}

pub fn browse(hwnd:HWND)->Result<String>{
    unsafe{
        let d:IFileOpenDialog=CoCreateInstance(&FileOpenDialog,None,CLSCTX_INPROC_SERVER)?;
        d.SetOptions(FOS_PICKFOLDERS|FOS_FORCEFILESYSTEM|FOS_PATHMUSTEXIST|FOS_NOCHANGEDIR)?;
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
        view.cast::<ICoreWebView2_4>()?.add_DownloadStarting(&DownloadStartingEventHandler::create(Box::new(move|_,args|{
            let a=args.unwrap();
            a.SetCancel(true)?;
            a.SetHandled(true)?;
            let mut s=PWSTR::null();
            a.DownloadOperation()?.Uri(&mut s)?;
            let uri=take_pwstr(s);
            let Ok(url)=tauri::Url::parse(&uri) else{return Ok(())};
            if !data::allowed(&url)||ASK.with(|q|!q.borrow().is_empty()){return Ok(())}
            let retry=JOBS.with(|q|q.borrow().iter().find(|(_,j)|j.tab==tab&&j.uri==uri).map(|(&id,_)|id));
            if let Some(id)=retry{
                terminate(&app,id,"Загрузка прервана. Повторный запрос остановлен");
                return Ok(())
            }
            a.ResultFilePath(&mut s)?;
            let suggested=PathBuf::from(take_pwstr(s));
            let name=suggested.file_name().and_then(|s|s.to_str()).unwrap_or("");
            let Some(ext)=extension(name) else{
                send(&app,tab,json!({"warning":"Загрузка заблокирована. Недопустимое имя или тип файла."}));
                return Ok(())
            };
            let id=NEXT.with(|n|{n.set(n.get()+1);n.get()});
            let wait=a.GetDeferral()?;
            ASK.with(|q|q.borrow_mut().insert(id,Request{tab,args:a.clone(),wait,ext}));
            send(&app,tab,json!({"download":id,"name":name,"dir":app.path().download_dir().ok(),"origin":url.origin().ascii_serialization()}));
            Ok(())
        })),&mut token)
    }
}
fn destination(dir:&str,name:&str,ext:&str,profile:&Path)->Result<PathBuf>{
    if extension(name).as_deref()!=Some(ext){return Err("Проверьте имя и исходное расширение".into())}
    let path=Path::new(dir);
    if !path.is_absolute()||dir.starts_with(['\\','/'])||dir.contains('/')||dir.split('\\').any(|s|s==".."||s==".")||dir.matches(':').count()!=1{
        return Err("Выберите локальную папку".into())
    }
    let drive=HSTRING::from(dir.get(..3).ok_or("Недопустимый путь")?);
    if !matches!(unsafe{windows::Win32::Storage::FileSystem::GetDriveTypeW(&drive)},2|3){
        return Err("Нужен локальный диск".into())
    }
    let real=path.canonicalize()?;
    if !real.to_string_lossy().trim_start_matches(r"\\?\").eq_ignore_ascii_case(dir.trim_end_matches('\\')) && path.parent().is_some(){
        return Err("Выберите папку без перенаправления".into())
    }
    if real.starts_with(profile.canonicalize()?)||!real.is_dir(){return Err("Эта папка недоступна".into())}
    let target=path.join(name);
    if target.try_exists()?{return Err("Файл уже существует. Выберите другое имя".into())}
    Ok(target)
}
fn cleanup(temp:&Path){
    let _=fs::remove_file(temp);
    if let Some(dir)=temp.parent(){let _=fs::remove_dir(dir);}
}
fn publish(temp:&Path,target:&Path)->Result<()>{
    let mut stream=temp.as_os_str().to_os_string();
    stream.push(":Zone.Identifier");
    fs::write(stream,b"[ZoneTransfer]\r\nZoneId=3\r\n")?;
    fs::hard_link(temp,target)?;
    Ok(())
}
pub fn pdf(view:&ICoreWebView2,app:AppHandle,id:u32,v:&Value)->Result<()>{
    let target=destination(v["dir"].as_str().unwrap_or(""),v["name"].as_str().unwrap_or(""),"pdf",&app.state::<PathBuf>())?;
    let printer=view.cast::<ICoreWebView2_7>()?;
    let staging=target.parent().unwrap().join(format!(".gobro-pdf-{}-{id}",std::process::id()));
    fs::create_dir(&staging)?;
    let temp=staging.join("page.pdf");
    let path=temp.clone();
    let result=unsafe{printer.PrintToPdf(&HSTRING::from(temp.as_os_str()),None,
        &PrintToPdfCompletedHandler::create(Box::new(move|hr,ok|{
            let saved=hr.is_ok()&&ok&&publish(&path,&target).is_ok();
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
    let staging=target.parent().unwrap().join(format!(".gobro-{}-{id}",std::process::id()));
    fs::create_dir(&staging)?;
    let temp=staging.join(target.file_name().unwrap());
    let req=ASK.with(|q|q.borrow_mut().remove(&id)).unwrap();
    let result=begin(app,id,&req,&target,&temp);
    if result.is_err(){
        JOBS.with(|q|q.borrow_mut().remove(&id));
        cleanup(&temp);
    }
    unsafe{req.wait.Complete()?}
    result
}
fn begin(app:&AppHandle,id:u32,req:&Request,target:&Path,temp:&Path)->Result<()>{
    unsafe{
        let op=req.args.DownloadOperation()?;
        let mut raw=PWSTR::null();
        op.Uri(&mut raw)?;
        let uri=take_pwstr(raw);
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
            if state==COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS{return Ok(())}
            o.InterruptReason(&mut reason)?;
            o.BytesReceived(&mut bytes)?;
            let Some(job)=JOBS.with(|q|q.borrow_mut().remove(&id)) else{return Ok(())};
            let status=if state==COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED{
                if publish(&job.temp,&job.target).is_ok(){
                    DONE.with(|q|q.borrow_mut().insert(id,job.target.parent().unwrap().to_owned()));
                    "Сохранено".to_string()
                }else{"Не удалось сохранить без перезаписи".into()}
            }else if reason==COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED{"Отменено".into()}
            else{format!("Загрузка прервана. Код WebView2 — {}",reason.0)};
            cleanup(&job.temp);
            send(&h,0,json!({"job":id,"status":status,"bytes":bytes}));
            Ok(())
        })),&mut token)?;
        JOBS.with(|q|q.borrow_mut().insert(id,Job{tab:req.tab,uri,op,target:target.into(),temp:temp.into()}));
        req.args.SetCancel(false)?;
        send(app,0,json!({"job":id,"name":target.file_name().unwrap().to_string_lossy(),"total":total,"bytes":0}));
    }
    Ok(())
}
pub fn cancel(id:u32)->Result<()>{
    let op=JOBS.with(|q|q.borrow().get(&id).map(|job|job.op.clone()));
    if let Some(op)=op{unsafe{op.Cancel()?}}
    Ok(())
}
fn terminate(app:&AppHandle,id:u32,status:&str){
    if let Some(job)=JOBS.with(|q|q.borrow_mut().remove(&id)){
        unsafe{let _=job.op.Cancel();}
        cleanup(&job.temp);
        send(app,0,json!({"job":id,"status":status}));
    }
}
pub fn close(app:&AppHandle,tab:u32){
    let requests=ASK.with(|q|q.borrow().iter().filter(|(_,r)|tab==0||r.tab==tab).map(|(&id,_)|id).collect::<Vec<_>>());
    for id in requests{if let Some(r)=ASK.with(|q|q.borrow_mut().remove(&id)){unsafe{let _=r.wait.Complete();}}}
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
    for name in ["..\\x.txt","CON.txt","data:bad.txt","x.exe","a/ok.txt","..","x.bat","nul.txt","x\u{202e}.txt"]{
        assert!(extension(name).is_none());
    }
    let base=std::env::temp_dir().join(format!("gobro-files-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos()));
    fs::create_dir(&base)?;
    let profile=base.join("profile");
    fs::create_dir(&profile)?;
    assert!(destination(profile.to_str().unwrap(),"a.txt","txt",&profile).is_err());
    let path=destination(base.to_str().unwrap(),"a.txt","txt",&profile)?;
    fs::write(&path,"old")?;
    let temp=base.join("temp.txt");
    fs::write(&temp,"new")?;
    assert!(publish(&temp,&path).is_err());
    assert_eq!(fs::read_to_string(path)?,"old");
    fs::remove_dir_all(base)?;
    Ok(())
}
