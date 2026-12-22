import './oldpet';
// Slash commands. Local ones run inside the app and send nothing; the others
// wrap your words in a fuller prompt and pick the Agent Team seat that fits.
import { open, pickAgent, state, rename, titleOf, type SendOpts } from './store';
import { compact, forkAt } from './agentx';
import { setPanel } from './ui';
import { MAKE_PET, MAKE_THEME, MAKE_WALL, MAKE_VOICE, watchMake } from './make';
import { prefs, setPref, pickTheme, themeList, WALLPAPERS } from './prefs';

export type Cmd = { n: string; a?: string; d: string; local?: (arg: string) => string | void; wrap?: (task: string) => string; seat?: SendOpts['seat']; bare?: boolean };

const ui = (type: string, detail?: unknown): void => { dispatchEvent(new CustomEvent(type, { detail })); };
const pet = () => window.OllieCodePet;
const P = (lead: string) => (task: string) => `${lead}${task ? `\n\n${task}` : ''}`;
const PLAN = (task: string) => `Make a plan before doing anything. Do not edit files or run commands that change anything yet.
Task: ${task}
Reply with:
1. What you understood the goal to be, in one or two sentences.
2. The files and parts of the code involved.
3. Numbered steps you will take.
4. Risks or questions for me.
Then stop and wait for me to say "go" before making any changes.`;
const find = <T extends { id: string; name: string }>(list: T[], a: string) => list.find((x) => x.id === a.toLowerCase() || x.name.toLowerCase() === a.toLowerCase());

