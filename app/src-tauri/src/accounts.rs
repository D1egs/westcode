// Model accounts: sign in to subscriptions through the engine's own login (ChatGPT for Codex models,
// GitHub Copilot, …) or save an API key. Keys go to the engine's auth file and never back to the UI.
use std::os::windows::process::CommandExt;
use std::path::PathBuf;

fn auth_file() -> PathBuf {
    let base = std::env::var("XDG_DATA_HOME").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()).join(".local").join("share"));
    base.join("opencode").join("auth.json")
}
fn read() -> serde_json::Map<String, serde_json::Value> { read_strict().unwrap_or_default() }
/// Err when the file exists but cannot be read, so a save never overwrites logins it could not parse
fn read_strict() -> Result<serde_json::Map<String, serde_json::Value>, String> {
    match std::fs::read_to_string(auth_file()) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Default::default()),
        Err(e) => Err(format!("could not read your sign-ins file: {e}")),
        Ok(t) if t.trim().is_empty() => Ok(Default::default()),
        Ok(t) => serde_json::from_str::<serde_json::Value>(&t).ok().and_then(|v| v.as_object().cloned()).ok_or_else(|| "your sign-ins file is damaged; fix or delete ~/.local/share/opencode/auth.json first".into()),
    }
}

/// connected providers and how (api key or oauth): never the secrets
#[tauri::command]
pub fn account_list() -> Vec<(String, String)> {
    read().into_iter().map(|(k, v)| (k, v["type"].as_str().unwrap_or("api").to_string())).collect()
}

/// save (Some) or remove (None) an API key for a provider
#[tauri::command]
pub fn account_key(provider: String, key: Option<String>) -> Result<(), String> {
    if provider.is_empty() || !provider.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') { return Err("bad provider".into()); }
    let mut m = read_strict()?;
    match key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty()) {
        Some(k) => { m.insert(provider, serde_json::json!({ "type": "api", "key": k })); }
        None => { m.remove(&provider); }
    }
    let p = auth_file();
    if let Some(d) = p.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(&serde_json::Value::Object(m)).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// open the engine's interactive sign-in in a console window; the user picks the provider there
#[tauri::command]
pub fn account_login() -> Result<(), String> {
    const NEW_CONSOLE: u32 = 0x0000_0010;
    std::process::Command::new(crate::cli_path()).args(["auth", "login"]).creation_flags(NEW_CONSOLE)
        .spawn().map(|_| ()).map_err(|e| e.to_string())
}
