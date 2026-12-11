// Checkpoints: a snapshot of the whole project before each turn, kept in a
// separate (shadow) git store so the project's own repository is never touched.
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager};

fn store(app: &AppHandle, dir: &str) -> Result<PathBuf, String> {
    let mut h: u64 = 1469598103934665603;
    for b in dir.to_lowercase().bytes() { h ^= b as u64; h = h.wrapping_mul(1099511628211); }
    let p = app.path().app_data_dir().map_err(|e| e.to_string())?.join("checkpoints").join(format!("{h:016x}"));
    Ok(p)
}

fn git(gd: &Path, wt: &str, args: &[&str]) -> Result<String, String> {
    let mut c = Command::new("git");
    c.arg("--git-dir").arg(gd).arg("--work-tree").arg(wt).args(args)
        .env("GIT_AUTHOR_NAME", "WestCode").env("GIT_AUTHOR_EMAIL", "checkpoints@westcode.local")
        .env("GIT_COMMITTER_NAME", "WestCode").env("GIT_COMMITTER_EMAIL", "checkpoints@westcode.local");
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    let o = c.output().map_err(|e| format!("git is not available: {e}"))?;
    if !o.status.success() { return Err(String::from_utf8_lossy(&o.stderr).trim().to_string()); }
    Ok(String::from_utf8_lossy(&o.stdout).trim().to_string())
}

fn ready(app: &AppHandle, dir: &str) -> Result<PathBuf, String> {
    if !Path::new(dir).is_dir() { return Err("no project folder".into()); }
    let gd = store(app, dir)?;
    if !gd.join("HEAD").exists() {
        std::fs::create_dir_all(&gd).map_err(|e| e.to_string())?;
        git(&gd, dir, &["init", "--quiet"])?;
        git(&gd, dir, &["config", "core.autocrlf", "false"])?;
        // heavy folders never belong in a snapshot
        let _ = std::fs::create_dir_all(gd.join("info"));
        let _ = std::fs::write(gd.join("info").join("exclude"), "node_modules/\ntarget/\n.git/\ndist/\n.venv/\n__pycache__/\n");
    }
    Ok(gd)
}

/// Snapshot the project now. Returns the checkpoint id.
#[tauri::command]
pub async fn cp_snapshot(app: AppHandle, dir: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let gd = ready(&app, &dir)?;
        git(&gd, &dir, &["add", "-A", "."])?;
        let tree = git(&gd, &dir, &["write-tree"])?;
        let parent = git(&gd, &dir, &["rev-parse", "--verify", "-q", "refs/heads/cp"]).ok().filter(|s| !s.is_empty());
        let mut args = vec!["commit-tree", tree.as_str(), "-m", "checkpoint"];
        if let Some(p) = parent.as_deref() { args.push("-p"); args.push(p); }
        let id = git(&gd, &dir, &args)?;
        git(&gd, &dir, &["update-ref", "refs/heads/cp", &id])?;
        Ok(id)
    }).await.map_err(|e| e.to_string())?
}

/// Put every file back as it was at the checkpoint (files made later are removed).
#[tauri::command]
pub async fn cp_restore(app: AppHandle, dir: String, id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let gd = ready(&app, &dir)?;
        if !id.chars().all(|c| c.is_ascii_hexdigit()) { return Err("bad checkpoint".into()); }
        git(&gd, &dir, &["add", "-A", "."])?;
        let stat = git(&gd, &dir, &["diff", "--cached", "--shortstat", &id]).unwrap_or_default();
        git(&gd, &dir, &["read-tree", "-u", "--reset", &id])?;
        Ok(stat)
    }).await.map_err(|e| e.to_string())?
}
