use crate::{Result,data,downloads};
use aes_gcm::{Aes256Gcm,Nonce,aead::{Aead,KeyInit,OsRng,rand_core::RngCore}};
use serde::{Deserialize,Serialize};
use serde_json::{Value,json};
use std::{collections::HashSet,fs,io::{Read,Write},path::Path,sync::Mutex,time::{Duration,Instant}};
use windows::{core::PCWSTR,Win32::{Foundation::{HLOCAL,LocalFree},Security::Cryptography::*}};
use zeroize::{Zeroize,ZeroizeOnDrop,Zeroizing};

const LIMIT:usize=16*1024*1024;
const TTL:Duration=Duration::from_secs(120);
const INVALID:&str="Неверный мастер-пароль, другой профиль Windows или повреждённое хранилище";
type Key=Zeroizing<[u8;32]>;
static SESSION:Mutex<Option<Session>>=Mutex::new(None);
struct Session { owner:String, key:Key, until:Instant }

#[derive(Serialize,Deserialize,ZeroizeOnDrop)]
struct Entry {url:String, username:String, password:String}
impl Entry {
    fn valid(&self)->bool{
        self.url.len()<=8192 && self.username.len()<=4096 && (1..=16384).contains(&self.password.len())
            && !self.url.chars().any(char::is_control)
            && url::Url::parse(&self.url).is_ok_and(|u|data::allowed(&u))
    }
}

fn derive(master:&str,salt:&[u8])->Result<Key>{
    let mut key=Zeroizing::new([0;32]);
    let params=argon2::Params::new(19*1024,2,1,Some(32)).map_err(|_|INVALID)?;
    argon2::Argon2::new(argon2::Algorithm::Argon2id,argon2::Version::V0x13,params)
        .hash_password_into(master.as_bytes(),salt,&mut *key)
        .map_err(|_|"Не удалось получить ключ")?;
    Ok(key)
}

pub(crate) fn dpapi(bytes:&[u8],protect:bool)->Result<Vec<u8>>{
    let input=CRYPT_INTEGER_BLOB{cbData:bytes.len().try_into()?,pbData:bytes.as_ptr().cast_mut()};
    let mut out=CRYPT_INTEGER_BLOB::default();
    unsafe{
        if protect{
            CryptProtectData(&input,PCWSTR::null(),None,None,None,CRYPTPROTECT_UI_FORBIDDEN,&mut out)
        }else{
            CryptUnprotectData(&input,None,None,None,None,CRYPTPROTECT_UI_FORBIDDEN,&mut out)
        }.map_err(|_|INVALID)?;
        let result=std::slice::from_raw_parts(out.pbData,out.cbData as usize).to_vec();
        std::slice::from_raw_parts_mut(out.pbData,out.cbData as usize).zeroize();
        let _=LocalFree(Some(HLOCAL(out.pbData.cast())));
        Ok(result)
    }
}

// GB01 used an Argon2 salt. GB02 stores a random key inside the Windows user DPAPI envelope.
fn save(path:&Path,salt:&[u8],key:&Key,entries:&[Entry])->Result<()>{
    let plain=Zeroizing::new(serde_json::to_vec(entries)?);
    if plain.len()>LIMIT{return Err("Хранилище превышает 16 МБ".into())}
    let mut nonce=[0;12];
    OsRng.try_fill_bytes(&mut nonce).map_err(|_|"Ошибка генерации ключа")?;
    let encrypted=Aes256Gcm::new((&**key).into()).encrypt(Nonce::from_slice(&nonce),plain.as_slice())
        .map_err(|_|"Не удалось зашифровать данные")?;
    let header=if salt.is_empty(){(b"GB02",key.as_slice())}else{(b"GB01",salt)};
    let envelope=Zeroizing::new([header.0.as_slice(),header.1,&nonce,&encrypted].concat());
    let sealed=dpapi(&envelope,true)?;
    let tmp=path.with_extension(format!("{}.tmp",OsRng.next_u64()));
    let mut file=fs::File::create_new(&tmp)?;
    let result=(||{
        file.write_all(&sealed)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp,path)
    })();
    if result.is_err(){let _=fs::remove_file(tmp);}
    result?;
    Ok(())
}

