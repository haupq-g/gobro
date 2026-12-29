use url::Url;

pub fn allowed(u:&Url)->bool{
    matches!(u.scheme(),"http"|"https") && u.username().is_empty() && u.password().is_none()
    && u.host_str().is_some_and(|h| !matches!(h.trim_end_matches('.'),"tauri.localhost"|"ipc.localhost"|"asset.localhost"))
}

pub fn frame_allowed(raw:&str,extension:Option<&str>)->bool{
    matches!(raw,"about:blank"|"about:srcdoc") || Url::parse(raw).is_ok_and(|u|
        allowed(&u) || (u.scheme()=="chrome-extension" && extension.is_some() && u.host_str()==extension))
}

fn site_pattern(raw:&str)->bool{
    let Some((scheme,rest))=raw.split_once("://") else{return false};
    let Some((host,_))=rest.split_once('/') else{return false};
    matches!(scheme,"http"|"https") && !host.is_empty()
        && !host.contains(['*','@','\\','?','#','%'])
        && Url::parse(raw).is_ok_and(|u|allowed(&u)&&u.host_str()==Some(host))
}

pub fn permissions(m:&serde_json::Value)->Result<(), &'static str>{
    const ERROR:&str="Расширению разрешены только конкретные HTTP(S)-сайты и права storage, activeTab, scripting, alarms, contextMenus, notifications.";
    let list=|key:&str|match m.get(key){
        None=>Ok(&[][..]),
        Some(v)=>v.as_array().map(Vec::as_slice).ok_or(ERROR),
    };
    for key in ["permissions","optional_permissions"]{
        for p in list(key)?{
            if !matches!(p.as_str(),Some("storage"|"activeTab"|"scripting"|"alarms"|"contextMenus"|"notifications")){
                return Err(ERROR)
            }
        }
    }
    for key in ["host_permissions","optional_host_permissions"]{
        if !list(key)?.iter().all(|v|v.as_str().is_some_and(site_pattern)){return Err(ERROR)}
    }
    for script in list("content_scripts")?{
        if !script["matches"].as_array().is_some_and(|a|a.iter().all(|v|v.as_str().is_some_and(site_pattern))){
            return Err(ERROR)
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests{
    use super::*;
    use serde_json::json;
    #[test]
    fn frame_schemes(){
        for raw in ["https://example.org","about:blank","about:srcdoc"]{assert!(frame_allowed(raw,None))}
        for raw in ["javascript:void(0)","file:///a","ftp://host","http://ipc.localhost./","https://u:p@a/","chrome-extension://abc/x"]{
            assert!(!frame_allowed(raw,None))
        }
        assert!(frame_allowed("chrome-extension://abc/x",Some("abc")));
        assert!(!frame_allowed("chrome-extension://xyz/x",Some("abc")));
    }
    #[test]
    fn extension_access(){
        assert!(permissions(&json!({"permissions":["storage"],"content_scripts":[{"matches":["http://127.0.0.1/*"]}],"host_permissions":["https://example.org/*"]})).is_ok());
        for m in [json!({"permissions":["tabs"]}),json!({"optional_permissions":["cookies"]}),
            json!({"host_permissions":["<all_urls>"]}),json!({"optional_host_permissions":["https://*.org/*"]}),
            json!({"content_scripts":[{"matches":["*://*/*"]}]}),json!({"host_permissions":["http://tauri.localhost/*"]}),
            json!({"permissions":"storage"})]{assert!(permissions(&m).is_err())}
    }
}
