use crate::Result;
use serde_json::{json,Value};
use std::{sync::mpsc,time::Duration};
use tauri::{Manager,Webview};
use webview2_com::{Microsoft::Web::WebView2::Win32::*,*};
use windows::core::{BOOL,HSTRING,Interface,PWSTR};
use std::{fs,io::{Cursor,Read},path::{Path,PathBuf},sync::Mutex};

struct Package{ id:String, manifest:Value, bytes:Vec<u8> }
static PENDING:Mutex<Option<Package>>=Mutex::new(None);
static MANIFESTS:std::sync::LazyLock<Mutex<std::collections::HashMap<String,Value>>>=std::sync::LazyLock::new(Default::default);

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

fn page_url(id:&str,m:&Value,kind:&str)->Option<tauri::Url>{
    let path=match kind{
        "popup"=>m["action"]["default_popup"].as_str().filter(|s|!s.is_empty())
            .or_else(||m["side_panel"]["default_path"].as_str()),
        "options"=>m["options_ui"]["page"].as_str().or_else(||m["options_page"].as_str()),
        _=>None
    }?;
    if path.is_empty(){return None}
    let url=tauri::Url::parse(&format!("chrome-extension://{id}/")).ok()?.join(path).ok()?;
    (url.scheme()=="chrome-extension"&&url.host_str()==Some(id)&&url.username().is_empty()&&url.password().is_none()&&url.port().is_none()).then_some(url)
}

fn with_index_page(mut m:Value,folder:&str)->Value{
    // WebView2 has no toolbar click for actions that open a full extension page.
    if m["action"].is_object()&&m["action"]["default_popup"].is_null()
        &&m["side_panel"]["default_path"].is_null()&&Path::new(folder).join("index.html").is_file(){
        m["action"]["default_popup"]=json!("index.html");
    }
    m
}

fn installed_manifest(profile:&Path,id:&str)->Option<Value>{
    if let Some(m)=MANIFESTS.lock().unwrap().get(id){return Some(m.clone())}
    // shortcut: WebView2 has no manifest API; revisit if its profile format changes.
    for name in ["Preferences","Secure Preferences"]{
        let Some(prefs)=fs::read(profile.join(name)).ok().and_then(|b|serde_json::from_slice::<Value>(&b).ok()) else{continue};
        let entry=&prefs["extensions"]["settings"][id];
        if let Some(folder)=entry["path"].as_str()
            && let Ok(m)=manifest(folder){return Some(with_index_page(m,folder))}
        if entry["manifest"].is_object(){return Some(entry["manifest"].clone())}
    }
    None
}

fn open_page(panel:&Webview,id:&str,m:&Value,kind:&str)->Result<()>{
    let url=page_url(id,m,kind).ok_or("У расширения нет такой страницы")?;
    let parent=panel.window();
    let label=format!("addon-{id}-{kind}-{}",parent.label());
    for view in parent.webviews().into_iter().filter(|v|v.label().starts_with("addon-")){
        view.close()?;
    }
    let host=id.to_owned();
    let b=crate::webview(label,"about:blank".parse()?)
        .data_directory(panel.state::<PathBuf>().join("Sites")).browser_extensions_enabled(true)
        .on_navigation(move|url|url.as_str()=="about:blank"||(url.scheme()=="chrome-extension"&&url.host_str()==Some(host.as_str())))
        .on_download(|_,_|false).on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny);
    let window=parent.add_child(b,tauri::LogicalPosition::new(-5.,-5.),tauri::LogicalSize::new(1.,1.))?;
    let id=id.to_owned();
    let (tx,rx)=mpsc::channel();
    // SAFETY: the controller is accessed only on its owning thread.
    window.with_webview(move|wv|{
        let result=unsafe{wv.controller().CoreWebView2()}.and_then(|v|crate::native::restrict(&v,Some(id)));
        let _=tx.send(result);
    })?;
    if let Err(e)=rx.recv()?{
        window.close()?;
        return Err(e.into())
    }
    window.navigate(url)?;
    Ok(())
}

#[test]
fn extension_pages(){
    let id="abcdefghijklmnopabcdefghijklmnop";
    let m=json!({"action":{"default_popup":"ui/popup.html"},"options_ui":{"page":"options.html"}});
    assert_eq!(page_url(id,&m,"popup").unwrap().as_str(),format!("chrome-extension://{id}/ui/popup.html"));
    assert!(page_url(id,&m,"options").is_some());
    assert!(page_url(id,&json!({}),"popup").is_none());
    assert!(page_url(id,&json!({"side_panel":{"default_path":"panel.html"}}),"popup").is_some());
    for path in ["https://example.org/","//other/popup.html","javascript:alert(1)","file:///C:/test",""]{
        assert!(page_url(id,&json!({"action":{"default_popup":path}}),"popup").is_none());
    }
}

