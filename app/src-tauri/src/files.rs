// Files for @mentions, saving exports, and the "reply finished" notification.
use ignore::WalkBuilder;
use tauri_plugin_notification::NotificationExt;

/// Files under `root` whose path matches `q` loosely (letters in order),
/// best first. Respects .gitignore and skips hidden folders.
#[tauri::command]
pub async fn list_files(root: String, q: String) -> Vec<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let q: Vec<char> = q.to_lowercase().chars().filter(|c| !c.is_whitespace()).collect();
        let mut hits: Vec<(i32, String)> = Vec::new();
        let base = std::path::Path::new(&root);
        for e in WalkBuilder::new(&root).max_depth(Some(12)).build().flatten().take(40_000) {
            if !e.file_type().map(|t| t.is_file()).unwrap_or(false) { continue; }
            let rel = e.path().strip_prefix(base).unwrap_or(e.path()).to_string_lossy().replace('\\', "/");
            if let Some(score) = fuzzy(&rel.to_lowercase(), &q) { hits.push((score, rel)); }
        }
        hits.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.len().cmp(&b.1.len())));
        hits.into_iter().take(40).map(|h| h.1).collect()
    }).await.unwrap_or_default()
}

/// letters of q appear in order; bonus for matches in the file name and runs
fn fuzzy(path: &str, q: &[char]) -> Option<i32> {
    if q.is_empty() { return Some(0); }
    let name_at = path.rfind('/').map(|i| i + 1).unwrap_or(0);
    let (mut score, mut qi, mut prev) = (0i32, 0usize, usize::MAX - 1);
    for (i, c) in path.chars().enumerate() {
        if qi < q.len() && c == q[qi] {
            score += 1 + if i >= name_at { 3 } else { 0 } + if prev.wrapping_add(1) == i { 4 } else { 0 };
            prev = i; qi += 1;
        }
    }
    (qi == q.len()).then_some(score - (path.len() as i32) / 20)
}

/// Ask where to save, then write the text. Returns the path, or None if cancelled.
#[tauri::command]
pub async fn save_text(name: String, text: String) -> Result<Option<String>, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        rfd::FileDialog::new().set_title("Export chat").set_file_name(&name).add_filter("Markdown", &["md"]).save_file()
    }).await.map_err(|e| e.to_string())?;
    match picked {
        Some(p) => { std::fs::write(&p, text).map_err(|e| e.to_string())?; Ok(Some(p.display().to_string())) }
        None => Ok(None),
    }
}

#[tauri::command]
pub fn notify(app: tauri::AppHandle, title: String, body: String) {
    let _ = app.notification().builder().title(title).body(body).show();
}

/// Undo/redo for the agent's file edits, kept inside the chat's folder.
#[derive(serde::Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
pub enum FileOp {
    Delete { path: String },
    Write { path: String, content: String },
    Replace { path: String, from: String, to: String, all: bool },
}

fn inside(root: &str, p: &str) -> Result<std::path::PathBuf, String> {
    let root = std::fs::canonicalize(root).map_err(|e| format!("folder: {e}"))?;
    let raw = std::path::Path::new(p);
    let full = if raw.is_absolute() { raw.to_path_buf() } else { root.join(raw) };
    let parent = full.parent().ok_or("bad path")?;
    let canon = std::fs::canonicalize(parent).map_err(|e| format!("{p}: {e}"))?.join(full.file_name().ok_or("bad path")?);
    if !canon.starts_with(&root) { return Err(format!("{p} is outside the chat's folder")); }
    Ok(canon)
}

