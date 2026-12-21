// The agent can drive the app: start a swarm with models it picks, switch models,
// change the look, open panels. It learns how once per chat (a hidden note at the
// start of its first message) and acts by writing a ```westcode block, which the
// app runs when the turn ends and shows as a small line instead of code.
import * as api from './api';
import { state, pickModel, open, currentModel } from './store';
import { prefs, setPref, pickTheme, themeList, WALLPAPERS } from './prefs';
import { launch, ROLES, type Member } from './swarm';
import { COMMANDS } from './commands';
const NO_AGENT = new Set(['perm', 'team', 'account', 'remember', 'memory']);

import { invoke } from '@tauri-apps/api/core';
import { TASTE } from './craft';

// when each chat last got the note; it goes again after the chat is compacted,
// because the summary replaces the message that carried it
const given = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem('oc:app-given') || '{}'); } catch { return {}; } };
const saveGiven = (g: Record<string, number>) => localStorage.setItem('oc:app-given', JSON.stringify(g));
/** forget that a chat has the note (its first send failed) */
export const ungive = (sid: string) => { const g = given(); delete g[sid]; saveGiven(g); };
const compactedAt = (sid: string) => {
  const c = [...(state.msgs[sid] || [])].reverse().find((m: any) => m.type === 'compaction' && (m.status === 'completed' || m.summary)) as any;
  return c ? c.time?.created || 1 : 0;
};

const RULES = `How to work:
- Talk to the user while you work, like a teammate pairing with them. This matters: the user sees your words, not your tool calls.
  - Start every task with one or two sentences in plain words: what you understood and how you'll do it. Example: "I'll build you a todo app with local storage: first the markup, then the logic and styles, then I'll test it."
  - Before each group of tool calls, write one short line saying what you're about to do and why. Examples: "Let me look at how the routes are set up." "Now I'll write the styles." "Running the tests to check it works."
  - After something important, say what you found or what changed in a sentence ("The bug is in the date parser: it ignores time zones."). Never make two tool calls in a row without having said, at some point, why.
  - Keep these lines short and natural, in the user's language. No filler, no restating the whole request, no long plans unless asked.
- End with a clear wrap-up in normal sentences: what you built or changed, how you checked it, and anything left or not verified. Point to the files to open or the command to run.
- Read the relevant files before changing them. Prefer small, targeted edits over rewriting whole files.
- For any task with 3 or more steps, keep a task list (the "todos" action below) and update it as you go.
- After changing code, verify it: run the build, the tests or the script, and fix what fails before you say it is done. Say plainly what you verified and what you could not.
- Keep going until the task is finished. Don't stop after a plan, don't end with "Let me…" or "Next I'll…"; do it. Ask the user only when you are truly blocked or about to do something destructive.
- Never invent file contents, APIs or results. If something fails, read the error and fix the cause instead of retrying the same thing.
- If your tools take JavaScript code: write plain JavaScript only. Do not use template literals (backticks) or \${} in that code; build strings with quotes and + or with an array and .join("\\n"). Write large files in a few smaller writes.

Skills (do this on your own, the user will not name them):
- When the westcode MCP tools are available, use them to find knowledge: skill_search for skills, vault_search then vault_read for notes (read only the notes you need), resource_search for free assets/docs, discover_search for libraries, tools and tutorials from the indexed awesome lists, project_overview and code_search for unfamiliar projects. Use connected engine/app MCPs (Roblox Studio, Blender, Godot, Figma...) for the work itself.
- Always load agent-excellence for real tasks (no placeholders, verify before claiming done, self-review, protect existing features).
- Before starting any real task, look at your available skills and load every one whose description fits the request and the project (engine, language, files you see). Load them silently; never ask the user which to use.
- Combine complementary skills. Examples: a Roblox reward or shop = roblox-gui-pro + roblox-reward-moments + roblox-vfx-pro + audio-engineering + game-juice. A combat ability = roblox-gameplay-systems + roblox-vfx-pro + roblox-camera-cinematics + game-juice. A Blender asset = blender-pro-modeling + blender-materials-texturing (+ art-direction for a style). A landing page = premium-uiux + web-motion-3d + perf-web. A slow game or site = roblox-perf or perf-web first.
- More combos: Unreal/Unity/Godot game work = the engine skill (unreal-engine, unity-pro) + the aaa-* skills for the area + game-polish-qa near the end. Any VFX = vfx-fundamentals + the engine or style VFX skill + audio-engineering. Websites = anti-generic-design + the style skill (saas-design, web-award-design, luxury-minimal-design...) + web-animation + visual-qa.
- Load more skills when the task moves into a new area; skip skills that do not apply. Follow a loaded skill's quality bar and avoid its listed mistakes.
- After building anything visible, render it, screenshot it, fix the flaws you see, and only then call it done.

Efficiency (always; quality first, never skip verification or security to save tokens):
- Search before reading; read only relevant ranges; edit in place; filter long tool output; don't re-read or re-investigate what you already know.
- Plan in proportion to the task. After 2 failures with one approach, change approach.
- Keep project facts in .westcode/notes.md (see project-memory). For long tasks load token-efficiency; before delegating load agent-delegation.`;