fn read(path:&Path)->Result<Zeroizing<Vec<u8>>>{
    let mut sealed=Vec::new();
    fs::File::open(path)?.take(LIMIT as u64+4097).read_to_end(&mut sealed)?;
    if sealed.len()>LIMIT+4096{return Err(INVALID.into())}
    let bytes=Zeroizing::new(dpapi(&sealed,false)?);
    if !(bytes.len()>=48&&bytes.starts_with(b"GB01")||bytes.len()>=64&&bytes.starts_with(b"GB02")){return Err(INVALID.into())}
    Ok(bytes)
}
fn decrypt(bytes:&[u8],key:&Key)->Result<Vec<Entry>>{
    let start=if bytes.starts_with(b"GB01"){20}else{36};
    let plain=Zeroizing::new(Aes256Gcm::new((&**key).into())
        .decrypt(Nonce::from_slice(&bytes[start..start+12]),&bytes[start+12..]).map_err(|_|INVALID)?);
    Ok(serde_json::from_slice(&plain).map_err(|_|INVALID)?)
}

fn import(input:impl Read,entries:&mut Vec<Entry>)->Result<Value>{
    let mut bytes=Zeroizing::new(Vec::new());
    input.take(LIMIT as u64+1).read_to_end(&mut bytes)?;
    if bytes.len()>LIMIT{return Err("CSV не должен превышать 16 МБ".into())}
    let header=bytes.split(|&b|b==b'\n').next().unwrap_or_default();
    let delimiter=header.iter().copied().find(|b|matches!(b,b','|b';'|b'\t')).unwrap_or(b',');
    let mut reader=csv::ReaderBuilder::new().delimiter(delimiter).from_reader(bytes.as_slice());
    let headers=reader.headers().map_err(|_|"Нужен CSV в UTF-8")?;
    let column=|names:&[&str]|names.iter().find_map(|name|headers.iter().position(|v|v.trim().to_lowercase()==*name))
        .ok_or("Нужен CSV в UTF-8 со столбцами url, username и password (сайт, логин и пароль).");
    let url=column(&["url","login_uri","website","сайт","адрес сайта"])?;
    let user=column(&["username","login_username","login","имя пользователя","логин"])?;
    let pass=column(&["password","login_password","пароль"])?;
    let mut known:HashSet<_>=entries.iter().map(|e|(e.url.clone(),e.username.clone())).collect();
    let (mut added,mut duplicate,mut invalid,mut empty,mut bad_url,mut long)=(0,0,0,0,0,0);
    for row in reader.records(){
        let row=row.map_err(|_|"Ошибка формата CSV. Изменения не сохранены")?;
        let e=Entry{url:row[url].trim().to_owned(),username:row[user].to_owned(),password:row[pass].to_owned()};
        if !e.valid(){
            invalid+=1;
            if e.password.is_empty(){empty+=1}
            else if e.url.len()>8192||e.username.len()>4096||e.password.len()>16384{long+=1}
            else{bad_url+=1}
            continue
        }
        if !known.insert((e.url.clone(),e.username.clone())){duplicate+=1;continue}
        entries.push(e);
        added+=1;
    }
    Ok(json!({"added":added,"duplicate":duplicate,"invalid":invalid,"empty":empty,"badUrl":bad_url,"long":long}))
}

fn export(path:&Path,entries:&[Entry])->Result<()>{
    let mut file=fs::File::create_new(path)?;
    let result=(||->Result<()>{
        let mut writer=csv::Writer::from_writer(&mut file);
        writer.write_record(["name","url","username","password"])?;
        for e in entries{
            let url=url::Url::parse(&e.url)?;
            writer.write_record([url.host_str().unwrap_or_default(),&e.url,&e.username,&e.password])?;
        }
        writer.flush()?;
        drop(writer);
        file.sync_all()?;
        Ok(())
    })();
    drop(file);
    if result.is_err(){let _=fs::remove_file(path);}
    result
}

pub fn lock(owner:&str){
    if let Ok(mut session)=SESSION.lock() && session.as_ref().is_some_and(|s|s.owner==owner){
        *session=None;
    }
}