#[tauri::command]
pub fn apply_file_ops(root: String, ops: Vec<FileOp>) -> Result<usize, String> {
    let mut done = 0;
    for op in ops {
        match op {
            FileOp::Delete { path } => {
                // never destroy: the file goes into .westcode-trash so nothing is lost
                let f = inside(&root, &path)?;
                if f.exists() {
                    let bin = std::path::Path::new(&root).join(".westcode-trash");
                    std::fs::create_dir_all(&bin).map_err(|e| e.to_string())?;
                    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
                    let name = format!("{stamp}-{}", f.file_name().and_then(|n| n.to_str()).unwrap_or("file"));
                    std::fs::rename(&f, bin.join(name)).map_err(|e| e.to_string())?;
                    done += 1;
                }
            }
            FileOp::Write { path, content } => { let f = inside(&root, &path)?; std::fs::write(&f, content).map_err(|e| e.to_string())?; done += 1; }
            FileOp::Replace { path, from, to, all } => {
                let f = inside(&root, &path)?;
                let text = std::fs::read_to_string(&f).map_err(|e| format!("{path}: {e}"))?;
                if !text.contains(&from) { return Err(format!("{path} changed since, can't undo safely")); }
                let out = if all { text.replace(&from, &to) } else { text.replacen(&from, &to, 1) };
                std::fs::write(&f, out).map_err(|e| e.to_string())?; done += 1;
            }
        }
    }
    Ok(done)
}

/// Project notes for the agent: the first rules file found (AGENTS.md, CLAUDE.md,
/// .westcode/rules.md), the top of the README, and the top-level layout.
/// Capped so it never crowds the model's context.
#[tauri::command]
pub async fn project_context(root: String) -> String {
    tauri::async_runtime::spawn_blocking(move || {
        let base = std::path::Path::new(&root);
        if !base.is_dir() { return String::new(); }
        let mut out = String::new();
        let read = |name: &str, max: usize| -> Option<String> {
            let t = std::fs::read_to_string(base.join(name)).ok()?;
            let t = t.trim_start_matches('\u{feff}').trim();
            if t.is_empty() { return None; }
            Some(if t.len() > max { format!("{}\n…", &t[..t.char_indices().take_while(|(i, _)| *i < max).last().map(|(i, c)| i + c.len_utf8()).unwrap_or(0)]) } else { t.to_string() })
        };
        // project rules: a WestCode or Claude rules file wins; AGENTS.md is the fallback when there is no other
        // instruction (searched up to 4 parent folders for monorepos), then a global ~/AGENTS.md
        let cap = |t: String, max: usize| if t.len() > max { format!("{}\n…", &t[..t.char_indices().take_while(|(i, _)| *i < max).last().map(|(i, c)| i + c.len_utf8()).unwrap_or(0)]) } else { t };
        let file = |p: std::path::PathBuf| std::fs::read_to_string(p).ok().map(|t| t.trim_start_matches('\u{feff}').trim().to_string()).filter(|t| !t.is_empty());
        let mut rules: Option<(String, String)> = None;
        for f in [".westcode/rules.md", "WESTCODE.md", "CLAUDE.md", ".cursorrules"] {
            if let Some(t) = read(f, 8000) { rules = Some((f.to_string(), t)); break; }
        }
        if rules.is_none() {
            let mut dir = Some(base);
            for _ in 0..5 {
                let Some(d) = dir else { break };
                if let Some(t) = file(d.join("AGENTS.md")) { rules = Some((if d == base { "AGENTS.md".into() } else { format!("AGENTS.md (from {})", d.display()) }, cap(t, 8000))); break; }
                dir = d.parent();
            }
        }
        if rules.is_none() {
            let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
            for p in [std::path::Path::new(&home).join("AGENTS.md"), std::path::Path::new(&home).join(".config").join("westcode").join("AGENTS.md")] {
                if let Some(t) = file(p) { rules = Some(("AGENTS.md (global)".into(), cap(t, 6000))); break; }
            }
        }
        if let Some((name, t)) = rules { out.push_str(&format!("## {name}\n{t}\n\n")); }
        // compact project memory kept by agents (project-memory skill)
        if let Some(t) = read(".westcode/notes.md", 6000) { out.push_str(&format!("## Project notes (.westcode/notes.md)\n{t}\n\n")); }
        for f in ["README.md", "readme.md", "README.txt"] {
            if let Some(t) = read(f, 900) { out.push_str(&format!("## {f} (start)\n{t}\n\n")); break; }
        }
        if let Ok(rd) = std::fs::read_dir(base) {
            let mut names: Vec<String> = rd.flatten().filter_map(|e| {
                let n = e.file_name().to_string_lossy().to_string();
                if n.starts_with('.') && n != ".westcode" || n == "node_modules" || n == "target" { return None; }
                Some(if e.path().is_dir() { format!("{n}/") } else { n })
            }).collect();
            names.sort();
            names.truncate(60);
            if !names.is_empty() { out.push_str(&format!("## Top-level files\n{}\n", names.join("  "))); }
        }
        out
    }).await.unwrap_or_default()
}

