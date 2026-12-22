// Built-in skills come installed. One you remove stays removed.
import { invoke } from '@tauri-apps/api/core';
import { SKILLS } from './catalog';
import { PRO_SKILLS, SKILL_UPGRADES } from './skillsPro';
const FRESH = new Set([...PRO_SKILLS.map((x) => x.name), ...Object.keys(SKILL_UPGRADES)]);

export const removedSkills = (): string[] => { try { return JSON.parse(localStorage.getItem('oc:skills-removed') || '[]'); } catch { return []; } };
export const setRemoved = (name: string, removed: boolean) => {
  const r = new Set(removedSkills()); if (removed) r.add(name); else r.delete(name);
  localStorage.setItem('oc:skills-removed', JSON.stringify([...r]));
};

// heavy: runs when the browser is idle, after first paint
const idle = (fn: () => void) => { const w = window as any; if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 8000 }); else setTimeout(fn, 2500); };

idle(async () => {
  // guides used to sit in the engine's skill folder, where every one of them was added to every chat
  await invoke('skill_migrate', { names: [...SKILLS.map((s) => s.name), 'free-assets'] }).catch(() => {});
  const have = await invoke<string[]>('skill_list').catch(() => null);
  if (!have) return;
  const gone = removedSkills();
  // install missing built-ins, and refresh a built-in when WestCode ships a newer version of it
  const hash = (t: string) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); };
  let seen: Record<string, string> = {}; try { seen = JSON.parse(localStorage.getItem('oc:skill-ver') || '{}'); } catch { /* first run */ }
  for (const s of SKILLS) {
    if (gone.includes(s.name)) continue;
    const h = hash(s.body);
    if (have.includes(s.name) && seen[s.name] === h) continue;
    if (have.includes(s.name) && !seen[s.name] && !FRESH.has(s.name)) { seen[s.name] = h; continue; } // installed before versions were tracked: keep as is
    await invoke('skill_set', { name: s.name, body: s.body }).then(() => { seen[s.name] = h; }).catch(() => {});
  }
  localStorage.setItem('oc:skill-ver', JSON.stringify(seen));
});

/* ---------- free-assets: one skill listing every resource the user keeps on ---------- */
import { RESOURCES } from './catalog';
export const resOff = (): string[] => { try { return JSON.parse(localStorage.getItem('oc:res-off') || '[]'); } catch { return []; } };
export function assetsSkill(off = resOff()) {
  const on = RESOURCES.filter((r) => !off.includes(r.id));
  const kinds = [...new Set(on.map((r) => r.kind))];
  const body = kinds.map((k) => `## ${k}\n` + on.filter((r) => r.kind === k).map((r) => `- **${r.name}** (${r.license}) ${r.url}\n  ${r.note} How: ${r.how}`).join('\n')).join('\n\n');
  return `---\nname: free-assets\ndescription: Free icons, 3D models, textures, images, fonts, audio, animations and UI kits, with licences and how to fetch each. Use whenever a task needs assets instead of drawing or inventing them.\n---\n\n# Free assets\nPrefer CC0/MIT. Keep a CREDITS.md with the source and licence of every asset you add. Download into the project (assets/ or public/), never hotlink in production.\n\n${body}\n`;
}
export const syncAssets = (off = resOff()) => {
  localStorage.setItem('oc:res-off', JSON.stringify(off));
  return invoke('skill_set', { name: 'free-assets', body: assetsSkill(off) });
};
idle(() => { syncAssets().catch(() => {}); });

// keep a copy of the resource list where WestCode's knowledge MCP server can search it
setTimeout(() => { invoke('kb_save_resources', { json: JSON.stringify(RESOURCES.map(({ name, kind, url, license, note, how }) => ({ name, kind, url, license, note, how }))) }).catch(() => {}); }, 3000);
