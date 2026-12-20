// The swarm sheet (pick your agents) and the live swarm card in the chat.
import { createMemo, createSignal, For, Index, onCleanup, Show } from 'solid-js';
import { state, open, answer } from './store';
import { roleOf, merge, forget, laneState, swarmsOf, type Member, type Swarm, type Lane } from './swarm';
import { Icon } from './icons';
import { Markdown } from './Markdown';

const modelName = (m: Member['model']) => (m ? state.models.find((x) => x.id === m.id && x.providerID === m.providerID)?.name || m.id : 'Current model');
const initial = (id: string) => roleOf(id).name.slice(0, 1);

function Avatar(props: { role: string; live?: boolean; status?: string }) {
  return <i class="sw-dot" classList={{ live: props.live }} data-s={props.status} />;
}

/* ---------- the live card: one quiet row per agent, Claude Code style ---------- */
function LaneView(props: { l: Lane; since: number }) {
  const st = createMemo(() => laneState(props.l));
  const [open_, setOpen] = createSignal(false);
  const r = () => roleOf(props.l.role);
  const line = () => st().doing || st().text.split('\n').map((x) => x.trim()).filter(Boolean).slice(-1)[0] || (st().status === 'waiting' ? 'Queued' : st().status === 'working' ? 'Thinking' : '');
  const label = () => ({ working: '', asking: 'Needs you', done: 'Done', failed: 'Failed', waiting: 'Queued' } as Record<string, string>)[st().status];
  return (
    <div class="sw2-lane" data-s={st().status} classList={{ 'sw2-open': open_() }}>
      <button class="sw2-row" onClick={() => setOpen(!open_())}>
        <span class="sw2-dot" data-s={st().status} />
        <b class="sw2-name">{props.l.name || r().name}</b>
        <span class="sw2-role">{r().name}</span>
        <span class="sw2-line" classList={{ 'sw2-shimmer': st().status === 'working' && !st().doing }}>{line()}</span>
        <span class="sw2-meta">{modelName(props.l.model)}{st().tools ? ` · ${st().tools} tool${st().tools === 1 ? '' : 's'}` : ''}</span>
        <Show when={label()}><span class="sw2-st" data-s={st().status}>{label()}</span></Show>
      </button>
      <Show when={st().asks.length}>
        <div class="sw-ask">
          <span>Wants to {st().asks[0].action.replace(/[_.]/g, ' ')}{st().asks[0].resources?.[0] && st().asks[0].resources[0] !== '*' ? `: ${st().asks[0].resources[0]}` : ''}</span>
          <button class="btn primary" onClick={() => answer(props.l.sid, st().asks[0].id, 'once')}>Allow</button>
          <button class="btn" onClick={() => answer(props.l.sid, st().asks[0].id, 'reject')}>Deny</button>
        </div>
      </Show>
      <Show when={open_()}>
        <div class="sw2-body">
          <Show when={st().text} fallback={<p class="sw2-none">Nothing written yet.</p>}><Markdown text={st().text} /></Show>
          <button class="sw2-go" onClick={() => open(props.l.sid)}>Open chat</button>
        </div>
      </Show>
    </div>
  );
}

function Card(props: { sw: Swarm }) {
  const [now, setNow] = createSignal(Date.now());
  const t = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(t));
  const states = createMemo(() => props.sw.lanes.map(laneState));
  const finished = () => states().filter((s) => s.status === 'done' || s.status === 'failed').length;
  const total = () => Math.max(props.sw.total || 0, props.sw.lanes.length, 1);
  const all = () => props.sw.lanes.length > 0 && finished() === total();
  const pct = () => Math.round((finished() / total()) * 100);
  const secs = () => { const s = Math.round((now() - props.sw.started) / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
  let fired = false;
  createMemo(() => { if (all() && props.sw.auto && !props.sw.merged && !fired && states().some((s) => s.text)) { fired = true; merge(props.sw); } });
  return (
    <section class="sw-card sw2" classList={{ done: all() }}>
      <header class="sw2-h">
        <Icon.swarm />
        <span class="sw2-task" title={props.sw.task}>{props.sw.task}</span>
        <small class="sw2-time">{finished()}/{total()} · {all() ? 'done' : secs()}</small>
      </header>
      <div class="sw2-bar"><i style={{ width: `${pct()}%` }} /></div>
      <div class="sw2-lanes">
        <Index each={props.sw.lanes}>{(l) => <LaneView l={l()} since={props.sw.started} />}</Index>
      </div>
      <footer class="sw-card-f sw2-f">
        <Show when={props.sw.merged} fallback={
          <button class="link-btn strong" disabled={!states().some((s) => s.text)} onClick={() => merge(props.sw)}>{all() ? 'Combine results' : 'Combine what is ready'}</button>
        }><span class="sw-merged">Combined below</span></Show>
        <div class="spacer" />
        <button class="link-btn" onClick={() => forget(props.sw)}>Dismiss</button>
      </footer>
    </section>
  );
}

/** the swarms started between two moments, so cards sit in the timeline where they began */
export function SwarmCards(props: { sid: string; from?: number; to?: number }) {
  const list = () => swarmsOf(props.sid).filter((sw) => sw.started >= (props.from ?? 0) && sw.started < (props.to ?? Infinity));
  return <For each={list()}>{(sw) => <Card sw={sw} />}</For>;
}
