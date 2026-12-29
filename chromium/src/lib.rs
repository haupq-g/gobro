use base64::prelude::*;
use serde_json::{json,Value};
use std::{ffi::{CStr,CString,c_char},fs,path::Path,sync::Mutex,collections::HashMap};
use windows::Win32::{Foundation::HWND,System::Com::*,UI::Shell::*};
include!("backend.rs");

// Each WebUI document has its own token. Never accept a path or token from JS.
fn dispatch(root:&str,owner:&str,input:&str)->Result<Value>{
    static PATHS:std::sync::LazyLock<Mutex<HashMap<String,String>>>=
        std::sync::LazyLock::new(Default::default);
    let dir=Path::new(root).join("Gobro");
    let mut chosen=PATHS.lock().map_err(|_|"Ошибка выбора пути")?.remove(owner).unwrap_or_default();
    if input.is_empty(){vault::lock(owner);return Ok(Value::Null)}
    if input.len()>2*1024*1024{return Err("Слишком большой запрос".into())}
    let mut request:Value=serde_json::from_str(input)?;
    fs::create_dir_all(&dir)?;
    let result=command(&dir,&mut request,&mut chosen,owner);
    if !chosen.is_empty(){PATHS.lock().map_err(|_|"Ошибка выбора пути")?.insert(owner.into(),chosen);}
    result
}

/// # Safety
/// All three arguments must be live, null-terminated UTF-8 strings.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn gobro_request(root:*const c_char,token:*const c_char,input:*const c_char)->*mut c_char{
    std::panic::catch_unwind(||{
        let run=||unsafe{dispatch(CStr::from_ptr(root).to_str()?,CStr::from_ptr(token).to_str()?,CStr::from_ptr(input).to_str()?)};
        let response=match run(){Ok(v)=>json!({"value":v}),Err(e)=>json!({"error":e.to_string()})};
        CString::new(response.to_string()).unwrap().into_raw()
    }).unwrap_or(std::ptr::null_mut())
}

/// # Safety
/// Accepts only an outstanding pointer returned by gobro_request, once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn gobro_free(data:*mut c_char){
    if !data.is_null(){unsafe{drop(CString::from_raw(data))}}
}

#[test]
fn profile_isolation()->Result<()>{
    let root=std::env::temp_dir().join(format!("gobro-core-test-{}",std::process::id()));
    fs::create_dir(&root)?;
    let name=root.to_str().unwrap();
    assert!(dispatch(name,"a",r#"{"action":"load"}"#)?["links"].is_array());
    assert!(dispatch(name,"b",r#"{"action":"addonCreate","value":{"folder":"C:/"}}"#).is_err());
    assert!(dispatch(name,"a",r#"{"action":"execute"}"#).is_err());
    dispatch(name,"a","")?;
    fs::remove_dir_all(root)?;
    Ok(())
}
