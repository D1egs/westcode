//! Finds chats, projects and memory other coding agents left on this computer
//! (Claude Code, Codex, Gemini) and reads them. Nothing here writes, and nothing
//! leaves the computer: the interface decides what to keep.
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const HEAD: u64 = 6_000_000; // how far to look for the first thing you said
const MSGS: usize = 3_800; // the chat view shows up to 4,000
const CHARS: usize = 6_000_000;

#[derive(Serialize)]
pub struct Chat { id: String, title: String, dir: String, gone: bool, at: u64 }
#[derive(Serialize)]
pub struct Fact { text: String, dir: String }
#[derive(Serialize)]
pub struct Source { id: &'static str, name: &'static str, chats: Vec<Chat>, facts: Vec<Fact>, projects: Vec<String>, note: String }
#[derive(Serialize)]
pub struct Said { who: &'static str, text: String, at: String }
#[derive(Serialize)]
pub struct Transcript { said: Vec<Said>, skipped: usize }

fn home() -> PathBuf { PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()) }
fn ls(p: &Path) -> Vec<PathBuf> { std::fs::read_dir(p).map(|d| d.flatten().map(|e| e.path()).collect()).unwrap_or_default() }
fn text(p: &Path) -> String { match std::fs::metadata(p) { Ok(m) if m.len() < 2_000_000 => std::fs::read(p).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default(), _ => String::new() } }
fn changed(p: &Path) -> u64 { p.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0) }
fn is_jsonl(p: &Path) -> bool { p.extension().is_some_and(|x| x == "jsonl") }
fn stem(p: &Path) -> String { p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default() }

fn claude_files(h: &Path) -> Vec<PathBuf> { ls(&h.join(".claude").join("projects")).iter().flat_map(|d| ls(d)).filter(|p| is_jsonl(p)).collect() }
fn codex_files(h: &Path) -> Vec<PathBuf> {
    fn walk(d: &Path, depth: u8, out: &mut Vec<PathBuf>) { for p in ls(d) { if p.is_dir() { if depth > 0 { walk(&p, depth - 1, out) } } else if is_jsonl(&p) { out.push(p) } } }
    let mut out = vec![]; walk(&h.join(".codex").join("sessions"), 4, &mut out); walk(&h.join(".codex").join("archived_sessions"), 1, &mut out); out
}

/// text a person or the agent wrote; None for tool results, notes the tool added and the like
fn said(src: &str, d: &Value) -> Option<(&'static str, String)> {
    let flag = |k: &str| d[k].as_bool() == Some(true);
    let (m, kind) = if src == "claude" { if flag("isMeta") || flag("isSidechain") || flag("isCompactSummary") { return None } (&d["message"], d["type"].as_str()?) } else { if d["type"] != "response_item" || d["payload"]["type"] != "message" { return None } (&d["payload"], d["payload"]["role"].as_str()?) };
    let who = match kind { "user" => "user", "assistant" => "assistant", _ => return None };
    let mut t = match &m["content"] {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter(|x| matches!(x["type"].as_str(), Some("text" | "input_text" | "output_text"))).filter_map(|x| x["text"].as_str()).filter(|x| if who == "user" { !machine(x) } else { !x.trim_start().starts_with("[external_agent_tool") }).collect::<Vec<_>>().join("\n\n"),
        _ => return None,
    };
    if who == "user" {
        if let Some(i) = t.find("## My request for Codex:") { t = t[i + 24..].to_string(); }
        if machine(&t) { return None }
    }
    let t = t.trim(); if t.is_empty() { None } else { Some((who, t.to_string())) }
}
/// notes the tools put into your side of the chat
fn machine(t: &str) -> bool {
    let t = t.trim_start();
    if t.starts_with("# AGENTS.md instructions") || t.starts_with("Caveat: The messages below") || t.starts_with("[Request interrupted") || t.starts_with("This session is being continued from a previous conversation") { return true }
    let Some(r) = t.strip_prefix('<') else { return false }; let name: String = r.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    r[name.len()..].starts_with('>') && (name.contains('-') || name.contains('_')) || name == "INSTRUCTIONS"
}
fn one_line(t: &str, n: usize) -> String { let s = t.split_whitespace().collect::<Vec<_>>().join(" "); if s.chars().count() > n { s.chars().take(n - 1).collect::<String>() + "…" } else { s } }

