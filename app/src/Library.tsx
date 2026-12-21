// Library: one place to add skills, MCP servers and Obsidian vaults. Toggles update in place: nothing reloads or scrolls.
import { createMemo, createSignal, For, onMount, Show, type JSX } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { Accessibility as I_Accessibility, AudioLines as I_AudioLines, BookOpen as I_BookOpen, BookText as I_BookText, Bot as I_Bot, Box as I_Box, Brain as I_Brain, Bug as I_Bug, CalendarDays as I_CalendarDays, ChartColumn as I_ChartColumn, Clapperboard as I_Clapperboard, CloudUpload as I_CloudUpload, Coins as I_Coins, Database as I_Database, Eye as I_Eye, FileCode as I_FileCode, Film as I_Film, FlaskConical as I_FlaskConical, Gamepad as I_Gamepad, Gamepad2 as I_Gamepad2, Gauge as I_Gauge, GitCommitHorizontal as I_GitCommitHorizontal, GitPullRequest as I_GitPullRequest, Globe as I_Globe, GraduationCap as I_GraduationCap, Grid3x3 as I_Grid3x3, Languages as I_Languages, Map as I_Map, Megaphone as I_Megaphone, MessageCircle as I_MessageCircle, MessageSquareQuote as I_MessageSquareQuote, NotebookPen as I_NotebookPen, NotebookText as I_NotebookText, Palette as I_Palette, Puzzle as I_Puzzle, Rocket as I_Rocket, Shapes as I_Shapes, ShieldCheck as I_ShieldCheck, Smartphone as I_Smartphone, SquareTerminal as I_SquareTerminal, Telescope as I_Telescope, Users as I_Users, Video as I_Video, Wand as I_Wand, Webhook as I_Webhook, Wrench as I_Wrench } from 'lucide-solid';
import { ArrowLeft, Search, Sparkles, Plug, NotebookTabs, Check, Plus, RotateCw, FolderOpen, Package, ExternalLink, Compass } from 'lucide-solid';
import { MCPS, SKILLS, VAULTS, RESOURCES, type McpEntry, type VaultTpl } from './catalog';
import { KNOWLEDGE_VAULTS } from './vaultsKb';
if (!VAULTS.some((t) => t.id === KNOWLEDGE_VAULTS[0]?.id)) VAULTS.unshift(...KNOWLEDGE_VAULTS);
import { setRemoved, resOff, syncAssets } from './skillsBoot';
import { toast } from './ui';

