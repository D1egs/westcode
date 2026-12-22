// Shared chats: every task works in its own copy of the project, a standalone
// git repository that borrows the project's files, so people and agents never
// touch each other's work. It is deliberately not a linked worktree: the engine
// would treat that as the same project and reuse your saved "Always allow"
// answers for a friend's task, and the agent could read the whole git history.
// Finished work is applied to the project as ordinary, uncommitted changes, all
// or nothing. Nothing here pushes, commits to your branches or runs git hooks.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::io::Write;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// one change to a project at a time
static APPLY: Mutex<()> = Mutex::new(());

#[derive(Serialize)]
pub struct Tree { pub path: String, pub dir: String, pub base: String }
#[derive(Serialize)]
pub struct Change { pub file: String, pub add: u32, pub del: u32 }
#[derive(Serialize)]
pub struct Work { pub files: Vec<Change>, pub diff: String, pub cut: bool }
#[derive(Serialize)]
pub struct Applied { pub ok: bool, pub conflicts: Vec<String> }

/// git with a project's own programs switched off; `store` writes new objects there and only reads the project's
fn git(dir: &Path, store: Option<(&Path, &Path)>, index: Option<&Path>, args: &[&str], input: Option<&[u8]>) -> Result<(i32, Vec<u8>, String), String> {
    let mut c = Command::new("git");
    c.current_dir(dir)
        .args(["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "-c", "commit.gpgsign=false", "-c", "protocol.allow=never", "-c", "core.longpaths=true", "-c", "core.safecrlf=false"])
        .args(args).env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_AUTHOR_NAME", "WestCode").env("GIT_AUTHOR_EMAIL", "team@westcode.local")
        .env("GIT_COMMITTER_NAME", "WestCode").env("GIT_COMMITTER_EMAIL", "team@westcode.local")
        .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::piped());
    for k in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"] { c.env_remove(k); }
    if let Some(i) = index { c.env("GIT_INDEX_FILE", i); }
    if let Some((own, project)) = store { c.env("GIT_OBJECT_DIRECTORY", own).env("GIT_ALTERNATE_OBJECT_DIRECTORIES", project); }
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    let mut p = c.spawn().map_err(|e| format!("git is not available: {e}"))?;
    let feed = input.map(|b| { let b = b.to_vec(); let mut i = p.stdin.take().unwrap(); std::thread::spawn(move || { let _ = i.write_all(&b); }) });
    let o = p.wait_with_output().map_err(|e| e.to_string())?;
    if let Some(f) = feed { let _ = f.join(); }
    Ok((o.status.code().unwrap_or(-1), o.stdout, String::from_utf8_lossy(&o.stderr).trim().to_string()))
}
fn run(dir: &Path, args: &[&str]) -> Result<Vec<u8>, String> { let (c, o, e) = git(dir, None, None, args, None)?; if c == 0 { Ok(o) } else { Err(e) } }
fn text(dir: &Path, args: &[&str]) -> Result<String, String> { Ok(String::from_utf8_lossy(&run(dir, args)?).trim().to_string()) }
fn good_id(s: &str) -> bool { !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') }
fn good_hash(s: &str) -> bool { s.len() >= 40 && s.len() <= 64 && s.chars().all(|c| c.is_ascii_hexdigit()) }
/// task folders are only ever called t<number>, so nothing else can be opened or deleted through these commands
fn checked(id: &str) -> Result<&str, String> { if id.len() > 1 && id.len() < 24 && id.starts_with('t') && id[1..].bytes().all(|b| b.is_ascii_digit()) { Ok(id) } else { Err("Unknown task".into()) } }
fn root_of(dir: &str) -> Result<PathBuf, String> {
    let d = Path::new(dir); if !d.is_dir() { return Err("The project folder is gone".into()); }
    text(d, &["rev-parse", "--show-toplevel"]).map(PathBuf::from).map_err(|_| "This folder is not a git project yet".into())
}
fn git_path(root: &Path, what: &str) -> Result<PathBuf, String> { let p = PathBuf::from(text(root, &["rev-parse", "--git-path", what])?); Ok(if p.is_absolute() { p } else { root.join(p) }) }
/// files that usually hold passwords or keys: they never enter a shared task, even when the project tracks them
fn secret(f: &str) -> bool {
    let n = f.rsplit('/').next().unwrap_or("").to_lowercase(); if n.is_empty() { return false; }
    if [".example", ".sample", ".template"].iter().any(|e| n.ends_with(e)) { return false; }
    n == ".env" || n.starts_with(".env.") || n.ends_with(".env") || [".pem", ".key", ".pfx", ".p12", ".keystore", ".jks"].iter().any(|e| n.ends_with(e)) || n.starts_with("id_rsa") || n.starts_with("id_ed25519") || n == ".npmrc" || n == ".netrc" || n == ".git-credentials"
}
/// the project as it is right now, unsaved work included, as a tree in the task's own store. The project is only read.
fn snapshot(root: &Path, task: &Path) -> Result<String, String> {
    let own = task.join(".git").join("objects"); let theirs = git_path(root, "objects")?; let st = Some((own.as_path(), theirs.as_path()));
    let idx = task.join(".git").join("project-index");
    let _ = std::fs::remove_file(&idx); let _ = std::fs::copy(git_path(root, "index")?, &idx); // keeps it fast on big projects
    // heavy folders stay out even when the project forgot to ignore them
    let ex = task.join(".git").join("project-excludes");
    let user = text(root, &["config", "--type=path", "--get", "core.excludesFile"]).ok().and_then(|p| std::fs::read_to_string(p).ok()).unwrap_or_default();
    std::fs::write(&ex, format!("{user}\nnode_modules/\ntarget/\n.venv/\n__pycache__/\n.next/\n")).map_err(|e| e.to_string())?;
    let exc = format!("core.excludesFile={}", ex.to_string_lossy().replace('\\', "/"));
    let r = (|| {
        let (c, _, e) = git(root, st, Some(&idx), &["-c", &exc, "add", "-A", "."], None)?; if c != 0 { return Err(e); }
        let (_, l, _) = git(root, st, Some(&idx), &["ls-files", "-z"], None)?;
        let keys: Vec<u8> = l.split(|b| *b == 0).filter(|f| secret(&String::from_utf8_lossy(f))).flat_map(|f| f.iter().copied().chain(std::iter::once(0))).collect();
        if !keys.is_empty() { let (c, _, e) = git(root, st, Some(&idx), &["update-index", "--force-remove", "-z", "--stdin"], Some(&keys))?; if c != 0 { return Err(e); } }
        git(root, st, Some(&idx), &["write-tree"], None)
    })();
    let _ = std::fs::remove_file(&idx);
    let (c, o, e) = r?; let t = String::from_utf8_lossy(&o).trim().to_string(); if c != 0 || !good_hash(&t) { return Err(e); } Ok(t)
}
fn commit(task: &Path, tree: &str, parent: Option<&str>, note: &str) -> Result<String, String> {
    let mut a = vec!["commit-tree", tree, "-m", note]; if let Some(p) = parent { a.push("-p"); a.push(p); } text(task, &a)
}
fn open_in(base_dir: &Path, dir: &str, id: &str) -> Result<Tree, String> {
    if !good_id(id) { return Err("Bad task id".into()); }
    let root = root_of(dir)?; std::fs::create_dir_all(base_dir).map_err(|e| e.to_string())?;
    let path = base_dir.join(checked(id)?); let mark = base_dir.join(format!("{id}.base"));
    let sub = Path::new(dir).canonicalize().ok().zip(root.canonicalize().ok()).and_then(|(d, r)| d.strip_prefix(r).map(|p| p.to_path_buf()).ok()).unwrap_or_default();
    let tell = |b: &str| Tree { dir: path.join(&sub).to_string_lossy().into(), path: path.to_string_lossy().into(), base: b.into() };
    if let Ok(b) = std::fs::read_to_string(&mark) { if good_hash(b.trim()) && path.join(".git").exists() { return Ok(tell(b.trim())); } } // the app was restarted: carry on
    if path.exists() { std::fs::remove_dir_all(&path).map_err(|e| e.to_string())?; } // half made: the mark is written last
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let made = (|| {
        run(&path, &["init", "--quiet", "--template="])?;
        std::fs::create_dir_all(path.join(".git/objects/info")).map_err(|e| e.to_string())?; std::fs::create_dir_all(path.join(".git/info")).map_err(|e| e.to_string())?;
        std::fs::write(path.join(".git/objects/info/alternates"), format!("{}\n", git_path(&root, "objects")?.to_string_lossy().replace('\\', "/"))).map_err(|e| e.to_string())?;
        for k in ["core.autocrlf", "core.eol", "core.ignorecase"] { if let Ok(v) = text(&root, &["config", "--get", k]) { if !v.is_empty() { run(&path, &["config", k, &v])?; } } }
        run(&path, &["config", "core.symlinks", "false"])?;
        let _ = std::fs::copy(git_path(&root, "info/exclude")?, path.join(".git/info/exclude"));
        // the id makes the first commit, and so the engine's idea of the project, unique to this task
        let base = commit(&path, &snapshot(&root, &path)?, None, &format!("WestCode shared task {id}"))?;
        run(&path, &["reset", "--hard", "--quiet", &base])?; Ok::<String, String>(base)
    })();
    match made {
        Ok(b) => { std::fs::write(&mark, &b).map_err(|e| e.to_string())?; let _ = std::fs::create_dir_all(path.join(&sub)); Ok(tell(&b)) }
        Err(e) => { let _ = std::fs::remove_dir_all(&path); Err(e) }
    }
}
/// a task's folder, only ever inside our own
fn tree_of(base_dir: &Path, id: &str) -> Result<(PathBuf, String), String> {
    if !good_id(id) { return Err("Bad task id".into()); }
    let p = base_dir.join(checked(id)?); let b = std::fs::read_to_string(base_dir.join(format!("{id}.base"))).map_err(|_| "This task has no folder any more")?;
    if !p.join(".git").exists() || !good_hash(b.trim()) { return Err("This task has no folder any more".into()); }
    Ok((p, b.trim().to_string()))
}
fn work_in(base_dir: &Path, id: &str, with_diff: bool) -> Result<Work, String> {
    let (p, base) = tree_of(base_dir, id)?; run(&p, &["add", "-A", "."])?;
    let show = |extra: &[&str]| { let mut a = vec!["diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-renames"]; a.extend(extra); a.push(&base); run(&p, &a) };
    let n = show(&["--numstat", "-z"])?;
    let files = String::from_utf8_lossy(&n).split('\0').filter_map(|l| { let mut s = l.splitn(3, '\t'); let a = s.next()?; let d = s.next()?; let f = s.next()?; Some(Change { file: f.into(), add: a.parse().unwrap_or(0), del: d.parse().unwrap_or(0) }) }).collect();
    let mut diff = if with_diff { String::from_utf8_lossy(&show(&[])?).to_string() } else { String::new() };
    let cut = diff.chars().count() > 190_000; if cut { diff = diff.chars().take(190_000).collect(); }
    Ok(Work { files, diff, cut })
}
/// three-way merge inside the task's store; returns the merged tree and the files that clash
fn merge(p: &Path, base: &str, a: &str, b: &str) -> Result<(String, Vec<String>), String> {
    let (code, o, e) = git(p, None, None, &["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", &format!("--merge-base={base}"), a, b], None)?;
    let out = String::from_utf8_lossy(&o).to_string(); let mut it = out.split('\0').map(str::trim).filter(|s| !s.is_empty());
    let tree = it.next().unwrap_or("").to_string(); if !(code == 0 || code == 1) || !good_hash(&tree) { return Err(format!("git could not combine the changes. {e}")); }
    let mut f: Vec<String> = it.map(String::from).collect(); f.sort(); f.dedup(); Ok((tree, if code == 1 { f } else { vec![] }))
}
fn apply_in(base_dir: &Path, dir: &str, id: &str) -> Result<Applied, String> {
    let _one = APPLY.lock().unwrap_or_else(|e| e.into_inner());
    let root = root_of(dir)?; let (p, base) = tree_of(base_dir, id)?; run(&p, &["add", "-A", "."])?;
    let mine = text(&p, &["write-tree"])?; if mine == text(&p, &["rev-parse", &format!("{base}^{{tree}}")])? { return Ok(Applied { ok: true, conflicts: vec![] }); }
    let raw = String::from_utf8_lossy(&run(&p, &["diff", "--raw", "--no-renames", &base, &mine])?).to_string();
    if raw.lines().any(|l| l.split(' ').nth(1).map_or(false, |m| m == "120000" || m == "160000")) { return Err("This task adds a link to another place, which shared tasks may not do.".into()); }
    let now = snapshot(&root, &p)?; let ours = commit(&p, &now, Some(&base), "project")?; let theirs = commit(&p, &mine, Some(&base), "task")?;
    let (merged, clash) = merge(&p, &base, &ours, &theirs)?; if !clash.is_empty() { return Ok(Applied { ok: false, conflicts: clash }); }
    let patch = run(&p, &["diff", "--binary", "--full-index", "--no-ext-diff", "--no-textconv", "--no-renames", &now, &merged])?;
    // git apply is all or nothing, and refuses paths outside the project or inside .git
    if !patch.is_empty() { let (c, _, e) = git(&root, None, None, &["apply", "--whitespace=nowarn", "-"], Some(&patch))?; if c != 0 { return Err(format!("The project changed while applying. Nothing was changed; try again. {e}")); } }
    Ok(Applied { ok: true, conflicts: vec![] })
}
/// after a conflict: bring the project's newest state into the task, with markers for its agent to resolve
fn refresh_in(base_dir: &Path, dir: &str, id: &str) -> Result<Vec<String>, String> {
    let _one = APPLY.lock().unwrap_or_else(|e| e.into_inner());
    let root = root_of(dir)?; let (p, base) = tree_of(base_dir, id)?; run(&p, &["add", "-A", "."])?;
    let theirs = commit(&p, &text(&p, &["write-tree"])?, Some(&base), "task")?; let ours = commit(&p, &snapshot(&root, &p)?, Some(&base), "project")?;
    let (merged, clash) = merge(&p, &base, &theirs, &ours)?;
    run(&p, &["read-tree", "-u", "--reset", &merged])?;
    std::fs::write(base_dir.join(format!("{id}.base")), &ours).map_err(|e| e.to_string())?; // compared with the newest project from here on
    Ok(clash)
}
fn close_in(base_dir: &Path, id: &str) -> Result<(), String> {
    if !good_id(id) { return Err("Bad task id".into()); }
    let p = base_dir.join(checked(id)?); let _ = std::fs::remove_file(base_dir.join(format!("{id}.base")));
    if p.exists() { unlock(&p); std::fs::remove_dir_all(&p).map_err(|e| e.to_string())?; } Ok(())
}
/// git marks its objects read-only, which blocks deleting on Windows
fn unlock(p: &Path) {
    if let Ok(l) = std::fs::read_dir(p) { for e in l.flatten() { if let Ok(t) = e.file_type() {
        if t.is_dir() { unlock(&e.path()); } else if t.is_file() { if let Ok(m) = e.metadata() { let mut r = m.permissions(); if r.readonly() { #[allow(clippy::permissions_set_readonly_false)] r.set_readonly(false); let _ = std::fs::set_permissions(e.path(), r); } } } } } }
}

fn home(app: &AppHandle) -> Result<PathBuf, String> { Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("team")) }
async fn bg<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> { tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())? }
#[tauri::command]
pub async fn team_repo(dir: String) -> bool { bg(move || Ok(root_of(&dir).is_ok())).await.unwrap_or(false) }
/// make a plain folder a git project, without a commit, so shared tasks can work on it
#[tauri::command]
pub async fn team_init(dir: String) -> Result<(), String> { bg(move || { if root_of(&dir).is_ok() { return Ok(()); } let d = Path::new(&dir); if !d.is_dir() || d.parent().is_none() { return Err("Choose a project folder".into()); } run(d, &["init", "--quiet"]).map(|_| ()) }).await }
#[tauri::command]
pub async fn team_open(app: AppHandle, dir: String, id: String) -> Result<Tree, String> { let h = home(&app)?; bg(move || open_in(&h, &dir, &id)).await }
#[tauri::command]
pub async fn team_work(app: AppHandle, id: String, diff: bool) -> Result<Work, String> { let h = home(&app)?; bg(move || work_in(&h, &id, diff)).await }
#[tauri::command]
pub async fn team_apply(app: AppHandle, dir: String, id: String) -> Result<Applied, String> { let h = home(&app)?; bg(move || apply_in(&h, &dir, &id)).await }
#[tauri::command]
pub async fn team_refresh(app: AppHandle, dir: String, id: String) -> Result<Vec<String>, String> { let h = home(&app)?; bg(move || refresh_in(&h, &dir, &id)).await }
#[tauri::command]
pub async fn team_close(app: AppHandle, id: String) -> Result<(), String> { let h = home(&app)?; bg(move || close_in(&h, &id)).await }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_task_folders() { let h = std::env::temp_dir().join("wc-team-none"); for id in ["", "t", "..", "t1/../..", "C:\\Windows", "t1x", "x1"] { assert!(checked(id).is_err(), "{id}"); assert!(close_in(&h, id).is_err(), "{id}"); } assert!(checked("t12").is_ok()); }
    fn setup(n: &str) -> (PathBuf, PathBuf, String) {
        let t = std::env::temp_dir().join(format!("wc-team-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&t);
        let p = t.join("my project"); std::fs::create_dir_all(&p).unwrap();
        run(&p, &["init", "--quiet"]).unwrap(); run(&p, &["config", "core.autocrlf", "false"]).unwrap();
        std::fs::write(p.join("a.txt"), "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n").unwrap(); std::fs::write(p.join(".gitignore"), "secret.env\n").unwrap();
        run(&p, &["add", "-A"]).unwrap(); run(&p, &["commit", "-qm", "x"]).unwrap();
        std::fs::write(p.join("secret.env"), "KEY=1").unwrap(); std::fs::write(p.join("draft.txt"), "unsaved\n").unwrap();
        let s = p.to_string_lossy().to_string(); (t.join("trees"), p, s)
    }
    fn count(p: &Path) -> String { text(p, &["count-objects", "-v"]).unwrap() }
    fn rd(p: &Path) -> String { std::fs::read_to_string(p).unwrap() }
    #[test] fn two_tasks_side_by_side() {
        let (h, p, d) = setup("side"); let before = text(&p, &["status", "--porcelain"]).unwrap();
        let objs = count(&p); let a = open_in(&h, &d, "t1").unwrap(); let b = open_in(&h, &d, "t2").unwrap();
        assert!(Path::new(&a.dir).join("draft.txt").exists(), "unsaved work is included"); assert!(!Path::new(&a.dir).join("secret.env").exists(), "ignored files such as keys stay out");
        assert_eq!(before, text(&p, &["status", "--porcelain"]).unwrap(), "opening changes nothing in the project");
        std::fs::write(Path::new(&a.dir).join("a.txt"), "ONE\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n").unwrap(); std::fs::write(Path::new(&b.dir).join("a.txt"), "one\ntwo\nthree\nfour\nfive\nsix\nseven\nEIGHT\n").unwrap();
        std::fs::write(Path::new(&b.dir).join("ü new.bin"), [0u8, 1, 2, 255]).unwrap();
        assert_eq!(rd(&p.join("a.txt")).lines().next(), Some("one")); assert_eq!(work_in(&h, "t2", true).unwrap().files.len(), 2);
        assert!(apply_in(&h, &d, "t1").unwrap().ok); assert!(apply_in(&h, &d, "t2").unwrap().ok);
        assert_eq!(rd(&p.join("a.txt")), "ONE\ntwo\nthree\nfour\nfive\nsix\nseven\nEIGHT\n"); assert_eq!(std::fs::read(p.join("ü new.bin")).unwrap(), [0u8, 1, 2, 255]);
        assert_eq!(rd(&p.join("draft.txt")), "unsaved\n"); assert_eq!(text(&p, &["rev-list", "--count", "HEAD"]).unwrap(), "1", "no commits are made");
        close_in(&h, "t1").unwrap(); close_in(&h, "t2").unwrap(); assert!(!h.join("t1").exists()); assert_eq!(objs, count(&p), "the project store is untouched");
    }
    #[test] fn conflict_leaves_project_alone_then_resolves() {
        let (h, p, d) = setup("conf"); let a = open_in(&h, &d, "t1").unwrap();
        std::fs::write(Path::new(&a.dir).join("a.txt"), "THEIRS\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n").unwrap(); std::fs::write(Path::new(&a.dir).join("extra.txt"), "x\n").unwrap();
        std::fs::write(p.join("a.txt"), "MINE\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n").unwrap();
        let r = apply_in(&h, &d, "t1").unwrap(); assert!(!r.ok); assert_eq!(r.conflicts, vec!["a.txt"]);
        assert!(rd(&p.join("a.txt")).starts_with("MINE\n")); assert!(!p.join("extra.txt").exists(), "all or nothing");
        assert_eq!(refresh_in(&h, &d, "t1").unwrap(), vec!["a.txt"]); let f = Path::new(&a.dir).join("a.txt"); assert!(rd(&f).contains("<<<<<<<"));
        std::fs::write(&f, "BOTH\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n").unwrap(); assert!(apply_in(&h, &d, "t1").unwrap().ok);
        assert!(rd(&p.join("a.txt")).starts_with("BOTH\n")); assert!(p.join("extra.txt").exists()); close_in(&h, "t1").unwrap();
    }
    #[test] fn keys_and_links_stay_out() {
        let (h, p, d) = setup("keys"); for f in [".env", "config/prod.env", "server.key", ".env.example"] { let f = p.join(f); std::fs::create_dir_all(f.parent().unwrap()).unwrap(); std::fs::write(f, "K=1\n").unwrap(); }
        std::fs::create_dir_all(p.join("node_modules/x")).unwrap(); std::fs::write(p.join("node_modules/x/i.js"), "1").unwrap(); run(&p, &["add", "-Af", ".env"]).unwrap(); run(&p, &["commit", "-qm", "tracked key"]).unwrap();
        let a = open_in(&h, &d, "t1").unwrap(); let t = PathBuf::from(&a.dir); for f in [".env", "config/prod.env", "server.key", "node_modules"] { assert!(!t.join(f).exists(), "{f} must stay out"); } assert!(t.join(".env.example").exists());
        std::fs::write(t.join("n.txt"), "1\n").unwrap(); assert!(apply_in(&h, &d, "t1").unwrap().ok); assert_eq!(rd(&p.join(".env")), "K=1\n", "your key file is not touched"); assert!(p.join("n.txt").exists());
        // a link smuggled into the task's index is refused
        let o = String::from_utf8(git(&t, None, None, &["hash-object", "-w", "--stdin"], Some(b"C:/Windows")).unwrap().1).unwrap(); run(&t, &["update-index", "--add", "--cacheinfo", &format!("120000,{},evil", o.trim())]).unwrap(); std::fs::write(t.join("evil"), "C:/Windows").unwrap();
        assert!(apply_in(&h, &d, "t1").is_err()); assert!(!p.join("evil").exists()); close_in(&h, "t1").unwrap();
    }
    #[test] fn refuses_escapes_and_hooks() {
        let (h, p, d) = setup("esc");
        for id in ["..", "../x", "a/b", "a\\b", "", "C:"] { assert!(open_in(&h, &d, id).is_err()); assert!(close_in(&h, id).is_err()); }
        let hk = p.join(".git/hooks"); std::fs::create_dir_all(&hk).unwrap(); std::fs::write(hk.join("post-checkout"), "#!/bin/sh\ntouch \"$(git rev-parse --show-toplevel)/HOOK_RAN\"\n").unwrap();
        let a = open_in(&h, &d, "t1").unwrap(); assert!(!Path::new(&a.path).join("HOOK_RAN").exists(), "project hooks do not run"); close_in(&h, "t1").unwrap();
    }
    #[test] fn history_stays_hidden_and_windows_line_ends_survive() {
        let (h, p, d) = setup("hist"); std::fs::write(p.join("old.txt"), "PASSWORD").unwrap(); run(&p, &["add", "-A"]).unwrap(); run(&p, &["commit", "-qm", "oops"]).unwrap();
        run(&p, &["rm", "-q", "old.txt"]).unwrap(); run(&p, &["commit", "-qm", "gone"]).unwrap(); run(&p, &["config", "core.autocrlf", "true"]).unwrap();
        std::fs::write(p.join("win.txt"), "a\r\nb\r\nc\r\n").unwrap(); let sub = p.join("app"); std::fs::create_dir_all(&sub).unwrap(); std::fs::write(sub.join("x.ts"), "1\n").unwrap(); let _ = d;
        let sd = sub.to_string_lossy().to_string(); let a = open_in(&h, &sd, "t1").unwrap(); assert!(a.dir.ends_with("app"), "a project inside a bigger repository opens in its own folder");
        assert_eq!(text(Path::new(&a.path), &["rev-list", "--all", "HEAD"]).unwrap().lines().count(), 1); assert_ne!(text(&p, &["rev-list", "--max-parents=0", "HEAD"]).unwrap(), a.base);
        std::fs::write(Path::new(&a.path).join("win.txt"), "a\r\nB\r\nc\r\n").unwrap(); assert!(apply_in(&h, &sd, "t1").unwrap().ok);
        assert_eq!(rd(&p.join("win.txt")), "a\r\nB\r\nc\r\n"); assert_eq!(open_in(&h, &sd, "t1").unwrap().base, a.base, "reopening carries on"); close_in(&h, "t1").unwrap(); assert!(!h.join("t1").exists());
    }
    #[test] fn a_new_project_without_commits_works() {
        let t = std::env::temp_dir().join(format!("wc-team-new-{}", std::process::id())); let _ = std::fs::remove_dir_all(&t); let p = t.join("p"); std::fs::create_dir_all(&p).unwrap(); run(&p, &["init", "-q"]).unwrap(); std::fs::write(p.join("a"), "1\n").unwrap();
        let d = p.to_string_lossy().to_string(); let h = t.join("trees"); let a = open_in(&h, &d, "t1").unwrap(); std::fs::remove_file(Path::new(&a.dir).join("a")).unwrap(); std::fs::write(Path::new(&a.dir).join("b"), "2\n").unwrap();
        assert!(apply_in(&h, &d, "t1").unwrap().ok); assert!(!p.join("a").exists() && p.join("b").exists()); assert!(open_in(&h, &t.to_string_lossy(), "t2").is_err(), "a plain folder is refused");
    }
}
