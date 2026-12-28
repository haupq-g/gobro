use crate::Result;
use serde_json::{json,Value};
use std::{sync::mpsc,time::Duration};
use tauri::{Manager,Webview};
use webview2_com::{Microsoft::Web::WebView2::Win32::*,*};
use windows::core::{BOOL,HSTRING,Interface,PWSTR};
use std::{fs,io::{Cursor,Read},path::{Path,PathBuf},sync::Mutex};

struct Package{ id:String, manifest:Value, bytes:Vec<u8> }
static PENDING:Mutex<Option<Package>>=Mutex::new(None);

use crate::project::{create,project};

fn verify(id:&str,bytes:Vec<u8>)->Result<Package>{
    let keys=[crx3::WEBSTORE_PUBLISHER_KEY_HASH];
    let checked=crx3::verify(&bytes,&crx3::Policy::new().required_keys(&keys))
        .map_err(|_|"Не подтверждена подпись Chrome Web Store")?;
    if checked.diff||checked.id!=id{return Err("Идентификатор пакета не совпадает".into())}
    let bytes=bytes.into_iter().skip(checked.archive_offset as usize).collect::<Vec<_>>();
    let mut zip=zip::ZipArchive::new(Cursor::new(&bytes))?;
    if zip.len()>5000{return Err("Слишком много файлов в пакете".into())}
    let mut m:Value=serde_json::from_reader(zip.by_name("manifest.json")?.take(1024*1024))?;
    if m["manifest_version"]!=3||!m["name"].is_string()||!m["version"].is_string(){
        return Err("Gobro поддерживает только Manifest V3".into())
    }
    use base64::prelude::*;
    m["key"]=json!(BASE64_STANDARD.encode(checked.public_key));
    Ok(Package{id:id.to_owned(),manifest:m,bytes})
}

fn download(id:&str)->Result<Value>{
    if id.len()!=32||!id.bytes().all(|c|(b'a'..=b'p').contains(&c)){return Err("Проверьте адрес расширения".into())}
    let major=tauri::webview_version()?.split('.').next().unwrap_or_default().parse::<u32>()?;
    let url=format!("https://clients2.google.com/service/update2/crx?response=redirect&prodversion={major}.0.0.0&acceptformat=crx3&x=id%3D{id}%26installsource%3Dondemand%26uc");
    let agent:ureq::Agent=ureq::Agent::config_builder().https_only(true).timeout_global(Some(Duration::from_secs(45))).build().into();
    let bytes=agent.get(&url).call()?.body_mut().with_config().limit(32*1024*1024).read_to_vec()?;
    let package=verify(id,bytes)?;
    let preview=json!({"store":id,"manifest":package.manifest});
    *PENDING.lock().unwrap()=Some(package);
    Ok(preview)
}

fn unsafe_component(s:&str)->bool{
    let base=s.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    s.is_empty()||s.ends_with(['.',' '])||s.contains(['\\',':'])||s.chars().any(char::is_control)||
        matches!(base.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"CONIN$"|"CONOUT$")||
        ["COM","LPT"].iter().any(|prefix|base.strip_prefix(prefix).is_some_and(|n|
            n.chars().count()==1&&"0123456789¹²³".contains(n)))
}

fn unpack(root:&Path,p:Package)->Result<String>{
    let mut zip=zip::ZipArchive::new(Cursor::new(p.bytes))?;
    fs::create_dir_all(root)?;
    let dir=project(root)?;
    let mut left=128*1024*1024u64;
    for i in 0..zip.len(){
        let file=zip.by_index(i)?;
        let name=file.name()?;
        if name.starts_with("_metadata/")||name=="manifest.json"||file.is_dir(){continue}
        if file.is_symlink()||name.split('/').any(unsafe_component){
            return Err("Недопустимый путь в архиве".into())
        }
        let path=dir.join(file.enclosed_name().ok_or("Недопустимый путь")?);
        fs::create_dir_all(path.parent().unwrap())?;
        let mut out=fs::File::create_new(path)?;
        let size=std::io::copy(&mut file.take(left+1),&mut out)?;
        left=left.checked_sub(size).ok_or("Пакет больше 128 МБ")?;
    }
    use std::io::Write;
    fs::File::create_new(dir.join("manifest.json"))?.write_all(&serde_json::to_vec(&p.manifest)?)?;
    Ok(dir.to_str().ok_or("Ошибка пути")?.to_owned())
}

