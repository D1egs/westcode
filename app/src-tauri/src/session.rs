// The WestCode sign-in, kept a second time outside the web view. The web view writes its own storage
// late, so an update or a crash could throw away a fresh sign-in. Windows encrypts this copy for your user account.
use std::path::PathBuf;
use windows::Win32::Foundation::{LocalFree, HLOCAL};
use windows::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};

fn file() -> PathBuf { PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("WestCode").join("session.bin") }

fn crypt(data: &[u8], lock: bool) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB::default();
    // SAFETY: both blobs outlive the call; Windows allocates the result, which is copied and then freed here
    unsafe {
        let done = if lock { CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out) }
            else { CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out) };
        done.map_err(|e| e.to_string())?;
        let copy = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(out.pbData as *mut _)));
        Ok(copy)
    }
}

fn save(path: &PathBuf, text: &str) -> Result<(), String> {
    if text.len() > 64 * 1024 { return Err("too large".into()); }
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("part");
    std::fs::write(&tmp, crypt(text.as_bytes(), true)?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}
fn load(path: &PathBuf) -> Option<String> { String::from_utf8(crypt(&std::fs::read(path).ok()?, false).ok()?).ok() }

#[tauri::command]
pub fn session_keep(text: String) -> Result<(), String> { save(&file(), &text) }
#[tauri::command]
pub fn session_read() -> Option<String> { load(&file()) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keeps_and_hides() {
        let p = std::env::temp_dir().join(format!("wc-ses-{}", std::process::id())).join("s.bin");
        assert_eq!(load(&p), None);
        save(&p, r#"{"at":1,"refresh_token":"geheim-ü"}"#).unwrap(); save(&p, r#"{"at":2,"refresh_token":"geheim-ü"}"#).unwrap();
        assert_eq!(load(&p).unwrap(), r#"{"at":2,"refresh_token":"geheim-ü"}"#);
        assert!(!String::from_utf8_lossy(&std::fs::read(&p).unwrap()).contains("geheim"));
        std::fs::write(&p, b"broken").unwrap(); assert_eq!(load(&p), None);
        std::fs::remove_dir_all(p.parent().unwrap()).unwrap();
    }
}
