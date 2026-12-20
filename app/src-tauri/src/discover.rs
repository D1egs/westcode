//! Discovery pipeline: index curated GitHub "awesome" lists into a local, de-duplicated, categorized catalog
//! (resources, vault sources, MCP servers), with licence checks, update detection, link checks and MCP audits.
//! Nothing found here is executed or installed; installing an MCP server always needs the user's confirmation.
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::Duration;

pub const SEEDS: &[(&str, &str)] = &[
    ("obsidian-pkm-vault/awesome-obsidian-vault", "vault"), ("connerohnesorge/awesome-vaults", "vault"), ("AwesomeDog/awesome-obsidian", "vault"),
    ("livingdream01/awesome-obsidian-bases", "vault"), ("ajmasia/awesome-obsidian", "vault"),
    ("sindresorhus/awesome", "list"), ("EbookFoundation/free-programming-books#books/free-programming-books-subjects.md", "resource"), ("EbookFoundation/free-programming-books#books/free-programming-books-langs.md", "resource"), ("georgegognadze/awesome-resources", "resource"),
    ("awesome-roblox/awesome-roblox", "resource"), ("FronkonGames/Awesome-Gamedev", "resource"), ("notpresident35/awesome-learn-gamedev", "resource"),
    ("ellisonleao/magictools", "resource"), ("stevinz/awesome-game-engine-dev", "resource"), ("terkelg/awesome-creative-coding", "resource"),
    ("owenob1/awesome-web-shaders", "resource"), ("godotengine/awesome-godot", "resource"), ("michelpereira/awesome-open-source-games", "resource"),
    ("punkpeye/awesome-mcp-servers", "mcp"), ("modelcontextprotocol/servers", "mcp"),
];
/// licences that allow redistributing the content inside a local vault (with attribution)
const OPEN: &[&str] = &["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "Unlicense", "CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-3.0", "MPL-2.0", "GPL-3.0", "AGPL-3.0", "LGPL-3.0", "GPL-2.0"];

fn dir() -> PathBuf { PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()).join(".config").join("westcode") }
pub fn index_file() -> PathBuf { dir().join("discovered.json") }
fn agent() -> ureq::Agent { ureq::AgentBuilder::new().timeout(Duration::from_secs(25)).user_agent("WestCode").build() }
fn gh(path: &str, raw: bool) -> Result<String, String> {
    agent().get(&format!("https://api.github.com/{path}")).set("Accept", if raw { "application/vnd.github.raw" } else { "application/vnd.github+json" })
        .call().map_err(|e| match e { ureq::Error::Status(403, _) | ureq::Error::Status(429, _) => "GitHub rate limit reached, try again in an hour".into(), e => e.to_string() })?
        .into_string().map_err(|e| e.to_string())
}
/// owner/repo from a GitHub URL
fn repo_of(url: &str) -> Option<String> {
    let rest = url.strip_prefix("https://github.com/").or_else(|| url.strip_prefix("http://github.com/"))?;
    let mut p = rest.split(['/', '#', '?']).filter(|s| !s.is_empty());
    let (o, r) = (p.next()?, p.next()?);
    (!["topics", "sponsors", "orgs", "features", "marketplace", "collections"].contains(&o)).then(|| format!("{o}/{}", r.trim_end_matches(".git")))
}
fn norm(url: &str) -> String { url.trim().trim_end_matches('/').trim_start_matches("https://").trim_start_matches("http://").trim_start_matches("www.").to_lowercase() }
fn clean(t: &str) -> String {
    let mut s = String::new(); let mut skip = 0;
    for c in t.chars() { match c { '[' | ']' | '*' | '`' => {}, '(' if s.ends_with(']') => skip += 1, ')' if skip > 0 => skip -= 1, _ if skip > 0 => {}, _ => s.push(c) } }
    s.chars().filter(|c| c.is_alphanumeric() || " -&/+.,'()".contains(*c)).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

/// parse an awesome-list README into entries: first [name](http url) of each list/table line, under the nearest heading
fn md_link(t: &str) -> Option<(String, String, String)> {
    let a = t.find('[')?; let b = a + t[a..].find("](")?; let e = b + 2 + t[b + 2..].find(')')?;
    Some((clean(&t[a + 1..b]), t[b + 2..e].split_whitespace().next().unwrap_or("").to_string(), t[e + 1..].to_string()))
}
fn html_link(t: &str) -> Option<(String, String, String)> {
    let h = t.find("href=\"")? + 6; let he = h + t[h..].find('"')?;
    let c = he + t[he..].find('>')? + 1; let ce = c + t[c..].find("</a>")?;
    Some((clean(&strip_tags(&t[c..ce])), t[h..he].to_string(), t[ce + 4..].to_string()))
}
fn strip_tags(t: &str) -> String { let mut o = String::new(); let mut tag = false; for ch in t.chars() { match ch { '<' => tag = true, '>' => { tag = false; o.push(' ') } _ if !tag => o.push(ch), _ => {} } } o }
pub fn parse(md: &str, seed: &str, kind: &str) -> Vec<Value> {
    let mut cat = String::from("General"); let mut out = vec![];
    for line in md.lines() {
        let t = line.trim();
        if t.starts_with('#') { cat = clean(t.trim_start_matches('#')); continue; }
        let html = t.contains("<a ") && t.contains("href=");
        if !(t.starts_with('-') || t.starts_with('*') || t.starts_with('+') || t.starts_with('|') || t.starts_with("<tr") || t.starts_with("<li") || t.starts_with("<td") || (html && !t.starts_with('<'))) { continue; }
        let (mut name, url, rest) = if let Some((n, u, r)) = md_link(t) { (n, u, r) } else if let Some((n, u, r)) = html_link(t) { (n, u, r) } else { continue };
        // table rows like <td>Name</td><td><a href=..>vault</a>: the first cell is the real name
        if ["vault", "web", "link", "here", "site", "repo", "github", "source"].contains(&name.to_lowercase().as_str()) {
            if let Some(c) = t.find("<td>").map(|i| i + 4) { if let Some(e) = t[c..].find("</td>") { name = clean(&t[c..c + e]); } }
        }
        if name.is_empty() || !url.starts_with("http") || url.contains("shields.io") || url.contains("badge") || ["contents", "back to top"].contains(&name.to_lowercase().as_str()) { continue; }
        let desc: String = clean(&strip_tags(rest.trim_start_matches([' ', '-', '–', '—', ':', '|'])));
        let kind = if kind == "list" { if repo_of(&url).is_some() { "list" } else { "resource" } } else { kind };
        out.push(json!({"name": name, "url": url, "desc": desc.chars().take(220).collect::<String>(), "category": cat, "seed": seed, "kind": kind, "repo": repo_of(&url)}));
    }
    out
}

fn load() -> Value { std::fs::read_to_string(index_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({"sources": {}, "entries": []})) }

/// index (or refresh) the seed lists plus any lists the user added; only re-downloads lists that changed upstream
#[tauri::command]
pub async fn discover_sync(extra: Vec<(String, String)>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut idx = load();
        let mut seeds: Vec<(String, String)> = SEEDS.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
        for e in extra { if !seeds.iter().any(|s| s.0.eq_ignore_ascii_case(&e.0)) { seeds.push(e); } }
        let mut entries: Vec<Value> = idx["entries"].as_array().cloned().unwrap_or_default();
        let mut report = vec![];
        for (repo, kind) in seeds {
            let (base, file) = repo.split_once('#').map_or((repo.as_str(), None), |(a, b)| (a, Some(b)));
            let meta: Value = match gh(&format!("repos/{base}"), false).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string())) { Ok(m) => m, Err(e) => { report.push(json!({"repo": repo, "error": e})); if e.contains("rate limit") { break; } continue; } };
            let pushed = meta["pushed_at"].as_str().unwrap_or("").to_string();
            let known = idx["sources"][&repo]["pushed_at"].as_str() == Some(pushed.as_str());
            if known { report.push(json!({"repo": repo, "status": "up to date"})); continue; }
            let md = match gh(&file.map_or(format!("repos/{base}/readme"), |f| format!("repos/{base}/contents/{f}")), true) { Ok(t) => t, Err(e) => { report.push(json!({"repo": repo, "error": e})); continue; } };
            let found = parse(&md, &repo, &kind);
            entries.retain(|e| e["seed"].as_str() != Some(repo.as_str()));
            report.push(json!({"repo": repo, "status": if idx["sources"][&repo].is_null() { "indexed" } else { "updated" }, "entries": found.len()}));
            entries.extend(found);
            idx["sources"][&repo] = json!({"kind": kind, "pushed_at": pushed, "license": meta["license"]["spdx_id"], "stars": meta["stargazers_count"], "branch": meta["default_branch"], "fetched": now()});
        }
        // de-duplicate by URL across all lists (keep the first, remember every list that mentions it)
        let mut seen: HashMap<String, usize> = HashMap::new(); let mut uniq: Vec<Value> = vec![];
        for e in entries { let k = norm(e["url"].as_str().unwrap_or(""));
            if let Some(&i) = seen.get(&k) { let s = e["seed"].clone(); let a = uniq[i]["also"].as_array().cloned().unwrap_or_default(); if !a.contains(&s) && uniq[i]["seed"] != s { uniq[i]["also"] = json!([a, vec![s]].concat()); } }
            else { seen.insert(k, uniq.len()); uniq.push(e); } }
        idx["entries"] = json!(uniq);
        std::fs::create_dir_all(dir()).map_err(|e| e.to_string())?;
        std::fs::write(index_file(), idx.to_string()).map_err(|e| e.to_string())?;
        Ok(json!({"report": report, "total": idx["entries"].as_array().map_or(0, |a| a.len())}))
    }).await.map_err(|e| e.to_string())?
}
fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs()) }

