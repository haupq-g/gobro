use crate::{Result, Database, downloads, store, vault};
use base64::prelude::*;
use ring::{digest::{digest, SHA256, Digest}, signature::{UnparsedPublicKey, ED25519}};
use serde_json::{Value,json};
use std::{
    env,fs::{self, File},io::{Cursor,Read,Write},os::windows::fs::OpenOptionsExt,
    path::{Path,PathBuf},process::Command,sync::{Mutex,mpsc},thread,
    time::{Duration,Instant},
};
use tauri::{Manager,Webview};
use windows::{core::{HSTRING,w},Win32::Storage::FileSystem::*};

const VERSION:&str=env!("CARGO_PKG_VERSION");
const PIN:&str=include_str!("../update.pub");
const API:&str="https://api.github.com/repos/haupq-g/gobro/releases?per_page=10";
const BASE:&str="https://github.com/haupq-g/gobro/releases/download";
const MAX_ZIP:u64=128*1024*1024;
const MAX_EXE:u64=256*1024*1024;

fn version(s:&str)->Option<[u16;3]> {
    let mut parts=s.split('.');
    let [a,b,c]=[parts.next()?.parse().ok()?,parts.next()?.parse().ok()?,parts.next()?.parse().ok()?];
    (s==format!("{a}.{b}.{c}")).then_some([a,b,c])
}

fn available(releases:&[Value],current:[u16;3])->Option<Value>{
    releases.iter().filter_map(|r|{
        let v=r["tag_name"].as_str()?.strip_prefix('v')?;
        let key=version(v)?;
        if r["draft"]!=false||key<=current{return None}
        let asset=|name:String| r["assets"].as_array()?.iter().find(|a|
            a["name"]==name && a["state"]=="uploaded" &&
            a["browser_download_url"]==format!("{BASE}/v{v}/{name}"));
        let name=format!("gobro-{v}-win64.zip");
        if asset(format!("{name}.sig"))?["size"]!=64{return None}
        let size=asset(name)?["size"].as_u64()?;
        if !(1..=MAX_ZIP).contains(&size){return None}
        // Release metadata can change the prompt only. The package still needs a valid signature.
        let critical=r["prerelease"]==false&&r["name"].as_str().is_some_and(|s|s.starts_with("[security] "));
        Some((key,json!({"version":v,"size":size,"preview":r["prerelease"]==true,"critical":critical})))
    }).max_by_key(|r|r.0).map(|r|r.1)
}

fn agent(seconds:u64)->ureq::Agent{
    ureq::Agent::config_builder().https_only(true)
        .user_agent(concat!("Gobro/",env!("CARGO_PKG_VERSION")))
        .timeout_global(Some(Duration::from_secs(seconds))).build().into()
}

pub fn check()->Result<Value>{
    static CACHE:Mutex<Option<(Instant,Value)>>=Mutex::new(None);
    if !cfg!(target_arch="x86_64")||PIN.trim().is_empty(){return Ok(Value::Null)}
    let mut cache=CACHE.lock().map_err(|_|"Ошибка проверки обновлений")?;
    if let Some((at,value))=cache.as_ref() && at.elapsed()<Duration::from_secs(65){
        return Ok(value.clone())
    }
    let bytes=agent(12).get(API).call()?.body_mut().with_config().limit(2*1024*1024).read_to_vec()?;
    let releases:Vec<Value>=serde_json::from_slice(&bytes)?;
    let result=available(&releases,version(VERSION).ok_or("Неизвестная версия")?).unwrap_or(Value::Null);
    *cache=Some((Instant::now(),result.clone()));
    Ok(result)
}

fn sha(bytes:&[u8])->String{
    digest(&SHA256,bytes).as_ref().iter().map(|b|format!("{b:02x}")).collect()
}

