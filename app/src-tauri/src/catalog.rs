//! Prebuilt skills and MCP servers: written into the engine's own config, backed up first.
use serde_json::{json, Value};
use tauri::Manager;
use std::path::PathBuf;

fn cfg() -> Result<PathBuf, String> {
    Ok(PathBuf::from(std::env::var("USERPROFILE").map_err(|e| e.to_string())?).join(".config").join("opencode"))
}
/// WestCode's own guides. They live outside the engine's skill folder on purpose: the engine puts
/// every skill it finds into every chat, which cost about 13,000 tokens per message.
pub fn guides_dir() -> PathBuf { PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()).join(".config").join("westcode").join("skills") }

/// Move guides that earlier versions put into the engine's folder. Skills the user added stay where they are.
#[tauri::command]
pub async fn skill_migrate(names: Vec<String>) -> usize {
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(old) = cfg().map(|c| c.join("skill")) else { return 0 };
        move_guides(&old, &guides_dir(), &names)
    }).await.unwrap_or(0)
}
fn move_guides(old: &std::path::Path, new: &std::path::Path, names: &[String]) -> usize {
    if std::fs::create_dir_all(new).is_err() { return 0; }
    names.iter().filter(|n| safe(n).is_ok() && old.join(n).join("SKILL.md").exists() && !new.join(n).exists() && std::fs::rename(old.join(n), new.join(n)).is_ok()).count()
}

fn safe(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 64 || !name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') { return Err("bad name".into()); }
    Ok(())
}

/// Install (Some(body)) or remove (None) one guide at ~/.config/westcode/skills/<name>/SKILL.md.
#[tauri::command]
pub async fn skill_set(name: String, body: Option<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || skill_set_sync(name, body)).await.map_err(|e| e.to_string())?
}
fn skill_set_sync(name: String, body: Option<String>) -> Result<(), String> {
    safe(&name)?;
    let dir = guides_dir().join(&name);
    match body {
        Some(b) => { std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?; std::fs::write(dir.join("SKILL.md"), b).map_err(|e| e.to_string()) }
        None => { let f = dir.join("SKILL.md"); if f.exists() { std::fs::remove_file(&f).map_err(|e| e.to_string())?; } let _ = std::fs::remove_dir(&dir); Ok(()) }
    }
}

/// Names of installed skills in WestCode's skill folder.
#[tauri::command]
pub async fn skill_list() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(move || skill_list_sync()).await.unwrap_or_default()
}
fn skill_list_sync() -> Vec<String> {
    std::fs::read_dir(guides_dir()).map(|r| r.flatten().filter(|e| e.path().join("SKILL.md").exists()).map(|e| e.file_name().to_string_lossy().into_owned()).collect()).unwrap_or_default()
}

/// Add (Some(entry)) or remove (None) one MCP server in opencode.json.
#[tauri::command]
pub async fn mcp_set(name: String, entry: Option<Value>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || mcp_set_sync(name, entry)).await.map_err(|e| e.to_string())?
}
fn mcp_set_sync(name: String, entry: Option<Value>) -> Result<(), String> {
    safe(&name)?;
    let p = cfg()?.join("opencode.json");
    let mut c: Value = match std::fs::read_to_string(&p) {
        Ok(t) => serde_json::from_str(t.trim_start_matches('\u{feff}')).map_err(|e| format!("{} has a JSON error ({e}); fix it first, WestCode will not overwrite it", p.display()))?,
        Err(_) => json!({}),
    };
    if !c.is_object() { return Err("opencode.json is not an object; left it alone".into()); }
    if p.exists() { let _ = std::fs::copy(&p, p.with_extension("json.westcode-backup")); }
    let m = c.as_object_mut().unwrap().entry("mcp").or_insert_with(|| json!({}));
    let Some(m) = m.as_object_mut() else { return Err("mcp is not an object".into()) };
    match entry { Some(e) => { m.insert(name, e); } None => { m.remove(&name); } }
    std::fs::write(&p, serde_json::to_string_pretty(&c).unwrap()).map_err(|e| e.to_string())
}

/// Names of MCP servers in opencode.json.
#[tauri::command]
pub async fn mcp_names() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(move || mcp_names_sync()).await.unwrap_or_default()
}
fn mcp_names_sync() -> Vec<String> {
    let Ok(p) = cfg().map(|c| c.join("opencode.json")) else { return vec![] };
    std::fs::read_to_string(p).ok().and_then(|t| serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')).ok())
        .and_then(|c| c.get("mcp").and_then(|m| m.as_object()).map(|m| m.keys().cloned().collect())).unwrap_or_default()
}

/// Restart WestCode so the engine loads new MCP servers.
#[tauri::command]
pub fn restart_app(app: tauri::AppHandle) { crate::stop_backend(&app.state::<crate::Shell>()); app.restart(); }

/// newest StudioMCP.exe from Roblox Studio (Roblox or Froststrap installs)
#[tauri::command]
pub async fn studio_mcp_path() -> Option<String> {
    tauri::async_runtime::spawn_blocking(studio_mcp_path_sync).await.ok().flatten()
}
fn studio_mcp_path_sync() -> Option<String> {
    let mut found: Vec<(std::time::SystemTime, PathBuf)> = vec![];
    for base in [std::env::var("LOCALAPPDATA").ok().map(|l| PathBuf::from(l).join("Roblox").join("Versions")), std::env::var("APPDATA").ok().map(|a| PathBuf::from(a).join("Froststrap").join("Versions")), std::env::var("LOCALAPPDATA").ok().map(|l| PathBuf::from(l).join("Bloxstrap").join("Versions"))].into_iter().flatten() {
        for v in std::fs::read_dir(base).into_iter().flatten().flatten() {
            let exe = v.path().join("StudioMCP.exe");
            if let Ok(m) = std::fs::metadata(&exe) { found.push((m.modified().unwrap_or(std::time::UNIX_EPOCH), exe)); }
        }
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.first().map(|(_, p)| p.display().to_string())
}

/// Obsidian vaults this PC knows about: [{name, path}]
#[tauri::command]
pub async fn obsidian_vaults() -> Vec<Value> {
    tauri::async_runtime::spawn_blocking(move || obsidian_vaults_sync()).await.unwrap_or_default()
}
fn obsidian_vaults_sync() -> Vec<Value> {
    let Ok(a) = std::env::var("APPDATA") else { return vec![] };
    let p = PathBuf::from(a).join("obsidian").join("obsidian.json");
    let Some(c) = std::fs::read_to_string(p).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { return vec![] };
    c["vaults"].as_object().map(|m| m.values().filter_map(|v| v["path"].as_str()).filter(|p| std::path::Path::new(p).exists())
        .map(|p| json!({ "name": std::path::Path::new(p).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), "path": p })).collect()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    #[test]
    fn moves_only_our_guides() {
        let t = std::env::temp_dir().join(format!("wc-guides-{}", std::process::id()));
        let (old, new) = (t.join("old"), t.join("new"));
        for n in ["web-app", "my-own", "seo"] { std::fs::create_dir_all(old.join(n)).unwrap(); std::fs::write(old.join(n).join("SKILL.md"), n).unwrap(); }
        std::fs::create_dir_all(new.join("seo")).unwrap();
        let names: Vec<String> = ["web-app", "seo", "missing", "../bad"].iter().map(|s| s.to_string()).collect();
        assert_eq!(super::move_guides(&old, &new, &names), 1);
        assert!(new.join("web-app").join("SKILL.md").exists() && !old.join("web-app").exists());
        assert!(old.join("my-own").exists() && old.join("seo").exists());
        std::fs::remove_dir_all(t).unwrap();
    }
}