#[tauri::command]
pub async fn discover_index() -> Value { tauri::async_runtime::spawn_blocking(load).await.unwrap_or(json!({"sources": {}, "entries": []})) }

/// licence, activity and size of a repository; `open` says whether its content may be imported into a vault
pub fn repo_info(repo: &str) -> Result<Value, String> {
    let m: Value = serde_json::from_str(&gh(&format!("repos/{repo}"), false)?).map_err(|e| e.to_string())?;
    let lic = m["license"]["spdx_id"].as_str().unwrap_or("NOASSERTION").to_string();
    Ok(json!({"repo": repo, "license": lic, "open": OPEN.contains(&lic.as_str()), "branch": m["default_branch"], "archived": m["archived"], "stars": m["stargazers_count"], "pushed_at": m["pushed_at"], "size_kb": m["size"], "description": m["description"]}))
}
#[tauri::command]
pub async fn discover_repo(repo: String) -> Result<Value, String> { tauri::async_runtime::spawn_blocking(move || repo_info(&repo)).await.map_err(|e| e.to_string())? }

/// check that links still resolve (HEAD, then GET on 405); returns url -> ok
#[tauri::command]
pub async fn discover_check_links(urls: Vec<String>) -> Result<HashMap<String, bool>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let a = ureq::AgentBuilder::new().timeout(Duration::from_secs(8)).user_agent("WestCode").redirects(5).build();
        Ok(urls.into_iter().take(40).map(|u| { let ok = match a.head(&u).call() { Ok(_) => true, Err(ureq::Error::Status(405, _)) => a.get(&u).call().is_ok(), Err(ureq::Error::Status(403 | 429, _)) => true, Err(ureq::Error::Status(c, _)) => c < 400, Err(_) => false }; (u, ok) }).collect())
    }).await.map_err(|e| e.to_string())?
}

