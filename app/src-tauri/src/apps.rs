//! Connect other AI apps to WestCode: write WestCode's computer-use MCP server into their own MCP config.
use serde::Serialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::os::windows::process::CommandExt;

const NAME: &str = "westcode-computer";
const URL: &str = "http://127.0.0.1:47620/mcp";

struct App { id: &'static str, name: &'static str, config: fn(&PathBuf) -> PathBuf, exe: fn(&PathBuf, &PathBuf) -> PathBuf }

fn apps() -> Vec<App> {
    vec![
        App { id: "workbuddy", name: "WorkBuddy", config: |h| h.join(".workbuddy").join("mcp.json"), exe: |_, l| l.join("Programs").join("WorkBuddyAI").join("WorkBuddyAI.exe") },
        App { id: "cursor", name: "Cursor", config: |h| h.join(".cursor").join("mcp.json"), exe: |_, l| l.join("Programs").join("cursor").join("Cursor.exe") },
    ]
}

fn dirs() -> Option<(PathBuf, PathBuf)> {
    Some((PathBuf::from(std::env::var("USERPROFILE").ok()?), PathBuf::from(std::env::var("LOCALAPPDATA").ok()?)))
}

#[derive(Serialize)]
pub struct AppState { id: String, name: String, installed: bool, connected: bool }

fn read(p: &PathBuf) -> Value { std::fs::read_to_string(p).ok().and_then(|t| serde_json::from_str(t.trim_start_matches('\u{feff}')).ok()).unwrap_or_else(|| json!({})) }

#[tauri::command]
pub fn apps_list() -> Vec<AppState> {
    let Some((h, l)) = dirs() else { return vec![] };
    apps().into_iter().map(|a| {
        let cfg = (a.config)(&h);
        let installed = (a.exe)(&h, &l).exists() || cfg.parent().map(|d| d.exists()).unwrap_or(false);
        let connected = read(&cfg).pointer(&format!("/mcpServers/{NAME}")).is_some();
        AppState { id: a.id.into(), name: a.name.into(), installed, connected }
    }).collect()
}

#[tauri::command]
pub fn apps_connect(id: String, on: bool) -> Result<bool, String> {
    let (h, _) = dirs().ok_or("no home folder")?;
    let a = apps().into_iter().find(|a| a.id == id).ok_or("unknown app")?;
    let p = (a.config)(&h);
    if p.exists() && std::fs::read_to_string(&p).ok().and_then(|t| serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')).ok()).is_none() {
        return Err(format!("{} has a JSON error; fix it first, WestCode will not overwrite it", p.display()));
    }
    let mut c = read(&p);
    if !c.is_object() { return Err(format!("{} is not a JSON object; left it alone", p.display())); }
    if p.exists() { let _ = std::fs::copy(&p, p.with_extension("json.westcode-backup")); }
    let servers = c.as_object_mut().unwrap().entry("mcpServers").or_insert_with(|| json!({}));
    let Some(m) = servers.as_object_mut() else { return Err("mcpServers is not an object".into()) };
    if on { m.insert(NAME.into(), json!({ "url": URL })); } else { m.remove(NAME); }
    if let Some(d) = p.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    std::fs::write(&p, serde_json::to_string_pretty(&c).unwrap()).map_err(|e| e.to_string())?;
    Ok(on)
}

#[tauri::command]
pub fn apps_open(id: String) -> Result<(), String> {
    let (h, l) = dirs().ok_or("no home folder")?;
    let a = apps().into_iter().find(|a| a.id == id).ok_or("unknown app")?;
    let exe = (a.exe)(&h, &l);
    if !exe.exists() { return Err(format!("{} is not installed", a.name)); }
    std::process::Command::new(exe).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// the user's real Documents folder (follows OneDrive redirection)
pub fn docs_dir_cached() -> Result<PathBuf, String> {
    static D: std::sync::OnceLock<Result<PathBuf, String>> = std::sync::OnceLock::new();
    D.get_or_init(docs_dir).clone()
}
pub fn docs_dir() -> Result<PathBuf, String> {
    let (h, _) = dirs().ok_or("no home folder")?;
    Ok(std::process::Command::new("powershell").args(["-NoProfile", "-Command", "[Environment]::GetFolderPath('MyDocuments')"]).creation_flags(0x08000000).output().ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).filter(|s| !s.is_empty()).map(PathBuf::from).unwrap_or_else(|| h.join("Documents")))
}