export const COMMANDS: Cmd[] = [
  { n: 'swarm', a: 'task', d: 'Several agents on one task at once', wrap: (t) => `Handle this with a swarm: start a westcode swarm action, choosing the roles, the number of agents and the models that suit the task best (repeating a model is fine). Then tell me in one line who you started and why.

Task: ${t}` },
  // sent to the model
  { n: 'makepet', a: '[idea]', d: 'Have the agent draw you a new pet', wrap: (t) => { watchMake(); return MAKE_PET(t); }, bare: true },
  { n: 'maketheme', a: '[idea]', d: 'Have the agent design a theme', wrap: (t) => { watchMake(); return MAKE_THEME(t); }, bare: true },
  { n: 'makewallpaper', a: '[idea]', d: 'Have the agent make a wallpaper', wrap: (t) => { watchMake(); return MAKE_WALL(t); }, bare: true },
  { n: 'createvoice', a: '[how it should sound]', d: 'Have the agent make its own voice for calls', wrap: (t) => { watchMake(); return MAKE_VOICE(t); }, bare: true },
  { n: 'plan', a: '<task>', d: 'Plan first, change nothing until you say go', wrap: PLAN, seat: 'hard' },
  { n: 'review', d: 'Review uncommitted changes for bugs', wrap: P('Review my uncommitted changes (git diff) for bugs, risky edits and missing cases. List findings by severity with file:line. Do not change anything.'), seat: 'hard', bare: true },
  { n: 'test', a: '[what]', d: 'Write and run tests', wrap: P('Write tests for this and run them. Report what passed and what failed.'), seat: 'hard', bare: true },
  { n: 'debug', a: '<bug>', d: 'Find the root cause of a bug', wrap: P('Find the root cause of this bug before fixing anything. Reproduce it, explain the cause, then propose the fix.'), seat: 'hard' },
  { n: 'refactor', a: '<code>', d: 'Clean up code without changing behaviour', wrap: P('Refactor this to be cleaner and simpler without changing behaviour. Run the tests afterwards.'), seat: 'hard' },
  { n: 'explain', a: '[code]', d: 'Explain code or a concept simply', wrap: P('Explain this clearly and simply. Point to the relevant files and lines. Do not change anything.'), seat: 'ask', bare: true },
  { n: 'doc', a: '<code>', d: 'Write docs or comments', wrap: P('Write clear documentation for this: a short README section or doc comments where they help.'), seat: 'fix' },
  { n: 'commit', d: 'Write a commit message for my changes', wrap: P('Look at my uncommitted changes and write a concise commit message (subject line under 72 characters, then a short body). Do not commit.'), seat: 'fix', bare: true },
  { n: 'short', a: '<question>', d: 'Answer in as few words as possible', wrap: P('Answer as briefly as possible, no preamble:'), seat: 'ask' },
  { n: 'hard', a: '<task>', d: 'Send with the Architect (hard tasks) model', wrap: (t) => t, seat: 'hard' },
  { n: 'ask', a: '<question>', d: 'Send with the Explainer (questions) model', wrap: (t) => t, seat: 'ask' },
  { n: 'fix', a: '<change>', d: 'Send with the Fixer (small fixes) model', wrap: (t) => t, seat: 'fix' },
  // handled here
  { n: 'new', d: 'Start a new chat', local: () => { open(null); } },
  { n: 'compact', d: 'Summarise the chat to free up context', local: () => { if (state.active) compact(state.active); else return 'Open a chat first.'; } },
  { n: 'fork', d: 'Branch this chat into a new one', local: () => { const m = state.active && [...(state.msgs[state.active] || [])].reverse().find((x) => x.type === 'assistant'); if (m) forkAt(state.active!, m.id); else return 'Nothing to branch yet.'; } },
  { n: 'usage', d: 'Show your usage stats', local: () => ui('oc:settings', 'usage') },
  { n: 'mcp', d: 'Manage MCP servers', local: () => ui('oc:settings', 'mcp') },
  { n: 'search', a: '[text]', d: 'Search chats and messages', local: (a) => ui('oc:search', a) },
  { n: 'model', d: 'Open the model picker', local: () => ui('oc:model') },
  { n: 'chat', d: 'Chat mode: just talk, no edits or commands', local: () => { pickAgent('chat'); return 'Chat mode'; } },
  { n: 'code', d: 'Code mode: edit files and run commands', local: () => { pickAgent('build'); return 'Code mode'; } },
  { n: 'planmode', d: 'Plan mode: read-only, plans before acting', local: () => { pickAgent('plan'); return 'Plan mode'; } },
  { n: 'rename', a: '<title>', d: 'Rename this chat', local: (a) => { const s = state.sessions.find((x) => x.id === state.active); if (!s) return 'Open a chat first'; rename(s.id, a); return a ? `Renamed to “${a}”` : `Name reset to “${titleOf(s)}”`; } },
  { n: 'perm', a: '[manual|edits|auto|bypass]', d: 'Set the permission mode', local: (a) => { const m = a.toLowerCase() as any; if (['manual', 'edits', 'auto', 'bypass'].includes(m)) { ui('oc:perm', m); return; } return 'Try: /perm manual, edits, auto or bypass'; } },
  { n: 'team', a: '[on|off]', d: 'Turn Agent Team on or off', local: (a) => { const on = a ? /^(on|1|yes)$/i.test(a) : !prefs.team; setPref('team', on); return `Agent Team ${on ? 'on' : 'off'}`; } },
  { n: 'theme', a: '[name]', d: 'Switch theme, e.g. /theme sakura', local: (a) => { if (!a) return void ui('oc:looks', 'themes'); const t = find(themeList(), a); if (!t) return 'Try: ' + themeList().map((x) => x.id).join(', '); pickTheme(t.id); return t.name; } },
  { n: 'wallpaper', a: '[name]', d: 'Switch wallpaper, e.g. /wallpaper stars', local: (a) => { if (!a) return void ui('oc:looks', 'wallpapers'); const w = find(WALLPAPERS, a); if (!w) return 'Try: ' + WALLPAPERS.map((x) => x.id).join(', '); setPref('wallpaper', w.id); return w.name; } },
  { n: 'settings', d: 'Open Settings', local: () => ui('oc:settings', 'general') },
  { n: 'account', d: 'Your profile, friends and memory', local: () => { (window as any).OllieCodeAccount?.open(); } },
  { n: 'memory', d: 'See and edit what the agent remembers', local: () => { dispatchEvent(new CustomEvent('oc:settings', { detail: 'memory' })); } },
  { n: 'remember', a: '<fact>', d: 'Remember something in every project, e.g. /remember I use pnpm', local: (a) => { if (!a) return 'Try: /remember I prefer TypeScript'; import('./harness').then((h) => dispatchEvent(new CustomEvent('oc:note', { detail: h.learn(a) ? 'Remembered' : 'Already remembered' }))); } },
  { n: 'design', d: 'Design pages, screens and slides on a canvas', local: () => { open(null); import('./design').then((d) => d.setDesigning(true)); } },
  { n: 'work', d: 'Background steps and schedules', local: () => { setPanel('tasks'); } },
  { n: 'pet', a: '[name|pet|think]', d: 'Show the pet, switch pets, or play', local: (a) => { const P_ = pet(); if (!P_) return 'Pets are still loading'; if (!a) { P_.toggle(true); return; } const act = a.toLowerCase(); if (['happy', 'pet', 'sad', 'think'].includes(act)) { P_.set(act === 'pet' ? 'happy' : act as any, 3000); return; } const f = P_.list().find((p: any) => p.id === act || p.name.toLowerCase() === act); if (!f) return 'Try: ' + P_.list().map((p: any) => p.name).join(', '); P_.choose(f.id); return f.name; } },
  { n: 'pets', d: 'Choose a pet', local: () => ui('oc:settings', 'pets') },
  { n: 'createpet', d: 'Add your own pet from an image', local: () => ui('oc:settings', 'pets') },
  { n: 'hidepet', d: 'Hide the pet', local: () => { pet()?.toggle(false); } },
  { n: 'help', d: 'List these commands', local: () => ui('oc:slash') },
];

export const parse = (text: string) => {
  const m = /^\/([a-z0-9_-]+)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  const cmd = m && COMMANDS.find((c) => c.n === m[1].toLowerCase());
  return cmd ? { cmd, rest: (m![2] || '').trim() } : null;
};

/** the open project's own commands, from .westcode/commands/*.md (name.md â†’ /name) */
let projectCmds: string[] = [];
export async function loadProjectCommands(dir: string) {
  const { invoke } = await import('@tauri-apps/api/core');
  const list = dir ? await invoke<[string, string, string][]>('project_commands', { root: dir }).catch(() => []) : [];
  for (const n of projectCmds) { const i = COMMANDS.findIndex((c) => c.n === n); if (i >= 0) COMMANDS.splice(i, 1); }
  projectCmds = [];
  for (const [n, d, body] of list) {
    if (COMMANDS.some((c) => c.n === n)) continue;
    projectCmds.push(n);
    COMMANDS.push({ n, a: body.includes('$ARGUMENTS') ? '[text]' : undefined, d: d || 'Project command', bare: true,
      wrap: (t) => (body.includes('$ARGUMENTS') ? body.split('$ARGUMENTS').join(t) : t ? body + '\n\n' + t : body) });
  }
}
