#![windows_subsystem = "windows"]
use std::{env,fs,process::Command,path::{Path,PathBuf},io::{self,Write,Read}};
use serde_json::{Value,json};
use windows::{core::HSTRING,Win32::{Foundation::HWND,System::Com::*,UI::{Shell::*,WindowsAndMessaging::*}}};
use base64::prelude::*;
include!("backend.rs");

fn host(dir:&Path)->Result<()>{
    unsafe{CoInitializeEx(None,COINIT_APARTMENTTHREADED).ok()?}
    let mut input=io::stdin().lock();
    let mut output=io::stdout().lock();
    let mut selection=String::new();
    let mut len=[0;4];
    while input.read_exact(&mut len).is_ok(){
        let n=u32::from_le_bytes(len) as usize;
        if n>2*1024*1024{return Err("Слишком большой запрос".into())}
        let mut buf=zeroize::Zeroizing::new(vec![0;n]);
        input.read_exact(&mut buf)?;
        let mut req:Value=serde_json::from_slice(&buf)?;
        let result=match command(dir,&mut req,&mut selection,"gobro"){
            Ok(v)=>json!({"value":v}),Err(e)=>json!({"error":e.to_string()})
        };
        // Chromium limits each native response to 1 MiB. Keep portraits in memory.
        let body=serde_json::to_string(&result)?;
        let mut rest=body.as_str();
        while !rest.is_empty(){
            let end=rest.floor_char_boundary(400_000);
            let packet=serde_json::to_vec(&json!({"seq":req["seq"],"part":&rest[..end],"last":end==rest.len()}))?;
            output.write_all(&(packet.len() as u32).to_le_bytes())?;
            output.write_all(&packet)?;
            output.flush()?;
            rest=&rest[end..];
        }
    }
    Ok(())
}

fn import(old:&Path,dir:&Path)->Result<()>{
    if !old.is_dir(){return Err("Профиль Gobro не найден".into())}
    let lock=fs::File::options().read(true).write(true).open(old.join("profile.lock"))?;
    lock.try_lock().map_err(|_|"Закройте предыдущий Gobro и повторите перенос".to_string())?;
    if dir.exists()&&fs::read_dir(dir)?.next().is_some(){
        return Err("В новом профиле уже есть данные. Перенос отменён, чтобы сохранить их".into())
    }
    let stage=dir.with_extension(format!("import-{}",std::process::id()));
    fs::create_dir(&stage)?;
    let result=(||->Result<()>{
        data::save(&stage,&data::load(old)?)?;
        if old.join("library.sqlite").is_file(){
            let source=rusqlite::Connection::open_with_flags(old.join("library.sqlite"),rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            let dest=store::open(&stage)?;
            let mut query=source.prepare("SELECT id,kind,title,url,parent,done FROM items ORDER BY id")?;
            let mut rows=query.query([])?;
            dest.execute_batch("BEGIN; PRAGMA defer_foreign_keys=ON;")?;
            while let Some(row)=rows.next()?{
                dest.execute("INSERT INTO items(id,kind,title,url,parent,done) VALUES(?,?,?,?,?,?)",
                    rusqlite::params![row.get::<_,i64>(0)?,row.get::<_,String>(1)?,row.get::<_,String>(2)?,
                        row.get::<_,Option<String>>(3)?,row.get::<_,Option<i64>>(4)?,row.get::<_,bool>(5)?])?;
            }
            dest.execute_batch("COMMIT;")?;
        }
        if old.join("passwords.gobro").is_file(){fs::copy(old.join("passwords.gobro"),stage.join("passwords.gobro"))?;}
        if dir.is_dir(){fs::remove_dir(dir)?}
        fs::rename(&stage,dir)?;
        Ok(())
    })();
    if result.is_err(){let _=fs::remove_dir_all(&stage);}
    result
}

fn run()->Result<()>{
    let base=env::current_exe()?.parent().unwrap().to_owned();
    let root=PathBuf::from(env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA")?).join("GobroChromium");
    let dir=root.join("Data");
    fs::create_dir_all(&dir)?;
    match env::args().nth(1).as_deref(){
        Some("--import")=>return import(&root.with_file_name("local.gobro.browser"),&dir),
        Some("chrome-extension://lbiekfefimijefeccoapkelheopkmono/")=>return host(&dir),
        Some(_)=>return Err("Недопустимый параметр".into()),
        None=>{}
    }
    let browser=base.join("Chrome-bin/chrome.exe");
    let extension=base.join("shell");
    if !extension.join("manifest.json").is_file()||extension.to_string_lossy().contains(','){
        return Err("Проверьте папку shell и отсутствие запятых в пути установки".into())
    }
    let mut chrome=Command::new(browser);
    chrome.arg(format!("--user-data-dir={}",root.join("Browser").display()))
        .arg(format!("--load-extension={},{}",extension.display(),base.join("theme").display()))
        .args(["--no-first-run","--no-default-browser-check","--lang=ru","--force-dark-mode"]);
    chrome.spawn()?;
    Ok(())
}
fn main(){
    if let Err(e)=run(){
        if env::args_os().len()==1||env::args().nth(1).as_deref()==Some("--import"){
            unsafe{let _=MessageBoxW(None,&HSTRING::from(e.to_string()),&HSTRING::from("Gobro Chromium"),MB_ICONERROR);}
        }
        std::process::exit(1)
    }
}

#[test]
fn copy_once()->Result<()>{
    let base=env::temp_dir().join(format!("gobro-import-test-{}",std::process::id()));
    fs::create_dir(&base)?;
    let new=base.join("copy");
    fs::File::create(base.join("profile.lock"))?;
    let db=store::open(&base)?;
    store::visit(&db,"https://example.org/","local test")?;
    store::command(&db,"put",0,&json!({"kind":"book","title":"Test","url":"https://example.org/"}))?;
    drop(db);
    import(&base,&new)?;
    assert!(import(&base,&new).is_err());
    let db=store::open(&new)?;
    assert_eq!(store::command(&db,"items",0,&Value::Null)?[0]["title"],"Test");
    assert_eq!(db.query_row("SELECT count(*) FROM visits",[],|r|r.get::<_,u32>(0))?,0);
    drop(db);
    fs::remove_dir_all(base)?;
    Ok(())
}
