// Artifacts: HTML pages the agent makes, served from their own origin
// (artifact://) so their scripts run without touching the app's own policy.
use std::{collections::HashMap, sync::Mutex};

pub static PAGES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

#[tauri::command]
pub fn set_artifact(id: String, html: String) {
    let mut g = PAGES.lock().unwrap();
    let map = g.get_or_insert_with(HashMap::new);
    if map.len() > 300 { if let Some(k) = map.keys().next().cloned() { map.remove(&k); } }
    map.insert(id, html);
}

pub fn serve(path: &str) -> tauri::http::Response<Vec<u8>> {
    let id = path.trim_start_matches('/').split(['?', '#']).next().unwrap_or("").to_string();
    let body = PAGES.lock().unwrap().as_ref().and_then(|m| m.get(&id).cloned()).unwrap_or_else(|| "<p>Artifact not found.</p>".into());
    tauri::http::Response::builder()
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Content-Security-Policy", "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'none'")
        .body(body.into_bytes())
        .unwrap()
}

/// write the page to a temp file and open it in the default browser
#[tauri::command]
pub fn open_artifact(title: String, html: String) -> Result<(), String> {
    let safe: String = title.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' { c } else { '_' }).collect();
    let dir = std::env::temp_dir().join("westcode-artifacts");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{}.html", safe.trim().replace(' ', "-")));
    std::fs::write(&file, html).map_err(|e| e.to_string())?;
    std::process::Command::new("explorer").arg(&file).spawn().map_err(|e| e.to_string())?;
    Ok(())
}
