// Discover: WestCode indexes curated GitHub "awesome" lists into one searchable, de-duplicated catalog.
// Vault sources import as Obsidian vaults (licence-checked, with attribution); MCP servers get a security review
// and are only added after the user confirms the exact command. Nothing from a repository runs on its own.
import { createMemo, createSignal, For, onMount, Show, type Accessor } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { RefreshCw, ExternalLink, Download, ShieldCheck, ListPlus, Link2, Globe, Plug, NotebookTabs, List, FolderGit2 } from 'lucide-solid';
import { toast } from './ui';
import { ask } from './dialog';

type Entry = { name: string; url: string; desc: string; category: string; seed: string; kind: string; repo?: string | null; also?: string[] };
type Src = { kind: string; pushed_at: string; license: string | null; stars: number; fetched: number };
const EXTRA = 'oc:discover-extra';
const KINDS: [string, string][] = [['all', 'All'], ['resource', 'Resources'], ['vault', 'Vault sources'], ['mcp', 'MCP servers'], ['list', 'More lists']];

export default function Discover(p: { q: Accessor<string>; onMcp: () => void; onVault: (name: string, path: string) => Promise<void> }) {
  const [idx, setIdx] = createSignal<{ sources: Record<string, Src>; entries: Entry[] }>({ sources: {}, entries: [] });
  const [kind, setKind] = createSignal('all');
  const [busy, setBusy] = createSignal('');
  const [limit, setLimit] = createSignal(120);
  const [dead, setDead] = createSignal<Record<string, boolean>>({});
  const extra = (): [string, string][] => { try { return JSON.parse(localStorage.getItem(EXTRA) || '[]'); } catch { return []; } };
  const load = async () => setIdx(await invoke<any>('discover_index'));
  onMount(load);

  const sync = async () => {
    setBusy('sync');
    try {
      const r = await invoke<{ report: { repo: string; status?: string; error?: string; entries?: number }[]; total: number }>('discover_sync', { extra: extra() });
      const errs = r.report.filter((x) => x.error);
      toast(`${r.total} entries indexed${errs.length ? ` · ${errs[0].error}` : ''}`);
      await load();
    } catch (e) { toast(String(e)); }
    setBusy('');
  };

  const list = createMemo(() => {
    const w = p.q().toLowerCase().split(/\s+/).filter(Boolean);
    return idx().entries.filter((e) => (kind() === 'all' || e.kind === kind()) && w.every((x) => `${e.name} ${e.desc} ${e.category}`.toLowerCase().includes(x)));
  });
  const counts = createMemo(() => { const c: Record<string, number> = { all: idx().entries.length }; for (const e of idx().entries) c[e.kind] = (c[e.kind] || 0) + 1; return c; });

  const importVault = async (e: Entry) => {
    if (!e.repo) return;
    setBusy(e.url);
    try {
      const info = await invoke<any>('discover_repo', { repo: e.repo });
      if (!info.open) { toast(`${e.repo} is licensed ${info.license}: WestCode only imports openly licensed content. Opening it instead.`); invoke('open_external', { url: e.url }); setBusy(''); return; }
      if (!(await ask(`Import ${e.name} as an Obsidian vault?\n\nSource: github.com/${e.repo}\nLicence: ${info.license}\nSize: about ${Math.round((info.size_kb || 0) / 1024)} MB to download\n\nOnly notes and images are copied. A SOURCE.md keeps the attribution.`, { ok: 'Import' }))) { setBusy(''); return; }
      const name = e.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
      const path = await invoke<string>('vault_clone', { name, repo: e.repo, branch: '', sub: '' });
      await p.onVault(name, path);
      toast(`${name} imported to ${path}`);
    } catch (err) { toast(String(err)); }
    setBusy('');
  };

  const addMcp = async (e: Entry) => {
    if (!e.repo) { invoke('open_external', { url: e.url }); return; }
    setBusy(e.url);
    try {
      const a = await invoke<any>('mcp_audit', { repo: e.repo });
      const how = a.remote ? `Remote server: ${a.remote}` : a.command ? `Command: ${a.command.join(' ')}` : '';
      const review = `${e.name}\ngithub.com/${e.repo} · ${a.info.license} · ${a.info.stars} stars · last change ${String(a.info.pushed_at).slice(0, 10)}\n\n${a.flags.length ? 'Review:\n- ' + a.flags.join('\n- ') : 'No warnings found in its manifest and README.'}\n\n${how ? how + '\n\nIt will run only with your permission settings, and nothing runs until you restart WestCode.' : 'No install command found. Opening the repository so you can follow its setup.'}`;
      if (!how) { await ask(review, { ok: 'Open repository', cancel: 'Close' }) && invoke('open_external', { url: e.url }); setBusy(''); return; }
      if (!(await ask(review, { ok: 'Add server', danger: a.flags.length > 2 }))) { setBusy(''); return; }
      const id = e.repo.split('/')[1].toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      const entry = a.remote ? { type: 'remote', url: a.remote, enabled: true } : { type: 'local', command: ['cmd', '/c', ...a.command], enabled: true };
      await invoke('mcp_set', { name: id, entry }); toast(`${e.name} added. Restart to load it.`); p.onMcp();
    } catch (err) { toast(String(err)); }
    setBusy('');
  };

  const indexList = (e: Entry) => {
    if (!e.repo) return;
    const x = extra(); if (!x.some((s) => s[0] === e.repo)) localStorage.setItem(EXTRA, JSON.stringify([...x, [e.repo, 'resource']]));
    sync();
  };
  const checkLinks = async () => {
    setBusy('links');
    const urls = list().slice(0, 40).map((e) => e.url);
    try { const r = await invoke<Record<string, boolean>>('discover_check_links', { urls }); setDead({ ...dead(), ...r }); toast(`${Object.values(r).filter((v) => !v).length} broken of ${urls.length} checked`); } catch (err) { toast(String(err)); }
    setBusy('');
  };

  return (
    <>
      <p class="lib-lead">WestCode indexes {(() => { const n = Object.keys(idx().sources).length; return n ? `${n} awesome ${n === 1 ? 'list' : 'lists'}` : 'curated awesome lists'; })()} into one de-duplicated catalog that you and every agent can search. Only lists that changed upstream are downloaded again.</p>
      <div class="lib-chips">
        <For each={KINDS}>{([k, n]) => <button classList={{ 'lib-chip-on': kind() === k }} onClick={() => { setKind(k); setLimit(120); }}>{n} {counts()[k] || 0}</button>}</For>
        <button class="lib-ext" disabled={!!busy()} onClick={sync} title="Index or refresh the lists"><RefreshCw size={13} />{busy() === 'sync' ? 'Indexing…' : idx().entries.length ? 'Check for updates' : 'Index lists'}</button>
        <Show when={list().length}><button class="lib-ext" disabled={!!busy()} onClick={checkLinks} title="Check the first 40 links"><Link2 size={13} />Check links</button></Show>
      </div>
      <div class="lib-grid">
        <For each={list().slice(0, limit())}>{(e) => (
          <div class="lib-card" classList={{ 'dsc-dead': dead()[e.url] === false }}>
            <div class="lib-ic">{e.kind === 'mcp' ? <Plug size={17} /> : e.kind === 'vault' ? <NotebookTabs size={17} /> : e.kind === 'list' ? <List size={17} /> : /github\.com/i.test(e.url) ? <FolderGit2 size={17} /> : <Globe size={17} />}</div>
            <div class="lib-t"><b><span class="dsc-name">{e.name}</span><Show when={e.category}><em title={e.category}>{e.category}</em></Show></b><small>{e.desc || e.url}</small><small class="dsc-src">from {e.seed}{e.also?.length ? ` +${e.also.length}` : ''}{dead()[e.url] === false ? ' · link broken' : ''}</small></div>
            <div class="lib-act"><div class="lib-acts">
              <button class="lib-ext" title={e.url} onClick={() => invoke('open_external', { url: e.url })}><ExternalLink size={13} /></button>
              <Show when={e.kind === 'vault' && e.repo}><button class="lib-tg" disabled={busy() === e.url} onClick={() => importVault(e)}><Download size={13} />Import</button></Show>
              <Show when={e.kind === 'mcp'}><button class="lib-tg" disabled={busy() === e.url} onClick={() => addMcp(e)}><ShieldCheck size={13} />Review</button></Show>
              <Show when={e.kind === 'list' && e.repo}><button class="lib-tg" disabled={!!busy()} onClick={() => indexList(e)}><ListPlus size={13} />Index</button></Show>
            </div></div>
          </div>
        )}</For>
      </div>
      <Show when={list().length > limit()}><button class="lib-more-btn" onClick={() => setLimit(limit() + 200)}>Show more ({list().length - limit()} left)</button></Show>
      <Show when={!idx().entries.length && busy() !== 'sync'}><p class="lib-lead">Press Index lists to build the catalog (about 20 GitHub requests).</p></Show>
    </>
  );
}
