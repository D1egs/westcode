// Which of WestCode's guides join a chat. All 151 used to be described in every chat, about 13,000
// tokens per message; now a request brings the one to three that fit it, and most bring none.
export type Guide = { name: string; description: string; body: string };

const STOP = new Set(('a an and any are as at be best build building by can change check code create do each every fix for from get good have help how i if in into is it its keep like '
  + 'make makes making me my need new not of on one or our out over please project run set should so some start task that the their them then these this to up use using want was we when '
  + 'with work working write you your add app file files page thing things better nice very real run runs whole works based between before after while more most must well non trivial design designs system systems game games tool tools quality data').split(' '));
const stem = (w: string) => w.replace(/(?:ies)$/, 'y').replace(/(?:ing|ers?|ed|es|s)$/, (m, i) => (i >= 4 ? '' : m));
const words = (t: string) => (t.toLowerCase().match(/[a-z0-9][a-z0-9+#.]*[a-z0-9+#]|[a-z0-9]/g) || []).flatMap((w) => w.split('.')).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

// advice for every task lives in the prompt itself, so these would only repeat it
const GENERAL = new Set(['agent-excellence', 'work-like-a-pro', 'token-efficiency', 'model-routing', 'project-memory', 'agent-delegation', 'visual-check', 'free-assets']);

// plain requests that share few words with a guide's own description
const CUES: [RegExp, string[]][] = [
  [/\b(landing ?page|homepage|marketing site)\b/i, ['creative-landing-pages', 'anti-generic-design']],
  [/\b(website|web ?page|webseite|homepage)\b/i, ['anti-generic-design', 'premium-uiux']],
  [/\b(write|add|missing|more|schreib\w*)\b.{0,30}\btests?\b|\b(unit|integration|e2e) tests?\b/i, ['write-tests']],
  [/\b(slow|laggy|lags?|faster|speed up|performance)\b.{0,40}\b(react|vue|svelte|solid|web|site|page|bundle|browser)\b|\b(react|vue|svelte|solid|web|site|page|bundle|browser)\b.{0,40}\b(slow|laggy|lags?|faster|speed up|performance)\b/i, ['perf-web']],
  [/\bblender\b/i, ['blender-pro-modeling', 'blender-materials-texturing']],
  [/\bunity\b/i, ['unity-pro']], [/\bunreal\b|\bue5\b/i, ['unreal-engine']], [/\bgodot\b/i, ['godot-gdscript']],
  [/\bthree\.?js\b|\breact three\b/i, ['three-js']], [/\b(postgres\w*|mysql|sqlite|sql|migrations?)\b/i, ['database']],
  [/\b(dark|light) (mode|theme)\b/i, ['theming-dark-light']], [/\b(animat\w+|transitions?|micro-?interactions?)\b/i, ['animation-ui']],
  [/\b(trailer|motion (graphics|video)|video edit\w*|remotion)\b/i, ['video-production', 'remotion-video']],
  [/\b(chrome|browser) extension\b/i, ['chrome-extension']], [/\bdashboard\b/i, ['dashboard-design']], [/\brefactor\w*\b/i, ['refactor-safely']],
];
type Entry = { g: Guide; name: Set<string>; desc: Set<string> };
let cache: { of: Guide[]; n: number; list: Entry[]; df: Map<string, number> } | null = null;
function index(all: Guide[]) {
  if (cache && cache.of === all && cache.n === all.length) return cache;
  const list = all.filter((g) => !GENERAL.has(g.name)).map((g) => ({ g, name: new Set(words(g.name.replace(/-/g, ' '))), desc: new Set(words(g.description)) }));
  const df = new Map<string, number>();
  for (const e of list) for (const w of new Set([...e.name, ...e.desc])) df.set(w, (df.get(w) || 0) + 1);
  return (cache = { of: all, n: all.length, list, df });
}

/** the guides that fit a request, best first; none when nothing clearly fits */
export function pickGuides(text: string, all: Guide[], off: string[] = [], max = 2): Guide[] {
  const { list, df } = index(all);
  const ask = new Set(words(text.slice(0, 1500)));
  if (!ask.size) return [];
  const rare = (w: string) => Math.log(list.length / (df.get(w) || list.length));
  const engine = /\b(roblox|blender|unity|unreal|godot|minecraft)\b/i.test(text);
  const cued = CUES.filter(([re, n]) => re.test(text) && !(engine && /anti-generic|animation-ui|perf-web|theming/.test(n[0]))).flatMap(([, n]) => n);
  const hits = list.filter((e) => !off.includes(e.g.name)).map((e) => {
    let s = 0, inName = 0, n = 0;
    for (const w of ask) {
      if (e.name.has(w)) { s += rare(w) * 2; inName++; n++; } else if (e.desc.has(w)) { s += rare(w); n++; }
    }
    return { g: e.g, s, ok: (inName > 0 && n > 1) || (inName > 0 && inName === e.name.size) || n > 2 };
  }).filter((h) => h.ok && h.s >= 7).sort((a, b) => b.s - a.s);
  const found = hits.filter((h) => h.s >= hits[0].s * 0.6).map((h) => h.g.name);
  // a direct cue comes first, then the closest descriptions
  return [...new Set([...cued, ...found])].filter((n) => !off.includes(n)).slice(0, max).flatMap((n) => all.find((g) => g.name === n) || []);
}
