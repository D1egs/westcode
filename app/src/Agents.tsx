// Subagents panel (Codex / Claude Code style): one card per swarm with progress, a tree of agents with live status,
// expandable output, and the team's message feed.
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import * as L from 'lucide-solid';
import { state, open } from './store';
import { swarmsOf, laneState, roleOf, type Lane, type Swarm } from './swarm';
import { setPanel } from './ui';

const ICON: Record<string, any> = { builder: L.Hammer, architect: L.Compass, reviewer: L.ShieldCheck, researcher: L.Telescope, tester: L.FlaskConical, solo: L.Bot };
const firstLines = (t: string, n = 3) => t.replace(/[#*_`>]/g, '').split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, n).join('\n');
const [now, setNow] = createSignal(Date.now());
// one shared 1s clock, alive only while a card is mounted
let users = 0, clock = 0;
const useClock = () => { if (!users++) { setNow(Date.now()); clock = window.setInterval(() => setNow(Date.now()), 1000); } onCleanup(() => { if (!--users) clearInterval(clock); }); };
const dur = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; };

function StatusIc(p: { s: string }) {
  return (
    <span class="sa-st" data-s={p.s}>
      <Show when={p.s === 'working'} fallback={<Dynamic component={p.s === 'done' ? L.CircleCheck : p.s === 'failed' ? L.CircleX : p.s === 'asking' ? L.CircleHelp : L.CircleDashed} size={15} stroke-width={2.2} />}>
        <L.LoaderCircle size={15} stroke-width={2.4} class="sa-spin" />
      </Show>
    </span>
  );
}

function AgentNode(p: { l: Lane; last: boolean }) {
  const [openIt, setOpen] = createSignal(false);
  const st = () => laneState(p.l);
  const r = () => roleOf(p.l.role);
  return (
    <div class="sa-node" classList={{ last: p.last, open: openIt() }}>
      <button class="sa-row" onClick={() => setOpen(!openIt())}>
        <StatusIc s={st().status} />
        <span class="sa-role" style={{ '--a': r().color }}><Dynamic component={ICON[p.l.role] || L.Bot} size={12} stroke-width={2.4} /></span>
        <span class="sa-name">{p.l.name || r().name}</span>
        <span class="sa-act">{st().status === 'working' ? (st().verb || 'Working…') : st().status === 'asking' ? 'Needs your answer' : st().status === 'failed' ? 'Failed' : st().status === 'done' ? `${st().tools} tool calls` : 'Waiting'}</span>
        <L.ChevronRight size={14} class="sa-chev" />
      </button>
      <Show when={openIt()}>
        <div class="sa-out">
          <Show when={firstLines(st().text, 6)} fallback={<i>No output yet.</i>}>{(t) => <p>{t()}</p>}</Show>
          <button class="sa-open" onClick={() => open(p.l.sid)}><L.SquareArrowOutUpRight size={13} />Open full chat</button>
        </div>
      </Show>
    </div>
  );
}

function SwarmCard(p: { sw: Swarm }) {
  useClock();
  const [feed, setFeed] = createSignal(false);
  const states = createMemo(() => p.sw.lanes.map((l) => laneState(l).status));
  const total = () => Math.max(p.sw.total || 0, p.sw.lanes.length);
  const done = () => states().filter((s) => s === 'done' || s === 'failed').length;
  const running = () => states().some((s) => s === 'working' || s === 'asking') || p.sw.lanes.length < total();
  const pct = () => (total() ? Math.round((done() / total()) * 100) : 0);
  const [more, setMore] = createSignal(false);
  const shown = () => (more() ? p.sw.lanes : p.sw.lanes.slice(0, 12));
  return (
    <section class="sa-card" classList={{ 'sa-live': running() }}>
      <header class="sa-head">
        <span class="sa-hic"><Show when={running()} fallback={<L.Workflow size={15} />}><L.LoaderCircle size={15} class="sa-spin" /></Show></span>
        <div class="sa-ht">
          <b title={p.sw.task}>{p.sw.task || 'Swarm'}</b>
          <small>{done()}/{total()} done · {dur((running() ? now() : p.sw.started + 1) - p.sw.started)}{p.sw.merged ? ' · merged' : ''}</small>
        </div>
      </header>
      <div class="sa-bar"><i style={{ width: `${pct()}%` }} /></div>
      <div class="sa-tree">
        <For each={shown()}>{(l, i) => <AgentNode l={l} last={i() === shown().length - 1 && p.sw.lanes.length >= total()} />}</For>
        <Show when={p.sw.lanes.length > 12 && !more()}><button class="sa-more" onClick={() => setMore(true)}>Show {p.sw.lanes.length - 12} more agents</button></Show>
        <Show when={total() > p.sw.lanes.length}><div class="sa-node last sa-queued"><span class="sa-row"><StatusIc s="waiting" /><span class="sa-name">{total() - p.sw.lanes.length} queued</span><span class="sa-act">start as others finish</span></span></div></Show>
      </div>
      <Show when={p.sw.chat?.length}>
        <button class="sa-feedh" onClick={() => setFeed(!feed())}><L.MessagesSquare size={13} />Team messages · {p.sw.chat!.length}<L.ChevronDown size={13} class="sa-chev2" classList={{ up: feed() }} /></button>
        <Show when={feed()}>
          <div class="sa-feed">
            <For each={p.sw.chat!.slice(-30)}>{(m) => <div class="sa-msg"><b>{m.from}</b><L.ArrowRight size={11} /><b>{m.to}</b><span>{m.text}</span></div>}</For>
          </div>
        </Show>
      </Show>
    </section>
  );
}

export default function AgentsPanel() {
  const list = createMemo(() => (state.active ? [...swarmsOf(state.active)].reverse() : []));
  onCleanup(() => {});
  return (
    <aside class="summary agents sa">
      <div class="sm-h"><b>Subagents</b><button class="tb-btn" aria-label="Close" onClick={() => setPanel(null)}><L.PanelRightClose size={15} /></button></div>
      <div class="sa-scroll">
        <Show when={list().length} fallback={
          <div class="sa-empty"><L.Workflow size={22} /><b>No subagents yet</b><span>Ask for a team, for example “split this into a builder, a reviewer and a tester”, or “swarm 20 agents to test every page”.</span></div>
        }>
          <For each={list()}>{(sw) => <SwarmCard sw={sw} />}</For>
        </Show>
      </div>
    </aside>
  );
}
