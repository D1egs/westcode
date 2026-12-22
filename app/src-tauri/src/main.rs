// OllieCode shell. The Rust side owns the window, the opencode backend process
// and anything that touches the OS; the UI only talks to the backend's HTTP API.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Manager;

mod oauth;
mod pet;
mod smart;
mod themes;
mod files;
mod artifact;
mod kit;
mod explorer;
mod browser;
mod terminal;
mod checkpoint;
mod computer;
mod apps;
mod kb;
mod discover;
mod voice;
mod catalog;
mod webai;
mod make;
mod update;
mod accounts;
mod collab;
mod import;
mod session;

const PORT: &str = "3085";
const NO_WINDOW: u32 = 0x0800_0000;

#[derive(Deserialize)]
struct ServiceFile {
    url: String,
    pid: u32,
    password: Option<String>,
}

#[derive(Serialize, Clone)]
struct Backend {
    url: String,
    auth: String,
    pid: u32,
}

#[derive(Default)]
struct Shell {
    backend: Mutex<Option<Backend>>,
    started_by_us: Mutex<bool>,
}

/// Same state folder the old desktop app used, so the backend writes its
/// address and password where both apps look for it.
fn state_home() -> PathBuf {
    PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("ai.olliecode.desktop.dev")
}

fn service_file() -> PathBuf {
    state_home().join("opencode").join("service-local.json")
}

/// The bundled CLI sits next to the app; in development it is the one the
/// current install ships.
pub(crate) fn cli_path() -> PathBuf {
    if let Ok(p) = std::env::var("OLLIECODE_CLI") {
        return PathBuf::from(p);
    }
    let exe_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())).unwrap_or_default();
    for p in [
        exe_dir.join("opencode-cli.exe"),
        exe_dir.join("resources").join("opencode-cli.exe"),
        PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default())
            .join("Programs").join("olliEcode modded").join("desktop-pkg").join("resources").join("opencode-cli.exe"),
    ] {
        if p.exists() {
            return p;
        }
    }
    PathBuf::from("opencode-cli.exe")
}

fn read_service() -> Option<Backend> {
    let text = std::fs::read_to_string(service_file()).ok()?;
    let f: ServiceFile = serde_json::from_str(&text).ok()?;
    let pw = f.password.unwrap_or_default();
    let auth = format!("Basic {}", base64::engine::general_purpose::STANDARD.encode(format!("opencode:{pw}")));
    Some(Backend { url: f.url, auth, pid: f.pid })
}

fn healthy(b: &Backend) -> bool {
    match ureq::get(&format!("{}/api/info", b.url))
        .set("Authorization", &b.auth)
        .timeout(Duration::from_millis(1500))
        .call()
    {
        Ok(_) => true,
        // 401: something answers there, but this password is not (or no longer) its password
        Err(_) => false,
    }
}

/// the usual port, or a free one when something we cannot sign in to already sits on it
fn free_port() -> String {
    let usual = std::net::TcpListener::bind(("127.0.0.1", PORT.parse::<u16>().unwrap_or(0)));
    if usual.is_ok() { return PORT.into(); }
    std::net::TcpListener::bind(("127.0.0.1", 0)).ok().and_then(|l| l.local_addr().ok()).map_or(PORT.into(), |a| a.port().to_string())
}