#[test]
fn store_boundaries(){
    for path in ["..","CON.js","aux","COM1","a:b","a\\b","file. ",""]{assert!(unsafe_component(path))}
    for path in ["content.js","common","_locales","main.css"]{assert!(!unsafe_component(path))}
    assert!(download("not-an-id").is_err());
    assert!(verify("eimadpbcbfnmbkopoojfekhnkhdbieeh",vec![0;64]).is_err());
}

fn manifest(folder:&str)->Result<Value>{
    let file=crate::downloads::local_path(folder)?.join("manifest.json");
    if !file.is_file()||file.metadata()?.len()>1024*1024{return Err("Не найден manifest.json до 1 МБ".into())}
    let m:Value=serde_json::from_slice(&std::fs::read(file)?).map_err(|_|"Ошибка в manifest.json")?;
    if m["manifest_version"]!=3||!m["name"].is_string()||!m["version"].is_string(){
        return Err("Нужно распакованное расширение Manifest V3".into())
    }
    Ok(m)
}

pub fn command(panel:&Webview,action:&str,value:Value)->Result<Value>{
    let mut folder=value["folder"].as_str().unwrap_or_default().to_owned();
    if action=="addonCreate"{return create(&folder,&value)}
    if action=="addonStore"{return download(value.as_str().unwrap_or_default())}
    if action=="addonInstall"&&let Some(id)=value["store"].as_str(){
        let p=PENDING.lock().unwrap().take().filter(|p|p.id==id&&p.manifest==value["manifest"])
            .ok_or("Повторите проверку пакета")?;
        folder=unpack(&panel.state::<PathBuf>().join("StoreExtensions"),p)?;
    }
    if action=="addonInspect"{return manifest(&folder)}
    if action=="addonInstall"&&manifest(&folder)?!=value["manifest"]{
        return Err("Содержимое manifest.json изменилось. Выберите папку заново".into())
    }
    let view=panel.get_webview(&format!("extensions-{}",panel.window().label())).ok_or("Снова откройте расширения")?;
    let (tx,rx)=mpsc::channel();
    let action=action.to_owned();
    view.with_webview(move|wv|unsafe{
        let start=||->windows::core::Result<()>{
            let profile=wv.controller().CoreWebView2()?.cast::<ICoreWebView2_13>()?.Profile()?.cast::<ICoreWebView2Profile7>()?;
            if action=="addonInstall"{
                return profile.AddBrowserExtension(&HSTRING::from(folder),
                    &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move|hr,ext|{
                        if hr.is_ok()&&ext.is_some(){let _=tx.send(Value::Null);}
                        Ok(())
                    })))
            }
            profile.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move|hr,list|{
                hr?;
                let Some(list)=list else{return Ok(())};
                let mut count=0;
                list.Count(&mut count)?;
                let mut rows=Vec::new();
                for i in 0..count{
                    let ext=list.GetValueAtIndex(i)?;
                    let mut id=PWSTR::null();
                    ext.Id(&mut id)?;
                    let id=take_pwstr(id);
                    // WebView2 also enumerates its own clipboard and PDF components.
                    if matches!(id.as_str(),"dgiklkfkllikcanfonkcabmbdfmgleag"|"mhjfbmdgcfjbbpaeojofohoefgiehjai"){continue}
                    if action=="addonList"{
                        let mut name=PWSTR::null();
                        let mut enabled=BOOL::default();
                        ext.Name(&mut name)?;
                        ext.IsEnabled(&mut enabled)?;
                        rows.push(json!({"name":take_pwstr(name),"id":id,"enabled":enabled.as_bool()}));
                    }else if value==id{
                        let done=Box::new(move|hr:windows::core::Result<()>|{
                            hr?;
                            let _=tx.send(Value::Null);
                            Ok(())
                        });
                        return match action.as_str(){
                            "addonRemove"=>ext.Remove(&BrowserExtensionRemoveCompletedHandler::create(done)),
                            "addonEnable"|"addonDisable"=>ext.Enable(action=="addonEnable",&BrowserExtensionEnableCompletedHandler::create(done)),
                            _=>Ok(())
                        }
                    }
                }
                if action=="addonList"{let _=tx.send(Value::Array(rows));}
                Ok(())
            })))
        };
        let _=start();
    })?;
    rx.recv_timeout(Duration::from_secs(15)).map_err(|_|"WebView2 не подтвердил действие. Обновите список и проверьте расширение".into())
}
