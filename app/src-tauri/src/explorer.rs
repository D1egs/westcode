// Files panel: lazy directory listing, cheap git status, read-only previews,
// and "show in Explorer" for a single file.
use base64::Engine;
use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};

const NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize)]
pub struct Entry { name: String, dir: bool, size: u64 }

fn within(root: &str, rel: &str) -> Result<PathBuf, String> {
    let root = std::fs::canonicalize(root).map_err(|e| format!("folder: {e}"))?;
    let p = std::fs::canonicalize(root.join(rel)).map_err(|e| e.to_string())?;
    if !p.starts_with(&root) { return Err("outside the project".into()); }
    Ok(p)
}

/// One level of the tree; .gitignore respected, .git and node_modules hidden.
#[tauri::command]
pub async fn list_dir(root: String, rel: String) -> Result<Vec<Entry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = within(&root, &rel)?;
        let mut out: Vec<Entry> = ignore::WalkBuilder::new(&dir).max_depth(Some(1)).hidden(false).build().flatten()
            .filter(|e| e.depth() == 1)
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                if name == ".git" || name == "node_modules" || name == ".westcode-trash" { return None; }
                let dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
                let size = if dir { 0 } else { e.metadata().map(|m| m.len()).unwrap_or(0) };
                Some(Entry { name, dir, size })
            })
            .take(5000)
            .collect();
        out.sort_by(|a, b| b.dir.cmp(&a.dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
        Ok(out)
    }).await.map_err(|e| e.to_string())?
}

/// `git status --porcelain` as (code, path relative to root); empty outside a repo.
#[tauri::command]
pub async fn git_status(root: String) -> Vec<(String, String)> {
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(o) = std::process::Command::new("git").args(["status", "--porcelain", "-z"]).current_dir(&root)
            .creation_flags(NO_WINDOW).output() else { return vec![] };
        if !o.status.success() { return vec![]; }
        String::from_utf8_lossy(&o.stdout).split('\0').filter(|l| l.len() > 3)
            .map(|l| (l[..2].trim().to_string(), l[3..].to_string())).take(5000).collect()
    }).await.unwrap_or_default()
}

#[derive(Serialize)]
pub struct Preview { kind: &'static str, text: Option<String>, data: Option<String>, mime: Option<String>, size: u64, truncated: bool }

fn mime_of(p: &Path) -> Option<&'static str> {
    Some(match p.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif", "webp" => "image/webp",
        "svg" => "image/svg+xml", "bmp" => "image/bmp", "ico" => "image/x-icon", "avif" => "image/avif",
        _ => return None,
    })
}

/// Read-only look at a file: images as a data URL (≤ 25 MB), text capped at 512 KB.
#[tauri::command]
pub async fn read_preview(path: String) -> Result<Preview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        let size = std::fs::metadata(&p).map_err(|e| e.to_string())?.len();
        if let Some(m) = mime_of(&p) {
            if size > 25 * 1024 * 1024 { return Err("image is over 25 MB".into()); }
            let b = std::fs::read(&p).map_err(|e| e.to_string())?;
            let data = format!("data:{m};base64,{}", base64::engine::general_purpose::STANDARD.encode(b));
            return Ok(Preview { kind: "image", text: None, data: Some(data), mime: Some(m.into()), size, truncated: false });
        }
        let mut b = std::fs::read(&p).map_err(|e| e.to_string())?;
        let truncated = b.len() > 512 * 1024;
        b.truncate(512 * 1024);
        if b.iter().take(8000).any(|&c| c == 0) { return Ok(Preview { kind: "binary", text: None, data: None, mime: None, size, truncated: false }); }
        Ok(Preview { kind: "text", text: Some(String::from_utf8_lossy(&b).into_owned()), data: None, mime: None, size, truncated })
    }).await.map_err(|e| e.to_string())?
}

/// Explorer with the file selected.
#[tauri::command]
pub fn reveal_file(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() { return Err("that file no longer exists".into()); }
    std::process::Command::new("explorer").arg(format!("/select,{}", p.display())).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Open a local file with its default app.
#[tauri::command]
pub fn open_path(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.is_file() { return Err("that file no longer exists".into()); }
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if ["exe", "bat", "cmd", "com", "ps1", "vbs", "js", "msi", "lnk", "scr", "jse", "wsf", "hta"].contains(&ext.as_str()) {
        return Err("programs and scripts are not opened from here".into());
    }
    std::process::Command::new("explorer").arg(p).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// The current git branch of a folder (or a short commit when detached), read straight from .git.
#[tauri::command]
pub fn git_branch(dir: String) -> Option<String> {
    let mut p = std::path::PathBuf::from(dir);
    loop {
        let git = p.join(".git");
        let head = if git.is_dir() {
            git.join("HEAD")
        } else if git.is_file() {
            // worktrees: ".git" is a file pointing at the real git dir
            let s = std::fs::read_to_string(&git).ok()?;
            std::path::PathBuf::from(s.trim().strip_prefix("gitdir:")?.trim()).join("HEAD")
        } else {
            if !p.pop() { return None; }
            continue;
        };
        let s = std::fs::read_to_string(head).ok()?;
        let s = s.trim();
        return Some(match s.strip_prefix("ref: refs/heads/") { Some(b) => b.to_string(), None => s.chars().take(7).collect() });
    }
}