fn package(v:&str,bytes:&[u8],sig:&[u8],key:&[u8])->Result<Vec<u8>>{
    if !cfg!(target_arch="x86_64")||version(v)<=version(VERSION){return Err("Версия не подходит".into())}
    let message=format!("Gobro\n{v}\nwindows-x86_64\n{}",sha(bytes));
    UnparsedPublicKey::new(&ED25519,key).verify(message.as_bytes(),sig)
        .map_err(|_|"Неверная подпись пакета")?;
    let mut archive=zip::ZipArchive::new(Cursor::new(bytes))?;
    let entry=archive.by_name("gobro.exe")?;
    if entry.size()>MAX_EXE||!entry.is_file(){return Err("Неверный пакет".into())}
    let mut exe=Vec::new();
    entry.take(MAX_EXE+1).read_to_end(&mut exe)?;
    let pe=exe.get(60..64).map(|b|u32::from_le_bytes(b.try_into().unwrap()) as usize).unwrap_or(0);
    if exe.len() as u64>MAX_EXE||!exe.starts_with(b"MZ")||exe.get(pe..pe+6)!=Some(b"PE\0\0\x64\x86"){
        return Err("Нужна сборка Windows x64".into())
    }
    Ok(exe)
}

fn file_version(path:&Path)->Result<[u16;3]>{
    let name=HSTRING::from(path.as_os_str());
    unsafe{
        let size=GetFileVersionInfoSizeW(&name,None);
        if size==0{return Err("Нет версии файла".into())}
        let mut data=vec![0u8;size as usize];
        GetFileVersionInfoW(&name,None,size,data.as_mut_ptr().cast())?;
        let mut ptr=std::ptr::null_mut();
        let mut len=0;
        if !VerQueryValueW(data.as_ptr().cast(),w!("\\"),&mut ptr,&mut len).as_bool()
            ||len<(size_of::<VS_FIXEDFILEINFO>() as u32)||ptr.is_null(){return Err("Нет версии файла".into())}
        let info=ptr.cast::<VS_FIXEDFILEINFO>().read_unaligned();
        let (hi,lo)=(info.dwFileVersionMS,info.dwFileVersionLS);
        if info.dwSignature!=0xfeef04bd||lo as u16!=0{return Err("Неверная версия файла".into())}
        Ok([(hi>>16) as u16,hi as u16,(lo>>16) as u16])
    }
}

fn phase(p:&Webview,stage:&str,done:usize,total:u64)->Result<()>{
    p.eval(format!("updateProgress('{}',{done},{total})",stage))?;
    Ok(())
}

struct Package{version:String,exe:Vec<u8>}
static PACKAGE:Mutex<Option<Package>>=Mutex::new(None);

pub fn download(p:&Webview,v:&str)->Result<Value>{
    let mut slot=PACKAGE.try_lock().map_err(|_|"Обновление уже выполняется")?;
    if slot.as_ref().is_some_and(|s|s.version==v){return Ok(Value::Null)}
    let release=check()?;
    if release["version"]!=v{return Err("Выпуск изменился. Проверьте обновления снова".into())}
    let total=release["size"].as_u64().ok_or("Нет размера пакета")?;
    let url=format!("{BASE}/v{v}/gobro-{v}-win64.zip");
    let key=BASE64_STANDARD.decode(PIN.trim())?;
    let cache=p.state::<PathBuf>().join("update.signed");
    if let Ok(file)=File::open(&cache){
        let mut saved=Vec::new();
        if file.take(total+65).read_to_end(&mut saved).is_ok()&&saved.len() as u64==total+64
            && let Ok(exe)=package(v,&saved[64..],&saved[..64],&key){
            *slot=Some(Package{version:v.into(),exe});
            return Ok(Value::Null)
        }
        let _=fs::remove_file(&cache);
    }
    let agent=agent(900);
    let sig=agent.get(format!("{url}.sig")).call()?.body_mut().with_config().limit(64).read_to_vec()?;
    let mut response=agent.get(&url).call()?;
    let mut reader=response.body_mut().as_reader().take(total+1);
    let mut bytes=Vec::with_capacity(total as usize);
    let mut buf=[0;65536];
    let mut last=0;
    loop{
        let n=reader.read(&mut buf)?;
        if n==0{break}
        bytes.extend_from_slice(&buf[..n]);
        let percent=bytes.len() as u64*100/total;
        if percent>last && percent<=100{
            phase(p,"download",bytes.len(),total)?;
            last=percent;
        }
    }
    if bytes.len() as u64!=total{return Err("Загрузка прервалась".into())}
    phase(p,"verify",0,0)?;
    let exe=package(v,&bytes,&sig,&key)?;
    if let Ok(mut file)=File::create_new(cache){
        let _=file.write_all(&sig).and_then(|_|file.write_all(&bytes));
    }
    *slot=Some(Package{version:v.into(),exe});
    Ok(Value::Null)
}

