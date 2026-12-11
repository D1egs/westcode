// Sign-in with Google / Discord / X: the browser sends the user back to a tiny
// local page on 127.0.0.1, which hands the tokens to the app. No link pasting.
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Manager;

pub const PORTS: [u16; 3] = [47613, 47614, 47615];
static RESULT: Mutex<Option<String>> = Mutex::new(None);

const PAGE: &str = r#"<!doctype html><meta charset="utf-8"><title>WestCode</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0b0b0d;color:#ececf1;font:15px system-ui,sans-serif">
<div style="text-align:center"><h2 style="margin:0 0 8px;font-weight:600">You're signed in</h2><p id="m" style="opacity:.6;margin:0">You can close this tab and go back to WestCode.</p></div>
<script>
var h = location.hash.slice(1) || location.search.slice(1);
fetch('/t?' + h).catch(function(){});
if (!h) document.getElementById('m').textContent = 'Something went wrong. Go back to WestCode and try again.';
setTimeout(function(){ window.close(); }, 1500);
</script>"#;

/// starts listening and returns the port; the result arrives through oauth_result
#[tauri::command]
pub fn oauth_listen(app: tauri::AppHandle) -> Result<u16, String> {
    *RESULT.lock().unwrap() = None;
    let (listener, port) = PORTS
        .iter()
        .find_map(|p| TcpListener::bind(("127.0.0.1", *p)).ok().map(|l| (l, *p)))
        .ok_or("could not open a local port for sign-in")?;
    listener.set_nonblocking(true).ok();
    std::thread::spawn(move || {
        let end = Instant::now() + Duration::from_secs(300);
        while Instant::now() < end {
            match listener.accept() {
                Ok((mut s, _)) => {
                    s.set_nonblocking(false).ok();
                    s.set_read_timeout(Some(Duration::from_secs(5))).ok();
                    let mut buf = [0u8; 8192];
                    let n = s.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let path = req.split_whitespace().nth(1).unwrap_or("/").to_string();
                    if let Some(q) = path.strip_prefix("/t?") {
                        let _ = s.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                        if q.contains("access_token=") || q.contains("error") {
                            *RESULT.lock().unwrap() = Some(q.to_string());
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                            return;
                        }
                    } else {
                        let body = PAGE.as_bytes();
                        let head = format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                        let _ = s.write_all(head.as_bytes());
                        let _ = s.write_all(body);
                    }
                }
                Err(_) => std::thread::sleep(Duration::from_millis(120)),
            }
        }
    });
    Ok(port)
}

/// the query string the browser sent back (access_token=…&refresh_token=… or error=…), once
#[tauri::command]
pub fn oauth_result() -> Option<String> {
    RESULT.lock().unwrap().take()
}
