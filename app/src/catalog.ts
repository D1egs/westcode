import { PRO_SKILLS, SKILL_UPGRADES } from './skillsPro';
import { MORE_MCPS, SOURCE_VAULTS, MORE_RESOURCES } from './catalogMore';
// Prebuilt skills (SKILL.md files the engine loads by itself) and MCP servers you can add in one click.
const sk = (name: string, description: string, body: string) => ({ name, description, body: `---\nname: ${name}\ndescription: ${description}\n---\n\n${body.trim()}\n` });

export const SKILLS = [
  sk('work-like-a-pro', 'How to do any non-trivial coding task reliably: understand, plan, change in small steps, verify every step. Use for every task bigger than a one-line answer.', `
# Working reliably
1. Understand first. Read the files involved before changing them. Never guess a file's contents, an API or a path: look it up.
2. Write a short plan (3-7 steps) with the todo tool. Keep exactly one step in progress.
3. Change in small steps. After each edit, re-read the changed part and check it does what you meant.
4. Verify for real: run the code, the build or the tests, and read the output. A step is done only when you saw it work.
5. When something fails, read the whole error, find the cause, fix that. Do not retry the same thing unchanged.
6. Do not stop early. Finish every step of the plan, then check the original request again for anything missed.
7. End with a short report: what changed (files), how you verified it, and anything not done.`),
  sk('game-dev', 'Build a complete browser game (canvas or three.js) that runs, plays well and is tested by looking at it. Use for any game request.', `
# Browser game workflow
1. Pick the smallest stack that fits: one canvas file for 2D, three.js (ES module from a CDN or npm) for 3D. No framework unless asked.
2. Lay out: index.html, style.css, game.js (or src/ modules). Keep game state in one object; separate update(dt) and render().
3. Build the core loop first and make it playable: input, movement, collision, a win and a lose state, restart. Then add juice: particles, screen shake, sound, UI.
4. Serve it over http (python -m http.server or npx serve), never file://, because ES modules need it.
5. Test by looking: open it with the browser tools (playwright or chrome-devtools), take a screenshot, read the console for errors, press keys, screenshot again. Fix what you see, not what you assume.
6. Finish with: how to run it, the controls, and what you verified.`),
  sk('web-app', 'Build a full-stack web app end to end: frontend, API, database, run and verify. Use for apps, dashboards and sites with data.', `
# Full-stack app workflow
1. Read the folder first. Reuse its stack; otherwise pick Vite + TypeScript for the frontend and a small Node or Python API, SQLite for data.
2. Write the data model, then the API routes, then the UI. Validate input on the server.
3. Add a seed script so the app has data on first run.
4. Run it. Hit each API route once (curl or fetch) and fix errors before touching the UI.
5. Open the UI with the browser tools, click through the main flow, screenshot it, read the console. Fix layout and errors you see.
6. Finish with: how to start it, the URLs, and what you checked.`),
  sk('visual-check', 'Look at a running page or app with the browser or computer tools, find visual problems and fix them. Use after any UI change.', `
# Visual check loop
1. Open the page (browser tools) or the app window (computer tools: screenshot first).
2. Screenshot at desktop size, then at 375px wide.
3. List concrete problems: overflow, overlap, unreadable contrast, misaligned edges, broken images, console errors.
4. Fix them in the code, reload, screenshot again. Repeat until the list is empty.
5. Report what changed with before and after observations.`),
  sk('debug', 'Find and fix the root cause of a bug: reproduce, isolate, fix, verify. Use when something is broken or throws.', `
# Debugging
1. Reproduce it with one command or one set of steps. Write the exact error down.
2. Read the stack trace from the top frame in this project's code.
3. Form one hypothesis, test it with a log, a breakpoint or a tiny script. Discard it if the test says no.
4. Fix the cause, not the symptom. Keep the change small.
5. Re-run the reproduction and any related tests. Say what you ran and what it printed.`),
  sk('write-tests', 'Add tests that prove a change works, using the project test runner. Use when asked for tests or before risky changes.', `
# Writing tests
1. Find the existing runner and test style (package.json scripts, pytest, cargo test). Follow it.
2. Test behaviour, not implementation: inputs, outputs, edge cases, one failure case.
3. Run the tests. A new test must fail without the change and pass with it when that is practical.
4. Report the command and the pass/fail count.`),
  sk('git-commit', 'Make clean git commits: review the diff, group changes, write clear messages. Use when asked to commit.', `
# Committing
1. git status and git diff. Never commit secrets, .env files or build output.
2. Group related changes; one commit per purpose.
3. Message: a short imperative subject (under 60 characters), a blank line, then why the change was made.
4. Do not push unless asked.`),
  sk('subagent-team', 'Split a large task across several WestCode subagents that message each other. Use for big builds with separate parts.', `
# Working as a team
- Split by part (frontend, backend, tests) or by role (Architect plans, Builder builds, Reviewer checks, Tester tests).
- Message a teammate with a line on its own: @Reviewer: please check the auth change. @Team: reaches everyone.
- Share decisions early (file names, APIs, data shapes) so others build against the same plan.
- When you finish, give a short result: what you changed, where, and what is left.`),
];

