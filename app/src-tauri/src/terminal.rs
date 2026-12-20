// Integrated terminal: real shells on a pseudo-terminal, streamed to the page.
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

struct Term { master: Box<dyn MasterPty + Send>, writer: Box<dyn Write + Send>, child: Box<dyn Child + Send + Sync> }
#[derive(Default)]
pub struct Terms(Mutex<HashMap<String, Term>>);

#[tauri::command]
pub fn term_open(app: AppHandle, id: String, cwd: Option<String>, cols: u16, rows: u16) -> Result<(), String> {
    let pty = native_pty_system();
    let pair = pty.openpty(PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())?;
    let mut cmd = if cfg!(windows) { let mut c = CommandBuilder::new("powershell.exe"); c.arg("-NoLogo"); c } else { CommandBuilder::new(std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".into())) };
    if let Some(d) = cwd.filter(|d| std::path::Path::new(d).is_dir()) { cmd.cwd(d); }
    cmd.env("TERM", "xterm-256color");
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let (app2, id2) = (app.clone(), id.clone());
    std::thread::spawn(move || {
        let mut buf = [0u8; 16384];
        let mut carry: Vec<u8> = Vec::new();
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    carry.extend_from_slice(&buf[..n]);
                    // send only whole UTF-8 characters; keep a split one for the next read
                    // an invalid byte (not just a split character) is passed through lossily so output never stalls
                    let cut = match std::str::from_utf8(&carry) { Ok(_) => carry.len(), Err(e) => match e.error_len() { Some(bad) => e.valid_up_to() + bad, None => e.valid_up_to() } };
                    if cut > 0 {
                        let s = String::from_utf8_lossy(&carry[..cut]).into_owned();
                        carry.drain(..cut);
                        let _ = app2.emit("term:data", serde_json::json!({ "id": id2, "data": s }));
                    }
                }
            }
        }
        let _ = app2.emit("term:exit", serde_json::json!({ "id": id2 }));
        app2.state::<Terms>().0.lock().unwrap().remove(&id2);
    });
    app.state::<Terms>().0.lock().unwrap().insert(id, Term { master: pair.master, writer, child });
    Ok(())
}

#[tauri::command]
pub fn term_write(app: AppHandle, id: String, data: String) -> Result<(), String> {
    let s = app.state::<Terms>();
    let mut m = s.0.lock().unwrap();
    let t = m.get_mut(&id).ok_or("no terminal")?;
    t.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    t.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn term_resize(app: AppHandle, id: String, cols: u16, rows: u16) -> Result<(), String> {
    let s = app.state::<Terms>();
    let m = s.0.lock().unwrap();
    let t = m.get(&id).ok_or("no terminal")?;
    t.master.resize(PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn term_close(app: AppHandle, id: String) -> Result<(), String> {
    if let Some(mut t) = app.state::<Terms>().0.lock().unwrap().remove(&id) { let _ = t.child.kill(); }
    Ok(())
}
