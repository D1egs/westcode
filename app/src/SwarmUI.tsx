// The swarm sheet (pick your agents) and the live swarm card in the chat.
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { state, open, answer } from './store';
import { roleOf, merge, forget, laneState, swarmsOf, type Member, type Swarm, type Lane } from './swarm';
import { Icon } from './icons';
import { Markdown } from './Markdown';

const modelName = (m: Member['model']) => (m ? state.models.find((x) => x.id === m.id && x.providerID === m.providerID)?.name || m.id : 'Current model');
const initial = (id: string) => roleOf(id).name.slice(0, 1);

function Avatar(props: { role: string; live?: boolean; status?: string }) {
  return <i class="sw-dot" classList={{ live: props.live }} data-s={props.status} />;
}

/* ---------- the live card ---------- */
function LaneView(props: { l: Lane; since: number }) {
  const st = createMemo(() => laneState(props.l));
  const [open_, setOpen] = createSignal(false);
  const r = () => roleOf(props.l.role);
  const preview = () => st().text.split('\n').filter(Boolean).slice(-3).join('\n');
  return (
    <div class="sw-lane" data-s={st().status}>
      <div class="sw-lane-h">
        <Avatar role={props.l.role} live={st().status === 'working'} status={st().status} />
        <div class="sw-lane-t"><b>{r().name}</b><small>{modelName(props.l.model)}</small></div>
        <span class="sw-st" data-s={st().status}>
          {st().status === 'working' ? st().verb || 'Working' : st().status === 'asking' ? 'Needs you' : st().status === 'done' ? 'Done' : st().status === 'failed' ? 'Failed' : 'Starting'}
        </span>
      </div>
      <Show when={st().asks.length}>
        <div class="sw-ask">
          <span>Wants to {st().asks[0].action.replace(/[_.]/g, ' ')}{st().asks[0].resources?.[0] && st().asks[0].resources[0] !== '*' ? `: ${st().asks[0].resources[0]}` : ''}</span>
          <button class="btn primary" onClick={() => answer(props.l.sid, st().asks[0].id, 'once')}>Allow</button>
          <button class="btn" onClick={() => answer(props.l.sid, st().asks[0].id, 'reject')}>Deny</button>
        </div>
      </Show>
      <Show when={open_()} fallback={<div class="sw-text" classList={{ empty: !preview() }}>{preview() || (st().status === 'working' ? 'Thinking it through…' : 'Waiting to start…')}</div>}>
        <div class="sw-full"><Markdown text={st().text || '(nothing yet)'} /></div>
      </Show>
      <div class="sw-lane-f">
        <span>{st().tools ? `${st().tools} tool${st().tools === 1 ? '' : 's'}` : ''}</span>
        <Show when={st().text}><button onClick={() => setOpen(!open_())}>{open_() ? 'Less' : 'Read all'}</button></Show>
        <button onClick={() => open(props.l.sid)}>Open</button>
      </div>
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
    <section class="sw-card" classList={{ done: all() }}>
      <header class="sw-card-h">
        <Icon.swarm />
        <div class="sw-card-t"><span>{props.sw.task}</span></div>
        <small class="sw-time">{finished()}/{props.sw.lanes.length} · {all() ? 'done' : secs()}</small>
      </header>
      <div class="sw-lanes">
        <For each={props.sw.lanes}>{(l) => <LaneView l={l} since={props.sw.started} />}</For>
      </div>
      <footer class="sw-card-f">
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
