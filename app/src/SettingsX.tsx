// Settings tabs: Usage (stats from the backend) and MCP servers.
import { state } from './store';
import { createResource, createSignal, For, Show } from 'solid-js';
import { getStats, listMcp, mcpToggle } from './agentx';

const n = (v: number) => (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(v));

const PERIODS = [['Today', 1], ['7 days', 7], ['30 days', 30], ['All time', 0]] as const;
const tot = (t: any) => (t?.input || 0) + (t?.output || 0) + (t?.reasoning || 0) + (t?.cache?.read || 0) + (t?.cache?.write || 0);

export function Usage() {
  const [days, setDays] = createSignal<number>(7);
  const [s] = createResource(days, (d) => getStats(d ? (() => { const x = new Date(); x.setHours(0, 0, 0, 0); return x.getTime() - (d - 1) * 864e5; })() : undefined));
  const name = (m: { id: string; providerID?: string }) => state.models.find((x: any) => x.id === m.id && (!m.providerID || x.providerID === m.providerID))?.name || m.id;
  const rows = () => [...(s.latest?.models || [])].map((m) => ({ ...m, total: tot(m.tokens) })).filter((m) => m.total > 0).sort((a, b) => b.total - a.total);
  const all = () => rows().reduce((a, m) => a + m.total, 0) || 1;
  return (
    <>
      <h2 class="s-h3">Usage</h2>
      <Show when={state.freebuff}>{(f) => (
        <div class="fb-card">
          <div class="fb-top"><b>Freebuff</b><span classList={{ on: !!f().connected }}>{f().connected ? 'Connected' : 'Not connected'}</span></div>
          <Show when={f().quota}>{(q) => (
            <div class="quota">
              <div><span>Free hours left</span><span>{q().hoursRemaining ?? '?'} / {q().hoursLimit ?? '?'} h</span></div>
              <i><b style={{ width: `${Math.round(100 * (q().hoursRemaining ?? 0) / (q().hoursLimit || 1))}%` }} /></i>
            </div>
          )}</Show>
        </div>
      )}</Show>
      <div class="us-seg">
        <For each={PERIODS}>{([l, d]) => <button classList={{ on: days() === d }} onClick={() => setDays(d)}>{l}</button>}</For>
      </div>
      <Show when={s.latest} fallback={<p class="s-note">{s.error ? 'Usage is not available.' : ''}</p>}>
        {(d) => (
          <>
            <div class="us-sum">
              <div><small>Total tokens</small><b>{n(tot(d().tokens))}</b></div>
              <div><small>Input</small><b>{n(d().tokens.input)}</b></div>
              <div><small>Output</small><b>{n(d().tokens.output)}</b></div>
              <div><small>Cached</small><b>{n(d().tokens.cache.read)}</b></div>
              <Show when={d().cost > 0}><div><small>Cost</small><b>${d().cost.toFixed(2)}</b></div></Show>
            </div>
            <div class="us-tbl">
              <div class="us-th"><span>Model</span><span>Input</span><span>Output</span><span>Cached</span><span>Total</span></div>
              <For each={rows()} fallback={<p class="s-note">No usage in this period.</p>}>{(m) => (
                <div class="us-tr">
                  <span class="us-m"><b>{name(m.model)}</b><small>{m.model.providerID || ''}</small><i><em style={{ width: (m.total / all()) * 100 + '%' }} /></i></span>
                  <span>{n(m.tokens?.input || 0)}</span><span>{n(m.tokens?.output || 0)}</span><span>{n(m.tokens?.cache?.read || 0)}</span><span class="us-t">{n(m.total)}</span>
                </div>
              )}</For>
            </div>
          </>
        )}
      </Show>
    </>
  );
}

export function McpServers() {
  const [list, { refetch }] = createResource(listMcp);
  const label: Record<string, string> = { connected: 'Connected', needs_auth: 'Needs sign-in', failed: 'Failed', disabled: 'Off', connecting: 'Connecting' };
  return (
    <>
      <h2 class="s-h3">MCP servers</h2>
      <Show when={list.latest} fallback={<p class="s-note">{list.error ? 'Could not load MCP servers.' : 'Loading…'}</p>}>
        <Show when={list.latest!.length} fallback={<p class="s-note">No MCP servers are set up.</p>}>
          <For each={list.latest}>{(m) => {
            const on = () => m.status.status === 'connected';
            return (
              <div class="mcp-row">
                <i class="mcp-dot" data-s={m.status.status} />
                <div><b>{m.title || m.name}</b><small>{label[m.status.status] || m.status.status}{m.status.error ? ' · ' + m.status.error : ''}</small></div>
                <button class="btn" onClick={async () => { await mcpToggle(m.name, !on()).catch(() => {}); refetch(); }}>{on() ? 'Disconnect' : 'Connect'}</button>
              </div>
            );
          }}</For>
        </Show>
      </Show>
      <button class="lib-open" onClick={() => dispatchEvent(new CustomEvent('oc:library'))}><b>Open the Library</b><span>Add skills, MCP servers and Obsidian vaults in one click</span></button>
    </>
  );
}
