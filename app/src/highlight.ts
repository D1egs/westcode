// Syntax highlighting with highlight.js core and a small set of languages.
// Results are memoized; callers highlight lazily (when visible or expanded).
import { createSignal } from 'solid-js';

let hljs: typeof import('./hljs-langs').default | null = null;
const [ready, setReady] = createSignal(false);
/** true once highlight.js has loaded; reading it makes callers re-run then */
export const hlReady = ready;
let loading: Promise<void> | null = null;
export const loadHL = () => (loading ||= import('./hljs-langs').then((m) => { hljs = m.default; setReady(true); }));

const ALIAS: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', javascript: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript', typescript: 'typescript',
  html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml', vue: 'xml', svelte: 'xml',
  json: 'json', jsonc: 'json', json5: 'json', css: 'css', scss: 'css', less: 'css',
  py: 'python', python: 'python', rs: 'rust', rust: 'rust',
  sh: 'bash', bash: 'bash', zsh: 'bash', shell: 'bash', console: 'bash',
  ps1: 'powershell', psm1: 'powershell', powershell: 'powershell', pwsh: 'powershell',
  md: 'markdown', markdown: 'markdown', yml: 'yaml', yaml: 'yaml', toml: 'yaml',
  go: 'go', java: 'java', kt: 'java', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', 'c++': 'cpp', cs: 'cpp',
  sql: 'sql',
};

/** highlight.js language for a fence tag or a file name/path, or '' */
export function langOf(tagOrPath: string | undefined): string {
  if (!tagOrPath) return '';
  const s = tagOrPath.toLowerCase().trim();
  if (ALIAS[s]) return ALIAS[s];
  const ext = s.split(/[\\/]/).pop()!.split('.').pop() || '';
  return ALIAS[ext] || '';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
const cache = new Map<string, string>();
const remember = (k: string, v: string) => { if (cache.size > 4000) cache.delete(cache.keys().next().value!); cache.set(k, v); return v; };

/** escaped HTML with hljs spans; plain escaped text when the language is unknown */
export function highlight(code: string, lang: string): string {
  if (!lang || code.length > 200_000) return esc(code);
  if (!ready() || !hljs) { void loadHL(); return esc(code); }
  const k = lang + '\u0000' + code;
  const hit = cache.get(k);
  if (hit !== undefined) return hit;
  try { return remember(k, hljs.highlight(code, { language: lang, ignoreIllegals: true }).value); }
  catch { return esc(code); }
}

/** highlight a whole snippet and split it into per-line HTML with balanced spans */
export function highlightLines(lines: string[], lang: string): string[] {
  if (!lang) return lines.map(esc);
  const html = highlight(lines.join('\n'), lang);
  const out: string[] = [];
  let open: string[] = [];
  for (const raw of html.split('\n')) {
    let line = open.join('');
    const re = /<span[^>]*>|<\/span>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw))) { if (m[0] === '</span>') open.pop(); else open.push(m[0]); }
    line += raw + '</span>'.repeat(open.length);
    out.push(line);
  }
  return out;
}
