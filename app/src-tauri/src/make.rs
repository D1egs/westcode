// Agent-made pets, themes and wallpapers. The agent writes files into an inbox
// folder; the app picks them up, imports them and moves them to "done".
use base64::Engine;
use serde::Serialize;
use std::path::PathBuf;

fn root() -> PathBuf { PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("WestCode").join("make") }

#[tauri::command]
pub fn make_dir() -> String {
    let r = root();
    for k in ["pets", "themes", "wallpapers", "voices", "done"] { let _ = std::fs::create_dir_all(r.join(k)); }
    r.to_string_lossy().into_owned()
}

#[derive(Serialize)]
pub struct Made { kind: String, name: String, text: Option<String>, b64: Option<String>, mime: Option<String> }

#[tauri::command]
pub async fn make_take() -> Vec<Made> {
    tauri::async_runtime::spawn_blocking(move || make_take_sync()).await.unwrap_or_default()
}
fn make_take_sync() -> Vec<Made> {
    let r = root();
    let mut out = Vec::new();
    for kind in ["pets", "themes", "wallpapers", "voices"] {
        let Ok(rd) = std::fs::read_dir(r.join(kind)) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            if !p.is_file() { continue; }
            // skip files still being written
            if let Ok(m) = e.metadata() { if m.modified().ok().and_then(|t| t.elapsed().ok()).map_or(false, |d| d.as_millis() < 800) { continue; } }
            let name = p.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let ext = p.extension().unwrap_or_default().to_string_lossy().to_lowercase();
            let Ok(bytes) = std::fs::read(&p) else { continue };
            if bytes.len() > 60 << 20 { continue; }
            let mime = match ext.as_str() { "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", "gif" => "image/gif", "svg" => "image/svg+xml", "mp4" => "video/mp4", "webm" => "video/webm", _ => "" };
            let text = matches!(ext.as_str(), "json" | "svg").then(|| String::from_utf8_lossy(&bytes).into_owned());
            let b64 = (!mime.is_empty()).then(|| base64::engine::general_purpose::STANDARD.encode(&bytes));
            out.push(Made { kind: kind.into(), name: name.clone(), text, b64, mime: (!mime.is_empty()).then(|| mime.to_string()) });
            let _ = std::fs::rename(&p, r.join("done").join(format!("{}-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0), name)));
        }
    }
    out
}

fn mode_file() -> PathBuf { PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("WestCode").join("mode") }
/// "online" (account) or "offline" (no account), chosen in the installer
#[tauri::command]
pub fn app_mode() -> String { std::fs::read_to_string(mode_file()).map(|s| s.trim().to_string()).ok().filter(|s| s == "offline").unwrap_or_else(|| "online".into()) }
#[tauri::command]
pub fn set_app_mode(mode: String) { let _ = std::fs::create_dir_all(mode_file().parent().unwrap()); let _ = std::fs::write(mode_file(), if mode == "offline" { "offline" } else { "online" }); }
