use std::{collections::HashSet,fs,path::Path,sync::{LazyLock,Mutex,RwLock},time::Duration};
use serde_json::{Value,json};
use super::Result;

const SOURCE:&str="https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/light-onlydomains.txt";
static DOMAINS:LazyLock<RwLock<HashSet<String>>>=LazyLock::new(Default::default);
static REFRESH:Mutex<()>=Mutex::new(());

pub fn matches(mut host:&str)->bool{
    let Ok(list)=DOMAINS.read() else{return false};
    while let Some((_,parent))=host.split_once('.'){
        if list.contains(host){return true}
        host=parent;
    }
    false
}

fn parse(text:&str)->Result<HashSet<String>>{
    let mut hosts=HashSet::new();
    for line in text.lines().map(str::trim).filter(|s|!s.is_empty()&&!s.starts_with('#')){
        if line.len()>253||!line.contains('.')||line.split('.').any(|p|p.is_empty()||p.len()>63||
            !p.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'-'||b==b'_')){
            return Err("Неизвестный формат фильтра".into())
        }
        hosts.insert(line.to_owned());
    }
    if hosts.len()<1000{return Err("Неполный список доменов".into())}
    Ok(hosts)
}

pub fn refresh(dir:&Path)->Result<Value>{
    let _guard=REFRESH.lock().map_err(|_|"Ошибка обновления списка")?;
    let file=dir.join("filter-domains.txt");
    if let Ok(meta)=file.metadata()&&meta.len()<=8*1024*1024{
        let empty=DOMAINS.read().unwrap().is_empty();
        if empty&&let Ok(text)=fs::read_to_string(&file)&&let Ok(list)=parse(&text){
            *DOMAINS.write().unwrap()=list;
        }
        let count=DOMAINS.read().unwrap().len();
        if count>0&&meta.modified()?.elapsed().is_ok_and(|d|d<Duration::from_secs(86400)){
            return Ok(json!(count))
        }
    }
    let agent:ureq::Agent=ureq::Agent::config_builder().https_only(true).max_redirects(0)
        .timeout_global(Some(Duration::from_secs(20))).build().into();
    let text=agent.get(SOURCE).call()?.body_mut().with_config().limit(8*1024*1024).read_to_string()?;
    let list=parse(&text)?;
    let count=list.len();
    let tmp=dir.join("filter-domains.tmp");
    fs::write(&tmp,text)?;
    fs::rename(tmp,file)?;
    *DOMAINS.write().unwrap()=list;
    Ok(json!(count))
}

#[test]
fn domains(){
    assert!(parse("example.org").is_err());
    let text=(0..1000).map(|i|format!("ads{i}.example\n")).collect::<String>();
    assert!(parse(&format!("{text}<html>")).is_err());
    *DOMAINS.write().unwrap()=parse(&text).unwrap();
    assert!(matches("cdn.ads1.example"));
    assert!(!matches("notads1.example"));
}
