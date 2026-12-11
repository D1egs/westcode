// Built-in browser: plain child webviews of the main window, one per tab,
// placed over the panel's page area. Normal web security, no scripts injected,
// no IPC (the labels are not in any capability). The page reports its URL and
// title back so the panel can keep its own history.
use serde::Serialize;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, WebviewBuilder, WebviewUrl};

#[derive(Serialize, Clone)]
struct PageNews { id: String, url: String, loading: bool }
#[derive(Serialize, Clone)]
struct TitleNews { id: String, title: String }

fn label(id: &str) -> Result<String, String> {
    if id.is_empty() || id.len() > 24 || !id.chars().all(|c| c.is_ascii_alphanumeric()) { return Err("bad tab id".into()); }
    Ok(format!("web{id}"))
}

fn web_url(u: &str) -> Result<Url, String> {
    let url = Url::parse(u).map_err(|e| e.to_string())?;
    match url.scheme() { "http" | "https" => Ok(url), _ => Err("only web pages open here".into()) }
}

#[tauri::command]
pub async fn browser_open(app: AppHandle, id: String, url: String, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    let l = label(&id)?;
    let url = web_url(&url)?;
    if let Some(v) = app.get_webview(&l) {
        return v.navigate(url).map_err(|e| e.to_string());
    }
    let win = app.get_window("main").ok_or("no main window")?;
    let (a, b) = (app.clone(), app.clone());
    let (i1, i2) = (id.clone(), id.clone());
    let mut wb = WebviewBuilder::new(&l, WebviewUrl::External(url))
        .on_page_load(move |v, p| {
            let loading = matches!(p.event(), tauri::webview::PageLoadEvent::Started);
            let _ = a.emit_to("main", "browser:page", PageNews { id: i1.clone(), url: v.url().map(|u| u.to_string()).unwrap_or_default(), loading });
        })
        .on_document_title_changed(move |_, title| { let _ = b.emit_to("main", "browser:title", TitleNews { id: i2.clone(), title }); });
    if let Some(args) = crate::browser_args() { wb = wb.additional_browser_args(args); }
    win.add_child(wb, LogicalPosition::new(x, y), LogicalSize::new(w.max(1.0), h.max(1.0))).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn browser_bounds(app: AppHandle, id: String, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    let Some(v) = app.get_webview(&label(&id)?) else { return Ok(()) };
    v.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    v.set_size(LogicalSize::new(w.max(1.0), h.max(1.0))).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn browser_show(app: AppHandle, id: String, visible: bool) -> Result<(), String> {
    let Some(v) = app.get_webview(&label(&id)?) else { return Ok(()) };
    (if visible { v.show() } else { v.hide() }).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn browser_reload(app: AppHandle, id: String) -> Result<(), String> {
    let Some(v) = app.get_webview(&label(&id)?) else { return Ok(()) };
    v.reload().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn browser_close(app: AppHandle, id: String) -> Result<(), String> {
    let Some(v) = app.get_webview(&label(&id)?) else { return Ok(()) };
    v.close().map_err(|e| e.to_string())
}