// Private windows run in separate processes. A shared file lock disappears even on a crash.
pub fn private_lock(dir:&Path)->Result<File>{
    Ok(File::options().create(true).read(true).write(true).truncate(false).open(dir.join("private.lock"))?)
}

fn inspect(p:&Webview)->Result<(Vec<Value>,bool)>{
    let mut panels=0;
    let mut views=p.webviews().into_values().collect::<Vec<_>>();
    views.sort_by_key(|v|(v.label()!=p.label(),v.label().to_string()));
    let (tx,rx)=mpsc::channel();
    let mut count=0;
    for v in views{
        let panel=v.label().starts_with("panel");
        if panel&&!v.window().is_visible()?{continue}
        if panel{panels+=1}
        let script=if panel{"updateSnapshot()"}else{"window.gobroEdited !== false || !!document.querySelector('iframe,frame')"};
        let tx=tx.clone();
        let index=count;
        if let Err(e)=v.eval_with_callback(script,move|s|{let _=tx.send((index,panel,s));})&&panel{return Err(e.into())}
        count+=1;
    }
    drop(tx);
    collect_snapshots(rx,count,panels,Duration::from_secs(4))
}

fn collect_snapshots(rx:mpsc::Receiver<(usize,bool,String)>,count:usize,panels:usize,timeout:Duration)->Result<(Vec<Value>,bool)>{
    let mut windows=Vec::new();
    let mut dirty=false;
    let start=Instant::now();
    for _ in 0..count{
        let Ok((index,panel,s))=rx.recv_timeout(timeout.saturating_sub(start.elapsed())) else{
            dirty=true;
            break
        };
        if panel{
            let value:Value=serde_json::from_str(&s)?;
            store::snapshot(&value)?;
            dirty|=value["edited"]!=false;
            windows.push((index,value));
        }else{dirty|=s!="false"}
    }
    if windows.len()!=panels{return Err("Не удалось сохранить вкладки всех окон".into())}
    if windows.is_empty(){return Err("Нет открытых окон".into())}
    windows.sort_by_key(|w|w.0);
    if windows.iter().map(|(_,w)|w["tabs"].as_array().unwrap().len()).sum::<usize>()>100{
        return Err("Для перезапуска оставьте не более 100 вкладок".into())
    }
    Ok((windows.into_iter().map(|(_,v)|v).collect(),dirty))
}

fn create(path:&Path,bytes:&[u8])->Result<()>{
    let mut file=File::create_new(path)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    Ok(())
}

struct Restart{
    id:String,dir:PathBuf,target:PathBuf,next:PathBuf,backup:PathBuf,
    old_hash:Digest,new_hash:Digest,
}
static RESTART:Mutex<Option<Restart>>=Mutex::new(None);

pub fn install(p:&Webview,v:&str,confirmed:u64)->Result<Value>{
    let mut slot=PACKAGE.try_lock().map_err(|_|"Обновление уже выполняется")?;
    let package=slot.as_ref().filter(|s|s.version==v).ok_or("Загрузите обновление снова")?;
    let dir=p.state::<PathBuf>().inner().clone();
    let mut restart=RESTART.try_lock().map_err(|_|"Перезапуск уже начат")?;
    if restart.is_some()||p.try_state::<Database>().is_none(){return Err("Профиль занят".into())}
    let (windows,dirty)=inspect(p)?;
    let private=private_lock(&dir)?;
    let (tx,rx)=mpsc::channel();
    p.run_on_main_thread(move||{let _=tx.send(downloads::active());})?;
    let downloading=rx.recv_timeout(Duration::from_secs(3))?;
    let risks=dirty as u64 | (downloading as u64)<<1 | (private.try_lock().is_err() as u64)<<2;
    if risks & !confirmed !=0{return Ok(json!(risks))}
    phase(p,"install",0,0)?;
    let target=env::current_exe()?;
    let mut random=[0;16];
    ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(),&mut random).map_err(|_|"Ошибка системы")?;
    let id=sha(&random);
    let next=target.with_file_name(format!("gobro-{id}.new"));
    let backup=target.with_file_name(format!("gobro-{id}.bak"));
    let session=dir.join(format!("resume-{id}"));
    let old_hash=digest(&SHA256,&fs::read(&target)?);
    let new_hash=digest(&SHA256,&package.exe);
    let result=(||->Result<()>{
        create(&next,&package.exe).map_err(|_|"Не удалось записать файл. Проверьте права на папку Gobro и место на диске")?;
        let _guard=checked(&next,new_hash)?;
        if Some(file_version(&next)?)!=version(v){return Err("Версия файла не совпадает с выпуском".into())}
        let data=vault::dpapi(&serde_json::to_vec(&windows)?,true)?;
        create(&session,&data)?;
        let db=p.state::<Database>();
        let db=db.lock().map_err(|_|"Ошибка базы")?;
        store::save(&db,"session",&store::snapshot(&windows[0])?)?;
        phase(p,"restart",0,0)?;
        store::save(&db,"dirty",&json!(false))
    })();
    if let Err(e)=result{
        let _=fs::remove_file(&next);
        let _=fs::remove_file(&session);
        return Err(e)
    }
    *restart=Some(Restart{id,dir,target,next,backup,old_hash,new_hash});
    *slot=None;
    drop(restart);
    // Let WebView2 paint the final stage before it is destroyed.
    thread::sleep(Duration::from_millis(350));
    p.app_handle().exit(0);
    Ok(Value::Null)
}

