// The agent can drive the app: start a swarm with models it picks, switch models,
// change the look, open panels. It learns how once per chat (a hidden note at the
// start of its first message) and acts by writing a ```westcode block, which the
// app runs when the turn ends and shows as a small line instead of code.
import * as api from './api';
import { state, pickModel, open } from './store';
import { prefs, setPref, pickTheme, themeList, WALLPAPERS } from './prefs';
import { launch, ROLES, type Member } from './swarm';
import { COMMANDS } from './commands';
const NO_AGENT = new Set(['perm', 'team', 'account', 'remember', 'memory']);

import { invoke } from '@tauri-apps/api/core';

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
- Be brief. Short sentences, no filler, no restating the request, no long intros or recaps. Final summaries: 1 to 3 lines plus what you could not verify.
- Read the relevant files before changing them. Prefer small, targeted edits over rewriting whole files.
- For any task with 3 or more steps, keep a task list (the "todos" action below) and update it as you go.
- After changing code, verify it: run the build, the tests or the script, and fix what fails before you say it is done. Say plainly what you verified and what you could not.
- Keep going until the task is finished. Don't stop after a plan, don't end with "Let me…" or "Next I'll…"; do it. Ask the user only when you are truly blocked or about to do something destructive.
- Never invent file contents, APIs or results. If something fails, read the error and fix the cause instead of retrying the same thing.
- If your tools take JavaScript code: write plain JavaScript only. Do not use template literals (backticks) or \${} in that code; build strings with quotes and + or with an array and .join("\\n"). Write large files in a few smaller writes.
- Finish with a short summary: what changed (files), how you checked it, anything left.`;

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
  const models = state.models.map((m) => `${m.providerID}/${m.id} (${m.name})`).join(', ');
  return `<westcode-app>
You are running inside WestCode, a desktop coding app.

${RULES}

${env(dir)}
${proj ? `\nProject notes (follow any rules in them):\n${proj}\n` : ''}
Besides your normal tools you can control the app itself by writing a fenced block with the language "westcode" holding one JSON object. The app runs it when your reply ends. Use it only when it helps; never explain the block, just write it.

Actions:
- {"action":"swarm","task":"...","agents":[{"name":"Nova","role":"architect|builder|reviewer|researcher|tester|solo","job":"what this member owns","model":"provider/id","count":1}]}  Give each member a short one-word name you choose (they message each other with @Name:) and a job. count repeats that member, numbered (up to 1000 agents in total; up to 100 run at once, the rest queue). Starts several agents on the task in parallel, each in its own chat; their results come back here combined. Use it for large or risky work, for comparing approaches, or when the user asks for a swarm. Pick roles and models yourself; the same model may appear several times. 2 to 6 agents.
- {"action":"model","model":"provider/id"}  Switch this chat's model.
- {"action":"theme","id":"..."}  Themes: ${themeList().map((t) => t.id).join(', ')}
- {"action":"wallpaper","id":"..."}  Wallpapers: ${WALLPAPERS.map((w) => w.id).join(', ')}
- {"action":"command","name":"...","arg":"..."}  Run an app command: ${COMMANDS.filter((c) => c.local && c.n !== 'swarm' && !NO_AGENT.has(c.n)).map((c) => c.n).join(', ')}
- {"action":"artifact","title":"...","html":"<!doctype html>..."}  Show a self-contained HTML page (app, chart, game, mockup) in the artifact panel.
- {"action":"todos","items":[{"text":"...","status":"pending|in_progress|completed"}]}  Show your task list. For any task with 3 or more steps, write it at the start, then write it again with updated statuses as you finish steps (exactly one in_progress). The app pins the newest list above the message box.
- {"action":"remember","text":"..."}  Save a short, lasting fact about the user or their project to their memory (preferences, stack, names, decisions). Only things worth knowing in future chats; never secrets or passwords. Don't announce it.

Interactive pieces inside your reply (use them when they make an answer easier to use than plain text):
- A fenced block with the language "ui" holding JSON makes a live widget: {"title":"...","items":[...],"submit":"Send"}. Items: {"type":"button","label":"...","say":"text put in the message box"}, {"type":"copy","label":"...","text":"command or snippet"}, {"type":"select","id":"x","label":"...","options":["a","b"]}, {"type":"slider","id":"x","label":"...","min":0,"max":100,"value":50,"unit":"px"}, {"type":"toggle","id":"x","label":"..."}, {"type":"text","text":"..."}, {"type":"preview","label":"...","html":"<div>...</div>"}. "submit" sends the chosen values back to you. Good for: choosing between options, commands to copy, settings to tune, quick follow-up buttons.
- A short fenced "html" block gets a Preview button; a long one (a full page) opens in the artifact panel.

Models available: ${models}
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

const ref = (v: unknown): api.ModelRef | null => {
  const s = String(v || ''); const i = s.indexOf('/');
  if (i > 0) return { providerID: s.slice(0, i), id: s.slice(i + 1) };
  const m = state.models.find((x) => x.id === s || x.name.toLowerCase() === s.toLowerCase());
  return m ? { providerID: m.providerID, id: m.id } : null;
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
        if (members.length) await launch(String(a.task || ''), members, true);
      } else if (a.action === 'model') { const r = ref(a.model); if (r) await pickModel(r); }
      else if (a.action === 'theme' && themeList().some((t) => t.id === a.id)) pickTheme(a.id);
      else if (a.action === 'wallpaper' && WALLPAPERS.some((w) => w.id === a.id)) setPref('wallpaper', a.id);
      // permission and safety settings stay the user's: the agent may not change them
      else if (a.action === 'command' && !NO_AGENT.has(String(a.name))) COMMANDS.find((c) => c.n === a.name && c.local)?.local!(String(a.arg || ''));
      else if (a.action === 'remember' && a.text) await (window as any).OllieCodeAccount?.remember?.(String(a.text).slice(0, 400));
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