const env = (dir?: string) => `Environment: Windows, PowerShell. Use PowerShell syntax (; not &&, $env:NAME, Get-ChildItem, Remove-Item), backslash or forward-slash paths both work.${dir ? ` Project folder: ${dir}` : ''}`;

const about = () => {
  const bits = [
    prefs.callMe || prefs.profileName ? `Call the user ${prefs.callMe || prefs.profileName}.` : '',
    prefs.work ? `They work in ${prefs.work}.` : '',
    prefs.personal ? `Their preferences: ${prefs.personal}` : '',
  ].filter(Boolean).join(' ');
  return bits ? `
About the user: ${bits}` : '';
};

export async function appPrefixFor(sid: string): Promise<string> {
  const g = given();
  if (g[sid] && g[sid] >= compactedAt(sid)) return '';
  g[sid] = Date.now(); saveGiven(g);
  const dir = state.sessions.find((x) => x.id === sid)?.location?.directory;
  const proj = dir ? await invoke<string>('project_context', { root: dir }).catch(() => '') : '';
  const { memoryText } = await import('./harness');
  const remembered = memoryText(dir);
  const models = usable().map((m) => `${m.providerID}/${m.id} (${m.name})`).join(', ');
  return `<westcode-app>
You are running inside WestCode, a desktop coding app.

${RULES}

${TASTE}

${env(dir)}
${remembered ? `\n${remembered}\n` : ''}${proj ? `\nProject notes (follow any rules in them):\n${proj}\n` : ''}
Besides your normal tools you can control the app itself by writing a fenced block with the language "westcode" holding one JSON object. The app runs it when your reply ends. Use it only when it helps; never explain the block, just write it.

Actions:
- {"action":"swarm","task":"...","agents":[{"name":"Nova","role":"architect|builder|reviewer|researcher|tester|solo","job":"what this member owns","model":"provider/id","count":1}]}  Give each member a short one-word name you choose (they message each other with @Name:) and a job. count repeats that member, numbered (up to 1000 agents in total; up to 100 run at once, the rest queue). Starts several agents on the task in parallel, each in its own chat; their results come back here combined. Use it for large or risky work, for comparing approaches, or when the user asks for a swarm. Pick roles and models yourself; the same model may appear several times. 2 to 6 agents.
- {"action":"model","model":"provider/id"}  Switch this chat's model.
- {"action":"theme","id":"..."}  Themes: ${themeList().map((t) => t.id).join(', ')}
- {"action":"wallpaper","id":"..."}  Wallpapers: ${WALLPAPERS.map((w) => w.id).join(', ')}
- {"action":"command","name":"...","arg":"..."}  Run an app command: ${COMMANDS.filter((c) => c.local && c.n !== 'swarm' && !NO_AGENT.has(c.n)).map((c) => c.n).join(', ')}
- {"action":"artifact","title":"...","html":"<!doctype html>..."}  Show a self-contained HTML page (app, chart, game, mockup) in the artifact panel.
- {"action":"todos","items":[{"text":"...","status":"pending|in_progress|completed"}]}  Show your task list. For any task with 3 or more steps, write it at the start, then write it again with updated statuses as you finish steps (exactly one in_progress). The app pins the newest list above the message box.
- {"action":"remember","scope":"project|user","text":"..."}  Save a short, lasting fact to memory: scope project for facts about this codebase (commands, conventions, decisions), user for facts about the person (preferences, stack, names, decisions). Only things worth knowing in future chats; never secrets or passwords. Don't announce it.

Interactive pieces inside your reply (use them when they make an answer easier to use than plain text):
- A fenced block with the language "ui" holding JSON makes a live widget: {"title":"...","items":[...],"submit":"Send"}. Items: {"type":"button","label":"...","say":"text put in the message box"}, {"type":"copy","label":"...","text":"command or snippet"}, {"type":"select","id":"x","label":"...","options":["a","b"]}, {"type":"slider","id":"x","label":"...","min":0,"max":100,"value":50,"unit":"px"}, {"type":"toggle","id":"x","label":"..."}, {"type":"text","text":"..."}, {"type":"preview","label":"...","html":"<div>...</div>"}. "submit" sends the chosen values back to you. Good for: choosing between options, commands to copy, settings to tune, quick follow-up buttons.
- A short fenced "html" block gets a Preview button; a long one (a full page) opens in the artifact panel.

Models you may use (only these; never any other model, the user may not have access): ${models || 'only the current one'}
Current model: ${prefs.team ? 'chosen per message' : 'the one you are running on'}.${about()}
</westcode-app>

`;
}