type Tab = 'skills' | 'mcp' | 'vaults' | 'res' | 'disc';
import Discover from './Discover';
type Vault = { name: string; path: string };
const vid = (name: string) => 'vault-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const vaultEntry = (path: string) => ({ type: 'local', command: ['cmd', '/c', 'npx', '-y', '@modelcontextprotocol/server-filesystem', path], enabled: true });
const pretty = (s: string) => s.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const desc = (body: string) => /description:\s*(.+)/.exec(body)?.[1] || '';
const ICONS: Record<string, any> = { Accessibility: I_Accessibility, AudioLines: I_AudioLines, BookOpen: I_BookOpen, BookText: I_BookText, Bot: I_Bot, Box: I_Box, Brain: I_Brain, Bug: I_Bug, CalendarDays: I_CalendarDays, ChartColumn: I_ChartColumn, Clapperboard: I_Clapperboard, CloudUpload: I_CloudUpload, Coins: I_Coins, Database: I_Database, Eye: I_Eye, FileCode: I_FileCode, Film: I_Film, FlaskConical: I_FlaskConical, Gamepad: I_Gamepad, Gamepad2: I_Gamepad2, Gauge: I_Gauge, GitCommitHorizontal: I_GitCommitHorizontal, GitPullRequest: I_GitPullRequest, Globe: I_Globe, GraduationCap: I_GraduationCap, Grid3x3: I_Grid3x3, Languages: I_Languages, Map: I_Map, Megaphone: I_Megaphone, MessageCircle: I_MessageCircle, MessageSquareQuote: I_MessageSquareQuote, NotebookPen: I_NotebookPen, NotebookText: I_NotebookText, Palette: I_Palette, Puzzle: I_Puzzle, Rocket: I_Rocket, Shapes: I_Shapes, ShieldCheck: I_ShieldCheck, Smartphone: I_Smartphone, SquareTerminal: I_SquareTerminal, Telescope: I_Telescope, Users: I_Users, Video: I_Video, Wand: I_Wand, Webhook: I_Webhook, Wrench: I_Wrench };
const SKILL_ICON: Record<string, string> = {
  'work-like-a-pro': 'Rocket', 'game-dev': 'Gamepad2', 'web-app': 'Globe', 'visual-check': 'Eye', debug: 'Bug', 'write-tests': 'FlaskConical',
  'git-commit': 'GitCommitHorizontal', 'subagent-team': 'Users', 'roblox-game': 'Box', 'frontend-design': 'Palette', 'api-design': 'Webhook',
  database: 'Database', 'security-review': 'ShieldCheck', performance: 'Gauge', 'docs-writer': 'BookText', 'obsidian-notes': 'NotebookPen',
  'blender-3d': 'Shapes', deploy: 'CloudUpload', research: 'Telescope', 'refactor-safely': 'Wrench',
  'roblox-gui-pro': 'Palette', 'roblox-reward-moments': 'Coins', 'roblox-vfx-pro': 'Wand', 'roblox-camera-cinematics': 'Film', 'roblox-procedural-animation': 'Bot', 'roblox-gameplay-systems': 'Gamepad2', 'roblox-perf': 'Gauge', 'blender-pro-modeling': 'Shapes', 'blender-materials-texturing': 'Palette', 'voxel-pixel-modeling': 'Grid3x3', 'game-juice': 'Rocket', 'environment-art': 'Map', 'art-direction': 'Brain', 'audio-engineering': 'AudioLines', 'premium-uiux': 'Palette', 'web-motion-3d': 'Clapperboard', 'procedural-generation': 'Shapes', 'typescript-architecture': 'FileCode', 'api-reliability': 'Webhook', 'llm-app-engineering': 'Brain', 'testing-strategy': 'FlaskConical', 'perf-web': 'Gauge', 'shader-art': 'Wand',
  'remotion-video': 'Film', 'three-js': 'Box', 'unity-csharp': 'Gamepad', 'godot-gdscript': 'Bot', 'pixel-art-game': 'Grid3x3', 'mobile-app': 'Smartphone', 'chrome-extension': 'Puzzle', 'discord-bot': 'MessageCircle', 'cli-tool': 'SquareTerminal', 'python-scripts': 'FileCode', 'data-analysis': 'ChartColumn', 'seo-landing': 'Megaphone', 'accessibility': 'Accessibility', 'animation-ui': 'Wand', 'code-review': 'GitPullRequest', 'prompt-engineering': 'MessageSquareQuote', 'game-economy': 'Coins', 'level-design': 'Map', 'sound-design': 'AudioLines', 'localization': 'Languages',
};
const Ic = (p: { n: string; size?: number }) => { const C = ICONS[p.n] || Sparkles; return <C size={p.size || 18} />; };

