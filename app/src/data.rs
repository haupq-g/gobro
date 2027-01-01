use serde::{Deserialize,Serialize};
use std::{fs,io::{self,Write},path::Path};
use url::Url;

fn heroes()->Option<std::path::PathBuf>{
    [r"D:\SteamLibrary",r"C:\Program Files (x86)\Steam"].into_iter()
        .map(|dir|Path::new(dir).join(r"steamapps\common\dota 2 beta\game\dota\panorama\videos\heroes"))
        .find(|dir|dir.is_dir())
}
fn hero_id(name:&str)->bool{
    (1..=80).contains(&name.len())&&name.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'_')
}
pub fn portraits()->Vec<String>{
    let Some(entries)=heroes().and_then(|dir|fs::read_dir(dir).ok()) else{return vec![]};
    let mut list:Vec<_>=entries.flatten().filter_map(|entry|{
        if !entry.file_type().ok()?.is_file(){return None}
        let name=entry.file_name();
        let id=name.to_str()?.strip_prefix("npc_dota_hero_")?.strip_suffix(".webm")?;
        hero_id(id).then(||id.to_owned())
    }).collect();
    list.sort();
    list
}
pub fn portrait(id:&str)->io::Result<Vec<u8>>{
    use std::io::Read;
    if !hero_id(id){return Err(io::ErrorKind::InvalidInput.into())}
    let dir=heroes().ok_or(io::ErrorKind::NotFound)?.canonicalize()?;
    let path=dir.join(format!("npc_dota_hero_{id}.webm")).canonicalize()?;
    if path.parent()!=Some(&dir)||!path.is_file(){return Err(io::ErrorKind::PermissionDenied.into())}
    const LIMIT:u64=16*1024*1024;
    let mut bytes=Vec::new();
    fs::File::open(path)?.take(LIMIT+1).read_to_end(&mut bytes)?;
    if bytes.len() as u64>LIMIT||!bytes.starts_with(&[0x1a,0x45,0xdf,0xa3]){
        return Err(io::ErrorKind::InvalidData.into())
    }
    Ok(bytes)
}
#[test]
fn portrait_names(){
    assert!(hero_id("antimage_persona1"));
    for bad in ["","../other",r"..\file","foo:stream","axe.webm","%2f"]{assert!(!hero_id(bad))}
}

#[derive(Default,Serialize,Deserialize,Debug,PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Settings {
    #[serde(default)]
    pub frequent:bool,
    #[serde(default)]
    pub rules:Rules,
    pub search:String,
    pub hidden:Vec<String>,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    pub toolbar:Vec<(String,String)>,
    pub links:Vec<(String,String)>
}
#[derive(Clone,Serialize,Deserialize,Debug,PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Rules{
    #[serde(default="ads_default")]
    pub ads:bool,
    #[serde(default,skip_serializing_if="std::ops::Not::not")]
    pub trackers:bool,
    #[serde(default,skip_serializing_if="std::ops::Not::not")]
    pub automatic:bool,
    pub enabled:bool,
    pub hosts:Vec<String>,
    pub exceptions:Vec<String>
}
// Older profiles omitted ads. Persist explicit false so opting out survives upgrades.
fn ads_default()->bool{true}
impl Default for Rules{
    fn default()->Self{
        Self{ads:ads_default(),trackers:false,automatic:false,enabled:false,hosts:vec![],exceptions:vec![]}
    }
}
impl Rules{
    pub fn valid(&self)->bool{
        self.hosts.len()<=500 && self.exceptions.len()<=500 &&
        self.hosts.iter().all(|s|s.len()<=253 && s.split('.').all(|part|
            !part.is_empty() && part.len()<=63 && !part.starts_with('-') && !part.ends_with('-') &&
            part.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'-'))) &&
        self.exceptions.iter().all(|s|s.len()<=512 && Url::parse(s).is_ok_and(|u|allowed(&u)&&u.origin().ascii_serialization()==*s))
    }
    pub fn blocks(&self,resource:&Url,top:&str)->bool{
        if !matches!(resource.scheme(),"http"|"https") || self.exceptions.iter().any(|s|s==top){return false}
        let host=resource.host_str().unwrap_or("").trim_end_matches('.');
        if self.automatic&&crate::filters::matches(host){return true}
        if self.trackers&&["google-analytics.com","analytics.google.com","googletagmanager.com","stats.g.doubleclick.net",
            "mc.yandex.ru","mc.yandex.com","hotjar.com","hotjar.io","clarity.ms","mixpanel.com","amplitude.com",
            "api.segment.io","cdn.segment.com","mouseflow.com","fullstory.com","pixel.quantserve.com","scorecardresearch.com"]
            .iter().any(|&s|host==s||host.strip_suffix(s).is_some_and(|p|p.ends_with('.'))){return true}
        if matches!(top,"https://soundcloud.com"|"https://www.soundcloud.com"|"https://m.soundcloud.com"){
            let path=resource.path();
            if ((host=="soundcloud.com"||host.ends_with(".soundcloud.com")) &&
                (path.starts_with("/audio-ad")||path.starts_with("/promoted"))) ||
                (host.ends_with(".sndcdn.com")&&path.starts_with("/audio/")) ||
                (host.ends_with(".p-cdn.us")&&path.starts_with("/public/")) ||
                host=="doubleclick.net"||host.ends_with(".doubleclick.net")||host=="adswizz.com"||host.ends_with(".adswizz.com"){
                return true
            }
        }
        if self.ads && ["doubleclick.net","googlesyndication.com","googleadservices.com","adservice.google.com",
            "adnxs.com","adsrvr.org","adsystem.com","amazon-adsystem.com","adfox.ru","an.yandex.ru",
            "ad.mail.ru","ads.vk.com","criteo.com","criteo.net","taboola.com","outbrain.com","rubiconproject.com",
            "pubmatic.com","openx.net","casalemedia.com","smartadserver.com","ads.yahoo.com","ads.twitter.com",
            "adform.net","ads.linkedin.com","ads.tiktok.com","moatads.com","adswizz.com","adroll.com"]
            .iter().any(|&s|host==s||host.strip_suffix(s).is_some_and(|p|p.ends_with('.'))){return true}
        self.enabled && self.hosts.iter().any(|s|host==s||host.strip_suffix(s).is_some_and(|prefix|prefix.ends_with('.')))
    }
}