fn peek(src: &'static str, p: &Path, names: &HashMap<String, String>) -> Option<Chat> {
    let f = File::open(p).ok()?; let len = f.metadata().ok()?.len();
    let (mut dir, mut first, mut id) = (String::new(), String::new(), stem(p));
    let mut r = BufReader::new(f.take(HEAD)); let mut b = Vec::new();
    while { b.clear(); r.read_until(b'\n', &mut b).unwrap_or(0) > 0 } {
        let Ok(d) = serde_json::from_slice::<Value>(&b) else { continue };
        if src == "codex" && d["type"] == "session_meta" {
            let m = &d["payload"]; if m["source"].get("subagent").is_some() || m["thread_source"] == "subagent" { return None }
            dir = m["cwd"].as_str().unwrap_or("").into(); if let Some(x) = m["id"].as_str() { id = x.into() }
        }
        if dir.is_empty() { if let Some(c) = d["cwd"].as_str() { dir = c.into() } }
        if let Some(("user", t)) = said(src, &d) { first = one_line(&t, 80); if !dir.is_empty() { break } }
    }
    if first.is_empty() { return None }
    let mut title = names.get(&id).cloned();
    if src == "claude" {
        let mut f = File::open(p).ok()?; let _ = f.seek(SeekFrom::Start(len.saturating_sub(400_000))); let mut t = Vec::new(); let _ = f.read_to_end(&mut t);
        for l in t.split(|c| *c == b'\n') { if l.len() < 4000 { if let Ok(d) = serde_json::from_slice::<Value>(l) { if let Some(x) = d["customTitle"].as_str().or(d["aiTitle"].as_str()) { title = Some(x.into()) } } } }
    }
    let gone = !Path::new(&dir).is_dir();
    Some(Chat { id: stem(p), title: title.filter(|t| !t.trim().is_empty()).unwrap_or(first), dir, gone, at: changed(p) })
}

/// one fact per bullet; plain paragraphs count too. Headings and code do not.
fn facts_of(md: &str) -> Vec<String> {
    let (mut out, mut code): (Vec<String>, bool) = (vec![], false); let mut open = false;
    for l in md.lines() {
        let t = l.trim(); if t.starts_with("```") { code = !code; open = false; continue } if code { continue }
        if t.is_empty() || t.starts_with('#') || t.starts_with("<!--") || t.starts_with("---") { open = false; continue }
        let bullet = ["- ", "* ", "+ "].iter().find_map(|b| t.strip_prefix(b));
        match (bullet, open) { (Some(b), _) => out.push(b.trim().into()), (None, true) => { let x = out.last_mut().unwrap(); x.push(' '); x.push_str(t) } (None, false) => out.push(t.into()) } open = true;
    }
    out.into_iter().filter(|x| x.len() > 3).map(|x| one_line(&x, 400)).take(200).collect()
}
/// facts from a file of standing instructions. A long one is a rulebook, not memory: it would slow down every chat
fn rules(p: &Path, note: &mut String) -> Vec<Fact> {
    let n = p.metadata().map(|m| m.len()).unwrap_or(0); if n > 16_000 { *note = format!("{} has {} KB of instructions. That is too long for memory, so it stays out.", p.file_name().unwrap_or_default().to_string_lossy(), n / 1000); return vec![] }
    facts_of(&text(p)).into_iter().map(|text| Fact { text, dir: String::new() }).collect()
}
/// Claude Code keeps one fact per file, with a one-line summary at the top
fn claude_fact(md: &str) -> Option<(String, bool)> {
    let (head, body) = match md.strip_prefix("---").and_then(|r| r.split_once("\n---")) { Some(x) => x, None => ("", md) };
    let get = |k: &str| head.lines().find_map(|l| l.trim().strip_prefix(k).map(|v| v.trim().trim_matches('"').to_string())).filter(|v| !v.is_empty());
    let t = get("description:").or_else(|| facts_of(body).into_iter().next())?; Some((one_line(&t, 400), get("type:").as_deref() == Some("user")))
}