export type McpEntry = { id: string; name: string; note: string; icon: string; entry: Record<string, unknown>; resolve?: 'studio' | 'self' };
const npx = (...a: string[]) => ({ type: 'local', command: ['cmd', '/c', 'npx', '-y', ...a], enabled: true });
const remote = (url: string) => ({ type: 'remote', url, enabled: true });
export const MCPS: McpEntry[] = [
  { id: 'roblox-studio', name: 'Roblox Studio', note: 'Build in Studio: read and edit the place, run Luau, play-test. Uses the MCP server that ships with Studio.', icon: 'roblox.com', entry: { type: 'local', enabled: true }, resolve: 'studio' },
  { id: 'playwright', name: 'Playwright', note: 'Drive a real browser: open pages, click, type, screenshot.', icon: 'playwright.dev', entry: npx('@playwright/mcp@latest') },
  { id: 'context7', name: 'Context7', note: 'Up-to-date docs and examples for thousands of libraries.', icon: 'context7.com', entry: remote('https://mcp.context7.com/mcp') },
  { id: 'github', name: 'GitHub', note: 'Issues, pull requests, code search. Signs in with GitHub.', icon: 'github.com', entry: remote('https://api.githubcopilot.com/mcp/') },
  { id: 'memory', name: 'Memory', note: 'A local knowledge graph the agent can remember facts in.', icon: 'modelcontextprotocol.io', entry: npx('@modelcontextprotocol/server-memory') },
  { id: 'sequential-thinking', name: 'Sequential thinking', note: 'Step-by-step reasoning for hard problems.', icon: 'modelcontextprotocol.io', entry: npx('@modelcontextprotocol/server-sequential-thinking') },
  { id: 'supabase', name: 'Supabase', note: 'Databases, tables, SQL and edge functions. Signs in with Supabase.', icon: 'supabase.com', entry: remote('https://mcp.supabase.com/mcp') },
  { id: 'figma', name: 'Figma', note: 'Read designs and turn them into code. Signs in with Figma.', icon: 'figma.com', entry: remote('https://mcp.figma.com/mcp') },
  { id: 'linear', name: 'Linear', note: 'Issues and projects. Signs in with Linear.', icon: 'linear.app', entry: remote('https://mcp.linear.app/mcp') },
  { id: 'blender', name: 'Blender', note: 'Model and render in Blender. Needs Blender with the MCP add-on and uv.', icon: 'blender.org', entry: { type: 'local', command: ['cmd', '/c', 'uvx', 'blender-mcp'], enabled: true } },
];

/* ---------- more skills ---------- */
SKILLS.push(
  sk('roblox-game', 'Build Roblox experiences in Studio: server-authoritative scripts, RemoteEvents with validation, DataStores that never lose data, UI that works on phones. Use for any Roblox or Luau task.', `
# Roblox workflow
1. Read the place first (Studio MCP: list the tree, read scripts) before changing anything.
2. Server owns the truth: never trust the client. Validate every RemoteEvent argument (type, range, rate).
3. Data: one DataStore key per player (UserId), pcall + retry, save on leave and on BindToClose, session-lock.
4. UI: scale-based sizes, UIAspectRatioConstraint, test at phone size.
5. Play-test in Studio, read the Output, fix errors, repeat. Report what you tested.`),
  sk('frontend-design', 'Make interfaces look designed, not generated: spacing scale, type scale, one accent, real states. Use when building or restyling any UI.', `
# Frontend design
- 4/8px spacing scale; consistent radii; one accent colour; neutral greys for the rest.
- Type: one family, 3-4 sizes, weights 400/500/600 only.
- Every control has hover, focus-visible, active, disabled and loading states.
- Empty states, error states and long-text overflow handled.
- Check at 375px and 1440px with a screenshot before calling it done.`),
  sk('api-design', 'Design clean HTTP/JSON APIs: resources, status codes, validation, errors, pagination. Use when adding or changing endpoints.', `
# API design
- Nouns for resources, verbs from HTTP methods. Plural collections.
- Validate input at the edge; return 400 with a clear field error.
- 401 vs 403 vs 404 used correctly; never leak stack traces.
- Paginate lists (limit + cursor). Version breaking changes.
- Write one request example per endpoint and run it.`),
  sk('database', 'Model data and write safe migrations and queries (SQLite, Postgres, Supabase). Use for schemas, migrations and slow queries.', `
# Databases
- Model from the queries you need. Primary keys, foreign keys, NOT NULL where true.
- Migrations are forward-only files; never edit an applied one.
- Index columns used in WHERE/JOIN/ORDER BY; check with EXPLAIN.
- Parameterised queries only. Row-level security for anything user-facing.`),
  sk('security-review', 'Review code for security holes: injection, auth, secrets, unsafe input, dependencies. Use before shipping or when asked to audit.', `
# Security review
Check: injection (SQL, shell, HTML), authentication and authorisation on every route, secrets in code or logs, unsafe deserialisation, path traversal, SSRF, outdated dependencies. For each finding give file:line, impact, and the smallest fix.`),
  sk('performance', 'Find and fix real performance problems by measuring first. Use for slow pages, lag, memory growth.', `
# Performance
1. Measure before changing (profiler, timings, bundle size).
2. Fix the biggest cost first; one change at a time; measure again.
3. Common wins: avoid repeated work in loops, cache, paginate, lazy-load, debounce, fewer re-renders.`),
  sk('docs-writer', 'Write READMEs and docs people can follow: what it is, install, run, configure, troubleshoot. Use when asked for docs.', `
# Docs
Order: one-line what and why, quick start that works when pasted, configuration table, common errors with fixes. Test every command you document.`),
  sk('obsidian-notes', 'Read and write an Obsidian vault well: wikilinks, frontmatter, tags, one idea per note. Use when working in a connected vault.', `
# Obsidian
- Link with [[Note name]]; add a short frontmatter (tags, created).
- One topic per note; link related notes instead of duplicating.
- Never delete or rename notes without being asked; append instead of rewriting.`),
  sk('blender-3d', 'Model, texture and render in Blender through its MCP: build with bpy, check with a screenshot, keep scale real. Use for 3D assets.', `
# Blender
- Work in metres; apply scale before export.
- Build blockout first, then detail; check with a render or viewport screenshot each step.
- Name objects and materials; export FBX/GLB with the target engine's axis settings.`),
  sk('deploy', 'Ship a web app: build, env vars, hosting (Vercel, Netlify, Cloudflare, GitHub Pages), and a smoke test after deploy.', `
# Deploying
1. Build locally and fix warnings that matter.
2. List every env var; never commit secrets.
3. Deploy, then open the live URL and click the main flow. Report the URL and what you checked.`),
  sk('research', 'Research a question with web tools: several sources, cite them, separate facts from guesses.', `
# Research
Search more than one source, prefer official docs, note dates, cite URLs, and say clearly what is unverified.`),
  sk('refactor-safely', 'Restructure code without changing behaviour: tests first, small moves, run tests after each step.', `
# Safe refactors
Get tests passing first (add some if missing). Make one structural change at a time and re-run. Do not mix refactors with behaviour changes.`),
);

