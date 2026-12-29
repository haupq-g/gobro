#![no_main]
use libfuzzer_sys::fuzz_target;
#[path = "../../src/policy.rs"]
mod policy;

fuzz_target!(|raw: &str| {
    if policy::frame_allowed(raw, None) && !matches!(raw, "about:blank" | "about:srcdoc") {
        let u = url::Url::parse(raw).unwrap();
        assert!(matches!(u.scheme(), "http" | "https"));
        assert!(u.username().is_empty() && u.password().is_none());
    }
    let _ = policy::permissions(&serde_json::json!({"host_permissions":[raw]}));
    if let Ok(manifest) = serde_json::from_str(raw) {
        let _ = policy::permissions(&manifest);
    }
});
