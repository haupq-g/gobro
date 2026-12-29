#[path="../../app/src/data.rs"] mod data;
#[path="../../app/src/store.rs"] mod store;
#[path="../../app/src/paths.rs"] mod downloads;
#[path="../../app/src/vault.rs"] mod vault;
#[path="../../app/src/project.rs"] mod project;
#[path="../../app/src/consent.rs"] mod consent;
type Result<T>=std::result::Result<T,Box<dyn std::error::Error>>;

fn pick(folder:bool)->Result<String>{
    unsafe{
        let d:IFileOpenDialog=CoCreateInstance(&FileOpenDialog,None,CLSCTX_INPROC_SERVER)?;
        let mode=if folder{FOS_PICKFOLDERS}else{FOS_FILEMUSTEXIST};
        d.SetOptions(mode|FOS_FORCEFILESYSTEM|FOS_PATHMUSTEXIST|FOS_NOCHANGEDIR|FOS_DONTADDTORECENT)?;
        if let Err(e)=d.Show(Some(HWND::default())){
            if e.code().0 as u32==0x800704c7{return Ok(String::new())}
            return Err(e.into())
        }
        let name=d.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let result=name.to_string();
        CoTaskMemFree(Some(name.0.cast()));
        Ok(result?)
    }
}

fn command(dir:&Path,request:&mut Value,selection:&mut String,owner:&str)->Result<Value>{
    let value=request["value"].take();
    let action=request["action"].as_str().ok_or("Нет действия")?;
    let id=u32::try_from(request["id"].as_u64().unwrap_or_default())?;
    let text=||value.as_str().ok_or("Нужна строка");
    if matches!(action,"vaultExport"|"vaultShow"){
        let parent=std::env::args().find_map(|s|s.strip_prefix("--parent-window=")?.parse::<usize>().ok())
            .filter(|&p|p!=0).ok_or("Откройте менеджер паролей в окне Gobro")?;
        let export=action=="vaultExport";
        std::thread::spawn(move||consent::confirm(HWND(parent as _),export).map_err(|e|e.to_string()))
            .join().map_err(|_|"Не удалось подтвердить действие")??;
    }
    // Each new tab has its own native host. Serialize writes to shared files.
    let _guard=if action=="save"||action.starts_with("vault"){
        let lock=fs::File::options().create(true).write(true).truncate(false).open(dir.join("write.lock"))?;
        lock.try_lock().map_err(|_|"Другая вкладка сохраняет данные. Повторите действие.")?;
        Some(lock)
    }else{None};
    match action{
        "portraits"=>return Ok(json!(data::portraits())),
        "portrait"=>return Ok(json!(BASE64_STANDARD.encode(data::portrait(text()?)?))),
        "load"=>return Ok(json!(data::load(dir)?)),
        "save"=>data::save(dir,&serde_json::from_value(value)?)?,
        "link"=>return Ok(json!(data::resolve(text()?,"")?)),
        "resolve"=>return Ok(json!(data::resolve(text()?,&data::load(dir)?.search)?)),
        "quickSearch"=>return Ok(json!(data::quick_search(&value)?)),
        "database"=>return Ok(json!(store::open(dir).is_ok())),
        "items"|"put"|"delete"|"toggle"=>return store::command(&store::open(dir)?,action,id,&value),
        "pickCsv"|"browse"=>{
            *selection=pick(action=="browse")?;
            return Ok(json!(selection))
        }
        "vaultExport"|"vaultImport"|"addonCreate"=>{
            let path=if action=="vaultImport"{text()?}else{value["folder"].as_str().unwrap_or("")};
            if path.is_empty() || path!=std::mem::take(selection){return Err("Выберите путь заново".into())}
            if action=="addonCreate"{return project::create(path,&value)}
            return vault::command(dir,owner,action,value)
        }
        "vaultOpen"|"vaultStatus"|"vaultAdd"|"vaultLock"|"vaultShow"|"vaultDelete"|"vaultDeleteAll"=>return vault::command(dir,owner,action,value),
        _=>return Err("Неизвестная команда".into())
    }
    Ok(Value::Null)
}
