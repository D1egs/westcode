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

/// 2.0.0-alpha.2 is newer than 2.0.0-alpha.1, and the finished 2.0.0 is newer than both
fn newer(a: &str, b: &str) -> bool {
    let p = |s: &str| {
        let s = s.trim().trim_start_matches('v');
        let (core, pre) = s.split_once('-').map_or((s, None), |(c, p)| (c, Some(p)));
        let nums = |x: &str| x.split('.').map(|n| n.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
        let stage = pre.map_or(9, |p| if p.starts_with("alpha") { 1 } else if p.starts_with("beta") { 2 } else { 3 });
        (nums(core), stage, pre.map(|p| p.rsplit('.').next().and_then(|n| n.parse::<u64>().ok()).unwrap_or(0)).unwrap_or(0))
    };
    p(a) > p(b)
}

#[cfg(test)]
mod tests {
    use super::newer;
    #[test]
    fn versions() {
        assert!(newer("v2.0.0-alpha.1", "1.3.2"));
        assert!(newer("v2.0.0-alpha.2", "2.0.0-alpha.1"));
        assert!(newer("v2.0.0-alpha.10", "2.0.0-alpha.9"));
        assert!(newer("v2.0.0-beta.1", "2.0.0-alpha.3"));
        assert!(newer("v2.0.0", "2.0.0-alpha.3"));
        assert!(!newer("v1.3.2", "2.0.0-alpha.1"));
        assert!(!newer("v2.0.0-alpha.1", "2.0.0-alpha.1"));
    }
    #[test]
    fn installer_names() {
        for n in ["WestCode_2.0.0-beta.4_x64-setup.exe", "WestCode_2.0.0-beta.5_x64-installer.exe"] { assert!(super::is_installer(n)); }
        for n in ["SHA256SUMS.txt", "westcode-engine.tar.xz", "Other_x64-setup.exe"] { assert!(!super::is_installer(n)); }
    }
}

/// the latest release, if it is newer than this app
#[tauri::command]
pub async fn update_check() -> Result<Option<Update>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cur = env!("CARGO_PKG_VERSION").to_string();
        // early versions follow early releases; finished versions only see finished ones
        let path = if cur.contains('-') { "releases?per_page=15" } else { "releases/latest" };
        let got: serde_json::Value = agent().get(&format!("https://api.github.com/repos/{REPO}/{path}")).call().map_err(|e| e.to_string())?.into_json().map_err(|e| e.to_string())?;
        let v = match got {
            serde_json::Value::Array(l) => {
                let tag = |r: &serde_json::Value| r["tag_name"].as_str().unwrap_or("").to_string();
                l.into_iter().filter(|r| r["draft"] != true).reduce(|a, b| if newer(&tag(&b), &tag(&a)) { b } else { a }).unwrap_or_default()
            }
            one => one,
        };
        let tag = v["tag_name"].as_str().unwrap_or("").to_string();
        if !newer(&tag, &cur) { return Ok(None); }
        let asset = v["assets"].as_array().into_iter().flatten().find(|a| a["name"].as_str().map_or(false, is_installer));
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
    run_setup(&setup)?;
    app.exit(0);
    Ok(())
}

/// Start the installer itself, never through cmd: Rust writes quotes as \" and cmd then tried to open "\\".
/// /P shows only progress and closes a running WestCode, /R opens the new version when it is done.
fn run_setup(setup: &std::path::Path) -> Result<(), String> {
    std::process::Command::new(setup).args(["/P", "/R", "/UPDATE"]).spawn().map(|_| ()).map_err(|e| format!("could not start the installer: {e}"))
}

/// The installer in a release. Versions before beta.5 only know names ending in "x64-setup.exe" and close themselves
/// without updating, so newer releases use another ending that those versions skip.
fn is_installer(name: &str) -> bool { name.starts_with("WestCode_") && (name.ends_with("x64-setup.exe") || name.ends_with("x64-installer.exe")) }
