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
pub fn docs_dir() -> Result<PathBuf, String> {
    let (h, _) = dirs().ok_or("no home folder")?;
    Ok(std::process::Command::new("powershell").args(["-NoProfile", "-Command", "[Environment]::GetFolderPath('MyDocuments')"]).creation_flags(0x08000000).output().ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).filter(|s| !s.is_empty()).map(PathBuf::from).unwrap_or_else(|| h.join("Documents")))
}

/// create a starter Obsidian vault in Documents\WestCode Vaults\<name>; existing notes are never overwritten
#[tauri::command]
pub fn create_vault(name: String, files: Vec<(String, String)>) -> Result<String, String> {
    if name.is_empty() || name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) || name.contains("..") { return Err("bad vault name".into()); }
    let dir = docs_dir()?.join("WestCode Vaults").join(&name);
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