pub fn command(panel:&Webview,action:&str,value:Value)->Result<Value>{
    if matches!(action,"addonBounds"|"addonClose"){
        for view in panel.window().webviews().into_iter().filter(|v|v.label().starts_with("addon-")){
            if action=="addonClose"{view.close()?;continue}
            let [x,y,width,height]:[f64;4]=serde_json::from_value(value.clone())?;
            view.set_bounds(tauri::Rect{
                position:tauri::LogicalPosition::new(x,y).into(),
                size:tauri::LogicalSize::new(width,height).into()
            })?;
        }
        return Ok(Value::Null)
    }
    let mut folder=value["folder"].as_str().unwrap_or_default().to_owned();
    if action=="addonCreate"{return create(&folder,&value)}
    if action=="addonStore"{return download(value.as_str().unwrap_or_default())}
    if action=="addonInstall"{crate::policy::permissions(&value["manifest"])?;}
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
    let opening=action=="addonOpen";
    let requested=value.clone();
    let action=action.to_owned();
    let host_panel=panel.clone();
    view.with_webview(move|wv|unsafe{
        let start=||->windows::core::Result<()>{
            let profile=wv.controller().CoreWebView2()?.cast::<ICoreWebView2_13>()?.Profile()?.cast::<ICoreWebView2Profile7>()?;
            let mut profile_path=PWSTR::null();
            profile.ProfilePath(&mut profile_path)?;
            let profile_path=PathBuf::from(take_pwstr(profile_path));
            if action=="addonInstall"{
                let m=with_index_page(value["manifest"].clone(),&folder);
                let tx=tx.clone();
                return profile.AddBrowserExtension(&HSTRING::from(folder),
                    &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move|hr,ext|{
                        let result=(||->Result<Value>{
                            hr?;
                            let ext=ext.ok_or("WebView2 не вернул расширение")?;
                            let mut id=PWSTR::null();
                            ext.Id(&mut id)?;
                            MANIFESTS.lock().unwrap().insert(take_pwstr(id),m.clone());
                            Ok(Value::Null)
                        })();
                        let _=tx.send(result.map_err(|e|e.to_string()));
                        Ok(())
                    })))
            }
            let tx=tx.clone();
            profile.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move|hr,list|{
                let result=(||->Result<Option<Value>>{
                hr?;
                let list=list.ok_or("WebView2 не вернул список расширений")?;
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
                    let mut enabled=BOOL::default();
                    ext.IsEnabled(&mut enabled)?;
                    if action=="addonList"{
                        let mut name=PWSTR::null();
                        ext.Name(&mut name)?;
                        let m=installed_manifest(&profile_path,&id).unwrap_or(Value::Null);
                        rows.push(json!({"name":take_pwstr(name),"id":id,"enabled":enabled.as_bool(),
                            "version":m["version"],"access":[m["permissions"],m["host_permissions"],m["optional_permissions"],m["optional_host_permissions"]],
                            "matches":m["content_scripts"].as_array().into_iter().flatten().map(|s|&s["matches"]).collect::<Vec<_>>(),
                            "compatible":!m.is_null()&&crate::policy::permissions(&m).is_ok(),
                            "popup":page_url(&id,&m,"popup").is_some(),"options":page_url(&id,&m,"options").is_some()}));
                    }else if value==id||(action=="addonOpen"&&value["id"]==id){
                        if matches!(action.as_str(),"addonEnable"|"addonOpen"){
                            let m=installed_manifest(&profile_path,&id).ok_or("Не найден manifest.json расширения")?;
                            crate::policy::permissions(&m)?;
                            if action=="addonOpen"{
                                if !enabled.as_bool(){return Err("Сначала включите расширение".into())}
                                return Ok(Some(m))
                            }
                        }
                        let prefix=format!("addon-{id}-");
                        for view in host_panel.app_handle().webviews().values().filter(|v|v.label().starts_with(&prefix)){
                            view.close()?;
                        }
                        let tx=tx.clone();
                        let done=Box::new(move|hr:windows::core::Result<()>|{
                            let _=tx.send(hr.map(|_|Value::Null).map_err(|e|e.to_string()));
                            Ok(())
                        });
                        match action.as_str(){
                            "addonRemove"=>ext.Remove(&BrowserExtensionRemoveCompletedHandler::create(done)),
                            "addonEnable"|"addonDisable"=>ext.Enable(action=="addonEnable",&BrowserExtensionEnableCompletedHandler::create(done)),
                            _=>return Err("Неизвестное действие расширения".into())
                        }?;
                        return Ok(None)
                    }
                }
                if action=="addonList"{Ok(Some(Value::Array(rows)))}else{Err("Расширение не найдено".into())}
                })();
                match result{
                    Ok(Some(value))=>{let _=tx.send(Ok(value));}
                    Err(e)=>{let _=tx.send(Err(e.to_string()));}
                    _=>{}
                }
                Ok(())
            })))
        };
        if let Err(e)=start(){let _=tx.send(Err(e.to_string()));}
    })?;
    let result=rx.recv_timeout(Duration::from_secs(15)).map_err(|_|"WebView2 не подтвердил действие. Обновите список и проверьте расширение")??;
    if opening{
        // WebView2 window creation must run outside its COM callback to avoid a deadlock.
        open_page(panel,requested["id"].as_str().unwrap_or_default(),&result,requested["page"].as_str().unwrap_or_default())?;
        return Ok(Value::Null)
    }
    Ok(result)
}