/// create a starter Obsidian vault in Documents\WestCode Vaults\<name>; existing notes are never overwritten
#[tauri::command]
pub async fn create_vault(name: String, files: Vec<(String, String)>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_vault_sync(name, files)).await.map_err(|e| e.to_string())?
}
pub fn create_vault_sync(name: String, files: Vec<(String, String)>) -> Result<String, String> {
    if name.is_empty() || name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) || name.contains("..") { return Err("bad vault name".into()); }
    let dir = docs_dir_cached()?.join("WestCode Vaults").join(&name);
    std::fs::create_dir_all(dir.join(".obsidian")).map_err(|e| e.to_string())?;
    for (f, body) in files {
        if f.contains("..") || f.starts_with(['/', '\\']) || f.contains(':') { continue; }
        let p = dir.join(&f);
        if p.exists() { continue; }
        if let Some(d) = p.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
        std::fs::write(&p, body).map_err(|e| e.to_string())?;
    }
    Ok(dir.display().to_string())
}

/// import a public markdown knowledge source (a GitHub repo, optionally a sub-folder) as an Obsidian vault.
/// Downloads the repo zip from GitHub, keeps only notes and images, and never overwrites existing files.
#[tauri::command]
pub async fn vault_clone(name: String, repo: String, branch: String, sub: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || clone_blocking(name, repo, branch, sub)).await.map_err(|e| e.to_string())?
}

fn clone_blocking(name: String, repo: String, branch: String, sub: String) -> Result<String, String> {
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c)) && !s.contains("..");
    if !ok(&repo) || !(branch.is_empty() || ok(&branch)) || !(sub.is_empty() || ok(&sub)) { return Err("bad source".into()); }
    // licence gate: only import content whose licence allows redistribution, and keep attribution
    let info = crate::discover::repo_info(&repo)?;
    if !info["open"].as_bool().unwrap_or(false) { return Err(format!("{repo} is licensed {} which does not clearly allow copying its content; open it on GitHub instead.", info["license"].as_str().unwrap_or("unknown"))); }
    let branch = if branch.is_empty() { info["branch"].as_str().unwrap_or("main").to_string() } else { branch };
    let dir = create_vault_sync(name, vec![])?;
    let tmp = std::env::temp_dir().join(format!("westcode-vault-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let zip = tmp.join("src.zip");
    let url = format!("https://codeload.github.com/{repo}/zip/refs/heads/{branch}");
    let ps = format!("$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -UseBasicParsing -Uri '{url}' -OutFile '{}'; Expand-Archive -Force -LiteralPath '{}' -DestinationPath '{}'",
        zip.display(), zip.display(), tmp.join("x").display());
    let out = std::process::Command::new("powershell").args(["-NoProfile", "-Command", &ps]).creation_flags(0x08000000).output().map_err(|e| e.to_string())?;
    if !out.status.success() { let _ = std::fs::remove_dir_all(&tmp); return Err(format!("download failed: {}", String::from_utf8_lossy(&out.stderr).chars().take(200).collect::<String>())); }
    let root = std::fs::read_dir(tmp.join("x")).map_err(|e| e.to_string())?.flatten().next().map(|e| e.path()).ok_or("empty archive")?;
    let src = if sub.is_empty() { root.clone() } else { root.join(&sub) };
    let dest = std::path::PathBuf::from(&dir);
    let mut n = 0usize;
    for e in walk(&src) {
        let ext = e.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
        if !["md", "markdown", "png", "jpg", "jpeg", "gif", "svg", "webp", "canvas"].contains(&ext.as_str()) { continue; }
        let Ok(rel) = e.strip_prefix(&src) else { continue };
        let to = dest.join(rel);
        if to.exists() { continue; }
        if let Some(p) = to.parent() { let _ = std::fs::create_dir_all(p); }
        if std::fs::copy(&e, &to).is_ok() && ext.starts_with("md") { n += 1; }
    }
    let _ = std::fs::remove_dir_all(&tmp);
    let _ = std::fs::write(dest.join("SOURCE.md"), format!("---\ntags: [source]\n---\n# Source\n\nImported by WestCode from https://github.com/{repo} (branch {branch}{}).\n\nLicence: {}. Content belongs to its authors; keep this attribution when sharing.\n\nLast upstream change: {}\n", if sub.is_empty() { String::new() } else { format!(", folder {sub}") }, info["license"].as_str().unwrap_or("?"), info["pushed_at"].as_str().unwrap_or("?")));
    if n == 0 { return Err("no notes found in that source".into()); }
    Ok(dir)
}

fn walk(p: &std::path::Path) -> Vec<std::path::PathBuf> {
    let mut out = vec![];
    let mut stack = vec![p.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let path = e.path();
            if path.is_dir() { if !path.file_name().map_or(false, |n| n.to_string_lossy().starts_with('.')) { stack.push(path); } } else { out.push(path); }
        }
    }
    out
}
