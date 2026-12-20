// Lightweight installs and updates.
// - The engine (opencode-cli, ~260 MB) is not in the installer: it downloads once, on first launch.
// - Updates come from the GitHub releases: check, download the installer, run it, relaunch.
use serde::Serialize;
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use tauri::Emitter;

const REPO: &str = "D1egs/westcode";
const ENGINE_URL: &str = "https://github.com/D1egs/westcode/releases/download/v1.2.0/westcode-engine.tar.xz";
const NO_WINDOW: u32 = 0x0800_0000;

fn exe_dir() -> PathBuf { std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())).unwrap_or_default() }

fn agent() -> ureq::Agent { ureq::AgentBuilder::new().user_agent("WestCode").timeout_connect(std::time::Duration::from_secs(15)).timeout_read(std::time::Duration::from_secs(60)).build() }

/// download url to path, emitting `event` with { got, total } as it goes
fn fetch(app: &tauri::AppHandle, url: &str, to: &PathBuf, event: &str) -> Result<(), String> {
    let r = agent().get(url).call().map_err(|e| format!("download failed: {e}"))?;
    let total: u64 = r.header("Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
    let tmp = to.with_extension("part");
    let mut f = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
    let mut rd = r.into_reader();
    let mut buf = vec![0u8; 1 << 16];
    let (mut got, mut last) = (0u64, std::time::Instant::now());
    loop {
        let n = rd.read(&mut buf).map_err(|e| format!("download interrupted: {e}"))?;
        if n == 0 { break; }
        f.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        got += n as u64;
        if last.elapsed().as_millis() > 150 { last = std::time::Instant::now(); let _ = app.emit(event, (got, total)); }
    }
    drop(f);
    if total > 0 && got < total { return Err("download incomplete".into()); }
    std::fs::rename(&tmp, to).map_err(|e| e.to_string())
}

/// make sure the engine is on disk; downloads it the first time
pub fn ensure_engine(app: &tauri::AppHandle) -> Result<(), String> {
    if crate::cli_path().exists() { return Ok(()); }
    let dir = exe_dir().join("resources");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let arc = std::env::temp_dir().join("westcode-engine.tar.xz");
    fetch(app, ENGINE_URL, &arc, "engine:progress")?;
    let _ = app.emit("engine:progress", (1u64, 0u64));
    let ok = std::process::Command::new("tar").arg("-xf").arg(&arc).arg("-C").arg(&dir).creation_flags(NO_WINDOW).status().map(|s| s.success()).unwrap_or(false);
    let _ = std::fs::remove_file(&arc);
    if !ok || !dir.join("opencode-cli.exe").exists() { return Err("could not unpack the engine".into()); }
    Ok(())
}

#[derive(Serialize, Clone)]
pub struct Update { version: String, current: String, url: String, notes: String, size: u64 }

fn newer(a: &str, b: &str) -> bool {
    let p = |s: &str| s.trim_start_matches('v').split('.').map(|x| x.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    p(a) > p(b)
}

/// the latest release, if it is newer than this app
#[tauri::command]
pub async fn update_check() -> Result<Option<Update>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let v: serde_json::Value = agent().get(&format!("https://api.github.com/repos/{REPO}/releases/latest")).call().map_err(|e| e.to_string())?.into_json().map_err(|e| e.to_string())?;
        let tag = v["tag_name"].as_str().unwrap_or("").to_string();
        let cur = env!("CARGO_PKG_VERSION").to_string();
        if !newer(&tag, &cur) { return Ok(None); }
        let asset = v["assets"].as_array().into_iter().flatten().find(|a| a["name"].as_str().map_or(false, |n| n.ends_with("x64-setup.exe")));
        let Some(a) = asset else { return Ok(None) };
        Ok(Some(Update { version: tag.trim_start_matches('v').into(), current: cur, url: a["browser_download_url"].as_str().unwrap_or("").into(), notes: v["body"].as_str().unwrap_or("").chars().take(4000).collect(), size: a["size"].as_u64().unwrap_or(0) }))
    }).await.map_err(|e| e.to_string())?
}

/// download the new installer, run it quietly, reopen WestCode
#[tauri::command]
pub async fn update_install(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with(&format!("https://github.com/{REPO}/releases/download/")) { return Err("unexpected update address".into()); }
    let a = app.clone();
    let setup = std::env::temp_dir().join("WestCode-update-setup.exe");
    let s2 = setup.clone();
    tauri::async_runtime::spawn_blocking(move || fetch(&a, &url, &s2, "update:progress")).await.map_err(|e| e.to_string())??;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    // wait for the installer, then start the new version
    let line = format!("start \"\" /wait \"{}\" /P & start \"\" \"{}\"", setup.display(), me.display());
    std::process::Command::new("cmd").args(["/c", &line]).creation_flags(NO_WINDOW).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}
