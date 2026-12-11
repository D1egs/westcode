// Custom instructions: named instruction sets, one of them active, given to
// every chat as a standing instruction (alongside the project's AGENTS.md).
import { createStore } from 'solid-js/store';
import * as api from './api';

type CI = { on: boolean; active: string; sets: Record<string, string> };
const load = (): CI => { try { return { on: false, active: 'Default', sets: { Default: '' }, ...JSON.parse(localStorage.getItem('oc:ci') || '{}') }; } catch { return { on: false, active: 'Default', sets: { Default: '' } }; } };
const [ci, setCi] = createStore<CI>(load());
export { ci };
const save = () => localStorage.setItem('oc:ci', JSON.stringify(ci));
export const MAX = 20000;

export const activeText = () => (ci.on ? (ci.sets[ci.active] || '').trim() : '');
export function setOn(on: boolean) { setCi('on', on); save(); }
export function choose(name: string) { if (name in ci.sets) { setCi('active', name); save(); } }
export function saveSet(name: string, text: string) {
  name = name.trim() || 'Untitled';
  setCi('sets', name, text.slice(0, MAX)); setCi('active', name); save();
}
export function removeSet(name: string) {
  const sets = { ...ci.sets }; delete sets[name];
  if (!Object.keys(sets).length) sets.Default = '';
  setCi('sets', () => sets); if (!(ci.active in sets)) setCi('active', Object.keys(sets)[0]); save();
}

/** before a message is sent: give the chat the active set, or take it away */
export async function applyTo(sid: string) {
  const t = activeText();
  try { if (t) await api.setInstructions(sid, t); else await api.clearInstructions(sid); } catch { /* chat has none to clear */ }
}

// which instruction text each chat has already been given, so it is sent once per chat and again only when it changes
const given = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem('oc:ci-given') || '{}'); } catch { return {}; } };
const sig = (t: string) => `${t.length}:${[...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)}`;

/** text to put before a message: the active set, when this chat has not had this version yet */
export function prefixFor(sid: string): string {
  const t = activeText();
  const g = given();
  if (!t) { if (g[sid]) { delete g[sid]; localStorage.setItem('oc:ci-given', JSON.stringify(g)); return '<custom-instructions>\nNone. Ignore any earlier custom instructions.\n</custom-instructions>\n\n'; } return ''; }
  if (g[sid] === sig(t)) return '';
  g[sid] = sig(t);
  localStorage.setItem('oc:ci-given', JSON.stringify(g));
  return `<custom-instructions>\nFollow these for the rest of this chat:\n${t}\n</custom-instructions>\n\n`;
}