fn ensure_backend(shell: &Shell) -> Result<Backend, String> {
    let known = shell.backend.lock().unwrap().clone(); // let go of the lock before asking the engine
    if let Some(b) = known {
        if healthy(&b) {
            return Ok(b);
        }
    }
    if let Some(b) = read_service().filter(healthy) {
        *shell.backend.lock().unwrap() = Some(b.clone());
        return Ok(b);
    }
    // one start at a time; whoever waited looks again first
    static STARTING: Mutex<()> = Mutex::new(());
    let _one = STARTING.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(b) = read_service().filter(healthy) {
        *shell.backend.lock().unwrap() = Some(b.clone());
        return Ok(b);
    }
    // an engine that is just closing (an update, a quick restart) frees the port within a moment
    let mut port = free_port();
    for _ in 0..12 { if port == PORT { break; } std::thread::sleep(Duration::from_millis(250)); port = free_port(); }
    let cli = cli_path();
    Command::new(&cli)
        .args(["serve", "--service", "--hostname", "127.0.0.1", "--port", &port])
        .env("XDG_STATE_HOME", state_home())
        .creation_flags(NO_WINDOW)
        .spawn()
        .map_err(|e| format!("could not start {}: {e}", cli.display()))?;
    *shell.started_by_us.lock().unwrap() = true;
    let deadline = Instant::now() + Duration::from_secs(40);
    while Instant::now() < deadline {
        if let Some(b) = read_service().filter(healthy) {
            *shell.backend.lock().unwrap() = Some(b.clone());
            return Ok(b);
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Err("the backend did not start in time".into())
}

/// Stop the backend when the app closes, so nothing is left running.
fn stop_backend(shell: &Shell) {
    if !*shell.started_by_us.lock().unwrap() {
        return;
    }
    if let Some(b) = shell.backend.lock().unwrap().take() {
        let _ = Command::new("taskkill")
            .args(["/PID", &b.pid.to_string(), "/T", "/F"])
            .creation_flags(NO_WINDOW)
            .status();
    }
}

/// Opt-in debugging for development. Every window must share these, or
/// WebView2 refuses to create the second one.
pub fn browser_args() -> Option<&'static str> {
    (std::env::var("OLLIECODE_DEVTOOLS").as_deref() == Ok("1"))
        .then_some("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port=9333")
}

#[tauri::command]
async fn backend(app: tauri::AppHandle) -> Result<Backend, String> {
    tauri::async_runtime::spawn_blocking(move || { update::ensure_engine(&app)?; ensure_backend(&app.state::<Shell>()) })
        .await
        .map_err(|e| e.to_string())?
}

/// Links open in the default browser; Freebuff sign-in opens in a private
/// Edge window, as before.
// native pickers; async so the dialog never blocks the window's event loop
#[tauri::command]
async fn pick_folder(start: Option<String>) -> Option<String> {
    let mut d = rfd::FileDialog::new().set_title("Open folder");
    if let Some(s) = start { d = d.set_directory(s); }
    tauri::async_runtime::spawn_blocking(move || d.pick_folder()).await.ok().flatten().map(|p| p.display().to_string())
}

#[tauri::command]
async fn pick_files(start: Option<String>, media: Option<bool>) -> Vec<String> {
    let mut d = rfd::FileDialog::new().set_title(if media == Some(true) { "Attach images or videos" } else { "Attach files" });
    if media == Some(true) {
        d = d.add_filter("Images, GIFs and videos", &["png", "jpg", "jpeg", "jfif", "gif", "webp", "avif", "bmp", "tif", "tiff", "svg", "ico", "heic", "heif", "apng", "mp4", "mov", "webm", "mkv", "avi", "m4v", "wmv", "flv", "mpg", "mpeg", "3gp", "ogv"]);
    }
    if let Some(s) = start { d = d.set_directory(s); }
    tauri::async_runtime::spawn_blocking(move || d.pick_files()).await.ok().flatten().unwrap_or_default()
        .into_iter().map(|p| p.display().to_string()).collect()
}

// a pasted image becomes a real file the model can read
#[tauri::command]
fn save_paste(data: String, ext: String) -> Result<String, String> {
    use base64::Engine;
    let ext: String = ext.chars().filter(|c| c.is_ascii_alphanumeric()).take(5).collect();
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    if bytes.len() > 20 * 1024 * 1024 { return Err("that image is over 20 MB".into()); }
    let dir = std::env::temp_dir().join("olliecode-paste");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let path = dir.join(format!("pasted-{stamp}.{}", if ext.is_empty() { "png".into() } else { ext }));
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

/// "Show in Explorer" for a project folder
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if !p.is_dir() { return Err("that folder no longer exists".into()); }
    Command::new("explorer").arg(p).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("only web links can be opened".into());
    }
    let host = url.split('/').nth(2).unwrap_or("").to_lowercase();
    let buff = ["freebuff.com", "codebuff.com"].iter().any(|d| host == *d || host.ends_with(&format!(".{d}")));
    let edge = PathBuf::from(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe");
    if buff && edge.exists() {
        Command::new(edge).args(["--inprivate", &url]).spawn().map_err(|e| e.to_string())?;
    } else {
        Command::new("rundll32").args(["url.dll,FileProtocolHandler", &url]).creation_flags(NO_WINDOW).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn main() {
    if std::env::args().any(|a| a == "--mcp") { kb::serve(); return; }
    tauri::Builder::default()
        .register_uri_scheme_protocol("artifact", |_ctx, req| artifact::serve(req.uri().path()))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .manage(Shell::default())
        .manage(pet::Pet::default())
        .manage(terminal::Terms::default())
        .setup(|app| {
            computer::ensure_config();
            let _ = computer::APP.set(app.handle().clone());
            computer::start();
            let mut w = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("WestCode")
                .inner_size(1280.0, 820.0)
                .min_inner_size(720.0, 480.0)
                .decorations(false)
                .background_color(tauri::window::Color(26, 26, 25, 255))
                .center();
            // opt-in debugging for development only
            if let Some(args) = browser_args() {
                w = w.additional_browser_args(args);
            }
            w.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![session::session_keep, session::session_read, import::import_scan, import::import_chat, backend, accounts::account_list, accounts::account_key, accounts::account_login, open_external, pet::pet_cmd, pick_folder, pick_files, save_paste, smart::search_chats, smart::classify, smart::auto_approve, update::update_check, update::update_install, make::make_dir, make::app_mode, make::set_app_mode, make::make_take, themes::theme_palette, themes::themes, reveal, files::list_files, files::save_text, files::notify, files::apply_file_ops, files::project_context, files::project_commands, files::run_hook, files::hook_peek, artifact::set_artifact, kit::kit_3d, artifact::open_artifact, oauth::oauth_listen, oauth::oauth_result, explorer::list_dir, explorer::git_status, explorer::git_branch, apps::apps_list, apps::apps_connect, apps::apps_open, apps::create_vault, apps::vault_clone, kb::kb_save_resources, kb::kb_exe, discover::discover_sync, discover::discover_index, discover::discover_repo, discover::discover_check_links, discover::mcp_audit, voice::voice_typing, catalog::skill_set, catalog::skill_migrate, catalog::skill_list, catalog::mcp_set, catalog::mcp_names, catalog::restart_app, catalog::studio_mcp_path, catalog::obsidian_vaults, explorer::read_preview, explorer::reveal_file, explorer::open_path, browser::browser_open, browser::browser_bounds, browser::browser_show, browser::browser_reload, browser::browser_close, terminal::term_open, terminal::term_write, terminal::term_resize, terminal::term_close, checkpoint::cp_snapshot, checkpoint::cp_restore, collab::team_repo, collab::team_init, collab::team_open, collab::team_work, collab::team_apply, collab::team_refresh, collab::team_close])
        .build(tauri::generate_context!())
        .expect("failed to build WestCode")
        .run(|app, event| {
            match event {
                // closing the main window quits, even with the desktop pet out
                tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == "main" => {
                    pet::close(app);
                    app.exit(0);
                }
                tauri::RunEvent::Exit => stop_backend(&app.state::<Shell>()),
                _ => {}
            }
        });
}
