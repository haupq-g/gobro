use crate::Result;
use serde_json::{json,Value};
use std::{fs,path::{Path,PathBuf}};

pub fn project(root:&Path)->Result<PathBuf>{
    let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    let path=root.join(format!("Gobro-{stamp}"));
    fs::create_dir(&path)?;
    Ok(path)
}

pub fn create(folder:&str,value:&Value)->Result<Value>{
    let field=|k:&str|value[k].as_str().unwrap_or("").trim();
    let name=field("name");
    let site=url::Url::parse(field("site")).map_err(|_|"Укажите адрес сайта с https:// или http://")?;
    if !matches!(site.scheme(),"http"|"https")||site.host_str().is_none_or(|h|h.contains('*'))||
        !site.username().is_empty()||site.password().is_some(){
        return Err("Укажите один сайт без логина и пароля".into())
    }
    let (css,js)=(field("css"),field("js"));
    if name.is_empty()||name.chars().count()>60||name.chars().any(char::is_control)||
        css.len()+js.len()>512000||(css.is_empty()&&js.is_empty()){
        return Err("Укажите название и добавьте CSS или JavaScript".into())
    }
    let root=crate::downloads::local_path(folder)?;
    let path=project(&root)?;
    let mut script=json!({"matches":[format!("{}://{}/*",site.scheme(),site.host_str().unwrap())]});
    for (key,file,body) in [("css","style.css",css),("js","content.js",js)]{
        if !body.is_empty(){
            fs::write(path.join(file),body)?;
            script[key]=json!([file]);
        }
    }
    let m=json!({"manifest_version":3,"name":name,"version":"1.0","content_scripts":[script]});
    fs::write(path.join("manifest.json"),serde_json::to_vec_pretty(&m)?)?;
    Ok(json!({"folder":Path::new(folder).join(path.file_name().unwrap()),"manifest":m}))
}