pub fn command(dir:&Path,owner:&str,action:&str,mut value:Value)->Result<Value>{
    let path=dir.join("passwords.gobro");
    if action=="vaultStatus"{return Ok(json!(path.try_exists()?))}
    if action=="vaultLock"{lock(owner);return Ok(Value::Null)}
    let mut session=SESSION.lock().map_err(|_|"Перезапустите gobro")?;
    if matches!(action,"vaultOrigins"|"vaultMatches"|"vaultFill"){
        if !path.try_exists()?{return Ok(json!([]))}
        let bytes=read(&path)?;
        if !bytes.starts_with(b"GB02"){return Ok(json!([]))}
        let mut key=Zeroizing::new([0u8;32]);
        key.copy_from_slice(&bytes[4..36]);
        let entries=decrypt(&bytes,&key)?;
        if action!="vaultOrigins"{
            let origin=value["origin"].as_str().ok_or("Нет адреса сайта")?;
            let mut matching=entries.iter().filter(|e|url::Url::parse(&e.url).is_ok_and(|u|
                u.scheme()=="https"&&data::allowed(&u)&&u.origin().ascii_serialization()==origin));
            if action=="vaultMatches"{
                return Ok(json!(matching.map(|e|json!({"username":e.username,"url":e.url})).collect::<Vec<_>>()))
            }
            let item=matching.find(|e|value["username"]==e.username&&value["url"]==e.url).ok_or("Запись не найдена")?;
            return Ok(json!(item.password))
        }
        let origins:HashSet<_>=entries.iter().filter_map(|e|url::Url::parse(&e.url).ok())
            .filter(|u|data::allowed(u)).map(|u|u.origin().ascii_serialization()).collect();
        return Ok(json!(origins))
    }
    let master=Zeroizing::new(match value.get_mut("master").map(Value::take){
        Some(Value::String(s))=>s,_=>String::new()
    });
    let mut report=Value::Null;
    let mut entries;
    if action=="vaultOpen"{
        let mut key=Zeroizing::new([0u8;32]);
        let mut migrate=false;
        if path.try_exists()?{
            let bytes=read(&path)?;
            if bytes.starts_with(b"GB01"){
                if master.is_empty(){return Ok(json!({"legacy":true}))}
                entries=decrypt(&bytes,&derive(&master,&bytes[4..20])?)?;
                migrate=true;
            }else{
                key.copy_from_slice(&bytes[4..36]);
                entries=decrypt(&bytes,&key)?;
            }
        }else{
            if !master.is_empty(){return Err(INVALID.into())}
            entries=vec![];
            migrate=true;
        }
        if migrate{
            OsRng.try_fill_bytes(&mut *key).map_err(|_|"Ошибка генерации ключа")?;
            save(&path,&[],&key,&entries)?;
        }
        let until=Instant::now()+TTL;
        *session=Some(Session{owner:owner.to_owned(),key,until});
        std::thread::spawn(move||{
            std::thread::sleep(TTL);
            if let Ok(mut s)=SESSION.lock() && s.as_ref().is_some_and(|s|s.until<=Instant::now()){*s=None;}
        });
    }else{
        let s=session.as_ref().filter(|s|s.owner==owner&&Instant::now()<s.until)
            .ok_or("Хранилище заблокировано. Откройте его снова")?;
        let bytes=read(&path)?;

        entries=decrypt(&bytes,&s.key)?;
        match action{
            "vaultAdd"=>{
                let e:Entry=serde_json::from_value(value).map_err(|_|"Проверьте поля")?;
                if !e.valid(){return Err("Нужны адрес HTTP или HTTPS и пароль".into())}
                if entries.iter().any(|v|v.url==e.url&&v.username==e.username){return Err("Такая запись уже есть".into())}
                entries.push(e);
            }
            "vaultShow"|"vaultDelete"=>{
                let index=entries.iter().position(|e|e.url==value["url"]&&e.username==value["username"]).ok_or("Запись не найдена")?;
                if action=="vaultShow"{return Ok(json!(entries[index].password))}
                entries.remove(index);
            }
            "vaultDeleteAll"=>{
                if value["confirmed"]!=true||entries.is_empty()||value["count"]!=entries.len(){
                    return Err("Проверьте список паролей и подтвердите удаление заново".into())
                }
                entries.clear();
            }
            "vaultImport"=>{
                let path=downloads::local_path(value.as_str().ok_or("Выберите CSV")?)?;
                if path.extension().is_none_or(|ext|!ext.eq_ignore_ascii_case("csv"))||!path.is_file(){
                    return Err("Выберите локальный файл .csv".into())
                }
                let file=fs::File::open(path)?;
                if file.metadata()?.len()>LIMIT as u64{return Err("CSV не должен превышать 16 МБ".into())}
                report=import(file,&mut entries)?;
            }
            "vaultExport"=>{

                let folder=value["folder"].as_str().ok_or("Выберите папку")?;
                let target=downloads::destination(folder,"gobro-passwords.csv","csv",dir)?;
                export(&target,&entries)?;
                return Ok(Value::Null)
            }
            _=>return Err("Неизвестная команда".into())
        }
        save(&path,&[],&s.key,&entries)?;
    }
    let mut counts=std::collections::HashMap::new();
    for e in &entries{*counts.entry(&e.password).or_insert(0)+=1;}
    Ok(json!({"items":entries.iter().map(|e|{
        let mut item=json!({"url":e.url,"username":e.username});
        if counts[&e.password]>1{item["reused"]=json!(true);}
        item
    }).collect::<Vec<_>>(),"report":report}))
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn encrypted_roundtrip(){
        let dir=std::env::temp_dir().join(format!("gobro-vault-{}",std::process::id()));
        fs::create_dir(&dir).unwrap();
        let path=dir.join("passwords.gobro");
        let mut entries=vec![];
        let data="\u{feff}url,username,password,note\r\nhttps://example.org,я,\"fake,\nsecret\",a\r\nhttps://example.org,я,other,\r\nfile:///bad,x,bad,\r\n";
        let report=import(data.as_bytes(),&mut entries).unwrap();
        assert_eq!(report,json!({"added":1,"duplicate":1,"invalid":1,"empty":0,"badUrl":1,"long":0}));
        let csv="Сайт;Логин;Пароль\nhttps://example.net;test;\"a;b\"\nhttps://example.com;test;\n";
        let mut other=vec![];
        let report=import(csv.as_bytes(),&mut other).unwrap();
        assert_eq!(report["empty"],1);
        assert_eq!(other[0].password,"a;b");
        let salt=[1;16];
        let key=Zeroizing::new([2;32]);
        save(&path,&salt,&key,&entries).unwrap();
        let mut bytes=read(&path).unwrap();
        assert!(!bytes.windows(5).any(|s|s==b"fake,"));
        assert!(decrypt(&bytes,&Zeroizing::new([0;32])).is_err());
        let decoded=decrypt(&bytes,&key).unwrap();
        bytes[33]^=1;
        assert!(decrypt(&bytes,&key).is_err());
        let csv=dir.join("test.csv");
        export(&csv,&decoded).unwrap();
        assert!(export(&csv,&[]).is_err());
        entries.clear();
        import(fs::File::open(&csv).unwrap(),&mut entries).unwrap();
        assert_eq!(entries[0].password,"fake,\nsecret");
        let legacy=dir.join("passwords.gobro");
        let old=derive("migration test",&salt).unwrap();
        save(&legacy,&salt,&old,&decoded).unwrap();
        let open=|value|command(&dir,"test","vaultOpen",value);
        assert_eq!(open(Value::Null).unwrap()["legacy"],true);
        let before=fs::read(&legacy).unwrap();
        assert!(open(json!({"master":"wrong"})).is_err());
        assert_eq!(before,fs::read(&legacy).unwrap());
        open(json!({"master":"migration test"})).unwrap();
        lock("test");
        assert_eq!(open(Value::Null).unwrap()["items"][0]["url"],decoded[0].url);
        assert_eq!(command(&dir,"test","vaultShow",json!({"url":decoded[0].url,"username":decoded[0].username})).unwrap(),decoded[0].password);
        for origin in ["https://example.org.evil.test","https://example.org:8443","http://example.org"]{
            let item=json!({"origin":origin,"url":decoded[0].url,"username":decoded[0].username});
            assert_eq!(command(&dir,"test","vaultMatches",item.clone()).unwrap(),json!([]));
            assert!(command(&dir,"test","vaultFill",item).is_err());
        }
        let clear=|v|command(&dir,"test","vaultDeleteAll",v);
        let confirm=json!({"confirmed":true,"count":1});
        let before=fs::read(&legacy).unwrap();
        assert!(clear(json!({"count":1})).is_err());
        assert!(clear(json!({"count":2,"confirmed":true})).is_err());
        assert!(command(&dir,"other","vaultDeleteAll",confirm.clone()).is_err());
        // Deny replacement while still allowing reads.
        use std::os::windows::fs::OpenOptionsExt;
        let guard=fs::OpenOptions::new().read(true).share_mode(1).open(&legacy).unwrap();
        assert!(clear(confirm.clone()).is_err());
        drop(guard);
        assert_eq!(fs::read(&legacy).unwrap(),before);
        assert_eq!(clear(confirm).unwrap()["items"],json!([]));
        assert_eq!(open(Value::Null).unwrap()["items"],json!([]));
        for i in 0..2{
            let items=command(&dir,"test","vaultAdd",json!({"url":"https://example.org/","username":i.to_string(),"password":"test-only"})).unwrap();
            assert_eq!(items["items"][0]["reused"]==true,i==1);
            assert!(items["items"][0].get("password").is_none());
        }
        lock("test");
        fs::remove_dir_all(dir).unwrap();
    }
}