/// security review of an MCP server repository before the user decides to install it. Reads metadata and manifests only; runs nothing.
#[tauri::command]
pub async fn mcp_audit(repo: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let info = repo_info(&repo)?;
        let readme = gh(&format!("repos/{repo}/readme"), true).unwrap_or_default();
        let pkg: Value = gh(&format!("repos/{repo}/contents/package.json"), true).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
        let mut flags: Vec<String> = vec![];
        if info["archived"] == true { flags.push("Repository is archived (unmaintained).".into()); }
        if !info["open"].as_bool().unwrap_or(false) { flags.push(format!("Licence: {} (not a recognized open licence).", info["license"].as_str().unwrap_or("?"))); }
        if info["stars"].as_u64().unwrap_or(0) < 20 { flags.push("Few stars: little community review.".into()); }
        for s in ["preinstall", "install", "postinstall"] { if let Some(c) = pkg["scripts"][s].as_str() { flags.push(format!("npm {s} script runs on install: {c}")); } }
        let low = readme.to_lowercase();
        for (w, msg) in [("api_key", "Needs an API key (kept in its env, never shared)."), ("--allow-write", "Can write files."), ("exec", "Can run commands."), ("sudo", "Mentions sudo/admin rights.")] { if low.contains(w) { flags.push(msg.into()); } }
        // propose a launch command from the README; the user reviews and confirms it
        let mut cmd: Option<Vec<String>> = None;
        for line in readme.lines() { let t = line.trim().trim_matches('`').trim_start_matches("$ ");
            for p in ["npx -y ", "npx ", "uvx ", "docker run "] { if let Some(i) = t.find(p) { let c: Vec<String> = t[i..].split_whitespace().map(|s| s.trim_matches(['"', '\'', ',']).to_string()).filter(|s| !s.is_empty()).collect(); if c.len() >= 2 && c.len() <= 10 { cmd = Some(c); } break; } }
            if cmd.is_some() { break; } }
        let remote = readme.split(|c: char| c.is_whitespace() || c == '"' || c == '`' || c == '(' || c == ')').find(|w| w.starts_with("https://") && (w.ends_with("/mcp") || w.ends_with("/sse")) ).map(String::from);
        Ok(json!({"info": info, "flags": flags, "command": cmd, "remote": remote, "package": pkg["name"]}))
    }).await.map_err(|e| e.to_string())?
}

/// for the knowledge MCP server
pub fn search(q: &str, kind: Option<&str>) -> Value {
    let ws: Vec<String> = q.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() > 1).map(String::from).collect();
    let idx = load(); let mut hits: Vec<(usize, Value)> = vec![];
    let mut dedup = HashSet::new();
    for e in idx["entries"].as_array().into_iter().flatten() {
        if let Some(k) = kind { if e["kind"].as_str() != Some(k) { continue; } }
        let name = e["name"].as_str().unwrap_or("").to_lowercase(); let rest = format!("{} {}", e["desc"], e["category"]).to_lowercase();
        let s: usize = ws.iter().map(|w| name.contains(w.as_str()) as usize * 4 + rest.matches(w.as_str()).count().min(3)).sum();
        if s > 0 && dedup.insert(e["url"].to_string()) { hits.push((s, e.clone())); }
    }
    hits.sort_by(|a, b| b.0.cmp(&a.0));
    json!(hits.into_iter().take(12).map(|(_, e)| json!({"name": e["name"], "url": e["url"], "desc": e["desc"], "category": e["category"], "kind": e["kind"], "from": e["seed"]})).collect::<Vec<_>>())
}
