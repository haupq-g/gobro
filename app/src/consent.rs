use crate::Result;
use windows::core::HSTRING;
pub fn confirm(hwnd:windows::Win32::Foundation::HWND,export:bool)->Result<()>{
    use windows::Security::Credentials::UI::{UserConsentVerifier as Hello,UserConsentVerifierAvailability as Status,UserConsentVerificationResult};
    use windows::Win32::System::WinRT::{IUserConsentVerifierInterop,RoInitialize,RoUninitialize,RO_INIT_MULTITHREADED};
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW,MB_YESNO,MB_DEFBUTTON2,MB_ICONWARNING,IDYES};
    let message=HSTRING::from(if export{"Экспортировать все пароли Gobro в незашифрованный CSV?"}else{"Показать сохранённый пароль Gobro?"});
    unsafe{RoInitialize(RO_INIT_MULTITHREADED)?}
    struct Apartment;
    impl Drop for Apartment{fn drop(&mut self){unsafe{RoUninitialize()}}}
    let _apartment=Apartment;
    let status=Hello::CheckAvailabilityAsync()?.join()?;
    if status==Status::Available{
        let verifier=windows::core::factory::<Hello,IUserConsentVerifierInterop>()?;
        let request:windows_future::IAsyncOperation<UserConsentVerificationResult>=unsafe{verifier.RequestVerificationForWindowAsync(hwnd,&message)?};
        if request.join()?==UserConsentVerificationResult::Verified{return Ok(())}
    }else if status==Status::NotConfiguredForUser||status==Status::DeviceNotPresent{
        if unsafe{MessageBoxW(Some(hwnd),&message,&HSTRING::from("Gobro · Windows Hello не настроен"),MB_YESNO|MB_DEFBUTTON2|MB_ICONWARNING)}==IDYES{return Ok(())}
    }
    Err("Действие не подтверждено. Проверьте Windows Hello.".into())
}
