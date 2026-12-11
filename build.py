# Builds index.html and de/index.html from one template. Run: python build.py
import html

DL = 'https://github.com/D1egs/westcode/releases/latest/download/WestCode_1.2.0_x64-setup.exe'
GH = 'https://github.com/D1egs/westcode'
import json
LU = json.load(open('lucide.json', encoding='utf8'))
ICO = {'dl': LU['download'], 'gh': LU['github'], 'arrow': LU['arrow-right'], 'shell': LU['square-terminal'], 'undo': LU['undo-2'],
  'swarm': LU['network'], 'side': LU['panel-right'], 'plan': LU['list-checks'], 'free': LU['gift'], 'art': LU['app-window'], 'off': LU['wifi-off'], 'up': LU['refresh-cw'],
  'pet': LU['cat'], 'more': LU['puzzle'], 'check': LU['check'], 'zap': LU['zap'], 'palette': LU['palette'], 'image': LU['image'], 'disk': LU['hard-drive'], 'shield': LU['shield-check'], 'monitor': LU['monitor'], 'globe': LU['globe'], 'fork': LU['git-fork'], 'term': LU['square-terminal']}
ic = lambda k: f'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">{ICO[k]}</svg>'

T = {
'en': dict(
  lang='en', title='WestCode: AI agents that code, for free', desc='WestCode is a desktop app where AI agents plan, write, run and fix your code. Free models, computer use, browser use, a terminal, checkpoints, themes and pets. For Windows.',
  other='Deutsch', otherhref='de/index.html', root='',
  nav=['Features', 'How it works', 'Changelog', 'FAQ'], download='Download',
  badge='is out: computer use, 6 MB installer, auto update',
  h1='Build with your agents.', lead='A desktop app where AI agents plan, write, run and fix code in your own project folder. Free models included, no API key needed.',
  dlwin='Download for Windows', ongh='View on GitHub', free='Free', win='Windows 10/11', small='6 MB installer',
  osnote='Mac and Linux builds are planned. <a href="https://github.com/D1egs/westcode">Watch on GitHub</a> to hear when they land.',
  mock=dict(new='New chat', today='Today', chats=['Build a todo app', 'Fix login redirect', 'Refactor API client', 'Landing page copy'], ask='Build me a todo app with local storage and tests.', fold='Created index.html, app.js, edited styles.css, ran npm test', say='Done. Open <code>index.html</code> to try it; all 12 tests pass.', changed='3 files changed', review='Review', reply='Reply…'),
  facts=[('6 MB', 'installer; the engine downloads once'), ('Free', 'models built in, no API key'), ('50+', 'themes, plus 30+ live wallpapers'), ('0 s', 'to update: it updates itself')],
  fh='Agents that do the work.', fp='The basics done properly, plus a few things other tools do not have.',
  s1=('Every look you want.', 'Over 50 themes that change the whole app, not just its colours: VS Code, Vercel, GitHub, Claude Code, Codex, Dracula, Nord, Catppuccin and a few Western ones. Or type /maketheme and let the agent design one.', ['Studio, editor, minimal, terminal and Western styles', 'Seasonal themes: Christmas, Halloween, Summer', '/maketheme sunset over the desert']),
  s2=('Wallpapers that move.', 'Over 30 live wallpapers at 120 fps, from Topography and Fireflies to Neon Grid and Matrix Rain. Use your own image or video, or let the agent make one with /makewallpaper.', ['Live WebGL scenes that pause when you look away', 'Your own picture or video', 'Liquid glass, blur, grain and dim controls']),
  alt_chat='WestCode in the Saloon theme: the agent built a todo app, its steps folded into one line, with 3 files changed', alt_themes='The WestCode theme gallery with Christmas, Halloween, Claude Code, Codex, VS Code and Vercel themes', alt_walls='The WestCode wallpaper gallery: Topography, Galaxy, Fireflies, Neon Grid, Lava Lamp and more',
  term=['<span class="d">PS C:\\todo-app&gt;</span> npm test', '<span class="p">✓</span> adds a task', '<span class="p">✓</span> keeps tasks after reload', '<span class="p">✓</span> marks a task done', '<span class="d">12 passed · 0.8 s</span>', '', '<span class="d">↺ checkpoint before “make it dark”</span>'],
  grid=[('monitor', 'Computer and browser use', 'The agent takes screenshots, clicks, types and scrolls, and drives a real browser to test its work.'), ('shell', 'Terminal and checkpoints', 'PowerShell tabs under the chat, and a checkpoint before every message you can roll back to.'), ('pet', '/makepet', 'Ask for a pet and the agent draws one for your desktop. /maketheme and /makewallpaper too.'), ('free', 'Free models', 'DeepSeek and more through Freebuff, ready right away. Bring your own keys any time.'), ('swarm', 'Agent swarms', 'Big tasks are split across several agents and models at once.'), ('plan', 'Plan, then build', 'Plan mode reads your code and proposes steps. Nothing changes until you say go.'), ('side', 'Side chat and tasks', 'Ask a quick question on the side while the main chat keeps working.'), ('undo', 'Undo any turn', 'See every file the agent touched with +/− counts, and put it back in one click.'), ('art', 'Artifacts', 'Pages, games and charts open live beside the chat, with versions.'), ('off', 'Offline or online', 'Use it with no account at all, or sign in to keep a profile and code with friends.'), ('up', 'Auto update', 'New versions install themselves. Your chats, pets and settings are kept.'), ('more', 'Everything else', 'Slash commands, @file mentions, image paste, MCP servers, usage per model and a context meter.')],
  hh='Up and running in a minute.', hp='No admin rights, no API key, no credit card.',
  steps=[('Download', 'One installer, about 6 MB. <a class="dl" href="%s"><span data-fname>WestCode_1.2.0_x64-setup.exe</span></a>' % DL), ('Install and choose', 'Pick Offline (no account) or Online. If SmartScreen appears, click <i>More info</i>, then <i>Run anyway</i>: the app is not code-signed yet.'), ('Open a folder and ask', 'Pick your project and tell the agent what to build. It plans, writes, runs and fixes until it is done.')],
  req=['Windows 10 / 11, 64-bit', 'About 300 MB disk', 'No admin rights', 'Internet for models'],
  faqh='Questions and answers',
  faq=[('Is it really free?', 'Yes. Freebuff models have fair-use limits set by the provider. You can add your own API keys for other models.'), ('Do I need an account?', 'No. Choose Offline in the installer and everything stays on your PC. Choose Online for a profile, memories and friends; you can switch any time in Settings.'), ('Where does my code go?', 'Your files stay on your computer. The parts the agent reads are sent to the AI model you picked so it can answer, the same as with any AI coding tool.'), ('Can the agent really control my computer?', 'Only while WestCode is open, and only when it uses its computer tools in a chat you started. You see every step it takes, and the permission mode decides what needs your OK.'), ('How does it compare to Claude Code, Cursor or opencode?', 'Honestly: those three are more mature and have bigger teams. Claude Code and Cursor are built around paid plans, and opencode expects your own API keys. WestCode ships with free models, is a desktop app rather than a terminal or editor, and has swarms, themes and pets baked in. If you need maximum reliability, pick one of the others. If you want to start for free and have fun doing it, try WestCode.'), ('Mac or Linux?', 'Windows only for now. Mac and Linux builds are planned.'), ('Windows says the app is unrecognised.', 'That is SmartScreen warning about an app that is not code-signed yet. Click “More info”, then “Run anyway”.')],
  finh='Ride out and build something.', finp='Free, 6 MB, and it keeps itself up to date.', allrel='All releases',
  foot='The AI coding app with free models, agent swarms and a hat.', privacy='Privacy', privhref='privacy.html', terms='Terms', termshref='terms.html', chlog='changelog.html'),
'de': dict(
  lang='de', title='WestCode: KI-Agenten, die programmieren, kostenlos', desc='WestCode ist eine Desktop-App, in der KI-Agenten deinen Code planen, schreiben, ausführen und reparieren. Kostenlose Modelle, Computer- und Browser-Steuerung, Terminal, Checkpoints, Themes und Pets. Für Windows.',
  other='English', otherhref='../index.html?lang=en', root='../',
  nav=['Funktionen', 'So geht’s', 'Changelog', 'FAQ'], download='Download',
  badge='ist da: Computer-Steuerung, 6-MB-Installer, Auto-Update',
  h1='Bau mit deinen Agenten.', lead='Eine Desktop-App, in der KI-Agenten Code in deinem eigenen Projektordner planen, schreiben, ausführen und reparieren. Kostenlose Modelle inklusive, kein API-Key nötig.',
  dlwin='Für Windows herunterladen', ongh='Auf GitHub ansehen', free='Kostenlos', win='Windows 10/11', small='6-MB-Installer',
  osnote='Mac- und Linux-Versionen sind geplant. <a href="https://github.com/D1egs/westcode">Auf GitHub folgen</a>, um davon zu erfahren.',
  mock=dict(new='Neuer Chat', today='Heute', chats=['Todo-App bauen', 'Login-Weiterleitung fixen', 'API-Client aufräumen', 'Text für die Startseite'], ask='Bau mir eine Todo-App mit Local Storage und Tests.', fold='index.html, app.js erstellt, styles.css bearbeitet, npm test ausgeführt', say='Fertig. Öffne <code>index.html</code> zum Ausprobieren; alle 12 Tests bestehen.', changed='3 Dateien geändert', review='Prüfen', reply='Antworten…'),
  facts=[('6 MB', 'Installer; die Engine lädt einmal'), ('Gratis', 'Modelle eingebaut, kein API-Key'), ('50+', 'Themes und über 30 Live-Hintergründe'), ('0 s', 'fürs Update: es aktualisiert sich selbst')],
  fh='Agenten, die die Arbeit machen.', fp='Die Grundlagen richtig gemacht, plus ein paar Dinge, die andere Tools nicht haben.',
  s1=('Jeder Look, den du willst.', 'Über 50 Themes, die die ganze App verändern, nicht nur die Farben: VS Code, Vercel, GitHub, Claude Code, Codex, Dracula, Nord, Catppuccin und ein paar aus dem Wilden Westen. Oder tippe /maketheme und lass den Agenten eins entwerfen.', ['Stile: Studio, Editor, Minimal, Terminal und Western', 'Saison-Themes: Weihnachten, Halloween, Sommer', '/maketheme Sonnenuntergang in der Wüste']),
  s2=('Hintergründe, die sich bewegen.', 'Über 30 Live-Hintergründe mit 120 fps, von Topografie und Glühwürmchen bis Neon-Gitter und Matrix-Regen. Nimm dein eigenes Bild oder Video oder lass den Agenten mit /makewallpaper einen machen.', ['WebGL-Szenen, die pausieren, wenn du wegschaust', 'Eigenes Bild oder Video', 'Liquid Glass, Unschärfe, Körnung und Abdunkeln']),
  alt_chat='WestCode im Saloon-Theme: der Agent hat eine Todo-App gebaut, seine Schritte in einer Zeile zusammengefasst, 3 Dateien geändert', alt_themes='Die WestCode-Theme-Galerie mit Weihnachten, Halloween, Claude Code, Codex, VS Code und Vercel', alt_walls='Die WestCode-Hintergrund-Galerie: Topografie, Galaxie, Glühwürmchen, Neon-Gitter, Lavalampe und mehr',
  term=['<span class="d">PS C:\\todo-app&gt;</span> npm test', '<span class="p">✓</span> fügt eine Aufgabe hinzu', '<span class="p">✓</span> behält Aufgaben nach Neuladen', '<span class="p">✓</span> hakt eine Aufgabe ab', '<span class="d">12 bestanden · 0,8 s</span>', '', '<span class="d">↺ Checkpoint vor „mach es dunkel“</span>'],
  grid=[('monitor', 'Computer- und Browser-Steuerung', 'Der Agent macht Screenshots, klickt, tippt, scrollt und testet seine Arbeit in einem echten Browser.'), ('shell', 'Terminal und Checkpoints', 'PowerShell-Tabs unter dem Chat und ein Checkpoint vor jeder Nachricht zum Zurückspringen.'), ('pet', '/makepet', 'Wünsch dir ein Pet und der Agent zeichnet eins für deinen Desktop. /maketheme und /makewallpaper auch.'), ('free', 'Kostenlose Modelle', 'DeepSeek und mehr über Freebuff, sofort bereit. Eigene Keys jederzeit möglich.'), ('swarm', 'Agenten-Schwärme', 'Große Aufgaben werden auf mehrere Agenten und Modelle gleichzeitig verteilt.'), ('plan', 'Erst planen, dann bauen', 'Der Plan-Modus liest deinen Code und schlägt Schritte vor. Nichts ändert sich ohne dein Okay.'), ('side', 'Side Chat und Aufgaben', 'Stell nebenbei eine kurze Frage, während der Hauptchat weiterarbeitet.'), ('undo', 'Jeden Schritt rückgängig', 'Jede geänderte Datei mit +/−-Zählern, mit einem Klick zurückgesetzt.'), ('art', 'Artifacts', 'Seiten, Spiele und Diagramme öffnen sich live neben dem Chat, mit Versionen.'), ('off', 'Offline oder online', 'Ganz ohne Konto nutzen oder anmelden für Profil und Coden mit Freunden.'), ('up', 'Auto-Update', 'Neue Versionen installieren sich selbst. Chats, Pets und Einstellungen bleiben.'), ('more', 'Alles andere', 'Slash-Befehle, @Datei-Erwähnungen, Bilder einfügen, MCP-Server, Nutzung pro Modell und Kontextanzeige.')],
  hh='In einer Minute startklar.', hp='Keine Adminrechte, kein API-Key, keine Kreditkarte.',
  steps=[('Herunterladen', 'Ein Installer, etwa 6 MB. <a class="dl" href="%s"><span data-fname>WestCode_1.2.0_x64-setup.exe</span></a>' % DL), ('Installieren und wählen', 'Wähle Offline (ohne Konto) oder Online. Erscheint SmartScreen, klicke <i>Weitere Informationen</i>, dann <i>Trotzdem ausführen</i>: die App ist noch nicht signiert.'), ('Ordner öffnen und fragen', 'Wähle dein Projekt und sag dem Agenten, was er bauen soll. Er plant, schreibt, testet und repariert, bis es fertig ist.')],
  req=['Windows 10 / 11, 64 Bit', 'Etwa 300 MB Speicher', 'Keine Adminrechte', 'Internet für die Modelle'],
  faqh='Fragen und Antworten',
  faq=[('Ist es wirklich kostenlos?', 'Ja. Freebuff-Modelle haben Fair-Use-Limits des Anbieters. Für andere Modelle kannst du eigene API-Keys hinzufügen.'), ('Brauche ich ein Konto?', 'Nein. Wähle im Installer Offline, dann bleibt alles auf deinem PC. Online bringt Profil, Erinnerungen und Freunde; wechseln kannst du jederzeit in den Einstellungen.'), ('Wohin geht mein Code?', 'Deine Dateien bleiben auf deinem Computer. Was der Agent liest, geht an das gewählte KI-Modell, damit es antworten kann, wie bei jedem KI-Coding-Tool.'), ('Kann der Agent wirklich meinen Computer steuern?', 'Nur solange WestCode geöffnet ist und nur, wenn er seine Computer-Werkzeuge in einem Chat nutzt, den du gestartet hast. Du siehst jeden Schritt, und der Berechtigungsmodus bestimmt, was dein Okay braucht.'), ('Wie schlägt es sich gegen Claude Code, Cursor oder opencode?', 'Ehrlich: Die drei sind ausgereifter und haben größere Teams. Claude Code und Cursor setzen auf Bezahl-Abos, opencode erwartet eigene API-Keys. WestCode bringt kostenlose Modelle mit, ist eine Desktop-App statt Terminal oder Editor und hat Schwärme, Themes und Pets eingebaut. Brauchst du maximale Zuverlässigkeit, nimm eines der anderen. Willst du kostenlos starten und Spaß haben, probier WestCode.'), ('Mac oder Linux?', 'Vorerst nur Windows. Mac- und Linux-Versionen sind geplant.'), ('Windows sagt, die App ist unbekannt.', 'Das ist SmartScreen, weil die App noch nicht signiert ist. Klicke „Weitere Informationen“, dann „Trotzdem ausführen“.')],
  finh='Sattel auf und bau was.', finp='Kostenlos, 6 MB, und es hält sich selbst aktuell.', allrel='Alle Versionen',
  foot='Die KI-Coding-App mit kostenlosen Modellen, Agenten-Schwärmen und einem Hut.', privacy='Datenschutz', privhref='datenschutz.html', terms='Nutzungsbedingungen', termshref='nutzungsbedingungen.html', chlog='changelog.html'),
}

