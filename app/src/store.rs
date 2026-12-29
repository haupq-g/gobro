use super::{Result,data};
use rusqlite::{Connection,params};
use serde_json::{json,Value};
use std::path::Path;
use url::Url;

const HISTORY:&str="CREATE TABLE visits(id INTEGER PRIMARY KEY AUTOINCREMENT,url TEXT NOT NULL,title TEXT NOT NULL,stamp INTEGER NOT NULL DEFAULT(unixepoch()));";
const LIBRARY:&str="CREATE TABLE items(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL,parent INTEGER REFERENCES items(id) ON DELETE RESTRICT,done INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX reading ON items(url) WHERE kind='read';
CREATE TABLE state(name TEXT PRIMARY KEY,value TEXT NOT NULL);";

pub fn open(dir:&Path)->Result<Connection>{
    let path=dir.join("library.sqlite");
    let existing=path.exists();
    let mut db=Connection::open(&path)?;
    db.execute_batch("PRAGMA foreign_keys=ON;PRAGMA synchronous=FULL;PRAGMA trusted_schema=OFF;")?;
    let version:i32=db.query_row("PRAGMA user_version",[],|r|r.get(0))?;
    if !(0..=2).contains(&version){return Err("Неизвестная версия базы".into())}
    if version<2{
        if existing{
            let backup=dir.join(format!("library-v{version}-{}.bak",std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos()));
            db.execute("VACUUM INTO ?1",[backup.to_str().ok_or("Недопустимый путь")?])?;
            let copy=Connection::open_with_flags(backup,rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            if copy.query_row("PRAGMA integrity_check",[],|r|r.get::<_,String>(0))? != "ok"{return Err("Ошибка резервной копии".into())}
        }
        let tx=db.transaction()?;
        if version==0{tx.execute_batch(HISTORY)?}
        tx.execute_batch(LIBRARY)?;
        tx.pragma_update(None,"user_version",2)?;
        tx.commit()?;
    }
    Ok(db)
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::fs;
    #[test]
    fn migration()->Result<()>{
        let dir=std::env::temp_dir().join(format!("gobro-db-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos()));
        fs::create_dir(&dir)?;
        let path=dir.join("library.sqlite");
        let v1=Connection::open(&path)?;
        v1.execute_batch(HISTORY)?;
        v1.execute_batch("PRAGMA user_version=1; INSERT INTO visits(url,title) VALUES('https://example.org','Метка')")?;
        drop(v1);
        let mut db=open(&dir)?;
        let title=|c:&Connection|c.query_row("SELECT title FROM visits",[],|r|r.get::<_,String>(0));
        assert_eq!(title(&db)?,"Метка");
        let backup=fs::read_dir(&dir)?.flatten().find(|f|f.path().extension().is_some_and(|s|s=="bak")).unwrap().path();
        let other=Connection::open(&path)?;
        other.busy_timeout(std::time::Duration::ZERO)?;
        let tx=db.transaction()?;
        tx.execute("DELETE FROM visits",[])?;
        assert!(other.execute("DELETE FROM visits",[]).is_err());
        drop(tx);
        drop(other);
        db.execute_batch("PRAGMA max_page_count=12;BEGIN;DELETE FROM visits;")?;
        let e=db.execute("INSERT INTO visits(url,title) VALUES('x',zeroblob(1000000))",[]).unwrap_err();
        assert_eq!(e.sqlite_error_code(),Some(rusqlite::ErrorCode::DiskFull));
        assert_eq!(title(&db)?,"Метка");
        db.pragma_update(None,"user_version",99)?;
        drop(db);
        assert!(open(&dir).is_err());
        assert_eq!(title(&Connection::open(&path)?)?,"Метка");
        fs::copy(backup,&path)?;
        let db=Connection::open(&path)?;
        assert_eq!(title(&db)?,"Метка");
        db.execute_batch("CREATE TABLE state(x)")?;
        drop(db);
        assert!(open(&dir).is_err());
        let db=Connection::open(&path)?;
        assert!(db.prepare("SELECT * FROM items").is_err());
        assert_eq!(title(&db)?,"Метка");
        drop(db);
        let second=dir.join("other");
        fs::create_dir(&second)?;
        assert!(title(&open(&second)?).is_err());
        fs::remove_dir_all(dir)?;
        Ok(())
    }
}

pub type Database=std::sync::Mutex<Connection>;

fn address(s:&str)->Result<String>{
    let u=Url::parse(s)?;
    if s.len()>8192||!data::allowed(&u){return Err("Недопустимый адрес".into())}
    Ok(u.to_string())
}

pub fn visit(db:&Connection,url:&str,title:&str)->Result<()>{
    let mut page=Url::parse(&address(url)?)?;
    page.set_fragment(None);
    if page.query_pairs().any(|(key,_)|matches!(key.to_ascii_lowercase().as_str(),
        "token"|"access_token"|"id_token"|"refresh_token"|"auth"|"code"|"key"|"api_key"|"password"|"signature"|"sig"|"x-amz-signature")){
        page.set_query(None);
    }
    db.execute("INSERT INTO visits(url,title) VALUES(?,?)",params![page.as_str(),title.chars().take(256).collect::<String>()])?;
    Ok(())
}

pub fn command(db:&Connection,action:&str,id:u32,v:&Value)->Result<Value>{
    let field=|key:&str|v[key].as_str().ok_or("Недопустимое поле");
    match action{
        "startup"=>return startup(db),
        "options"=>save(db,"options",&pref(v)?)?,
        "session"=>save(db,"session",&snapshot(v)?)?,
        "frequent"=>{
            let mut query=db.prepare("SELECT url FROM visits ORDER BY id DESC")?;
            let mut rows=query.query([])?;
            let mut sites=std::collections::HashMap::new();
            let mut rank=0;
            while let Some(row)=rows.next()?{
                let Ok(u)=Url::parse(row.get_ref(0)?.as_str()?) else{continue};
                if !data::allowed(&u){continue}
                let host=u.host_str().unwrap().trim_end_matches('.').to_owned();
                sites.entry(host).or_insert((0usize,rank,u.origin().ascii_serialization())).0+=1;
                rank+=1;
            }
            let mut sites:Vec<_>=sites.into_values().collect();
            sites.sort_unstable_by_key(|s|(std::cmp::Reverse(s.0),s.1));
            return Ok(json!(sites.iter().take(6).map(|s|&s.2).collect::<Vec<_>>()))
        }
        "history"=>{
            let query=field("query")?.to_lowercase();
            let mut stmt=db.prepare("SELECT id,url,title,stamp FROM visits WHERE id<? ORDER BY id DESC")?;
            let mut rows=stmt.query([v["before"].as_i64().unwrap_or(i64::MAX)])?;
            let mut out=vec![];
            while let Some(row)=rows.next()?{
                let url:String=row.get(1)?;
                let title:String=row.get(2)?;
                if address(&url).is_ok()&&(query.is_empty()||url.to_lowercase().contains(&query)||title.to_lowercase().contains(&query)){
                    out.push(json!({"id":row.get::<_,i64>(0)?,"url":url,"title":title,"stamp":row.get::<_,i64>(3)?}));
                    if out.len()==100{break}
                }
            }
            return Ok(json!(out))
        }
        "forget"=>{db.execute("DELETE FROM visits WHERE id=?",[id])?;}
        "items"=>{
            let mut stmt=db.prepare("SELECT id,kind,title,url,parent,done FROM items ORDER BY id DESC")?;
            let rows=stmt.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"kind":r.get::<_,String>(1)?,"title":r.get::<_,String>(2)?,"url":r.get::<_,String>(3)?,"parent":r.get::<_,Option<i64>>(4)?,"done":r.get::<_,bool>(5)?})))?;
            return Ok(json!(rows.collect::<rusqlite::Result<Vec<_>>>()?))
        }
        "put"=>{
            let kind=field("kind")?;
            let title=field("title")?.trim();
            if !matches!(kind,"folder"|"book"|"read")||title.is_empty()||title.chars().count()>256{return Err("Проверьте название".into())}
            let url=if kind=="folder"{String::new()}else{address(field("url")?)?};
            let parent=if v["parent"].is_null(){None}else{Some(v["parent"].as_i64().filter(|n|*n>0).ok_or("Неверная папка")?)};
            if let Some(p)=parent{
                let valid:bool=db.query_row("WITH RECURSIVE tree(id,parent) AS (SELECT id,parent FROM items WHERE id=?1 AND kind='folder' UNION SELECT i.id,i.parent FROM items i JOIN tree t ON t.parent=i.id) SELECT count(*)>0 AND count(*)<=32 AND sum(id=?2)=0 FROM tree",params![p,id],|r|r.get(0))?;
                if !valid||kind=="read"{return Err("Невозможно переместить в эту папку".into())}
            }
            if kind=="read"&&db.query_row("SELECT EXISTS(SELECT 1 FROM items WHERE kind='read' AND url=? AND id<>?)",params![url,id],|r|r.get::<_,bool>(0))?{return Err("Уже в списке чтения".into())}
            if id==0{
                db.execute("INSERT INTO items(kind,title,url,parent) VALUES(?,?,?,?)",params![kind,title,url,parent])?;
            }else if db.execute("UPDATE items SET title=?,url=?,parent=? WHERE id=? AND kind=?",params![title,url,parent,id,kind])?!=1{return Err("Запись не найдена".into())}
        }
        "toggle"=>{db.execute("UPDATE items SET done=NOT done WHERE id=? AND kind='read'",[id])?;}
        "delete"=>{db.execute("DELETE FROM items WHERE id=?",[id]).map_err(|_|"Не удалось удалить запись. Проверьте, что папка пуста")?;}
        _=>return Err("Неизвестная команда базы".into())
    }
    Ok(Value::Null)
}

