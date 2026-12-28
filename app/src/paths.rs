use crate::Result;
use std::path::{Path,PathBuf};
use windows::core::HSTRING;

pub fn extension(name:&str)->Option<String>{
    let (stem,ext)=name.rsplit_once('.').unwrap_or((name,""));
    let base=name.split('.').next()?.trim().to_uppercase();
    let device=base.strip_prefix("COM").or_else(||base.strip_prefix("LPT"))
        .is_some_and(|n|matches!(n,"0"|"1"|"2"|"3"|"4"|"5"|"6"|"7"|"8"|"9"|"¹"|"²"|"³"));
    let ext=ext.to_ascii_lowercase();
    if name.trim().is_empty()||name.ends_with(['.',' '])||name.encode_utf16().count()>255||name.contains(['\\','/',':','*','?','"','<','>','|'])||
        name.chars().any(|c|c.is_control()||matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))||
        device||matches!(base.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"CONIN$"|"CONOUT$"){
        return None
    }
    Some(if stem.is_empty(){String::new()}else{ext})
}

pub fn local_path(dir:&str)->Result<PathBuf>{
    let path=Path::new(dir);
    if !path.is_absolute()||dir.starts_with(['\\','/'])||dir.contains('/')||dir.split('\\').any(|s|s==".."||s==".")||dir.matches(':').count()!=1{
        return Err("Выберите локальную папку".into())
    }
    let drive=HSTRING::from(dir.get(..3).ok_or("Недопустимый путь")?);
    if !matches!(unsafe{windows::Win32::Storage::FileSystem::GetDriveTypeW(&drive)},2|3){
        return Err("Нужен локальный диск".into())
    }
    let real=path.canonicalize()?;
    if !real.to_string_lossy().trim_start_matches(r"\\?\").eq_ignore_ascii_case(dir.trim_end_matches('\\')) && path.parent().is_some(){
        return Err("Выберите папку без перенаправления".into())
    }
    Ok(real)
}
pub fn destination(dir:&str,name:&str,ext:&str,profile:&Path)->Result<PathBuf>{
    if extension(name).as_deref()!=Some(ext){return Err("Проверьте имя и исходное расширение".into())}
    let real=local_path(dir)?;
    if real.starts_with(profile.canonicalize()?)||!real.is_dir(){return Err("Эта папка недоступна".into())}
    let target=Path::new(dir).join(name);
    if target.try_exists()?{return Err("Файл уже существует. Выберите другое имя".into())}
    Ok(target)
}