/* ---------- more MCP servers (real, published) ---------- */
const uvx = (...a: string[]) => ({ type: 'local', command: ['cmd', '/c', 'uvx', ...a], enabled: true });
MCPS.push(
  { id: 'fetch', name: 'Fetch', note: 'Read any web page as clean text.', icon: 'modelcontextprotocol.io', entry: uvx('mcp-server-fetch') },
  { id: 'git', name: 'Git', note: 'Log, diff, blame and branches for a repo.', icon: 'git-scm.com', entry: uvx('mcp-server-git') },
  { id: 'time', name: 'Time', note: 'Current time and timezone conversion.', icon: 'modelcontextprotocol.io', entry: uvx('mcp-server-time') },
  { id: 'chrome-devtools', name: 'Chrome DevTools', note: 'Inspect pages: console, network, performance traces.', icon: 'developer.chrome.com', entry: npx('chrome-devtools-mcp@latest') },
  { id: 'deepwiki', name: 'DeepWiki', note: 'Ask questions about any public GitHub repo.', icon: 'deepwiki.com', entry: remote('https://mcp.deepwiki.com/mcp') },
  { id: 'exa', name: 'Exa search', note: 'Web and code search built for agents.', icon: 'exa.ai', entry: remote('https://mcp.exa.ai/mcp') },
  { id: 'huggingface', name: 'Hugging Face', note: 'Search models, datasets and Spaces.', icon: 'huggingface.co', entry: remote('https://huggingface.co/mcp') },
  { id: 'cloudflare-docs', name: 'Cloudflare docs', note: 'Search Cloudflare developer docs.', icon: 'cloudflare.com', entry: remote('https://docs.mcp.cloudflare.com/mcp') },
  { id: 'vercel', name: 'Vercel', note: 'Projects, deployments and logs. Signs in with Vercel.', icon: 'vercel.com', entry: remote('https://mcp.vercel.com') },
  { id: 'notion', name: 'Notion', note: 'Read and write pages and databases. Signs in with Notion.', icon: 'notion.so', entry: remote('https://mcp.notion.com/mcp') },
  { id: 'sentry', name: 'Sentry', note: 'Errors and issues from your apps. Signs in with Sentry.', icon: 'sentry.io', entry: remote('https://mcp.sentry.dev/mcp') },
  { id: 'stripe', name: 'Stripe', note: 'Payments, customers and products. Signs in with Stripe.', icon: 'stripe.com', entry: remote('https://mcp.stripe.com') },
  { id: 'atlassian', name: 'Jira & Confluence', note: 'Issues and docs. Signs in with Atlassian.', icon: 'atlassian.com', entry: remote('https://mcp.atlassian.com/v1/sse') },
  { id: 'asana', name: 'Asana', note: 'Tasks and projects. Signs in with Asana.', icon: 'asana.com', entry: remote('https://mcp.asana.com/sse') },
  { id: 'puppeteer', name: 'Puppeteer', note: 'Headless Chrome automation and screenshots.', icon: 'pptr.dev', entry: npx('@modelcontextprotocol/server-puppeteer') },
);

