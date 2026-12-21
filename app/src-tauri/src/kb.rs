//! WestCode's own MCP server (run as `WestCode.exe --mcp`): lets any agent search the installed skills,
//! the knowledge vaults, the curated resources and a project's code, returning only small relevant pieces.
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

fn home() -> PathBuf { PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()) }
fn skills_dir() -> PathBuf { home().join(".config").join("opencode").join("skill") }
fn res_file() -> PathBuf { home().join(".config").join("westcode").join("resources.json") }
fn vaults_dir() -> PathBuf { crate::apps::docs_dir_cached().unwrap_or_else(|_| home().join("Documents")).join("WestCode Vaults") }

/// the app keeps a copy of its resource list on disk for the MCP server
#[tauri::command]
pub fn kb_save_resources(json: String) -> Result<(), String> {
    let f = res_file();
    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    std::fs::write(f, json).map_err(|e| e.to_string())
}

fn words(q: &str) -> Vec<String> { q.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() > 1).map(String::from).collect() }
fn score(text: &str, ws: &[String]) -> usize { let t = text.to_lowercase(); ws.iter().map(|w| t.matches(w.as_str()).count().min(5)).sum() }
fn md_files(root: &Path) -> Vec<PathBuf> {
    let mut out = vec![]; let mut st = vec![root.to_path_buf()];
    while let Some(d) = st.pop() { if let Ok(rd) = std::fs::read_dir(&d) { for e in rd.flatten() { let p = e.path();
        if p.is_symlink() { continue; }
        if p.is_dir() { if !p.file_name().map_or(true, |n| n.to_string_lossy().starts_with('.')) { st.push(p); } }
        else if p.extension().map_or(false, |x| x == "md") { out.push(p); } } } }
    out
}
/// a short snippet around the first matching word
fn snippet(text: &str, ws: &[String]) -> String {
    // find the first matching word line by line on the original text, so byte offsets stay valid
    let at = text.char_indices().find(|(i, _)| { let rest = &text[*i..]; ws.iter().any(|w| rest.get(..w.len()).map_or(false, |s| s.eq_ignore_ascii_case(w))) }).map_or(0, |(i, _)| i);
    let start = text[..at].char_indices().rev().nth(120).map_or(0, |(i, _)| i);
    text[start..].chars().take(320).collect::<String>().replace('\n', " ")
}
fn inside(base: &Path, p: &Path) -> bool { p.canonicalize().ok().zip(base.canonicalize().ok()).map_or(false, |(p, b)| p.starts_with(b)) }

