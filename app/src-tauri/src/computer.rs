// Computer use for the agent: a tiny MCP server (streamable HTTP, JSON responses)
// on 127.0.0.1 that can take screenshots and drive the mouse and keyboard.
// The backend connects to it as the "westcode-computer" MCP server.
use base64::Engine;
use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Mutex;

pub const PORT: u16 = 47620;
const MAX_W: u32 = 1280;
// the last screenshot's scale: model coordinates are in screenshot pixels
static SCALE: Mutex<(f64, i32, i32)> = Mutex::new((1.0, 0, 0));

pub static APP: std::sync::OnceLock<tauri::AppHandle> = std::sync::OnceLock::new();

pub fn start() {
    std::thread::spawn(|| {
        let Ok(l) = TcpListener::bind(("127.0.0.1", PORT)) else { return };
        for s in l.incoming().flatten() { std::thread::spawn(move || { let _ = handle(s); }); }
    });
}

fn handle(mut s: TcpStream) -> std::io::Result<()> {
    // a silent client must not hold a thread forever
    let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(15)));
    let mut r = BufReader::new(s.try_clone()?);
    let mut line = String::new();
    r.read_line(&mut line)?;
    let method = line.split_whitespace().next().unwrap_or("").to_string();
    let _path = line.split_whitespace().nth(1).unwrap_or("").to_string();
    let mut len = 0usize;
    let mut origin = String::new();
    loop {
        let mut h = String::new();
        if r.read_line(&mut h)? == 0 || h == "\r\n" { break; }
        let low = h.to_ascii_lowercase();
        if let Some(v) = low.strip_prefix("content-length:") { len = v.trim().parse().unwrap_or(0); }
        // only local pages without an Origin header (the backend) may call this
        if let Some(v) = h.strip_prefix("Origin:").or_else(|| h.strip_prefix("origin:")) { origin = v.trim().to_string(); }
    }
    // only local callers without an Origin header (the backend, other AI apps) may use the MCP
    if !origin.is_empty() { return reply(&mut s, 403, "text/plain", b"forbidden"); }
    if method != "POST" { return reply(&mut s, 405, "text/plain", b"POST only"); }
    let mut body = vec![0u8; len.min(4 << 20)];
    r.read_exact(&mut body)?;
    let req: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let Some(id) = req.get("id").cloned() else { return reply(&mut s, 202, "text/plain", b"") };
    let m = req["method"].as_str().unwrap_or("");
    let result = match m {
        "initialize" => Ok(json!({
            "protocolVersion": req["params"]["protocolVersion"].as_str().unwrap_or("2025-03-26"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "westcode-computer", "version": "1.0.0" },
            "instructions": "Control this Windows computer. Always take a screenshot first; coordinates are pixels in the latest screenshot."
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => call(req["params"]["name"].as_str().unwrap_or(""), &req["params"]["arguments"]),
        _ => Err((-32601, format!("unknown method {m}"))),
    };
    let out = match result {
        Ok(v) => json!({ "jsonrpc": "2.0", "id": id, "result": v }),
        Err((c, msg)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": c, "message": msg } }),
    };
    reply(&mut s, 200, "application/json", out.to_string().as_bytes())
}

fn reply(s: &mut TcpStream, code: u16, ct: &str, body: &[u8]) -> std::io::Result<()> {
    write!(s, "HTTP/1.1 {code} OK\r\nContent-Type: {ct}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len())?;
    s.write_all(body)
}

fn tools() -> Value {
    let xy = json!({ "x": { "type": "number" }, "y": { "type": "number" } });
    json!([
        { "name": "screenshot", "description": "Take a screenshot of the main screen. Coordinates for other tools are pixels in this image.", "inputSchema": { "type": "object", "properties": {} } },
        { "name": "click", "description": "Click at x,y. button: left (default), right or middle. double: true for a double click.", "inputSchema": { "type": "object", "properties": { "x": xy["x"], "y": xy["y"], "button": { "type": "string", "enum": ["left", "right", "middle"] }, "double": { "type": "boolean" } }, "required": ["x", "y"] } },
        { "name": "move", "description": "Move the mouse to x,y.", "inputSchema": { "type": "object", "properties": xy, "required": ["x", "y"] } },
        { "name": "type", "description": "Type text at the keyboard focus.", "inputSchema": { "type": "object", "properties": { "text": { "type": "string" } }, "required": ["text"] } },
        { "name": "key", "description": "Press a key or combination, e.g. enter, ctrl+c, alt+tab, ctrl+shift+esc.", "inputSchema": { "type": "object", "properties": { "keys": { "type": "string" } }, "required": ["keys"] } },
        { "name": "scroll", "description": "Scroll at x,y. amount: lines, positive is down.", "inputSchema": { "type": "object", "properties": { "x": xy["x"], "y": xy["y"], "amount": { "type": "number" } }, "required": ["amount"] } }
    ])
}

type R = Result<Value, (i32, String)>;
fn text(t: impl Into<String>) -> Value { json!({ "content": [{ "type": "text", "text": t.into() }] }) }
fn err(e: impl ToString) -> (i32, String) { (-32000, e.to_string()) }

fn to_screen(a: &Value) -> (i32, i32) {
    let (k, ox, oy) = *SCALE.lock().unwrap();
    ((a["x"].as_f64().unwrap_or(0.0) * k) as i32 + ox, (a["y"].as_f64().unwrap_or(0.0) * k) as i32 + oy)
}

fn call(name: &str, a: &Value) -> R {
    match name {
        "screenshot" => shot(),
        "click" | "move" | "type" | "key" | "scroll" => {
            let mut e = Enigo::new(&Settings::default()).map_err(err)?;
            match name {
                "move" => { let (x, y) = to_screen(a); e.move_mouse(x, y, Coordinate::Abs).map_err(err)?; Ok(text(format!("moved to {},{}", a["x"], a["y"]))) }
                "click" => {
                    if !a["x"].is_number() || !a["y"].is_number() { return Err((-32602, "click needs x and y from the latest screenshot".into())); }
                    let (x, y) = to_screen(a);
                    e.move_mouse(x, y, Coordinate::Abs).map_err(err)?;
                    let b = match a["button"].as_str() { Some("right") => Button::Right, Some("middle") => Button::Middle, _ => Button::Left };
                    e.button(b, Direction::Click).map_err(err)?;
                    if a["double"].as_bool().unwrap_or(false) { e.button(b, Direction::Click).map_err(err)?; }
                    Ok(text(format!("clicked {},{}", a["x"], a["y"])))
                }
                "type" => { e.text(a["text"].as_str().unwrap_or("")).map_err(err)?; Ok(text("typed")) }
                "key" => { combo(&mut e, a["keys"].as_str().unwrap_or(""))?; Ok(text("pressed")) }
                _ => {
                    if a.get("x").is_some() { let (x, y) = to_screen(a); e.move_mouse(x, y, Coordinate::Abs).map_err(err)?; }
                    e.scroll(a["amount"].as_f64().unwrap_or(3.0) as i32, Axis::Vertical).map_err(err)?;
                    Ok(text("scrolled"))
                }
            }
        }
        _ => Err((-32602, format!("unknown tool {name}"))),
    }
}

fn shot() -> R {
    let mons = xcap::Monitor::all().map_err(err)?;
    let m = mons.iter().find(|m| m.is_primary().unwrap_or(false)).or(mons.first()).ok_or_else(|| err("no screen"))?;
    let img = m.capture_image().map_err(err)?;
    let (w, h) = (img.width(), img.height());
    let k = if w > MAX_W { w as f64 / MAX_W as f64 } else { 1.0 };
    let small = if k > 1.0 { image::imageops::resize(&img, MAX_W, (h as f64 / k) as u32, image::imageops::FilterType::Triangle) } else { img };
    *SCALE.lock().unwrap() = (k, m.x().unwrap_or(0), m.y().unwrap_or(0));
    let mut png = Vec::new();
    image::DynamicImage::ImageRgba8(small.clone()).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).map_err(err)?;
    Ok(json!({ "content": [
        { "type": "image", "data": base64::engine::general_purpose::STANDARD.encode(&png), "mimeType": "image/png" },
        { "type": "text", "text": format!("Screenshot {}x{} (screen {}x{})", small.width(), small.height(), w, h) }
    ] }))
}

fn combo(e: &mut Enigo, s: &str) -> Result<(), (i32, String)> {
    let parts: Vec<String> = s.split('+').map(|p| p.trim().to_lowercase()).filter(|p| !p.is_empty()).collect();
    let key = |p: &str| -> Key {
        match p {
            "ctrl" | "control" => Key::Control, "shift" => Key::Shift, "alt" => Key::Alt, "win" | "meta" | "super" | "cmd" => Key::Meta,
            "enter" | "return" => Key::Return, "esc" | "escape" => Key::Escape, "tab" => Key::Tab, "space" => Key::Space,
            "backspace" => Key::Backspace, "delete" | "del" => Key::Delete, "home" => Key::Home, "end" => Key::End,
            "pageup" => Key::PageUp, "pagedown" => Key::PageDown, "up" => Key::UpArrow, "down" => Key::DownArrow,
            "left" => Key::LeftArrow, "right" => Key::RightArrow,
            "f1" => Key::F1, "f2" => Key::F2, "f3" => Key::F3, "f4" => Key::F4, "f5" => Key::F5, "f6" => Key::F6,
            "f7" => Key::F7, "f8" => Key::F8, "f9" => Key::F9, "f10" => Key::F10, "f11" => Key::F11, "f12" => Key::F12,
            o => Key::Unicode(o.chars().next().unwrap_or(' ')),
        }
    };
    let (mods, last) = parts.split_at(parts.len().saturating_sub(1));
    if let Some(k) = last.first() { if k.chars().count() > 1 && matches!(key(k), Key::Unicode(_)) { return Err((-32602, format!("unknown key {k}"))); } }
    let mut held = vec![];
    let mut res = Ok(());
    for m in mods { match e.key(key(m), Direction::Press) { Ok(_) => held.push(m), Err(x) => { res = Err(err(x)); break; } } }
    if res.is_ok() { if let Some(k) = last.first() { res = e.key(key(k), Direction::Click).map_err(err); } }
    // always let go of held modifiers, even after an error
    for m in held.iter().rev() { let _ = e.key(key(m), Direction::Release); }
    res
}

// Give every install browser use and computer use: add the two MCP servers to the
// backend's global config once, without touching anything the user set.
pub fn ensure_config() {
    let Ok(home) = std::env::var("USERPROFILE") else { return };
    let dir = std::path::Path::new(&home).join(".config").join("opencode");
    let p = dir.join("opencode.json");
    let mut c: Value = match std::fs::read_to_string(&p) {
        Ok(t) => match serde_json::from_str(t.trim_start_matches('\u{feff}')) { Ok(v) => v, Err(_) => return }, // unreadable: leave the user's file alone
        Err(_) => json!({}),
    };
    if !c.is_object() { return; }
    let m = c.as_object_mut().unwrap().entry("mcp").or_insert_with(|| json!({}));
    let Some(m) = m.as_object_mut() else { return };
    let mut changed = false;
    if !m.contains_key("westcode-computer") { m.insert("westcode-computer".into(), json!({ "type": "remote", "url": format!("http://127.0.0.1:{PORT}/mcp"), "enabled": true })); changed = true; }
    if crate::webai::ensure_provider(&mut c) { changed = true; }
    let m = c.as_object_mut().unwrap().get_mut("mcp").and_then(|m| m.as_object_mut()).unwrap();
    if !m.contains_key("playwright") { m.insert("playwright".into(), json!({ "type": "local", "command": ["cmd", "/c", "npx", "-y", "@playwright/mcp@latest"], "enabled": true })); changed = true; }
    if changed {
        let _ = std::fs::create_dir_all(&dir);
        if p.exists() { let _ = std::fs::copy(&p, dir.join("opencode.json.westcode-backup")); }
        let _ = std::fs::write(&p, serde_json::to_string_pretty(&c).unwrap_or_default());
    }
}