/* ---------- vault templates: create a starter Obsidian vault, then connect it ---------- */
export type VaultTpl = { id: string; name: string; note: string; icon: string; files: [string, string][]; src?: { repo: string; branch: string; sub: string; license: string } };
const md = (title: string, body: string) => `---\ntags: [westcode]\n---\n# ${title}\n\n${body.trim()}\n`;
export const VAULTS: VaultTpl[] = [
  { id: 'game-design', name: 'Game Design Bible', note: 'Pitch, core loop, systems, economy, levels and a changelog.', icon: 'Gamepad2', files: [
    ['Home.md', md('Game Design Bible', 'Start here.\n\n- [[Pitch]]\n- [[Core Loop]]\n- [[Systems]]\n- [[Economy]]\n- [[Levels]]\n- [[Changelog]]')],
    ['Pitch.md', md('Pitch', 'One sentence: what the player does and why it is fun.\n\n## Audience\n\n## Unique hook')],
    ['Core Loop.md', md('Core Loop', '1. Do\n2. Earn\n3. Upgrade\n4. Repeat with a twist')],
    ['Systems.md', md('Systems', '| System | Owner | Status |\n|---|---|---|')],
    ['Economy.md', md('Economy', '## Currencies\n\n## Sinks and sources\n\n## Prices')],
    ['Levels.md', md('Levels', '## Level list\n')],
    ['Changelog.md', md('Changelog', '')]] },
  { id: 'roblox', name: 'Roblox Game Wiki', note: 'Scripts map, remotes, DataStore schema, monetization and live-ops notes.', icon: 'Box', files: [
    ['Home.md', md('Roblox Game Wiki', '- [[Scripts Map]]\n- [[Remotes]]\n- [[Data Schema]]\n- [[Monetization]]\n- [[Live Ops]]')],
    ['Scripts Map.md', md('Scripts Map', '## ServerScriptService\n\n## ReplicatedStorage\n\n## StarterPlayerScripts')],
    ['Remotes.md', md('Remotes', '| Remote | Direction | Args | Server checks |\n|---|---|---|---|')],
    ['Data Schema.md', md('Data Schema', '```lua\n-- version 1\n{ coins = 0, inventory = {} }\n```')],
    ['Monetization.md', md('Monetization', '## Game passes\n\n## Developer products')],
    ['Live Ops.md', md('Live Ops', '## Events calendar\n')]] },
  { id: 'dev-journal', name: 'Dev Journal', note: 'Daily notes, decisions log and a running TODO list.', icon: 'NotebookText', files: [
    ['Home.md', md('Dev Journal', '- [[Decisions]]\n- [[TODO]]\n- Daily notes go in the Daily folder.')],
    ['Decisions.md', md('Decisions', '| Date | Decision | Why |\n|---|---|---|')],
    ['TODO.md', md('TODO', '- [ ] ')],
    ['Daily/Template.md', md('{{date}}', '## Did\n\n## Next\n\n## Blockers')]] },
  { id: 'project-wiki', name: 'Project Wiki', note: 'Architecture, setup, APIs, runbooks and glossary for a codebase.', icon: 'BookOpen', files: [
    ['Home.md', md('Project Wiki', '- [[Architecture]]\n- [[Setup]]\n- [[API]]\n- [[Runbooks]]\n- [[Glossary]]')],
    ['Architecture.md', md('Architecture', '## Components\n\n## Data flow\n\n## Decisions')],
    ['Setup.md', md('Setup', '```\ninstall\nrun\ntest\n```')],
    ['API.md', md('API', '| Method | Path | Purpose |\n|---|---|---|')],
    ['Runbooks.md', md('Runbooks', '## Deploy\n\n## Rollback\n\n## Incident')],
    ['Glossary.md', md('Glossary', '')]] },
  { id: 'research', name: 'Research Notes', note: 'Sources, literature notes, questions and findings.', icon: 'Telescope', files: [
    ['Home.md', md('Research Notes', '- [[Questions]]\n- [[Sources]]\n- [[Findings]]')],
    ['Questions.md', md('Questions', '- ')], ['Sources.md', md('Sources', '| Source | Link | Notes |\n|---|---|---|')], ['Findings.md', md('Findings', '')]] },
  { id: 'bugs', name: 'Bug Tracker', note: 'One note per bug with steps, cause and fix; an index of open bugs.', icon: 'Bug', files: [
    ['Home.md', md('Bug Tracker', '- [[Open Bugs]]\n- [[Bug Template]]')],
    ['Open Bugs.md', md('Open Bugs', '| Bug | Severity | Status |\n|---|---|---|')],
    ['Bug Template.md', md('Bug: title', '## Steps\n\n## Expected\n\n## Actual\n\n## Cause\n\n## Fix')]] },
  { id: 'learning', name: 'Learning Notes', note: 'Courses, concepts and flashcard-style summaries.', icon: 'GraduationCap', files: [
    ['Home.md', md('Learning Notes', '- [[Concepts]]\n- [[Courses]]')], ['Concepts.md', md('Concepts', '')], ['Courses.md', md('Courses', '')]] },
  { id: 'content', name: 'Content Planner', note: 'Video and post ideas, scripts and a publishing calendar.', icon: 'Clapperboard', files: [
    ['Home.md', md('Content Planner', '- [[Ideas]]\n- [[Calendar]]\n- [[Script Template]]')],
    ['Ideas.md', md('Ideas', '- ')], ['Calendar.md', md('Calendar', '| Date | Piece | Status |\n|---|---|---|')], ['Script Template.md', md('Script', '## Hook\n\n## Body\n\n## Call to action')]] },
];