export function Library(props: { onClose: () => void }) {
  const [tab, setTab] = createSignal<Tab>('skills');
  const [q, setQ] = createSignal('');
  const [skills, setSkills] = createSignal<Set<string>>(new Set());
  const [mcps, setMcps] = createSignal<Set<string>>(new Set());
  const [vaults, setVaults] = createSignal<Vault[]>([]);
  const [busy, setBusy] = createSignal<string | null>(null);
  const [dirty, setDirty] = createSignal(false);
  const [off, setOff] = createSignal<string[]>(resOff());
  const [kind, setKind] = createSignal('All');
  const [enabledOnly, setEnabledOnly] = createSignal(false);
  const flipRes = async (id: string) => {
    const n = off().includes(id) ? off().filter(x => x !== id) : [...off(), id];
    setBusy(id);
    try { await syncAssets(n); setOff(n); }
    catch (e) { toast('Could not update resources. ' + String(e)); }
    finally { setBusy(null); }
  };
  onMount(async () => {
    const [s, m, v] = await Promise.all([invoke<string[]>('skill_list').catch(() => []), invoke<string[]>('mcp_names').catch(() => []), invoke<Vault[]>('obsidian_vaults').catch(() => [])]);
    setSkills(new Set(s)); setMcps(new Set(m)); setVaults(v);
  });
  const put = (sig: typeof setSkills, id: string, on: boolean) => sig((p) => { const n = new Set(p); on ? n.add(id) : n.delete(id); return n; });
  const words = createMemo(() => q().toLowerCase().trim().split(/\s+/).filter(Boolean));
  const match = (...values: string[]) => {
    const terms = words();
    if (!terms.length) return true;
    const haystack = values.join(' ').toLowerCase().replace(/[-_]/g, ' ');
    return terms.every(t => haystack.includes(t.replace(/[-_]/g, ' ')));
  };

  const flipSkill = async (sk: (typeof SKILLS)[number]) => {
    const on = !skills().has(sk.name); setBusy(sk.name);
    try { await invoke('skill_set', { name: sk.name, body: on ? sk.body : null }); setRemoved(sk.name, !on); put(setSkills, sk.name, on); }
    catch (e) { toast(String(e)); }
    setBusy(null);
  };
  const flipMcp = async (m: McpEntry) => {
    const on = !mcps().has(m.id); setBusy(m.id);
    try {
      let e: Record<string, unknown> = m.entry;
      if (on && m.resolve === 'studio') {
        const exe = await invoke<string | null>('studio_mcp_path');
        if (!exe) { toast('Roblox Studio is not installed on this PC.'); setBusy(null); return; }
        e = { ...m.entry, command: [exe, '--stdio'] };
      }
      if (on && m.resolve === 'self') e = { ...m.entry, command: [await invoke<string>('kb_exe'), '--mcp'] };
      await invoke('mcp_set', { name: m.id, entry: on ? e : null }); put(setMcps, m.id, on); setDirty(true);
    } catch (e) { toast(String(e)); }
    setBusy(null);
  };
  const flipVault = async (v: Vault) => {
    const id = vid(v.name), on = !mcps().has(id); setBusy(id);
    try { await invoke('mcp_set', { name: id, entry: on ? vaultEntry(v.path) : null }); put(setMcps, id, on); setDirty(true); }
    catch (e) { toast(String(e)); }
    setBusy(null);
  };
  const createVault = async (t: VaultTpl) => {
    setBusy(t.id);
    try {
      if (t.src) toast(`Downloading ${t.name}…`);
      const path = t.src ? await invoke<string>('vault_clone', { name: t.name, repo: t.src.repo, branch: t.src.branch, sub: t.src.sub })
        : await invoke<string>('create_vault', { name: t.name, files: t.files });
      const id = vid(t.name);
      await invoke('mcp_set', { name: id, entry: vaultEntry(path) }); put(setMcps, id, true); setDirty(true);
      setVaults((l) => l.some((x) => x.path === path) ? l : [...l, { name: t.name, path }]);
      toast(`${t.name} created in Documents\\WestCode Vaults and connected`);
    } catch (e) { toast(String(e)); }
    setBusy(null);
  };

  const skillList = createMemo(() => SKILLS.filter((s) => (!enabledOnly() || skills().has(s.name)) && match(s.name, desc(s.body))));
  const mcpList = createMemo(() => MCPS.filter((m) => (!enabledOnly() || mcps().has(m.id)) && match(m.name, m.id, m.note)));
  const vaultList = createMemo(() => vaults().filter((v) => (!enabledOnly() || mcps().has(vid(v.name))) && match(v.name, v.path)));
  const tplList = createMemo(() => VAULTS.filter((t) => !enabledOnly() && match(t.name, t.note)));
  const resList = createMemo(() => RESOURCES.filter((r) => (kind() === 'All' || r.kind === kind()) && (!enabledOnly() || !off().includes(r.id)) && match(r.name, r.note, r.kind, r.license)));
  const count = (t: Tab): number | string => t === 'disc' ? '' : t === 'res' ? RESOURCES.length - off().length : t === 'skills' ? skills().size : t === 'mcp' ? MCPS.filter((m) => mcps().has(m.id)).length : vaults().filter((v) => mcps().has(vid(v.name))).length;

  const Toggle = (p: { on: boolean; id: string; onClick: () => void; add?: string }) => (
    <button class="lib-tg" classList={{ on: p.on }} disabled={!!busy()} aria-pressed={p.on} onClick={(e) => { e.preventDefault(); e.stopPropagation(); p.onClick(); }}>
      <Show when={busy() === p.id} fallback={p.on ? <><Check size={13} />Added</> : <><Plus size={13} />{p.add || 'Add'}</>}><span class="lib-spin" /></Show>
    </button>
  );
  const Card = (p: { icon: JSX.Element; title: string; note: string; tag?: string; children: JSX.Element; on?: boolean }) => (
    <div class="lib-card" classList={{ on: p.on }}>
      <div class="lib-ic">{p.icon}</div>
      <div class="lib-t"><b>{p.title}<Show when={p.tag}><em>{p.tag}</em></Show></b><small title={p.note}>{p.note}</small></div>
      <div class="lib-act">{p.children}</div>
    </div>
  );
  const NAV: [Tab, string, () => JSX.Element][] = [['skills', 'Skills', () => <Sparkles size={16} />], ['mcp', 'MCP servers', () => <Plug size={16} />], ['vaults', 'Vaults', () => <NotebookTabs size={16} />], ['res', 'Resources', () => <Package size={16} />], ['disc', 'Discover', () => <Compass size={16} />]];

  return (
    <div class="lib">
      <aside class="lib-rail">
        <button class="s-back" onClick={props.onClose}><ArrowLeft size={15} />Back to app</button>
        <h1>Library</h1>
        <For each={NAV}>{([id, name, icon]) => (
          <button classList={{ on: tab() === id }} onClick={() => { setTab(id); setQ(''); setEnabledOnly(false); setKind('All'); }}>{icon()}<span>{name}</span><i>{count(id)}</i></button>
        )}</For>
        <p class="lib-foot">Everything here is free. Skills are playbooks the agent loads when a task fits. MCP servers give it new tools. Vaults let it read and write your notes.</p>
      </aside>
      <section class="lib-main">
        <div class="lib-top">
          <label class="lib-search"><Search size={15} /><input placeholder={`Search ${tab() === 'mcp' ? 'MCP servers' : tab() === 'res' ? 'resources' : tab() === 'disc' ? 'the discovered catalog' : tab()}…`} value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <Show when={tab() !== 'disc'}><button class="lib-tg" classList={{on:enabledOnly()}} aria-pressed={enabledOnly()} onClick={() => setEnabledOnly(!enabledOnly())}>Enabled only</button></Show>
          <Show when={dirty()}><button class="lib-restart" onClick={() => invoke('restart_app')}><RotateCw size={14} />Restart to load</button></Show>
        </div>
        <div class="lib-scroll">
          <Show when={tab() !== 'disc' && !(tab() === 'res' ? resList().length : tab() === 'mcp' ? mcpList().length : tab() === 'skills' ? skillList().length : vaultList().length + tplList().length)}>
            <p class="lib-lead" role="status">No matches. <button class="lib-tg" onClick={() => { setQ(''); setKind('All'); setEnabledOnly(false); }}>Clear filters</button></p>
          </Show>
          <Show when={tab() === 'skills'}>
            <div class="lib-grid">
              <For each={skillList()}>{(s) => (
                <Card on={skills().has(s.name)} icon={<Ic n={SKILL_ICON[s.name] || 'Sparkles'} />} title={pretty(s.name)} note={desc(s.body)}>
                  <Toggle on={skills().has(s.name)} id={s.name} onClick={() => flipSkill(s)} />
                </Card>
              )}</For>
            </div>
          </Show>
          <Show when={tab() === 'mcp'}>
            <div class="lib-grid">
              <For each={mcpList()}>{(m) => (
                <Card on={mcps().has(m.id)} icon={<img src={`/prov/${m.icon}.png`} alt="" />} title={m.name} note={m.note} tag={/Signs in/.test(m.note) ? 'Sign-in' : undefined}>
                  <Toggle on={mcps().has(m.id)} id={m.id} onClick={() => flipMcp(m)} />
                </Card>
              )}</For>
            </div>
          </Show>
          <Show when={tab() === 'res'}>
            <p class="lib-lead">Free assets WestCode always knows how to find and download, with their licences. Every agent gets the ones you keep on.</p>
            <div class="lib-chips">
              <For each={['All', ...new Set(RESOURCES.map((r) => r.kind))]}>{(k) => <button classList={{ 'lib-chip-on': kind() === k }} onClick={() => setKind(k)}>{k}</button>}</For>
            </div>
            <div class="lib-grid">
              <For each={resList()}>{(r) => (
                <Card on={!off().includes(r.id)} icon={<img src={`/prov/${r.icon}.png`} alt="" />} title={r.name} note={r.note} tag={/^CC0/.test(r.license) ? 'CC0' : /^(MIT|ISC|Apache|OFL)/.test(r.license) ? r.license.split(' ')[0] : /^Free/.test(r.license) ? 'Free' : /^(Per|CC )/.test(r.license) ? 'Mixed' : 'Free use'}>
                  <div class="lib-acts">
                    <button class="lib-ext" title={r.url} onClick={() => invoke('open_external', { url: r.url })}><ExternalLink size={13} /></button>
                    <button class="lib-tg" disabled={!!busy()} classList={{ on: !off().includes(r.id) }} onClick={() => flipRes(r.id)}>{off().includes(r.id) ? <><Plus size={13} />Add</> : <><Check size={13} />On</>}</button>
                  </div>
                </Card>
              )}</For>
            </div>
          </Show>
          <Show when={tab() === 'disc'}>
            <Discover q={q} onMcp={() => setDirty(true)} onVault={async (name, path) => {
              const id = vid(name);
              await invoke('mcp_set', { name: id, entry: vaultEntry(path) }); put(setMcps, id, true); setDirty(true);
              setVaults((l) => l.some((x) => x.path === path) ? l : [...l, { name, path }]);
            }} />
          </Show>
          <Show when={tab() === 'vaults'}>
            <Show when={vaultList().length}>
              <h3 class="lib-h">Your vaults</h3>
              <div class="lib-grid">
                <For each={vaultList()}>{(v) => (
                  <Card on={mcps().has(vid(v.name))} icon={<img src="/prov/obsidian.md.png" alt="" />} title={v.name} note={v.path}>
                    <Toggle on={mcps().has(vid(v.name))} id={vid(v.name)} add="Connect" onClick={() => flipVault(v)} />
                  </Card>
                )}</For>
              </div>
            </Show>
            <Show when={tplList().length}><h3 class="lib-h">Starter vaults <small>Creates a ready-made vault in Documents\WestCode Vaults and connects it. Open it in Obsidian any time.</small></h3>
            <div class="lib-grid">
              <For each={tplList()}>{(t) => {
                const on = () => mcps().has(vid(t.name));
                return (
                  <Card on={on()} icon={<Ic n={t.icon} />} title={t.name} note={t.note} tag={t.src ? `Source · ${t.src.license}` : `${t.files.length} notes`}>
                    <Show when={on()} fallback={<Toggle on={false} id={t.id} add="Create" onClick={() => createVault(t)} />}>
                      <button class="lib-tg on" onClick={() => { const v = vaults().find((x) => x.name === t.name); if (v) invoke('open_path', { path: v.path }).catch(() => {}); }}><FolderOpen size={13} />Open</button>
                    </Show>
                  </Card>
                );
              }}</For>
            </div></Show>
          </Show>
        </div>
      </section>
    </div>
  );
}