/// Custom slash commands: .westcode/commands/*.md in the project. The file name is
/// the command; a first line "description: ..." is its hint; $ARGUMENTS is replaced.
#[tauri::command]
pub async fn project_commands(root: String) -> Vec<(String, String, String)> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = std::path::Path::new(&root).join(".westcode").join("commands");
        let mut out = Vec::new();
        if let Ok(rd) = std::fs::read_dir(dir) {
            for e in rd.flatten() {
                let p = e.path();
                if p.extension().and_then(|x| x.to_str()) != Some("md") { continue; }
                let Some(name) = p.file_stem().and_then(|x| x.to_str()).map(|s| s.to_lowercase()) else { continue };
                let Ok(body) = std::fs::read_to_string(&p) else { continue };
                let (desc, body) = match body.split_once('\n') {
                    Some((first, rest)) if first.to_lowercase().starts_with("description:") => (first[12..].trim().to_string(), rest.trim().to_string()),
                    _ => (String::new(), body.trim().to_string()),
                };
                out.push((name, desc, body));
            }
        }
        out.sort();
        out
    }).await.unwrap_or_default()
}

#[derive(serde::Serialize)]
pub struct HookRun { cmd: String, stdout: String, stderr: String, code: Option<i32> }

/// the onTurnDone command a project's .westcode/hooks.json asks for (not run)
#[tauri::command]
pub fn hook_peek(root: String) -> Option<String> {
    let t = std::fs::read_to_string(std::path::Path::new(&root).join(".westcode").join("hooks.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&t).ok()?;
    v.get("onTurnDone").and_then(|x| x.as_str()).map(|c| c.trim().to_string()).filter(|c| !c.is_empty())
}

/// Project hook: runs `cmd` (or `onTurnDone` from .westcode/hooks.json when cmd is None)
/// with PowerShell in the project folder, 120s timeout. None when there is no hook.
#[tauri::command]
pub async fn run_hook(root: String, cmd: Option<String>) -> Result<Option<HookRun>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base = std::path::Path::new(&root);
        let cmd = match cmd {
            Some(c) if !c.trim().is_empty() => c,
            _ => {
                let Ok(t) = std::fs::read_to_string(base.join(".westcode").join("hooks.json")) else { return Ok(None) };
                let v: serde_json::Value = serde_json::from_str(&t).map_err(|e| format!("hooks.json: {e}"))?;
                match v.get("onTurnDone").and_then(|x| x.as_str()) { Some(c) if !c.trim().is_empty() => c.to_string(), _ => return Ok(None) }
            }
        };
        let mut c = std::process::Command::new("powershell");
        c.args(["-NoProfile", "-NonInteractive", "-Command", &cmd]).current_dir(base)
            .stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).stdin(std::process::Stdio::null());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
        let mut child = c.spawn().map_err(|e| e.to_string())?;
        let (mut so, mut se) = (child.stdout.take().unwrap(), child.stderr.take().unwrap());
        let ro = std::thread::spawn(move || { let mut s = String::new(); let _ = std::io::Read::read_to_string(&mut so, &mut s); s });
        let re = std::thread::spawn(move || { let mut s = String::new(); let _ = std::io::Read::read_to_string(&mut se, &mut s); s });
        let start = std::time::Instant::now();
        let code = loop {
            match child.try_wait().map_err(|e| e.to_string())? {
                Some(st) => break st.code(),
                None if start.elapsed() > std::time::Duration::from_secs(120) => { let _ = child.kill(); let _ = child.wait(); break None; }
                None => std::thread::sleep(std::time::Duration::from_millis(100)),
            }
        };
        let cap = |s: String| {
            if s.len() <= 20_000 { return s; }
            let mut i = s.len() - 20_000;
            while !s.is_char_boundary(i) { i += 1; }
            s[i..].to_string()
        };
        let stdout = cap(ro.join().unwrap_or_default());
        let stderr = cap(re.join().unwrap_or_default());
        Ok(Some(HookRun { cmd, stdout, stderr, code }))
    }).await.map_err(|e| e.to_string())?
}