fn scan(h: &Path) -> Vec<Source> {
    let clean = |chats: &mut Vec<Chat>, dirs: BTreeSet<String>| { chats.sort_by(|a, b| b.at.cmp(&a.at)); let mut seen = BTreeMap::new(); for d in dirs { let p = Path::new(&d); if p.is_dir() && p != h && p.parent().is_some() { seen.entry(d.replace('/', "\\").trim_end_matches('\\').to_lowercase()).or_insert(d.replace('/', "\\")); } } seen.into_values().collect::<Vec<_>>() };
    let mut out = vec![]; let none = HashMap::new();
    { // Claude Code
        let mut chats: Vec<Chat> = claude_files(h).iter().filter_map(|p| peek("claude", p, &none)).collect();
        let mut dirs: BTreeSet<String> = chats.iter().map(|c| c.dir.clone()).collect();
        if let Ok(v) = serde_json::from_str::<Value>(&std::fs::read_to_string(h.join(".claude.json")).unwrap_or_default()) { if let Some(m) = v["projects"].as_object() { dirs.extend(m.keys().cloned()) } }
        let mut note = String::new(); let mut facts = rules(&h.join(".claude").join("CLAUDE.md"), &mut note);
        for d in ls(&h.join(".claude").join("projects")) {
            // the folder name is a lossy form of the project's path, so take the path from its chats
            let dir = ls(&d).iter().filter(|p| is_jsonl(p)).find_map(|p| chats.iter().find(|c| c.id == stem(p))).filter(|c| !c.gone).map(|c| c.dir.clone()).unwrap_or_default();
            for f in ls(&d.join("memory")) { if f.extension().is_some_and(|x| x == "md") && stem(&f) != "MEMORY" { if let Some((text, everywhere)) = claude_fact(&text(&f)) { facts.push(Fact { text, dir: if everywhere { String::new() } else { dir.clone() } }) } } }
        }
        let projects = clean(&mut chats, dirs); out.push(Source { id: "claude", name: "Claude Code", chats, facts, projects, note });
    }
    { // Codex
        let mut names = HashMap::new(); for l in text(&h.join(".codex").join("session_index.jsonl")).lines() { if let Ok(d) = serde_json::from_str::<Value>(l) { if let (Some(i), Some(n)) = (d["id"].as_str(), d["thread_name"].as_str()) { names.insert(i.to_string(), n.to_string()); } } }
        // chats Codex itself copied from Claude Code are left out while the original is still here, unless you went on with them in Codex
        let ext: Value = serde_json::from_str(&text(&h.join(".codex").join("external_agent_session_imports.json"))).unwrap_or_default(); let mut copies = HashMap::new();
        for r in ext["records"].as_array().into_iter().flatten() { if let (Some(i), Some(p), Some(at)) = (r["imported_thread_id"].as_str(), r["source_path"].as_str(), r["imported_at"].as_u64()) { if Path::new(p).is_file() { copies.insert(i.to_string(), if at < 100_000_000_000 { at * 1000 } else { at }); } } }
        let copied = |p: &Path| { let n = stem(p); copies.iter().any(|(id, at)| n.ends_with(id.as_str()) && changed(p) < at + 600_000) };
        let mut chats: Vec<Chat> = codex_files(h).iter().filter(|p| !copied(p)).filter_map(|p| peek("codex", p, &names)).collect();
        let mut dirs: BTreeSet<String> = chats.iter().map(|c| c.dir.clone()).collect();
        for l in text(&h.join(".codex").join("config.toml")).lines() { if let Some(p) = l.trim().strip_prefix("[projects.").and_then(|r| r.strip_suffix(']')) { dirs.insert(if p.starts_with('"') { p.trim_matches('"').replace("\\\\", "\\") } else { p.trim_matches('\'').to_string() }); } }
        let mut note = String::new(); let mut facts = vec![]; for f in [h.join(".codex").join("AGENTS.md"), h.join(".codex").join("memories").join("MEMORY.md")] { facts.extend(rules(&f, &mut note)) }
        let projects = clean(&mut chats, dirs); out.push(Source { id: "codex", name: "Codex", chats, facts, projects, note });
    }
    let mut note = String::new(); let facts = rules(&h.join(".gemini").join("GEMINI.md"), &mut note);
    out.push(Source { id: "gemini", name: "Gemini", chats: vec![], facts, projects: vec![], note });
    out.retain(|s| !s.chats.is_empty() || !s.facts.is_empty() || !s.projects.is_empty() || !s.note.is_empty()); out
}