export type AppAction = { action: string; [k: string]: any };
const BLOCK = /```westcode\s*\n([\s\S]*?)```/g;
export const actionsIn = (text: string): AppAction[] => {
  const out: AppAction[] = [];
  for (const m of text.matchAll(BLOCK)) { try { const a = JSON.parse(m[1]); if (a && typeof a.action === 'string') out.push(a); } catch { /* not finished or not JSON */ } }
  return out;
};

// The agent may only use models the user can actually run: the one in use plus ones the user picked
// themselves. Never a model from the full catalogue (it may be paid or outside the user's plan).
const key = (m: { providerID: string; id: string }) => `${m.providerID}/${m.id}`;
export const usable = () => {
  const cur = currentModel();
  let picked: string[] = []; try { picked = JSON.parse(localStorage.getItem('oc:recent:model') || '[]'); } catch { /* none */ }
  const ok = new Set([...(cur ? [key(cur)] : []), ...picked]);
  return state.models.filter((m) => ok.has(key(m)));
};
const ref = (v: unknown): api.ModelRef | null => {
  const s = String(v || '').trim().toLowerCase();
  const m = usable().find((x) => key(x).toLowerCase() === s || x.id.toLowerCase() === s || x.name.toLowerCase() === s);
  return m ? { providerID: m.providerID, id: m.id } : null; // unknown or not allowed: the current model is used
};

const ran = new Set<string>(JSON.parse(localStorage.getItem('oc:app-ran') || '[]'));
const mark = (k: string) => { ran.add(k); localStorage.setItem('oc:app-ran', JSON.stringify([...ran].slice(-300))); };

/** run the actions in a finished assistant message, once */
export async function runActions(sid: string, m: api.RawMessage) {
  const text = (m.content || []).filter((p) => p.type === 'text').map((p) => (p as { text: string }).text).join('\n');
  const acts = actionsIn(text);
  for (let i = 0; i < acts.length; i++) {
    const key = `${m.id}:${i}`;
    if (ran.has(key)) continue;
    mark(key);
    const a = acts[i];
    try {
      if (a.action === 'swarm') {
        const members: Member[] = (Array.isArray(a.agents) ? a.agents : []).flatMap((x: any) => Array.from({ length: Math.max(1, Math.min(1000, Number(x.count) || 1)) }, () => ({
          role: ROLES.some((r) => r.id === x.role) ? x.role : 'solo', model: ref(x.model),
          name: String(x.name || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 24) || undefined,
          job: x.job ? String(x.job).slice(0, 400) : undefined,
        }))).slice(0, 1000);
        if (state.active !== sid) await open(sid);
        // a big swarm the agent started on its own needs the user's OK first
        if (members.length > 10 && !(await (await import('./dialog')).ask(`The agent wants to start ${members.length} agents.\n\nThey all use your models and quota. Start them?`, { ok: `Start ${members.length} agents` }))) continue;
        if (members.length) await launch(String(a.task || ''), members, true);
      } else if (a.action === 'model') { const r = ref(a.model); if (r) await pickModel(r); }
      else if (a.action === 'theme' && themeList().some((t) => t.id === a.id)) pickTheme(a.id);
      else if (a.action === 'wallpaper' && WALLPAPERS.some((w) => w.id === a.id)) setPref('wallpaper', a.id);
      // permission and safety settings stay the user's: the agent may not change them
      else if (a.action === 'command' && !NO_AGENT.has(String(a.name))) COMMANDS.find((c) => c.n === a.name && c.local)?.local!(String(a.arg || ''));
      else if (a.action === 'remember' && a.text) {
        const { learn } = await import('./harness');
        const dir = state.sessions.find((x) => x.id === sid)?.location?.directory;
        learn(String(a.text), a.scope === 'project' ? dir : undefined);
      }
      else if (a.action === 'artifact') dispatchEvent(new CustomEvent('oc:artifact', { detail: { title: String(a.title || 'Artifact'), html: String(a.html || '') } }));
    } catch (e) { console.warn('app action failed', a, e); }
  }
}

/** a short human line for a block, shown in place of the code */
export function describe(a: AppAction): string {
  switch (a.action) {
    case 'swarm': return `Started a swarm · ${(a.agents || []).length} agents`;
    case 'model': return `Switched model · ${a.model}`;
    case 'theme': return `Theme · ${a.id}`;
    case 'wallpaper': return `Wallpaper · ${a.id}`;
    case 'command': return `/${a.name}${a.arg ? ' ' + a.arg : ''}`;
    case 'artifact': return `Artifact · ${a.title || 'page'}`;
    case 'remember': return `Saved to memory · ${String(a.text || '').slice(0, 80)}`;
    case 'todos': return `Tasks · ${(a.items || []).filter((t: any) => /complete|done/.test(t.status)).length}/${(a.items || []).length}`;
    default: return a.action;
  }
}
