// The app's thinking that does not need the model: chat search, the Agent
// Team's message sorting and the permission modes. Plain Rust, no tokens.
use regex_lite::Regex;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use crate::{ensure_backend, Backend, Shell};

fn get(b: &Backend, path: &str) -> Option<Value> {
    ureq::get(&format!("{}{}", b.url, path))
        .set("Authorization", &b.auth)
        .timeout(Duration::from_secs(8))
        .call().ok()?.into_string().ok().and_then(|s| serde_json::from_str(&s).ok())
}

// ------------------------------------------------------------------ search

/// chat id -> (last update, every word said in it); refreshed only when a chat changes
static TEXT: LazyLock<Mutex<HashMap<String, (f64, String)>>> = LazyLock::new(Default::default);

fn chat_text(b: &Backend, sid: &str) -> String {
    let Some(v) = get(b, &format!("/api/session/{sid}/message?limit=200&order=desc")) else { return String::new() };
    let mut out = String::new();
    for m in v["data"].as_array().into_iter().flatten() {
        if let Some(t) = m["text"].as_str() { out.push_str(t); out.push('\n'); }
        for p in m["content"].as_array().into_iter().flatten() {
            if p["type"] == "text" { if let Some(t) = p["text"].as_str() { out.push_str(t); out.push('\n'); } }
        }
    }
    out
}

#[derive(Serialize)]
pub struct Hit { id: String, title: String, snippet: String, updated: f64, title_hit: bool }

fn snippet(text: &str, at: usize, len: usize) -> String {
    let start = text[..at].char_indices().rev().nth(50).map(|(i, _)| i).unwrap_or(0);
    let end = text[at + len..].char_indices().nth(90).map(|(i, _)| at + len + i).unwrap_or(text.len());
    let s: String = text[start..end].split_whitespace().collect::<Vec<_>>().join(" ");
    format!("{}{}{}", if start > 0 { "…" } else { "" }, s, if end < text.len() { "…" } else { "" })
}

#[tauri::command]
pub async fn search_chats(shell: tauri::State<'_, Shell>, query: String) -> Result<Vec<Hit>, String> {
    let b = ensure_backend(&shell)?;
    tauri::async_runtime::spawn_blocking(move || {
        let q = query.trim().to_lowercase();
        let list = get(&b, "/api/session").ok_or("could not list chats")?;
        let sessions: Vec<(String, String, f64)> = list["data"].as_array().into_iter().flatten()
            .map(|s| (s["id"].as_str().unwrap_or("").to_string(), s["title"].as_str().unwrap_or("New chat").to_string(), s["time"]["updated"].as_f64().unwrap_or(0.0)))
            .collect();
        // fetch the chats that changed, a few at a time
        let stale: Vec<(String, f64)> = {
            let cache = TEXT.lock().unwrap();
            sessions.iter().filter(|(id, _, up)| cache.get(id).map_or(true, |(u, _)| u != up)).map(|(id, _, up)| (id.clone(), *up)).collect()
        };
        for chunk in stale.chunks(6) {
            let got: Vec<_> = std::thread::scope(|sc| {
                chunk.iter().map(|(id, up)| { let b = &b; sc.spawn(move || (id.clone(), *up, chat_text(b, id))) })
                    .collect::<Vec<_>>().into_iter().filter_map(|h| h.join().ok()).collect()
            });
            let mut cache = TEXT.lock().unwrap();
            for (id, up, t) in got { cache.insert(id, (up, t)); }
        }
        let cache = TEXT.lock().unwrap();
        let mut hits: Vec<Hit> = Vec::new();
        for (id, title, up) in sessions {
            if q.is_empty() { hits.push(Hit { id, title, snippet: String::new(), updated: up, title_hit: true }); continue; }
            let title_hit = title.to_lowercase().contains(&q);
            let body = cache.get(&id).map(|(_, t)| t.as_str()).unwrap_or("");
            let lower = body.to_lowercase();
            // lowercasing can change byte offsets for some scripts; only trust a match at a char boundary
            let at = lower.find(&q).filter(|&i| lower.len() == body.len() && body.is_char_boundary(i) && body.is_char_boundary(i + q.len()));
            if !title_hit && at.is_none() && !lower.contains(&q) { continue; }
            let snip = at.map(|i| snippet(body, i, q.len())).unwrap_or_default();
            hits.push(Hit { id, title, snippet: snip, updated: up, title_hit });
        }
        hits.sort_by(|a, b| b.title_hit.cmp(&a.title_hit).then(b.updated.total_cmp(&a.updated)));
        hits.truncate(40);
        Ok(hits)
    }).await.map_err(|e| e.to_string())?
}