def page(t):
    r = t['root']; m = t['mock']
    nav = ''.join(f'<a href="{h}">{n}</a>' for n, h in zip(t['nav'], ['#features', '#how', t['chlog'], '#faq']))
    spread = lambda s, art, flip='': f'<div class="spread{flip}"><div><h3>{s[0]}</h3><p>{s[1]}</p><ul>{"".join(f"<li>{ic('check')}<span>{x}</span></li>" for x in s[2])}</ul></div>{art}</div>'
    return f'''<!DOCTYPE html>
<html lang="{t['lang']}" class="no-js">
<head>
<meta charset="utf-8" />
<meta name="robots" content="noindex,nofollow" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{t['title']}</title>
<meta name="description" content="{html.escape(t['desc'])}" />
<meta property="og:title" content="WestCode" />
<meta property="og:description" content="{html.escape(t['lead'])}" />
<meta property="og:image" content="https://d1egs.github.io/westcode/assets/og.png?v=1" />
<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />
<meta property="og:site_name" content="WestCode" /><meta property="og:type" content="website" />
<meta property="og:url" content="https://d1egs.github.io/westcode/" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="https://d1egs.github.io/westcode/assets/og.png?v=1" />
{'<script>(function(){var f=location.pathname.split("/").pop()||"index.html";if(new URLSearchParams(location.search).get("lang"))return;var m={"index.html":"de/index.html","privacy.html":"de/datenschutz.html","terms.html":"de/nutzungsbedingungen.html","changelog.html":"de/changelog.html"};if(m[f]&&/^de/i.test(navigator.language||""))location.replace(m[f]);})();</script>' if t['lang'] == 'en' else ''}
<meta name="theme-color" content="#000000" />
<link rel="icon" href="{r}assets/icon.png" />
<link rel="preload" href="{r}assets/rye.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="{r}assets/inter.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="{r}assets/west.css?v=2" />
<script src="{r}assets/site.js?v=3" defer></script>
<script src="{r}assets/topo.js?v=2" defer></script>
</head>
<body>
<canvas id="topo" aria-hidden="true"></canvas>
<a class="skip" href="#main">Skip</a>
<header class="nav"><div class="in">
<a class="brand" href="#top" aria-label="WestCode"><span class="logo" aria-hidden="true"></span>WestCode</a>
<nav aria-label="Main">{nav}</nav>
<div class="right" style="display:flex;align-items:center;gap:16px"><a class="lang" href="{t['otherhref']}">{t['other']}</a><a class="gh" href="{GH}" aria-label="GitHub">{ic('gh')}</a><a class="btn sm primary dl" href="{DL}">{t['download']}</a></div>
</div></header>
<main id="main">
<section class="hero" id="top">
<div class="copy">
<a class="badge" href="{t['chlog']}"><i></i><span data-ver>v1.2.0</span> {t['badge']} {ic('arrow')}</a>
<h1>{t['h1']}</h1>
<p class="lead">{t['lead']}</p>
<div class="cta"><a class="btn primary dl" id="heroDl" href="{DL}">{ic('dl')}<span data-dltext>{t['dlwin']}</span></a><a class="btn" href="{GH}">{ic('gh')}{t['ongh']}</a></div>
<p class="meta"><span data-ver>v1.2.0</span><span>{t['free']}</span><span>{t['small']}</span><span>{t['win']}</span><span data-dls hidden></span></p>
<p class="osnote" data-osnote hidden>{t['osnote']}</p>
</div>
<figure class="shot hero-shot"><img src="{r}assets/shot-chat-sm.webp" srcset="{r}assets/shot-chat-sm.webp 1440w, {r}assets/shot-chat.webp 2880w" sizes="(max-width: 900px) 100vw, 1180px" width="1440" height="900" alt="{t['alt_chat']}" /></figure>
</section>

<section class="band"><div class="in facts">{''.join(f'<div><span class="ti">{ic(k)}</span><b>{a}</b><span>{b}</span></div>' for k, (a, b) in zip(['disk', 'free', 'palette', 'up'], t['facts']))}</div></section>

<section class="band" id="features" style="padding-top:0"><div class="in">
<div class="head"><h2>{t['fh']}</h2><p>{t['fp']}</p></div>
{spread(t['s1'], f'<figure class="shot"><img src="{r}assets/shot-themes-sm.webp" srcset="{r}assets/shot-themes-sm.webp 1440w, {r}assets/shot-themes.webp 2880w" sizes="(max-width: 900px) 100vw, 1180px" width="1440" height="900" loading="lazy" alt="{t["alt_themes"]}" /></figure>')}
{spread(t['s2'], f'<figure class="shot"><img src="{r}assets/shot-walls-sm.webp" srcset="{r}assets/shot-walls-sm.webp 1440w, {r}assets/shot-walls.webp 2880w" sizes="(max-width: 900px) 100vw, 1180px" width="1440" height="900" loading="lazy" alt="{t["alt_walls"]}" /></figure>', ' flip')}
<div class="grid">{''.join(f'<div class="tile"><span class="ti">{ic(k)}</span><h3>{h}</h3><p>{p}</p></div>' for k, h, p in t['grid'])}</div>
</div></section>

<section class="band how" id="how"><div class="in">
<div class="head"><h2>{t['hh']}</h2><p>{t['hp']}</p></div>
<ol class="steps">{''.join(f'<li><span class="ti">{ic(k)}</span><h3>{h}</h3><p>{p}</p></li>' for k, (h, p) in zip(['dl', 'shield', 'zap'], t['steps']))}</ol>
<div class="req">{''.join(f'<span>{x}</span>' for x in t['req'])}</div>
</div></section>

<section class="band" id="faq"><div class="in">
<div class="head"><h2>{t['faqh']}</h2></div>
<div class="faq">{''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in t['faq'])}</div>
</div></section>

<section class="band final"><div class="in">
<span class="logo" aria-hidden="true"></span>
<h2>{t['finh']}</h2><p>{t['finp']}</p>
<div class="cta"><a class="btn primary dl" href="{DL}">{ic('dl')}{t['dlwin']}</a><a class="btn" href="{GH}/releases">{t['allrel']}</a></div>
</div></section>
</main>
<footer><div class="in">
<a class="brand" href="#top"><span class="logo" aria-hidden="true"></span>WestCode</a>
<a href="{t['chlog']}">Changelog</a><a href="{t['privhref']}">{t['privacy']}</a><a href="{t['termshref']}">{t['terms']}</a><a href="{GH}">GitHub</a><a href="{t['otherhref']}">{t['other']}</a>
<small>© <span data-year>2026</span> WestCode · {t['foot']}</small>
</div></footer>
</body>
</html>
'''

open('index.html', 'w', encoding='utf8').write(page(T['en']))
open('de/index.html', 'w', encoding='utf8').write(page(T['de']))
print('ok')