// MoveFileW never overwrites a file placed at the destination by another process.
fn rename(from:&Path,to:&Path)->Result<()>{
    unsafe{MoveFileW(&HSTRING::from(from.as_os_str()),&HSTRING::from(to.as_os_str()))?}
    Ok(())
}

fn checked(path:&Path,expected:Digest)->Result<File>{
    let file=File::options().read(true).share_mode(FILE_SHARE_READ.0).open(path)?;
    let mut bytes=Vec::new();
    (&file).take(MAX_EXE+1).read_to_end(&mut bytes)?;
    if digest(&SHA256,&bytes).as_ref()!=expected.as_ref(){return Err("Файл изменился после проверки".into())}
    Ok(file)
}

impl Restart{
    fn launch(&self,rollback:bool)->Result<()>{
        // Deny writes and renames from the final hash check through CreateProcess.
        let _guard=checked(&self.target,if rollback{self.old_hash}else{self.new_hash})?;
        let mut child=Command::new(&self.target)
            .arg(if rollback{"--gobro-rollback"}else{"--gobro-update"}).arg(&self.id).spawn()?;
        if rollback{return Ok(())}
        let ready=self.dir.join(format!("ready-{}",self.id));
        let start=Instant::now();
        loop{
            if child.try_wait()?.is_some(){return Err("Новая версия завершилась".into())}
            if ready.is_file(){
                let _=fs::remove_file(&ready);
                let _=fs::remove_file(self.dir.join(format!("resume-{}",self.id)));
                return Ok(())
            }
            if start.elapsed()>Duration::from_secs(60){
                child.kill()?;
                child.wait()?;
                return Err("Новая версия не ответила".into())
            }
            thread::sleep(Duration::from_millis(100));
        }
    }

    fn switch(&self)->Result<()>{
        if rename(&self.target,&self.backup).is_ok(){
            if rename(&self.next,&self.target).is_ok(){
                if self.launch(false).is_ok(){return Ok(())}
                rename(&self.target,&self.next)?;
            }
            rename(&self.backup,&self.target)?;
        }
        let _=fs::remove_file(&self.next);
        self.launch(true)
    }
}

pub fn finish(){
    if let Some(plan)=RESTART.lock().unwrap().take(){
        if plan.switch().is_err(){
            crate::startup_error(&format!("Не удалось перезапустить Gobro. Проверьте права на папку. Предыдущая сборка — {} или {}",plan.target.display(),plan.backup.display()))
        }
    }
}

fn resume_id()->Option<(String,bool)>{
    let mut args=env::args().skip(1);
    let rollback=match args.next()?.as_str(){"--gobro-rollback"=>true,"--gobro-update"=>false,_=>return None};
    let id=args.next()?;
    (id.len()==64&&id.bytes().all(|b|b.is_ascii_hexdigit())).then_some((id,rollback))
}

// The old updater holds its WebView2 environment until we signal readiness.
// WebView2 rejects different options for the same live profile (0x8007139F).
pub static LEGACY_HANDOFF:std::sync::LazyLock<bool>=std::sync::LazyLock::new(||{
    let Some((id,false))=resume_id() else{return false};
    let Ok(exe)=env::current_exe() else{return false};
    file_version(&exe.with_file_name(format!("gobro-{id}.bak"))).is_ok_and(|v|v<[0,1,50])
});