fn skill_search(q: &str) -> Value {
    let ws = words(q);
    let mut hits: Vec<(usize, String, String)> = std::fs::read_dir(skills_dir()).into_iter().flatten().flatten().filter_map(|e| {
        let name = e.file_name().to_string_lossy().to_string();
        let t = std::fs::read_to_string(e.path().join("SKILL.md")).ok()?;
        let desc = t.lines().find_map(|l| l.strip_prefix("description:")).unwrap_or("").trim().to_string();
        let s = score(&name.replace('-', " "), &ws) * 4 + score(&desc, &ws) * 2 + score(&t, &ws).min(10);
        (s > 0).then_some((s, name, desc))
    }).collect();
    hits.sort_by(|a, b| b.0.cmp(&a.0));
    json!(hits.into_iter().take(8).map(|(_, n, d)| json!({"name": n, "description": d})).collect::<Vec<_>>())
}
// Favour a note covering the whole query over repeated hits on a single term.
fn vault_score(path: &str, body: &str, terms: &[String]) -> usize {
    let path = path.to_lowercase();
    let body = body.to_lowercase();
    let mut matched = 0;
    let mut rank = 0;
    for term in terms {
        let title = path.contains(term);
        let count = body.matches(term).take(5).count();
        if title || count > 0 {
            matched += 1;
            rank += if title { 8 } else { 0 } + count;
        }
    }
    matched * (terms.len() * 13 + 1) + rank
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn coverage_beats_repetition() {
        let terms = words("SolidJS rendering");
        assert!(vault_score("ui.md", "SolidJS rendering", &terms) >
                vault_score("rendering.md", &"rendering ".repeat(80), &terms));
        assert_eq!(vault_score("other.md", "unrelated", &terms), 0);
    }
    #[test]
    fn unicode_snippet() {
        assert!(snippet(&format!("{}target", "🔎".repeat(200)), &words("target")).contains("target"));
    }
}
fn vault_search(q: &str, vault: Option<&str>) -> Value {
    let mut ws = words(q); ws.sort(); ws.dedup();
    if ws.is_empty() { return json!([]); }
    let root = vaults_dir();
    let mut hits = vec![];
    for f in md_files(&root) {
        let rel = f.strip_prefix(&root).unwrap_or(&f).to_string_lossy().to_string();
        if let Some(v) = vault { if !v.is_empty() && rel.split(['/', '\\']).next().unwrap_or("").to_lowercase() != v.to_lowercase() { continue; } }
        let Ok(t) = std::fs::read_to_string(&f) else { continue };
        let s = vault_score(&rel, &t, &ws);
        if s > 0 {
            let at = hits.partition_point(|(rank, _, _)| *rank >= s);
            if at < 10 {
                hits.insert(at, (s, rel, snippet(&t, &ws)));
                hits.truncate(10);
            }
        }
    }
    hits.sort_by(|a, b| b.0.cmp(&a.0));
    json!(hits.into_iter().take(10).map(|(_, p, s)| json!({"path": p, "snippet": s})).collect::<Vec<_>>())
}
fn resource_search(q: &str, kind: Option<&str>) -> Value {
    let ws = words(q);
    let list: Vec<Value> = std::fs::read_to_string(res_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let mut hits: Vec<(usize, Value)> = list.into_iter().filter(|r| kind.map_or(true, |k| r["kind"].as_str().map_or(false, |x| x.eq_ignore_ascii_case(k))))
        .map(|r| (score(&r.to_string(), &ws), r)).filter(|(s, _)| *s > 0 || ws.is_empty()).collect();
    hits.sort_by(|a, b| b.0.cmp(&a.0));
    json!(hits.into_iter().take(10).map(|(_, r)| r).collect::<Vec<_>>())
}
fn code_search(q: &str, dir: &str) -> Result<Value, String> {
    let root = PathBuf::from(dir); if !root.is_dir() { return Err("folder not found".into()); }
    let ws = words(q); let mut hits = vec![];
    for e in ignore::WalkBuilder::new(&root).build().flatten() {
        let p = e.path(); if !p.is_file() || p.metadata().map_or(true, |m| m.len() > 400_000) { continue; }
        let Ok(t) = std::fs::read_to_string(p) else { continue };
        for (i, line) in t.lines().enumerate() {
            let s = score(line, &ws); if s == 0 { continue; }
            let at = hits.partition_point(|(rank, _, _)| *rank >= s);
            if at >= 25 { continue; }
            hits.insert(at, (s, format!("{}:{}", p.strip_prefix(&root).unwrap_or(p).display(), i + 1), line.trim().chars().take(200).collect::<String>()));
            hits.truncate(25);
        }
    }
    hits.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(json!(hits.into_iter().take(25).map(|(_, at, l)| json!({"at": at, "line": l})).collect::<Vec<_>>()))
}
fn project_overview(dir: &str) -> Result<Value, String> {
    let root = PathBuf::from(dir); if !root.is_dir() { return Err("folder not found".into()); }
    let mut ext: std::collections::BTreeMap<String, usize> = Default::default(); let mut files = 0;
    for e in ignore::WalkBuilder::new(&root).build().flatten() { if e.path().is_file() { files += 1; *ext.entry(e.path().extension().map_or("(none)".into(), |x| x.to_string_lossy().to_string())).or_default() += 1; } }
    let top: Vec<String> = std::fs::read_dir(&root).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().to_string()).filter(|n| !n.starts_with('.') || n == ".westcode").collect();
    let markers: Vec<&str> = ["package.json", "Cargo.toml", "pyproject.toml", "go.mod", "default.project.json", "project.godot", "*.uproject", "ProjectSettings", "README.md", "AGENTS.md", ".westcode/notes.md"].into_iter().filter(|m| root.join(m).exists()).collect();
    let mut ext: Vec<_> = ext.into_iter().collect(); ext.sort_by(|a, b| b.1.cmp(&a.1));
    Ok(json!({"files": files, "top_level": top, "markers": markers, "file_types": ext.into_iter().take(12).collect::<Vec<_>>(),
        "notes": std::fs::read_to_string(root.join(".westcode").join("notes.md")).ok().map(|t| t.chars().take(3000).collect::<String>())}))
}