pub(crate) fn snapshot(v:&Value)->Result<Value>{
    let tabs=v["tabs"].as_array().ok_or("Недопустимый список вкладок")?;
    let active=v["active"].as_u64().ok_or("Нет активной вкладки")?;
    if tabs.len()>100||active>=tabs.len() as u64{return Err("Сессия должна содержать от 1 до 100 вкладок".into())}
    let mut urls=Vec::new();
    for entry in tabs{
        let text=entry.as_str().ok_or("Неизвестный адрес")?;
        if text.is_empty(){urls.push(String::new());continue}
        let mut u=Url::parse(&address(text)?)?;
        u.set_query(None);
        u.set_fragment(None);
        urls.push(u.to_string());
    }
    let mut result=json!({"active":active,"tabs":urls});
    if let Some(pins)=v.get("pins"){
        if !pins.as_u64().is_some_and(|n|n<=tabs.len() as u64){return Err("Неверное число закреплений".into())}
        result["pins"]=pins.clone();
    }
    if let Some(groups)=v.get("groups"){
        let valid=groups.as_array().is_some_and(|a|a.len()==tabs.len() && a.iter().all(|g|
            g.as_str().is_some_and(|s|s.chars().count()<=32&&!s.chars().any(char::is_control))));
        if !valid{return Err("Неверные группы вкладок".into())}
        result["groups"]=groups.clone();
    }
    Ok(result)
}
fn pref(v:&Value)->Result<Value>{
    match v["mode"].as_str(){
        Some("new"|"last")=>Ok(json!({"mode":v["mode"]})),
        Some("pages")=>Ok(json!({"mode":"pages","pages":snapshot(&v["pages"])?})),
        _=>Err("Неизвестный режим запуска".into())
    }
}
pub fn save(db:&Connection,name:&str,v:&Value)->Result<()>{
    db.execute("INSERT OR REPLACE INTO state(name,value) VALUES(?,?)",params![name,v.to_string()])?;
    Ok(())
}
fn startup(db:&Connection)->Result<Value>{
    use rusqlite::OptionalExtension;
    let read=|name:&str|->Result<Option<Value>>{
        let raw:Option<String>=db.query_row("SELECT value FROM state WHERE name=?",[name],|r|r.get(0)).optional()?;
        Ok(raw.map(|s|serde_json::from_str(&s).unwrap_or(Value::Null)))
    };
    let dirty=read("dirty")?.is_some_and(|v|v!=false);
    let options=read("options")?.unwrap_or(json!({"mode":"new"}));
    let last=read("session")?;
    save(db,"dirty",&json!(true))?;
    let startup=pref(&options);
    let restored=last.as_ref().map(snapshot).transpose();
    if startup.is_err()||restored.is_err(){
        return Ok(json!({"options":{"mode":"new"},"damaged":true}))
    }
    Ok(json!({"options":startup?,"dirty":dirty,"last":restored?}))
}
#[test]
fn session_validation()->Result<()>{
    let grouped=json!({"tabs":["https://a.test/",""],"active":0,"pins":1,"groups":["Дом",""]});
    assert_eq!(snapshot(&grouped)?,grouped);
    for bad in [json!({"tabs":[""],"active":0,"pins":2}),json!({"tabs":[""],"active":0,"groups":[]}),json!({"tabs":[""],"active":0,"groups":["x\ny"]})]{
        assert!(snapshot(&bad).is_err())
    }
    let valid=json!({"tabs":["https://example.org/a?token=test#secret",""],"active":1,"password":"x"});
    assert_eq!(snapshot(&valid)?,json!({"tabs":["https://example.org/a",""],"active":1}));
    for url in ["file:///a","https://u:p@example.org/","http://ipc.localhost/"]{
        assert!(snapshot(&json!({"tabs":[url],"active":0})).is_err())
    }
    let db=Connection::open_in_memory()?;
    db.execute_batch(LIBRARY)?;
    save(&db,"session",&snapshot(&valid)?)?;
    db.execute_batch("PRAGMA query_only=ON")?;
    assert!(save(&db,"session",&Value::Null).is_err());
    db.execute_batch("PRAGMA query_only=OFF")?;
    assert_eq!(startup(&db)?["last"],snapshot(&valid)?);
    Ok(())
}
#[test]
fn frequent_sites()->Result<()>{
    let db=Connection::open_in_memory()?;
    db.execute_batch(HISTORY)?;
    let list=||command(&db,"frequent",0,&Value::Null);
    for site in ["https://a.test/x?private","http://b.test/","https://a.test/y"]{visit(&db,site,"")?}
    assert_eq!(list()?,json!(["https://a.test","http://b.test"]));
    command(&db,"forget",3,&Value::Null)?;
    assert_eq!(list()?,json!(["http://b.test","https://a.test"]));
    db.execute("DELETE FROM visits",[])?;
    assert_eq!(list()?,json!([]));
    visit(&db,"https://a.test/x?Token=secret#private","")?;
    assert_eq!(db.query_row("SELECT url FROM visits",[],|row|row.get::<_,String>(0))?,"https://a.test/x");
    Ok(())
}