/* ---------- even more skills ---------- */
SKILLS.push(
  sk('remotion-video', 'Make videos in code with Remotion (React): compositions, sequences, springs, captions, render to MP4. Use for any motion graphics, promo video or animated explainer.', `
# Remotion videos
1. Scaffold: npx create-video@latest (blank or TikTok template). Preview with npm run dev (Remotion Studio).
2. One <Composition> per video: width, height, fps (30), durationInFrames.
3. Animate with useCurrentFrame + interpolate/spring; split scenes with <Sequence>/<Series>; never use CSS transitions.
4. Assets go in public/ and load with staticFile(). Fonts via @remotion/google-fonts.
5. Render: npx remotion render <id> out/video.mp4. Check a few frames with npx remotion still before the full render.`),
  sk('three-js', 'Build 3D scenes on the web with three.js: renderer, camera, lights, GLTF models, controls, performance. Use for 3D games, product viewers and effects.', `
# three.js
Renderer with antialias and setPixelRatio(min(devicePixelRatio,2)); resize handler; one animation loop. Load models with GLTFLoader (Draco if compressed), use PBR materials and an HDRI environment. Dispose geometries/textures you remove. Check FPS before adding effects.`),
  sk('unity-csharp', 'Write clean Unity C# gameplay code: components, ScriptableObjects, input, physics in FixedUpdate. Use for Unity projects.', `
# Unity
One responsibility per MonoBehaviour. Data in ScriptableObjects. Cache GetComponent. Physics in FixedUpdate, input in Update. Use the new Input System. No Find() in hot paths.`),
  sk('godot-gdscript', 'Build Godot 4 games with GDScript: scenes, signals, typed code, resources. Use for Godot projects.', `
# Godot 4
Typed GDScript, small scenes composed together, signals instead of polling, @export for tuning, autoloads only for true globals. Test each scene on its own (F6).`),
  sk('pixel-art-game', 'Make crisp 2D pixel-art games: integer scaling, nearest filtering, tile maps, sprite sheets, juicy feedback.', `
# Pixel art games
Fixed low internal resolution scaled by an integer; image-rendering: pixelated; sprite sheets with fixed cell size; add screen shake, hit-stop, squash and particles for feel.`),
  sk('mobile-app', 'Build mobile apps with React Native / Expo: navigation, safe areas, offline storage, app-store builds.', `
# Mobile (Expo)
npx create-expo-app; expo-router for navigation; SafeAreaView everywhere; AsyncStorage/SQLite for offline; test on a real device with Expo Go; EAS build for stores.`),
  sk('chrome-extension', 'Build browser extensions (Manifest V3): service worker, content scripts, messaging, permissions kept minimal.', `
# Extensions (MV3)
Least permissions; service worker is short-lived so store state in chrome.storage; talk between parts with runtime messages; test with Load unpacked and the extension's own DevTools.`),
  sk('discord-bot', 'Build Discord bots with discord.js: slash commands, intents, embeds, buttons, deploying.', `
# Discord bots
Register slash commands once; request only needed intents; reply within 3s or defer; keep the token in .env; handle rate limits.`),
  sk('cli-tool', 'Build command-line tools people enjoy: clear help, flags, exit codes, colors that degrade, fast startup.', `
# CLI tools
--help on every command, sensible defaults, non-zero exit on failure, machine output with --json, no color when not a TTY.`),
  sk('python-scripts', 'Write solid Python scripts and automations: venv, argparse, pathlib, logging, retries.', `
# Python scripts
Use a venv; pathlib for paths; argparse for options; logging not print; requests with timeouts and retries; if __name__ == "__main__" guard.`),
  sk('data-analysis', 'Analyse data with pandas and charts: load, clean, explore, chart, summarise findings honestly.', `
# Data analysis
Look at shape, types and missing values first. Clean in a reproducible script. One chart per question, labelled axes. State caveats.`),
  sk('seo-landing', 'Build landing pages that convert and rank: one message, fast, meta tags, OG image, accessible.', `
# Landing pages
Hero with one clear promise and one CTA; social proof; fast LCP; title/description/OG tags; semantic headings; test on mobile.`),
  sk('accessibility', 'Make UIs accessible: keyboard, focus, labels, contrast, screen-reader names, reduced motion.', `
# Accessibility
Every control reachable by keyboard with a visible focus ring; labels for inputs; alt text; contrast 4.5:1; respect prefers-reduced-motion.`),
  sk('animation-ui', 'Add tasteful UI motion: 150-250ms, ease-out, transform/opacity only, meaningful not decorative.', `
# UI motion
Animate transform and opacity only. 150-250ms for UI, ease-out in, ease-in out. Stagger lists lightly. Always respect reduced motion.`),
  sk('code-review', 'Review a diff like a senior: correctness first, then security, then clarity; concrete fixes.', `
# Code review
For each finding: file:line, what breaks, smallest fix. Skip style nits unless asked. Say clearly when it is good to ship.`),
  sk('prompt-engineering', 'Write prompts and agent instructions that work: role, task, context, constraints, examples, output format.', `
# Prompts
State the task first, give needed context, constraints, one or two examples, and the exact output format. Test with edge cases.`),
  sk('game-economy', 'Design game economies: sources and sinks, pacing, prices, progression curves, monetization that feels fair.', `
# Game economy
List every source and sink; model earnings per minute; price upgrades on a curve; avoid pay-to-win; simulate a first hour.`),
  sk('level-design', 'Design levels that teach and flow: introduce, practice, twist, master; landmarks and readable paths.', `
# Level design
Teach one mechanic at a time; safe place to try it; then combine. Use landmarks, lighting and colour to guide the player.`),
  sk('sound-design', 'Add sound that makes things feel good: UI clicks, hits, ambience, mixing, variation.', `
# Sound
Short, layered, pitch-varied effects; separate volume for music and SFX; duck music under important sounds; never loop the same clip without variation.`),
  sk('localization', 'Prepare apps for many languages: extract strings, plurals, dates, RTL, text expansion.', `
# Localization
No hard-coded UI strings; ICU plurals; Intl for dates and numbers; leave 30% room for longer text; test RTL.`),
);

/* ---------- even more MCP servers ---------- */
MCPS.push(
  { id: 'remotion', name: 'Remotion', note: 'Make videos with React: docs and skills for motion graphics. Pairs with the Remotion video skill.', icon: 'remotion.dev', entry: remote('https://remotion.dev/mcp') },
  { id: 'shadcn', name: 'shadcn/ui', note: 'Browse and add shadcn/ui components to your project.', icon: 'ui.shadcn.com', entry: npx('shadcn@latest', 'mcp') },
  { id: 'next-devtools', name: 'Next.js DevTools', note: 'Errors, routes and docs from a running Next.js app.', icon: 'nextjs.org', entry: npx('next-devtools-mcp@latest') },
  { id: 'svelte', name: 'Svelte', note: 'Svelte and SvelteKit docs plus a code fixer.', icon: 'svelte.dev', entry: remote('https://mcp.svelte.dev/mcp') },
  { id: 'astro-docs', name: 'Astro docs', note: 'Search the Astro documentation.', icon: 'astro.build', entry: remote('https://mcp.docs.astro.build/mcp') },
  { id: 'netlify', name: 'Netlify', note: 'Create sites, deploy and manage Netlify projects. Signs in with Netlify.', icon: 'netlify.com', entry: npx('@netlify/mcp') },
  { id: 'neon', name: 'Neon Postgres', note: 'Serverless Postgres: projects, branches, SQL. Signs in with Neon.', icon: 'neon.tech', entry: remote('https://mcp.neon.tech/mcp') },
  { id: 'prisma', name: 'Prisma', note: 'Migrations, schema and Prisma Postgres databases.', icon: 'prisma.io', entry: npx('prisma', 'mcp') },
  { id: 'semgrep', name: 'Semgrep', note: 'Scan code for security bugs with Semgrep rules.', icon: 'semgrep.dev', entry: remote('https://mcp.semgrep.ai/mcp') },
  { id: 'canva', name: 'Canva', note: 'Create and edit Canva designs. Signs in with Canva.', icon: 'canva.com', entry: remote('https://mcp.canva.com/mcp') },
  { id: 'webflow', name: 'Webflow', note: 'Edit Webflow sites, CMS and pages. Signs in with Webflow.', icon: 'webflow.com', entry: remote('https://mcp.webflow.com/sse') },
  { id: 'cloudflare-workers', name: 'Cloudflare Workers', note: 'Workers, KV, R2 and D1. Signs in with Cloudflare.', icon: 'workers.cloudflare.com', entry: remote('https://bindings.mcp.cloudflare.com/sse') },
  { id: 'paypal', name: 'PayPal', note: 'Invoices, orders and products. Signs in with PayPal.', icon: 'paypal.com', entry: remote('https://mcp.paypal.com/sse') },
  { id: 'ms-learn', name: 'Microsoft Learn', note: 'Search official Microsoft and Azure docs.', icon: 'learn.microsoft.com', entry: remote('https://learn.microsoft.com/api/mcp') },
);