fn tools() -> Value {
    let t = |n: &str, d: &str, props: Value, req: &[&str]| json!({"name": n, "description": d, "inputSchema": {"type": "object", "properties": props, "required": req}});
    let s = |d: &str| json!({"type": "string", "description": d});
    json!([
        t("skill_search", "Find WestCode skills that fit a task. Returns names and descriptions; load the best ones with your skill tool.", json!({"query": s("the task in a few words")}), &["query"]),
        t("vault_search", "Search the knowledge vaults (WestCode Vaults) for notes about a topic. Returns paths with short snippets; read only the notes you need with vault_read.", json!({"query": s("topic"), "vault": s("optional vault name to limit the search")}), &["query"]),
        t("vault_read", "Read one vault note by the path vault_search returned.", json!({"path": s("note path relative to WestCode Vaults")}), &["path"]),
        t("resource_search", "Find curated free resources (icons, 3D models, textures, fonts, audio, UI kits, docs, tools) with licence and how to use them.", json!({"query": s("what you need"), "kind": s("optional category, e.g. Icons, 3D models, Textures, Docs")}), &["query"]),
        t("discover_search", "Search WestCode's index of curated awesome lists (thousands of libraries, tools, assets, tutorials, vault sources and MCP servers) with source attribution.", json!({"query": s("what you need"), "kind": s("optional: resource, vault, mcp, list")}), &["query"]),
        t("code_search", "Search a project's code (respects .gitignore). Returns the best matching lines as file:line.", json!({"query": s("identifiers or words"), "folder": s("absolute project folder")}), &["query", "folder"]),
        t("project_overview", "Summarize a project folder: size, file types, top-level items, build markers and its .westcode/notes.md.", json!({"folder": s("absolute project folder")}), &["folder"]),
    ])
}

fn call(name: &str, a: &Value) -> Result<Value, String> {
    let g = |k: &str| a[k].as_str().unwrap_or("").to_string();
    match name {
        "skill_search" => Ok(skill_search(&g("query"))),
        "vault_search" => Ok(vault_search(&g("query"), a["vault"].as_str())),
        "vault_read" => {
            let p = vaults_dir().join(g("path"));
            if !inside(&vaults_dir(), &p) { return Err("note not found".into()); }
            std::fs::read_to_string(&p).map(|t| json!(t.chars().take(20000).collect::<String>())).map_err(|_| "note not found".into())
        }
        "resource_search" => Ok(resource_search(&g("query"), a["kind"].as_str())),
        "discover_search" => Ok(crate::discover::search(&g("query"), a["kind"].as_str())),
        "code_search" => code_search(&g("query"), &g("folder")),
        "project_overview" => project_overview(&g("folder")),
        _ => Err(format!("unknown tool {name}")),
    }
}

/// stdio JSON-RPC loop (newline-delimited, MCP 2025-06-18)
pub fn serve() {
    let stdin = std::io::stdin(); let mut out = std::io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let Ok(m) = serde_json::from_str::<Value>(&line) else { continue };
        let Some(id) = m.get("id").cloned() else { continue }; // notifications need no answer
        let result = match m["method"].as_str().unwrap_or("") {
            "initialize" => Ok(json!({"protocolVersion": m["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"), "capabilities": {"tools": {}},
                "serverInfo": {"name": "westcode", "version": env!("CARGO_PKG_VERSION")},
                "instructions": "WestCode knowledge: search skills, vault notes and resources before deep work; read only what you need."})),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({"tools": tools()})),
            "tools/call" => Ok(match call(m["params"]["name"].as_str().unwrap_or(""), &m["params"]["arguments"]) {
                Ok(v) => json!({"content": [{"type": "text", "text": if v.is_string() { v.as_str().unwrap().to_string() } else { v.to_string() }}]}),
                Err(e) => json!({"content": [{"type": "text", "text": e}], "isError": true}),
            }),
            other => Err(json!({"code": -32601, "message": format!("method not found: {other}")})),
        };
        let msg = match result { Ok(r) => json!({"jsonrpc": "2.0", "id": id, "result": r}), Err(e) => json!({"jsonrpc": "2.0", "id": id, "error": e}) };
        let _ = writeln!(out, "{msg}"); let _ = out.flush();
    }
}

/// command line for registering WestCode's own MCP server with the engine
#[tauri::command]
pub fn kb_exe() -> Result<String, String> { std::env::current_exe().map(|p| p.display().to_string()).map_err(|e| e.to_string()) }