fn read(h: &Path, src: &str, id: &str) -> Result<Transcript, String> {
    // only a file the scan would list: the id is compared, never used as a path
    let (src, files) = match src { "claude" => ("claude", claude_files(h)), "codex" => ("codex", codex_files(h)), _ => return Err("Unknown source".into()) };
    let p = files.into_iter().find(|p| stem(p) == id).ok_or("That chat is no longer there")?;
    let mut r = BufReader::with_capacity(1 << 20, File::open(&p).map_err(|e| e.to_string())?); let mut b = Vec::new();
    let mut said_: std::collections::VecDeque<Said> = Default::default(); let (mut chars, mut skipped) = (0, 0); let mut seen = BTreeSet::new();
    while next(&mut r, &mut b).map_err(|e| e.to_string())? {
        // most of a long file is tool output: skip it before parsing
        if b.is_empty() || (src == "codex" && !has(&b[..b.len().min(400)], b"\"message\"")) || (src == "claude" && has(&b, b"\"toolUseResult\"")) { continue }
        let Ok(d) = serde_json::from_slice::<Value>(&b) else { continue };
        if let Some(u) = d["uuid"].as_str() { if !seen.insert(u.to_string()) { continue } }
        let Some((who, mut text)) = said(src, &d) else { continue };
        if text.len() > 200_000 { let mut n = 200_000; while !text.is_char_boundary(n) { n -= 1 } text.truncate(n); text.push('…') }
        chars += text.len();
        match said_.back_mut() { Some(l) if l.who == "assistant" && who == "assistant" && l.text.len() < 200_000 => { l.text.push_str("\n\n"); l.text.push_str(&text) } _ => said_.push_back(Said { who, text, at: d["timestamp"].as_str().unwrap_or("").into() }) }
        while said_.len() > MSGS || (chars > CHARS && said_.len() > 1) { chars -= said_.pop_front().map(|x| x.text.len()).unwrap_or(0).min(chars); skipped += 1; }
    }
    if said_.is_empty() { return Err("There is no conversation in that chat".into()) } Ok(Transcript { said: said_.into(), skipped })
}
/// the next line; one that is far too long (a pasted file, a picture) comes back empty and never fills the memory
fn next(r: &mut impl BufRead, b: &mut Vec<u8>) -> std::io::Result<bool> {
    const MAX: u64 = 8_000_000; b.clear(); if r.by_ref().take(MAX).read_until(b'\n', b)? == 0 { return Ok(false) }
    if b.len() as u64 == MAX && !b.ends_with(b"\n") { while { b.clear(); r.by_ref().take(MAX).read_until(b'\n', b)? > 0 && !b.ends_with(b"\n") } {} b.clear() } Ok(true)
}
fn has(b: &[u8], n: &[u8]) -> bool { b.windows(n.len()).any(|w| w == n) }

#[tauri::command]
pub async fn import_scan() -> Result<Vec<Source>, String> { if !home().is_absolute() { return Err("Your user folder was not found".into()) } tauri::async_runtime::spawn_blocking(|| scan(&home())).await.map_err(|e| e.to_string()) }
#[tauri::command]
pub async fn import_chat(source: String, id: String) -> Result<Transcript, String> { tauri::async_runtime::spawn_blocking(move || read(&home(), &source, &id)).await.map_err(|e| e.to_string())? }