/* ---------- more vault templates ---------- */
VAULTS.push(
  { id: 'startup', name: 'Startup OS', note: 'Vision, roadmap, customers, metrics and weekly reviews.', icon: 'Rocket', files: [
    ['Home.md', md('Startup OS', '- [[Vision]]\n- [[Roadmap]]\n- [[Customers]]\n- [[Metrics]]\n- [[Weekly Review]]')],
    ['Vision.md', md('Vision', '## Problem\n\n## Who has it\n\n## Our answer')], ['Roadmap.md', md('Roadmap', '| Now | Next | Later |\n|---|---|---|')],
    ['Customers.md', md('Customers', '| Name | Need | Status |\n|---|---|---|')], ['Metrics.md', md('Metrics', '| Week | Users | Revenue |\n|---|---|---|')], ['Weekly Review.md', md('Weekly Review', '## Wins\n\n## Misses\n\n## Next week')]] },
  { id: 'video', name: 'Video Production', note: 'Ideas, scripts, shot lists, edit notes and an upload checklist.', icon: 'Video', files: [
    ['Home.md', md('Video Production', '- [[Ideas]]\n- [[Script Template]]\n- [[Shot List]]\n- [[Upload Checklist]]')], ['Ideas.md', md('Ideas', '- ')],
    ['Script Template.md', md('Script', '## Hook (0-5s)\n\n## Story\n\n## Payoff\n\n## CTA')], ['Shot List.md', md('Shot List', '| # | Shot | Duration |\n|---|---|---|')], ['Upload Checklist.md', md('Upload Checklist', '- [ ] Title\n- [ ] Thumbnail\n- [ ] Description\n- [ ] Tags')]] },
  { id: 'worldbuilding', name: 'Worldbuilding', note: 'Lore, characters, places, factions and a timeline for a game or story.', icon: 'Map', files: [
    ['Home.md', md('Worldbuilding', '- [[Lore]]\n- [[Characters]]\n- [[Places]]\n- [[Factions]]\n- [[Timeline]]')], ['Lore.md', md('Lore', '')],
    ['Characters.md', md('Characters', '| Name | Role | Goal |\n|---|---|---|')], ['Places.md', md('Places', '')], ['Factions.md', md('Factions', '')], ['Timeline.md', md('Timeline', '| Year | Event |\n|---|---|')]] },
  { id: 'api-docs', name: 'API Reference', note: 'Endpoints, auth, errors and changelog for an API you build.', icon: 'Webhook', files: [
    ['Home.md', md('API Reference', '- [[Auth]]\n- [[Endpoints]]\n- [[Errors]]\n- [[Changelog]]')], ['Auth.md', md('Auth', '')],
    ['Endpoints.md', md('Endpoints', '| Method | Path | Body | Returns |\n|---|---|---|---|')], ['Errors.md', md('Errors', '| Code | Meaning |\n|---|---|')], ['Changelog.md', md('Changelog', '')]] },
  { id: 'personal', name: 'Second Brain', note: 'Inbox, projects, areas, resources and archive (PARA).', icon: 'Brain', files: [
    ['Home.md', md('Second Brain', '- [[Inbox]]\n- Projects/\n- Areas/\n- Resources/\n- Archive/')], ['Inbox.md', md('Inbox', '- ')],
    ['Projects/README.md', md('Projects', 'Things with a deadline.')], ['Areas/README.md', md('Areas', 'Ongoing responsibilities.')], ['Resources/README.md', md('Resources', 'Topics of interest.')], ['Archive/README.md', md('Archive', '')]] },
  { id: 'meetings', name: 'Meeting Notes', note: 'Meeting template, decisions and action items across meetings.', icon: 'CalendarDays', files: [
    ['Home.md', md('Meeting Notes', '- [[Meeting Template]]\n- [[Action Items]]')], ['Meeting Template.md', md('Meeting', '## Attendees\n\n## Notes\n\n## Decisions\n\n## Actions')], ['Action Items.md', md('Action Items', '- [ ] ')]] },
);