pub use crate::policy::allowed;
fn template(s:&str)->bool{
    let Some((before,_))=s.split_once("{q}") else{return false};
    s.matches("{q}").count()==1 && before.contains('?') && !before.contains('#') &&
    !s.contains(['\r','\n','\\',' ']) && Url::parse(&s.replace("{q}","x")).is_ok_and(|u|allowed(&u)&&(u.scheme()=="https"||u.host_str()==Some("127.0.0.1")))
}
pub const BRAVE:&str="https://search.brave.com/search?q={q}";
impl Settings {
    fn valid(&self)->bool{
        self.rules.valid() && (self.search.is_empty()||template(&self.search)) && self.hidden.iter().all(|v|matches!(v.as_str(),"clock"|"field"|"links"|"background"))
        && self.links.iter().chain(&self.toolbar).all(|(name,s)|!name.trim().is_empty()&&name.len()<=240&&Url::parse(s).is_ok_and(|u|allowed(&u)))
    }
}
#[test]
fn ad_filter(){
    let mut r=Rules::default();
    let ad=Url::parse("https://a.doubleclick.net/banner").unwrap();
    let site="https://example.org";
    assert!(r.blocks(&ad,site));
    let old:Rules=serde_json::from_str(r#"{"enabled":false,"hosts":[],"exceptions":[]}"#).unwrap();
    assert!(old.ads);
    r.ads=false;
    let saved:Rules=serde_json::from_value(serde_json::to_value(&r).unwrap()).unwrap();
    assert!(!saved.blocks(&ad,site));
    r.ads=true;
    assert!(r.blocks(&ad,site));
    assert!(!r.blocks(&Url::parse("https://notdoubleclick.net/").unwrap(),site));
    r.exceptions.push(site.into());
    assert!(!r.blocks(&ad,site));
}
#[test]
fn soundcloud_ads(){
    let mut rules=Rules::default();
    let top="https://soundcloud.com";
    let ad=Url::parse("https://api-v2.soundcloud.com/audio-ads?client_id=test").unwrap();
    assert!(rules.blocks(&ad,top));
    assert!(!rules.blocks(&ad,"https://other.test"));
    for url in ["https://api-v2.soundcloud.com/tracks/12","https://cf-media.sndcdn.com/media/track.mp3","https://not-soundcloud.com/audio-ads"]{
        assert!(!rules.blocks(&Url::parse(url).unwrap(),top));
    }
    rules.exceptions.push(top.into());
    assert!(!rules.blocks(&ad,top));
}
#[test]
fn filtering(){
    let mut r=Rules{trackers:true,enabled:true,hosts:vec!["ads.test".into()],exceptions:vec!["https://a.test".into()],..Default::default()};
    let tracker=Url::parse("https://www.google-analytics.com/a").unwrap();
    assert!(r.blocks(&tracker,"https://other.example"));
    assert!(!r.blocks(&tracker,"https://a.test"));
    assert!(!r.blocks(&Url::parse("https://notgoogle-analytics.com/a").unwrap(),""));
    assert!(r.valid());
    let u=Url::parse("https://cdn.ads.test./script.js").unwrap();
    assert!(r.blocks(&u,"https://a.test:8080"));
    assert!(!r.blocks(&u,"https://a.test"));
    assert!(!r.blocks(&Url::parse("https://noads.test/").unwrap(),""));
    r.enabled=false;
    assert!(!r.blocks(&u,""));
    r.hosts.push("*".into());
    assert!(!r.valid());
    let old:Settings=serde_json::from_str(r#"{"search":"","hidden":[],"links":[]}"#).unwrap();
    assert_eq!(old,Settings::default());
}
pub fn load(dir:&Path)->io::Result<Settings>{
    let bytes=match fs::read(dir.join("settings.json")){
        Err(e) if e.kind()==io::ErrorKind::NotFound=>return Ok(Settings{search:BRAVE.into(),..Settings::default()}),
        other=>other?
    };
    let s:Settings=serde_json::from_slice(&bytes)?;
    if !s.valid(){return Err(io::Error::other("Недопустимые настройки"))}
    Ok(s)
}
pub fn save(dir:&Path,s:&Settings)->io::Result<()>{
    if !s.rules.valid(){return Err(io::Error::other("Проверьте список доменов и исключений"))}
    if !s.valid(){return Err(io::Error::other("Проверьте ссылку или шаблон поиска с {q} в параметрах"))}
    load(dir).map_err(|_|io::Error::other("Файл настроек повреждён или недоступен. Оригинал сохранён."))?;
    let tmp=dir.join("settings.tmp");
    let mut f=fs::File::create(&tmp)?;
    f.write_all(&serde_json::to_vec(s)?)?;
    f.sync_all()?;
    drop(f);
    fs::rename(tmp,dir.join("settings.json"))
}

pub fn quick_search(value:&serde_json::Value)->Result<String,&'static str>{
    let engine=match value["engine"].as_str(){
        Some("Brave")=>BRAVE,
        Some("Google")=>"https://www.google.com/search?q={q}",
        Some("Яндекс")=>"https://yandex.ru/search/?text={q}",
        Some("DuckDuckGo")=>"https://duckduckgo.com/?q={q}",
        Some("Startpage")=>"https://www.startpage.com/sp/search?query={q}",
        _=>return Err("Выберите поисковик")
    };
    resolve(value["input"].as_str().ok_or("Нет запроса")?,engine)
}

pub fn resolve(input:&str,search:&str)->Result<String,&'static str>{
    let s=input.trim();
    let err="Введите адрес HTTP или HTTPS либо поисковый запрос";
    if s.is_empty()||s.contains('\\')||s.starts_with('/')||s.chars().any(char::is_control){return Err(err)}
    let host=s.split(['/', '?','#']).next().unwrap();
    let explicit=s.to_ascii_lowercase().starts_with("https://")||s.to_ascii_lowercase().starts_with("http://");
    let local=matches!(host.split(':').next(),Some("localhost"|"127.0.0.1"))||host.starts_with("[::1]");
    let url=if explicit {s.to_owned()} else if !host.contains(char::is_whitespace)&&(local||host.contains('.')||host.starts_with('[')){
        if host.contains('@'){return Err(err)}
        format!("{}://{s}",if local{"http"}else{"https"})
    } else {
        if host.split_once(':').is_some_and(|(a,_)|!a.contains(char::is_whitespace)){return Err(err)}
        if !template(search){return Err("Выберите поисковик в меню или введите адрес сайта")}
        let q:String=url::form_urlencoded::byte_serialize(s.as_bytes()).collect();
        search.replace("{q}",&q)
    };
    Url::parse(&url).ok().filter(allowed).map(|u|u.to_string()).ok_or(err)
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]fn addresses(){
        for (s,url) in [(" example.org ","https://example.org/"),("пример.рф","https://xn--e1afmkfd.xn--p1ai/"),("http://a.test/p?q=1#x","http://a.test/p?q=1#x"),("localhost:9000","http://localhost:9000/")]{
            assert_eq!(resolve(s,"").unwrap(),url)
        }
        let t="https://a.test/?q={q}";
        for s in ["","file:///c:/","C:\\tmp","javascript:alert(1)","custom:foo.bar","data:text/plain,x","http://tauri.localhost/","/tmp/x","mailto:user@test.org"]{assert!(resolve(s,t).is_err(),"{s}")}
        assert!(resolve("два слова","").is_err());
        assert_eq!(resolve("я &+#",t).unwrap(),"https://a.test/?q=%D1%8F+%26%2B%23");
        for s in ["https://{q}/","javascript:?q={q}","http://a.test/?q={q}","https://a.test/?q={q}{q}"]{assert!(!template(s))}
    }
    #[test]fn recovery(){
        let d=std::env::temp_dir().join(format!("gobro-test-{}",std::process::id()));
        fs::create_dir(&d).unwrap();
        let mut s=load(&d).unwrap();
        assert_eq!(s.search,BRAVE);
        s.search="https://a.test/?q={q}".into();
        save(&d,&s).unwrap();
        fs::write(d.join("settings.tmp"),"{").unwrap();
        assert_eq!(load(&d).unwrap(),s);
        let p=d.join("settings.json");
        let file=std::os::windows::fs::OpenOptionsExt::share_mode(fs::File::options().read(true),1).open(&p).unwrap();
        assert!(save(&d,&Settings::default()).is_err());
        drop(file);
        assert_eq!(load(&d).unwrap(),s);
        save(&d,&Settings::default()).unwrap();
        for bad in ["{",r#"{"search":"bad","hidden":[],"links":[]}"#]{
            fs::write(&p,bad).unwrap();
            assert!(save(&d,&s).is_err());
            assert_eq!(fs::read_to_string(&p).unwrap(),bad)
        }
        fs::remove_dir_all(d).unwrap()
    }
}