#[cfg(test)]
mod tests {
    use super::*;
    fn put(p: PathBuf, s: &str) { std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(p, s).unwrap() }
    #[test] fn finds_and_reads() {
        let h = std::env::temp_dir().join(format!("wc-import-{}", std::process::id())); let _ = std::fs::remove_dir_all(&h); let proj = h.join("shop"); std::fs::create_dir_all(&proj).unwrap(); let pj = serde_json::to_string(&proj.to_string_lossy()).unwrap();
        put(h.join(".claude/projects/x/aaa.jsonl"), &format!("{}\n", [
            format!(r#"{{"type":"user","uuid":"1","cwd":{pj},"timestamp":"2026-01-01T00:00:00Z","isMeta":true,"message":{{"content":"hidden"}}}}"#),
            format!(r#"{{"type":"user","uuid":"2","cwd":{pj},"timestamp":"2026-01-01T00:00:01Z","message":{{"content":"<command-name>/x</command-name>"}}}}"#),
            format!(r#"{{"type":"user","uuid":"3","cwd":{pj},"timestamp":"2026-01-01T00:00:02Z","message":{{"content":"Fix the <div> in the shop"}}}}"#),
            r#"{"type":"assistant","uuid":"4","timestamp":"t","message":{"content":[{"type":"thinking","thinking":"no"},{"type":"text","text":"Looking."}]}}"#.into(),
            r#"{"type":"user","uuid":"5","toolUseResult":{},"message":{"content":[{"type":"tool_result","content":"SECRET"}]}}"#.into(),
            r#"{"type":"assistant","uuid":"6","message":{"content":[{"type":"text","text":"Done."}]}}"#.into(),
            r#"{"type":"assistant","uuid":"6","message":{"content":[{"type":"text","text":"Done."}]}}"#.into(), "broken {".into(), r#"{"type":"ai-title","aiTitle":"Shop fix"}"#.into()].join("\n")));
        put(h.join(".claude/projects/x/memory/a.md"), "---\nname: a\ndescription: \"Tests run with pnpm\"\nmetadata:\n  type: project\n---\nlong"); put(h.join(".claude/projects/x/memory/MEMORY.md"), "- [a](a.md)");
        put(h.join(".codex/sessions/2026/01/01/r1.jsonl"), &format!("{{\"type\":\"session_meta\",\"payload\":{{\"id\":\"c1\",\"cwd\":{pj},\"source\":\"vscode\"}}}}\n{}", "{\"type\":\"response_item\",\"payload\":{\"type\":\"message\",\"role\":\"user\",\"content\":[{\"type\":\"input_text\",\"text\":\"<environment_context>x</environment_context>\"}]}}\n{\"type\":\"response_item\",\"payload\":{\"type\":\"message\",\"role\":\"user\",\"content\":[{\"type\":\"input_text\",\"text\":\"# Context\\n## My request for Codex:\\nAdd a cart\"}]}}\n{\"type\":\"response_item\",\"payload\":{\"type\":\"message\",\"role\":\"assistant\",\"content\":[{\"type\":\"output_text\",\"text\":\"Added\"}]}}\n"));
        put(h.join(".codex/sessions/2026/01/01/r2.jsonl"), "{\"type\":\"session_meta\",\"payload\":{\"id\":\"c2\",\"cwd\":\"x\",\"source\":{\"subagent\":{}}}}\n");
        put(h.join(".codex/sessions/2026/01/01/r-c9.jsonl"), &format!("{{\"type\":\"session_meta\",\"payload\":{{\"id\":\"c9\",\"cwd\":{pj}}}}}\n{{\"type\":\"response_item\",\"payload\":{{\"type\":\"message\",\"role\":\"user\",\"content\":\"copy\"}}}}\n")); put(h.join(".codex/external_agent_session_imports.json"), &serde_json::json!({"records":[{"imported_thread_id":"c9","source_path":h.join(".claude/projects/x/aaa.jsonl"),"imported_at":changed(&h.join(".codex/sessions/2026/01/01/r-c9.jsonl"))}]}).to_string());
        put(h.join(".codex/session_index.jsonl"), "{\"id\":\"c1\",\"thread_name\":\"Cart\"}\n"); put(h.join(".gemini/GEMINI.md"), "## Gemini Added Memories\n- Likes tabs\n\n```\n- code\n```\n");
        let s = scan(&h); assert_eq!(s.len(), 3); assert_eq!((s[0].chats[0].title.as_str(), s[0].chats.len(), s[0].projects.len()), ("Shop fix", 1, 1)); assert_eq!(s[0].facts.iter().map(|f| f.text.as_str()).collect::<Vec<_>>(), ["Tests run with pnpm"]); assert!(!s[0].facts[0].dir.is_empty());
        assert_eq!((s[1].chats.len(), s[1].chats[0].title.as_str()), (1, "Cart")); assert_eq!(s[2].facts.len(), 1);
        let t = read(&h, "claude", "aaa").unwrap(); assert_eq!(t.said.iter().map(|x| (x.who, x.text.as_str())).collect::<Vec<_>>(), [("user", "Fix the <div> in the shop"), ("assistant", "Looking.\n\nDone.")]);
        assert_eq!(read(&h, "codex", "r1").unwrap().said[0].text, "Add a cart"); for bad in ["../aaa", "", "x/aaa"] { assert!(read(&h, "claude", bad).is_err()) } assert!(read(&h, "other", "aaa").is_err());
        let _ = std::fs::remove_dir_all(&h);
    }
    #[test] fn very_long_lines_are_skipped() { let mut d = vec![b'a'; 17_000_000]; d.extend(b"\nok\n"); let mut r = BufReader::new(&d[..]); let mut b = vec![]; assert!(next(&mut r, &mut b).unwrap() && b.is_empty()); assert!(next(&mut r, &mut b).unwrap() && b == b"ok\n"); assert!(!next(&mut r, &mut b).unwrap()) }
    #[test] #[ignore] fn this_computer() { let t = std::time::Instant::now(); for s in scan(&home()) { println!("{}: {} chats, {} facts, {} projects, {} ms", s.id, s.chats.len(), s.facts.len(), s.projects.len(), t.elapsed().as_millis()); for c in &s.chats { let t = std::time::Instant::now(); match read(&home(), s.id, &c.id) { Ok(r) => println!("  {} said, {} left out, {} KB, {} ms", r.said.len(), r.skipped, r.said.iter().map(|x| x.text.len()).sum::<usize>() / 1000, t.elapsed().as_millis()), Err(e) => println!("  {e}") } } } }
}