/* ---------- resources: free assets WestCode always knows how to fetch ---------- */
export type Resource = { id: string; name: string; kind: string; icon: string; url: string; license: string; note: string; how: string };
export const RESOURCES: Resource[] = [
  // icons
  { id: 'lucide', name: 'Lucide', kind: 'Icons', icon: 'lucide.dev', url: 'https://lucide.dev/icons', license: 'ISC', note: '1,600+ clean stroke icons.', how: 'npm i lucide-react (or lucide-solid / lucide-vue-next); raw SVG: https://unpkg.com/lucide-static/icons/<name>.svg' },
  { id: 'phosphor', name: 'Phosphor Icons', kind: 'Icons', icon: 'phosphoricons.com', url: 'https://phosphoricons.com', license: 'MIT', note: '9,000+ icons in six weights.', how: 'npm i @phosphor-icons/react; raw SVG: https://unpkg.com/@phosphor-icons/core/assets/regular/<name>.svg' },
  { id: 'tabler', name: 'Tabler Icons', kind: 'Icons', icon: 'tabler.io', url: 'https://tabler.io/icons', license: 'MIT', note: '5,000+ outline and filled icons.', how: 'npm i @tabler/icons-react; raw SVG: https://unpkg.com/@tabler/icons/icons/outline/<name>.svg' },
  { id: 'heroicons', name: 'Heroicons', kind: 'Icons', icon: 'heroicons.com', url: 'https://heroicons.com', license: 'MIT', note: 'Tailwind team icons, outline and solid.', how: 'npm i @heroicons/react; import from @heroicons/react/24/outline' },
  { id: 'iconify', name: 'Iconify (200k icons)', kind: 'Icons', icon: 'iconify.design', url: 'https://icon-sets.iconify.design', license: 'Per set (mostly MIT/Apache)', note: 'One API for 200,000+ icons from 150 sets.', how: 'Search: https://api.iconify.design/search?query=<word>. SVG: https://api.iconify.design/<prefix>/<name>.svg (e.g. mdi/home). Check the set licence.' },
  { id: 'simple-icons', name: 'Simple Icons', kind: 'Icons', icon: 'simpleicons.org', url: 'https://simpleicons.org', license: 'CC0 (brand marks are trademarks)', note: '3,000+ brand logos.', how: 'SVG: https://cdn.simpleicons.org/<slug> or https://cdn.simpleicons.org/<slug>/<hex>' },
  { id: 'game-icons', name: 'Game-icons.net', kind: 'Icons', icon: 'game-icons.net', url: 'https://game-icons.net', license: 'CC BY 3.0 (credit the author)', note: '4,000+ game icons: weapons, skills, items.', how: 'Via Iconify prefix game-icons: https://api.iconify.design/game-icons/<name>.svg. Add credit in the game.' },
  { id: 'material-symbols', name: 'Material Symbols', kind: 'Icons', icon: 'fonts.google.com', url: 'https://fonts.google.com/icons', license: 'Apache 2.0', note: 'Google\'s 3,000+ variable icons.', how: 'Via Iconify prefix material-symbols, or the Material Symbols font from Google Fonts.' },
  // 3d
  { id: 'polyhaven-models', name: 'Poly Haven models', kind: '3D models', icon: 'polyhaven.com', url: 'https://polyhaven.com/models', license: 'CC0', note: 'High-quality photoscanned props and furniture.', how: 'API: https://api.polyhaven.com/assets?t=models then https://api.polyhaven.com/files/<id> for glTF/FBX/blend URLs.' },
  { id: 'kenney', name: 'Kenney assets', kind: '3D models', icon: 'kenney.nl', url: 'https://kenney.nl/assets', license: 'CC0', note: '40,000+ game assets: 3D kits, 2D sprites, UI, audio.', how: 'Each pack page has a ZIP download (https://kenney.nl/assets/<pack>). Kits include GLB/FBX/OBJ.' },
  { id: 'quaternius', name: 'Quaternius', kind: '3D models', icon: 'quaternius.com', url: 'https://quaternius.com', license: 'CC0', note: 'Low-poly characters (rigged and animated), nature, sci-fi.', how: 'Download packs from quaternius.com (FBX/OBJ/GLTF/blend). Characters come with animations.' },
  { id: 'polypizza', name: 'Poly Pizza', kind: '3D models', icon: 'poly.pizza', url: 'https://poly.pizza', license: 'CC0 / CC BY (per model)', note: '10,000+ free low-poly models, searchable.', how: 'Search on poly.pizza; each model has GLB download. Credit CC BY authors.' },
  { id: 'kaykit', name: 'KayKit', kind: '3D models', icon: 'kaylousberg.itch.io', url: 'https://kaylousberg.itch.io', license: 'CC0', note: 'Stylised game kits: dungeons, characters, city, medieval.', how: 'Free packs on itch.io (name your own price, 0 works). GLTF/FBX included.' },
  { id: 'sketchfab', name: 'Sketchfab (free)', kind: '3D models', icon: 'sketchfab.com', url: 'https://sketchfab.com/search?features=downloadable&licenses=7c23a1ba438d4306920229c12afcb5f9&type=models', license: 'CC BY / CC0 (filter)', note: 'Huge library; filter downloadable + CC.', how: 'Needs a free account to download. Prefer CC0; credit CC BY.' },
  { id: 'mixamo', name: 'Mixamo animations', kind: 'Animation', icon: 'mixamo.com', url: 'https://www.mixamo.com', license: 'Free with Adobe account', note: 'Auto-rig characters and 2,000+ mocap animations.', how: 'Upload FBX/OBJ, auto-rig, download FBX with skin. Free Adobe sign-in.' },
  // textures / hdri
  { id: 'polyhaven-tex', name: 'Poly Haven textures & HDRIs', kind: 'Textures', icon: 'polyhaven.com', url: 'https://polyhaven.com/textures', license: 'CC0', note: 'PBR materials and 700+ HDRI skies.', how: 'API: https://api.polyhaven.com/assets?t=textures (or t=hdris); files at https://api.polyhaven.com/files/<id>.' },
  { id: 'ambientcg', name: 'ambientCG', kind: 'Textures', icon: 'ambientcg.com', url: 'https://ambientcg.com', license: 'CC0', note: '2,000+ PBR materials, HDRIs and models.', how: 'API: https://ambientcg.com/api/v2/full_json?q=<word>&include=downloadData; direct ZIP links in the response.' },
  // images
  { id: 'unsplash', name: 'Unsplash', kind: 'Images', icon: 'unsplash.com', url: 'https://unsplash.com', license: 'Unsplash licence (free use)', note: 'Beautiful free photos.', how: 'Quick placeholder: https://images.unsplash.com/photo-<id>?w=1600. Search needs a free API key.' },
  { id: 'pexels', name: 'Pexels', kind: 'Images', icon: 'pexels.com', url: 'https://www.pexels.com', license: 'Pexels licence (free use)', note: 'Free photos and stock videos.', how: 'Download from the site; API with free key for search.' },
  { id: 'openverse', name: 'Openverse', kind: 'Images', icon: 'openverse.org', url: 'https://openverse.org', license: 'CC (per item)', note: '700M+ openly licensed images and sounds.', how: 'API without key: https://api.openverse.org/v1/images/?q=<word>&license=cc0' },
  { id: 'undraw', name: 'unDraw', kind: 'Images', icon: 'undraw.co', url: 'https://undraw.co/illustrations', license: 'unDraw licence (free, no credit)', note: 'Flat SVG illustrations with your colour.', how: 'Pick on the site, set colour, download SVG.' },
  { id: 'placeholders', name: 'Placeholder images', kind: 'Images', icon: 'picsum.photos', url: 'https://picsum.photos', license: 'Free', note: 'Instant placeholder photos and avatars.', how: 'https://picsum.photos/800/600 (random), https://picsum.photos/seed/<word>/800/600; avatars: https://api.dicebear.com/9.x/thumbs/svg?seed=<name>' },
  // fonts
  { id: 'google-fonts', name: 'Google Fonts', kind: 'Fonts', icon: 'fonts.google.com', url: 'https://fonts.google.com', license: 'OFL / Apache', note: '1,700+ free font families.', how: 'Self-host with npm i @fontsource/<family> (or @fontsource-variable/<family>); import in your entry file.' },
  { id: 'fontshare', name: 'Fontshare', kind: 'Fonts', icon: 'fontshare.com', url: 'https://www.fontshare.com', license: 'ITF free licence', note: 'Premium-quality free fonts (Satoshi, General Sans…).', how: 'CSS: https://api.fontshare.com/v2/css?f[]=<family>@400,700&display=swap' },
  // audio
  { id: 'kenney-audio', name: 'Kenney audio', kind: 'Audio', icon: 'kenney.nl', url: 'https://kenney.nl/assets?q=audio', license: 'CC0', note: 'UI clicks, impacts, RPG and sci-fi sounds.', how: 'ZIP packs from kenney.nl (OGG). Convert with ffmpeg if MP3 needed.' },
  { id: 'freesound', name: 'Freesound', kind: 'Audio', icon: 'freesound.org', url: 'https://freesound.org', license: 'CC0 / CC BY (per sound)', note: '600,000+ sound effects.', how: 'Free account to download; filter by CC0. API with free key.' },
  { id: 'pixabay-audio', name: 'Pixabay music & SFX', kind: 'Audio', icon: 'pixabay.com', url: 'https://pixabay.com/music', license: 'Pixabay licence', note: 'Royalty-free music and sound effects.', how: 'Download MP3 from the site; no credit required.' },
  { id: 'opengameart', name: 'OpenGameArt', kind: 'Audio', icon: 'opengameart.org', url: 'https://opengameart.org', license: 'Per item (CC0/CC BY/GPL)', note: 'Game music, SFX, sprites and tiles.', how: 'Download per asset; check and credit the licence.' },
  // motion / ui
  { id: 'lottiefiles', name: 'LottieFiles', kind: 'Animation', icon: 'lottiefiles.com', url: 'https://lottiefiles.com/free-animations', license: 'Lottie Simple licence', note: 'Free vector animations for apps and sites.', how: 'Download .json/.lottie; play with npm i @lottiefiles/dotlottie-web or lottie-react.' },
  { id: 'shadcn-ui', name: 'shadcn/ui', kind: 'UI kits', icon: 'ui.shadcn.com', url: 'https://ui.shadcn.com', license: 'MIT', note: 'Copy-in React components on Radix + Tailwind.', how: 'npx shadcn@latest init, then npx shadcn@latest add button dialog …' },
  { id: 'uiverse', name: 'Uiverse', kind: 'UI kits', icon: 'uiverse.io', url: 'https://uiverse.io', license: 'MIT', note: '6,000+ community UI elements in CSS/Tailwind.', how: 'Copy HTML+CSS from an element page.' },
  { id: 'daisyui', name: 'daisyUI', kind: 'UI kits', icon: 'daisyui.com', url: 'https://daisyui.com', license: 'MIT', note: 'Tailwind component classes and 30+ themes.', how: 'npm i -D daisyui; @plugin "daisyui"; in CSS (Tailwind 4).' },
  { id: 'magicui', name: 'Magic UI', kind: 'UI kits', icon: 'magicui.design', url: 'https://magicui.design', license: 'MIT', note: 'Animated landing-page components.', how: 'npx shadcn@latest add "https://magicui.design/r/<component>"' },
  // roblox
  { id: 'roblox-creator-store', name: 'Roblox Creator Store', kind: 'Roblox', icon: 'roblox.com', url: 'https://create.roblox.com/store', license: 'Roblox terms', note: 'Models, audio, plugins and meshes for Roblox.', how: 'With the Roblox Studio MCP: search_asset then insert_asset. Prefer verified creators; check scripts inside models.' },
];

SKILLS.push(...PRO_SKILLS);
for (let i = 0; i < SKILLS.length; i++) { const up = SKILL_UPGRADES[SKILLS[i].name]; if (up) SKILLS[i] = up; }

/* ---------- knowledge sources ---------- */
MCPS.unshift(...MORE_MCPS.slice(0, 1));
MCPS.push(...MORE_MCPS.slice(1).filter((m) => !MCPS.some((x) => x.id === m.id)));
VAULTS.push(...SOURCE_VAULTS);
RESOURCES.push(...MORE_RESOURCES.filter((r) => !RESOURCES.some((x) => x.url === r.url)));
