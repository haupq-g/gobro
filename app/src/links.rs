use crate::{data, vault, Result};
use std::{fs, path::Path};
use tauri::Url;

fn parse(raw: &str) -> Option<Url> {
    Url::parse(raw).ok().filter(data::allowed)
}

pub fn enqueue(dir: &Path, raw: &str) -> Result<bool> {
    let Some(url) = parse(raw) else { return Ok(false) };
    let inbox = dir.join("incoming-links");
    fs::create_dir_all(&inbox)?;
    let tmp = inbox.join(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, vault::dpapi(url.as_str().as_bytes(), true)?)?;
    fs::rename(&tmp, tmp.with_extension("link"))?;
    Ok(true)
}

pub fn take(dir: &Path) -> Result<Option<String>> {
    let inbox = dir.join("incoming-links");
    if !inbox.exists() { return Ok(None) }
    for item in fs::read_dir(inbox)? {
        let path = item?.path();
        if path.extension().is_none_or(|e| e != "link") { continue }
        let Ok(bytes) = fs::read(&path) else { continue };
        if fs::remove_file(path).is_err() { continue }
        if let Ok(clear) = vault::dpapi(&bytes, false)
            && let Ok(raw) = std::str::from_utf8(&clear)
            && let Some(url) = parse(raw) {
            return Ok(Some(url.into()))
        }
    }
    Ok(None)
}

#[test]
fn external_links() -> Result<()> {
    let dir = std::env::temp_dir().join(format!("gobro-link-test-{}",std::process::id()));
    for raw in ["javascript:alert(1)", "file:///C:/test", "http://tauri.localhost/", "https://a:b@example.org/"] {
        assert!(!enqueue(&dir, raw)?);
    }
    for raw in ["https://example.org/a?x=1&y=2#test", "http://example.org/"] {
        assert!(enqueue(&dir, raw)?);
        assert_eq!(take(&dir)?.as_deref(), Some(raw));
        assert!(take(&dir)?.is_none());
    }
    fs::remove_dir(dir.join("incoming-links"))?;
    fs::remove_dir(dir)?;
    Ok(())
}

pub fn register() -> Result<()> {
    use winreg::{RegKey, enums::HKEY_CURRENT_USER};
    let exe = std::env::current_exe()?;
    let path = exe.to_str().ok_or("Invalid Gobro path")?;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let client = r"Software\Clients\StartMenuInternet\Gobro.Local";
    let class = r"Software\Classes\Gobro.LocalHTML";
    let icon = format!(r#""{path}",0"#);
    let cmd = format!(r#""{path}" "%1""#);
    let put = |key: &str, name: &str, value: &str| -> std::io::Result<()> {
        let (k, _) = hkcu.create_subkey(key)?;
        if k.get_value::<String,_>(name).as_deref().ok() != Some(value) {
            k.set_value(name, &value)?;
        }
        Ok(())
    };
    put(client, "", "Gobro")?;
    put(class, "", "Gobro HTML Document")?;
    put(class, "URL Protocol", "")?;
    put(&format!(r"{class}\shell\open\command"), "", &cmd)?;
    put(&format!(r"{client}\shell\open\command"), "", &format!(r#""{path}""#))?;
    for key in [client, class] {
        put(&format!(r"{key}\DefaultIcon"), "", &icon)?;
    }
    let caps = format!(r"{client}\Capabilities");
    for key in [caps.clone(), format!(r"{class}\Application")] {
        put(&key, "ApplicationName", "Gobro")?;
        put(&key, "ApplicationDescription", "Gobro Web Browser")?;
        put(&key, "ApplicationIcon", &icon)?;
    }
    put(&format!(r"{caps}\Startmenu"), "StartMenuInternet", "Gobro.Local")?;
    for scheme in ["http", "https"] {
        put(&format!(r"{caps}\URLAssociations"), scheme, "Gobro.LocalHTML")?;
    }
    put(r"Software\RegisteredApplications", "Gobro.Local", &caps)?;
    Ok(())
}