// -------------------------------------------------------------- agent team

static HARD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b(implement|build|create|architect|design|refactor|migrate|rewrite|integrate|optimi[sz]e|debug|investigate|why (does|is) .* (fail|crash|break)|end[- ]to[- ]end|from scratch|multiple files|whole (app|project|codebase)|feature|system|pipeline|test suite)\b").unwrap());
static SMALL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b(typo|rename|tweak|bump|adjust|change (the )?(colou?r|text|label|name|size|padding|margin|title)|small fix|quick fix|one[- ]liner|lint|format|remove (the )?(unused|import|log)|add (a )?(comment|semicolon)|spelling)\b").unwrap());
static QUESTION: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(what|why|how|when|where|which|who|is|are|can|could|does|do|should|would|explain|tell me|describe|what's|whats)\b").unwrap());

/// Which seat a message belongs to: "hard", "ask" or "fix".
#[tauri::command]
pub fn classify(text: String) -> Option<&'static str> {
    let t = text.trim();
    let low = t.to_lowercase();
    if low.starts_with('/') { return None; }
    let lines = t.lines().count();
    let words = t.split_whitespace().count();
    Some(if HARD.is_match(&low) || words > 120 || lines > 6 { "hard" }
    else if SMALL.is_match(&low) { "fix" }
    else if QUESTION.is_match(&low) || t.ends_with('?') { if words > 60 { "hard" } else { "ask" } }
    else if words <= 18 { "fix" }
    else { "hard" })
}

// -------------------------------------------------------- permission modes

static RISKY: LazyLock<Vec<Regex>> = LazyLock::new(|| [
    r"(?i)\brm\s+(-\w*[rf]\w*\s+)+", r"(?i)\brmdir\b", r"(?i)\bdel\s+/[sq]", r"(?i)\bRemove-Item\b.*-Recurse", r"(?i)\bformat\s+[a-z]:",
    r"(?i)\bgit\s+(push|reset\s+--hard|clean\s+-\w*f|checkout\s+--\s|branch\s+-D|rebase)\b",
    r"(?i)\b(npm|pnpm|yarn)\s+publish\b", r"(?i)\b(curl|wget|iwr|Invoke-WebRequest)\b.*\|\s*(sh|bash|iex|powershell)",
    r"(?i)\b(shutdown|reboot|Stop-Computer|Restart-Computer)\b", r"(?i)\breg\s+(delete|add)\b", r"(?i)\bdiskpart\b",
    r"(?i)\bchmod\s+-R\b|\bchown\s+-R\b", r"(?i)\bsudo\b", r"(?i)\bdrop\s+(table|database)\b", r"(?i)\btruncate\s+table\b",
    r"(?i)\bkill(all)?\s+-9\b|\btaskkill\b.*/f", r"(?i)\bsetx?\b.*\bPATH\b",
    r"(?i)\b(rd|rmdir)\s+/s\b", r"(?i)\bRemove-Item\b[^\n]*-(Recurse|r)\b", r"(?i)\bri\s+-r", r"(?i)\bdel\s+/f",
    r"(?i)\b(rmSync|rmdirSync)\s*\([^)]*recursive", r"(?i)\bshutil\.rmtree\b", r"(?i)\bgit\s+push\s+(-f|--force)",
    r"(?i)\bClear-RecycleBin\b|\bFormat-Volume\b",
].iter().map(|r| Regex::new(r).unwrap()).collect());

/// Should a permission request be approved without asking, in this mode?
#[tauri::command]
pub fn auto_approve(mode: String, action: String, resources: Vec<String>) -> bool {
    let a = action.to_lowercase();
    let is_edit = matches!(a.as_str(), "edit" | "write" | "patch" | "multiedit" | "apply_patch");
    // Freebuff runs everything through one "execute" call holding JavaScript, so the
    // action name says little: check what the request actually contains, for every tool.
    let risky = resources.iter().any(|r| RISKY.iter().any(|re| re.is_match(r))) || RISKY.iter().any(|re| re.is_match(&action));
    let runs_cmd = resources.iter().any(|r| { let l = r.to_lowercase(); l.contains("tools.bash") || l.contains("tools.shell") || l.contains("child_process") || l.contains("spawn(") || l.contains("exec(") });
    let is_code_edit = matches!(a.as_str(), "execute" | "run_code" | "code") && !runs_cmd && resources.iter().any(|r| r.contains("tools.write") || r.contains("tools.edit"));
    match mode.as_str() {
        "bypass" => true,
        "auto" => !risky,
        "edits" => (is_edit || is_code_edit) && !risky,
        _ => false,
    }
}
