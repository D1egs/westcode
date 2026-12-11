// "Show Anywhere": the pet in its own transparent window over the whole work
// area, above every app. The window ignores the mouse except over the pet; a
// small watcher thread checks the cursor against the boxes the page reports,
// because a click-through window receives no mouse events of its own.
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Default)]
pub struct Pet {
    rects: Mutex<Vec<[f64; 4]>>,
    watching: Arc<AtomicBool>,
}

fn open(app: &AppHandle) -> tauri::Result<()> {
    if app.get_webview_window("pet").is_some() {
        return Ok(());
    }
    let Some(mon) = app.primary_monitor()? else { return Ok(()) };
    let scale = mon.scale_factor();
    let wa = *mon.work_area();
    let (x, y) = (wa.position.x as f64 / scale, wa.position.y as f64 / scale);
    let (w, h) = (wa.size.width as f64 / scale, wa.size.height as f64 / scale);
    let mut b = WebviewWindowBuilder::new(app, "pet", WebviewUrl::App("pet.html".into()));
    if let Some(args) = crate::browser_args() {
        b = b.additional_browser_args(args);
    }
    let win = b
        .title("WestCode pet")
        .position(x, y)
        .inner_size(w, h)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .build()?;
    win.set_ignore_cursor_events(true)?;

    let state = app.state::<Pet>();
    state.watching.store(true, Ordering::SeqCst);
    let watching = state.watching.clone();
    let app2 = app.clone();
    std::thread::spawn(move || {
        let mut passing = true;
        let mut last = (f64::NAN, f64::NAN);
        while watching.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(33));
            let Some(win) = app2.get_webview_window("pet") else { break };
            let Ok(c) = app2.cursor_position() else { continue };
            let (cx, cy) = ((c.x - wa.position.x as f64) / scale, (c.y - wa.position.y as f64) / scale);
            let over = app2.state::<Pet>().rects.lock().unwrap().iter()
                .any(|r| cx >= r[0] && cx <= r[0] + r[2] && cy >= r[1] && cy <= r[1] + r[3]);
            if over == passing {
                passing = !over;
                let _ = win.set_ignore_cursor_events(passing);
            }
            // the pet looks at and chases the cursor; only send real moves
            if passing && ((cx - last.0).abs() > 2.0 || (cy - last.1).abs() > 2.0) {
                last = (cx, cy);
                let _ = win.emit_to("pet", "pet:mouse", serde_json::json!({ "x": cx, "y": cy }));
            }
        }
    });
    Ok(())
}

pub fn close(app: &AppHandle) {
    app.state::<Pet>().watching.store(false, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("pet") {
        let _ = w.destroy();
    }
}

// async: creating a window from a sync command deadlocks on Windows
#[tauri::command]
pub async fn pet_cmd(app: AppHandle, window: tauri::WebviewWindow, cmd: String, data: Value) -> Result<(), String> {
    match cmd.as_str() {
        "desktop" => {
            if data.as_bool().unwrap_or(false) { open(&app).map_err(|e| e.to_string())? } else { close(&app) }
        }
        // only the pet window may change its own hit boxes and focus
        "rects" if window.label() == "pet" => {
            let rects: Vec<[f64; 4]> = serde_json::from_value(data).unwrap_or_default();
            *app.state::<Pet>().rects.lock().unwrap() = rects;
        }
        "grab" if window.label() == "pet" => {
            // while the pet is held it takes keys (X + Caps Lock = swing)
            if data.as_bool().unwrap_or(false) {
                let _ = window.set_focusable(true);
                let _ = window.set_focus();
            } else {
                let _ = window.set_focusable(false);
            }
        }
        _ => {}
    }
    Ok(())
}