pub fn resume(dir:&Path)->Result<Value>{
    let Some((id,rollback))=resume_id() else{return Ok(Value::Null)};
    let data=fs::read(dir.join(format!("resume-{id}")))?;
    let windows:Vec<Value>=serde_json::from_slice(&vault::dpapi(&data,false)?)?;
    for win in &windows{store::snapshot(win)?;}
    Ok(json!({"windows":windows,"version":VERSION,"rollback":rollback,"legacy":*LEGACY_HANDOFF}))
}

pub fn ready(dir:&Path)->Result<()>{
    let (id,rollback)=resume_id().ok_or("Нет обновления")?;
    if rollback{
        fs::remove_file(dir.join(format!("resume-{id}")))?;
    }else{
        let backup=env::current_exe()?.with_file_name(format!("gobro-{id}.bak"));
        create(&dir.join(format!("ready-{id}")),b"")?;
        let _=fs::remove_file(dir.join("update.signed"));
        // Windows keeps the previous image mapped until the supervising process exits.
        thread::spawn(move||{
            for _ in 0..50{
                thread::sleep(Duration::from_millis(200));
                if fs::remove_file(&backup).is_ok(){break}
            }
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn missing_page_requires_confirmation_but_missing_window_blocks_restart(){
        for panels in [1,2]{
            let (tx,rx)=mpsc::channel();
            tx.send((0,true,json!({"active":0,"tabs":[""],"edited":false}).to_string())).unwrap();
            let result=collect_snapshots(rx,2,panels,Duration::ZERO);
            if panels==1{assert!(result.unwrap().1)}else{assert!(result.is_err())}
        }
    }
    use ring::signature::{Ed25519KeyPair,KeyPair};
    #[test]
    fn only_new_signed_releases(){
        let name="gobro-1.0.10-win64.zip";
        let asset=|n:&str|json!({"state":"uploaded","name":n,"size":64,
            "browser_download_url":format!("{BASE}/v1.0.10/{n}")});
        let mut list=[json!({"draft":false,"tag_name":"v1.0.10","prerelease":true,
            "assets":[asset(name),asset(&format!("{name}.sig"))]})];
        assert_eq!(available(&list,[1,0,9]).unwrap()["preview"],true);
        list[0]["name"]=json!("[security] Gobro");
        assert_eq!(available(&list,[1,0,9]).unwrap()["critical"],false);
        list[0]["prerelease"]=json!(false);
        assert_eq!(available(&list,[1,0,9]).unwrap()["critical"],true);
        assert!(available(&list,[1,0,10]).is_none());
        list[0]["assets"][0]["browser_download_url"]=json!("https://example.org/package");
        assert!(available(&list,[1,0,9]).is_none());
        list[0]["assets"]=json!([asset(name)]);
        assert!(available(&list,[1,0,9]).is_none());
        for v in ["1.0.10.2","1.0.10-rc","1.0.010","1.0.+10","1..10"]{assert_eq!(version(v),None)}
    }
    #[test]
    fn verify_before_unpacking()->Result<()>{
        let signer=Ed25519KeyPair::from_seed_unchecked(&[7;32]).unwrap();
        let other=Ed25519KeyPair::from_seed_unchecked(&[8;32]).unwrap();
        let key=signer.public_key().as_ref();
        let v="2.1.0";
        let mut exe=vec![0;64];
        exe[..2].copy_from_slice(b"MZ");
        exe[60]=64;
        exe.extend_from_slice(b"PE\0\0\x64\x86");
        for arch in [0x64,0x4c]{
            exe[68]=arch;
            let mut writer=zip::ZipWriter::new(Cursor::new(Vec::new()));
            writer.start_file("gobro.exe",zip::write::SimpleFileOptions::default())?;
            writer.write_all(&exe)?;
            let bytes=writer.finish()?.into_inner();
            let sig=signer.sign(format!("Gobro\n{v}\nwindows-x86_64\n{}",sha(&bytes)).as_bytes());
            assert_eq!(package(v,&bytes,sig.as_ref(),key).is_ok(),arch==0x64);
            assert!(package(v,&bytes,sig.as_ref(),other.public_key().as_ref()).is_err());
            assert!(package("2.1.1",&bytes,sig.as_ref(),key).is_err());
            assert!(package(VERSION,&bytes,sig.as_ref(),key).is_err());
        }
        Ok(())
    }
}
