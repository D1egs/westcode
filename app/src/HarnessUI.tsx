// What the harness shows in a chat: questions, the task list, live status, context, background work.
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { Check, ChevronDown, CircleAlert, Clock, Layers, Loader, MessageCircleQuestion, Pause, Play, Plus, Square, Trash2, X, ArrowRight } from 'lucide-solid';
import { state, open, answerAsk, skipAsk } from './store';
import { invoke } from '@tauri-apps/api/core';
import { prefs, setPref } from './prefs';
import { compact, contextTokens } from './agentx';
import { latestTodos } from './feed';
import { setPanel } from './ui';
import { addAuto, cancelForm, cancelJob, dropAuto, kilo, loadWork, replyForm, setAuto, toast, toBackground, usageOf, why, work, type Auto, type Field, type Form } from './harness';
import './harness.css';

// ---------- a question from the agent ----------
export function Question(props: { f: Form }) {
  const fields = () => props.f.fields.filter((x) => !x.hidden);
  const [i, setI] = createSignal(0);
  const [ans, setAns] = createSignal<Record<string, unknown>>(Object.fromEntries(props.f.fields.filter((x) => x.default !== undefined).map((x) => [x.key, x.default])));
  const [own, setOwn] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const mine = () => props.f.id.startsWith('ask:'); // asked through Freebuff, answered as a message
  const cur = () => fields()[Math.min(i(), fields().length - 1)];
  const last = () => i() >= fields().length - 1;
  const has = (f: Field, a = ans()) => { const v = a[f.key]; return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== ''; };
  const step = async (over?: Record<string, unknown>) => {
    const a = { ...ans(), ...over }; setAns(a);
    if (!last()) { setI(i() + 1); setOwn(''); return; }
    setBusy(true);
    try { await (mine() ? answerAsk(props.f, a) : replyForm(props.f, a)); } catch (e) { toast('Could not send your answer: ' + why(e)); setBusy(false); }
  };
  const pick = (f: Field, v: string) => {
    if (f.type !== 'multiselect') return step({ [f.key]: v });
    const l = (ans()[f.key] as string[]) || []; setAns({ ...ans(), [f.key]: l.includes(v) ? l.filter((x) => x !== v) : [...l, v] });
  };
  const typed = (f: Field) => {
    const t = own().trim(); if (!t) return has(f) || !f.required ? step() : undefined;
    if (f.type === 'number' || f.type === 'integer') return Number.isFinite(+t) ? step({ [f.key]: +t }) : toast('That needs a number');
    return step({ [f.key]: f.type === 'multiselect' ? [...((ans()[f.key] as string[]) || []), t] : t });
  };
  const skip = async () => { setBusy(true); try { await (mine() ? skipAsk(props.f) : cancelForm(props.f)); } catch (e) { toast('Could not skip: ' + why(e)); setBusy(false); } };
  return (
    <Show when={cur()}>{(f) => (
      <div class="hq" role="group" aria-label="The agent has a question">
        <div class="hq-h"><MessageCircleQuestion size={15} /><b>{f().description || f().title || props.f.title}</b>
          <Show when={fields().length > 1}><small>{i() + 1} of {fields().length}</small></Show>
          <button class="tb-btn" title="Skip" aria-label="Skip this question" disabled={busy()} onClick={skip}><X size={14} /></button></div>
        <Show when={f().type === 'external'}><button class="btn" onClick={() => invoke('open_external', { url: f().url })}>Open the page</button></Show>
        <div class="hq-o">
          <For each={f().type === 'boolean' ? [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] : f().options || []}>{(o: { value: string; label: string; description?: string }) => {
            const on = () => (Array.isArray(ans()[f().key]) ? (ans()[f().key] as string[]).includes(o.value) : ans()[f().key] === o.value);
            return <button disabled={busy()} classList={{ on: on() }} aria-pressed={f().type === 'multiselect' ? on() : undefined} onClick={() => (f().type === 'boolean' ? step({ [f().key]: o.value === 'yes' }) : pick(f(), o.value))}>
              <Show when={f().type === 'multiselect'}><i>{on() ? <Check size={12} /> : null}</i></Show><span><b>{o.label}</b><Show when={o.description}><small>{o.description}</small></Show></span></button>;
          }}</For>
        </div>
        <Show when={f().type !== 'boolean' && f().type !== 'external' && (f().custom !== false || !f().options?.length)}>
          <form class="hq-in" onSubmit={(e) => { e.preventDefault(); typed(f()); }}>
            <input value={own()} disabled={busy()} placeholder={f().placeholder || (f().options?.length ? 'Something else' : 'Your answer')} onInput={(e) => setOwn(e.currentTarget.value)} />
            <button aria-label={last() ? 'Send answer' : 'Next'} disabled={busy() || (!own().trim() && !has(f()))}>{busy() ? <Loader size={14} class="spin" /> : <ArrowRight size={15} />}</button>
          </form>
        </Show>
        <Show when={f().type === 'multiselect' && f().custom === false}><button class="btn primary" disabled={busy() || !has(f())} onClick={() => step()}>{last() ? 'Send' : 'Next'}</button></Show>
        <Show when={f().type === 'external'}><button class="btn primary" disabled={busy()} onClick={() => step({ [f().key]: true })}>Done</button></Show>
      </div>
    )}</Show>
  );
}

// ---------- the task list: one, above the message box ----------
export function TaskList() {
  const items = createMemo(() => (state.active ? latestTodos(state.msgs[state.active] || []) : null) || []);
  const live = () => !!(state.active && state.live[state.active]);
  const done = () => items().filter((t) => t.status === 'completed').length;
  const [min, setMin] = createSignal(localStorage.getItem('oc:tasks-min') === '1');
  const now = () => items().find((t) => t.status === 'in_progress') || items().find((t) => t.status !== 'completed');
  let list: HTMLUListElement | undefined;
  createEffect(() => { now(); min(); queueMicrotask(() => { const e = list?.querySelector<HTMLElement>('[data-s="in_progress"]'); if (e && list) list.scrollTop = e.offsetTop - list.clientHeight / 2; }); });
  return (
    <Show when={items().length > 0 && done() < items().length}>
      <section class="tk" classList={{ min: min(), live: live() }} aria-label="Tasks">
        <button class="tk-h" aria-expanded={!min()} onClick={() => { setMin(!min()); localStorage.setItem('oc:tasks-min', min() ? '1' : ''); }}>
          <span class="tk-now">{min() ? now()?.text : 'Tasks'}</span><small>{done()} of {items().length}</small><ChevronDown size={14} />
        </button>
        <span class="tk-bar"><i style={{ transform: `scaleX(${done() / items().length})` }} /></span>
        <Show when={!min()}>
          <ul ref={list}><For each={items()}>{(t) => <li data-s={t.status}><i><Show when={t.status === 'completed'}><Check size={11} /></Show></i><span>{t.text}</span></li>}</For></ul>
        </Show>
      </section>
    </Show>
  );
}

// ---------- the live line: what is happening, and what you can do about it ----------
export function LiveStatus(props: { sid: string }) {
  const l = () => state.live[props.sid];
  const [now, setNow] = createSignal(Date.now());
  const id = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(id));
  const [moved, setMoved] = createSignal(false);
  const s = (n: number) => { const x = Math.max(0, Math.round(n / 1000)); return x < 60 ? `${x}s` : `${Math.floor(x / 60)}m ${x % 60}s`; };
  const wait = () => { const r = l()?.retry; return r ? r.until - now() : 0; };
  const tool = () => /^Running/.test(l()?.verb || '');
  createEffect(() => { if (!tool()) setMoved(false); });
  return (
    <Show when={l()}>
      <div class="hl" classList={{ need: !!l()!.retry || (tool() && now() - l()!.at > 4000 && !moved()) }} role="status">
        <Show when={l()!.retry} fallback={<Loader size={14} class="spin" />}><CircleAlert size={14} /></Show>
        <span class="verb">{l()!.verb}</span>
        <Show when={l()!.retry} fallback={<span class="meta">{s(now() - l()!.since)}</span>}>
          <span class="meta" title={l()!.retry!.why}>{wait() > 0 ? `trying again in ${s(wait())}` : 'trying again'}{l()!.retry!.attempt ? `, attempt ${l()!.retry!.attempt}` : ''}</span>
        </Show>
        <Show when={tool() && now() - l()!.at > 4000 && !moved()}><button class="hl-b" title="Let this step keep running while the agent carries on" onClick={() => toBackground(props.sid).then(() => { setMoved(true); toast('Running in the background'); loadWork(); }).catch((e) => toast('Could not move it: ' + why(e)))}>Run in background</button></Show>
      </div>
    </Show>
  );
}

// ---------- context ----------
export function ContextMeter() {
  const u = createMemo(() => (state.active ? usageOf(state.active, contextTokens) : null));
  const p = () => (u()?.limit ? Math.min(1, u()!.used / u()!.limit) : 0);
  const [show, setShow] = createSignal(false);
  let box!: HTMLDivElement;
  const away = (e: MouseEvent) => { if (!box?.contains(e.target as Node)) setShow(false); };
  onMount(() => document.addEventListener('mousedown', away)); onCleanup(() => document.removeEventListener('mousedown', away));
  const cost = () => (state.msgs[state.active!] || []).reduce((n, m) => n + (m.cost || 0), 0);
  return (
    <Show when={u() && u()!.limit && u()!.used > 0}>
      <div class="cx" ref={box}>
        <button class="tb-btn cx-b" classList={{ warn: p() > 0.75 }} aria-label={`Context ${Math.round(p() * 100)}% full`} title={`Context ${Math.round(p() * 100)}% full`} onClick={() => setShow(!show())}>
          <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5" /><circle cx="10" cy="10" r="7.5" class="v" pathLength="100" stroke-dasharray={`${Math.max(2, p() * 100)} 100`} /></svg>
        </button>
        <Show when={show()}>
          <div class="cx-pop pop" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setShow(false); } }}>
            <div class="cx-h"><b>{Math.round(p() * 100)}% full</b><span>{u()!.exact ? '' : 'about '}{kilo(u()!.used)} of {kilo(u()!.limit)} tokens</span></div>
            <div class="cx-bar"><i class="a" style={{ width: `${(u()!.cached / u()!.limit) * 100}%` }} /><i class="b" style={{ width: `${((u()!.exact ? u()!.fresh : u()!.used) / u()!.limit) * 100}%` }} /><i class="c" style={{ width: `${(u()!.output / u()!.limit) * 100}%` }} /></div>
            <Show when={u()!.exact} fallback={<p>An estimate until the model reports its count.</p>}>
              <dl><dt class="a">Reused from cache</dt><dd>{kilo(u()!.cached)}</dd><dt class="b">Read new</dt><dd>{kilo(u()!.fresh)}</dd><dt class="c">Last reply</dt><dd>{kilo(u()!.output)}</dd><Show when={cost() > 0}><dt>Cost of this chat</dt><dd>${cost() < 0.01 ? cost().toFixed(4) : cost().toFixed(2)}</dd></Show></dl>
            </Show>
            <div class="cx-auto"><span>Compact by itself</span><div class="mp-lv"><For each={[0, 70, 85]}>{(n) => <button classList={{ on: prefs.autoCompact === n }} onClick={() => setPref('autoCompact', n)}>{n ? `At ${n}%` : 'Never'}</button>}</For></div></div>
            <button class="btn" onClick={() => { setShow(false); compact(state.active!); }}>Compact now</button>
          </div>
        </Show>
      </div>
    </Show>
  );
}

// ---------- background work: chats, commands and schedules ----------
const EVERY = [['15 minutes', '15 minutes'], ['1 hour', 'hour'], ['6 hours', '6 hours']] as const;
const when = (a: Auto) => {
  const t = a.trigger; if (t.type === 'every') return 'Every ' + t.every;
  if (t.type === 'cron') { const m = /^(\d+) (\d+) \* \* (\*|1-5)$/.exec(t.cron || ''); return m ? `${m[3] === '*' ? 'Every day' : 'Weekdays'} at ${m[2].padStart(2, '0')}:${m[1].padStart(2, '0')}` : 'Cron ' + t.cron; }
  return t.at ? new Date(t.at).toLocaleString() : t.type;
};
export function WorkPanel() {
  const running = () => state.sessions.filter((x) => state.live[x.id]);
  const jobs = () => [...work.jobs].sort((a, b) => b.time.started - a.time.started);
  const [adding, setAdding] = createSignal(false);
  const [text, setText] = createSignal('');
  const [kind, setKind] = createSignal('every:1 hour');
  const [time, setTime] = createSignal('09:00');
  const [busy, setBusy] = createSignal(false);
  onMount(loadWork);
  const dir = () => state.sessions.find((x) => x.id === state.active)?.location?.directory || '';
  const act = (p: Promise<unknown>, what: string) => p.catch((e) => toast(`Could not ${what}: ${why(e)}`));
  const create = async () => {
    if (!text().trim() || !state.active || busy()) return;
    const [h, m] = time().split(':').map(Number);
    setBusy(true);
    try {
      await addAuto(state.active, dir(), text().trim(), kind().startsWith('every:') ? { type: 'every', every: kind().slice(6) } : { type: 'cron', cron: `${m} ${h} * * ${kind() === 'weekdays' ? '1-5' : '*'}` });
      setText(''); setAdding(false); toast('Scheduled');
    } catch (e) { toast('Could not schedule it: ' + why(e)); }
    setBusy(false);
  };
  const chat = (id?: string) => state.sessions.find((x) => x.id === id)?.title;
  return (
    <aside class="side-panel sp wk">
      <div class="sp-h"><b>Background work</b><span style={{ flex: 1 }} /><button class="tb-btn" title="Close" aria-label="Close" onClick={() => setPanel(null)}><X size={15} /></button></div>
      <div class="wk-b">
        <Show when={work.error}><p class="wk-err">Couldn't read background work. <button onClick={loadWork}>Try again</button></p></Show>
        <h5>Now</h5>
        <For each={running()}>{(s) => <div class="wk-r"><Loader size={14} class="spin" /><button class="wk-t" onClick={() => open(s.id)}><b>{s.title || 'Chat'}</b><small>{state.live[s.id]?.verb}</small></button></div>}</For>
        <For each={jobs()}>{(j) => (
          <div class="wk-r">{j.status === 'running' ? <Loader size={14} class="spin" /> : j.status === 'completed' ? <Check size={14} /> : <CircleAlert size={14} />}
            <button class="wk-t" onClick={() => open(j.childSessionID || j.sessionID)}><b>{j.command || j.description || j.title || j.kind}</b><small>{{ running: 'Running', completed: 'Finished', error: 'Failed', cancelled: 'Stopped' }[j.status]}</small></button>
            <Show when={j.status === 'running'}><button class="tb-btn" title="Stop" aria-label="Stop" onClick={() => act(cancelJob(j.id), 'stop it')}><Square size={13} /></button></Show></div>
        )}</For>
        <Show when={!running().length && !jobs().length}><p class="wk-none">Nothing is running. Long steps can be moved here with "Run in background".</p></Show>
        <h5>Scheduled<Show when={state.active}><button class="tb-btn" title="New schedule" aria-label="New schedule" onClick={() => setAdding(!adding())}><Plus size={15} /></button></Show></h5>
        <Show when={adding()}>
          <form class="wk-f" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <textarea rows={2} placeholder="What should the agent do?" value={text()} onInput={(e) => setText(e.currentTarget.value)} ref={(el) => queueMicrotask(() => el.focus())} />
            <div><select aria-label="How often" value={kind()} onChange={(e) => setKind(e.currentTarget.value)}><For each={EVERY}>{([v, l]) => <option value={'every:' + v}>Every {l}</option>}</For><option value="daily">Every day at</option><option value="weekdays">Weekdays at</option></select>
              <Show when={!kind().startsWith('every:')}><input type="time" aria-label="Time" value={time()} onInput={(e) => setTime(e.currentTarget.value)} /></Show>
              <button class="btn primary" disabled={!text().trim() || busy()}>Schedule</button></div>
            <small>Runs in this chat with its model, while WestCode is open. Each run uses your quota.</small>
          </form>
        </Show>
        <For each={work.autos}>{(a) => (
          <div class="wk-r"><Clock size={14} /><button class="wk-t" onClick={() => a.sessionID && open(a.sessionID)}><b>{a.name}</b><small>{[a.status === 'paused' ? 'Paused' : a.status === 'done' ? 'Finished' : when(a), chat(a.sessionID), a.runCount ? `${a.runCount} run${a.runCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')}</small></button>
            <Show when={a.status !== 'done'}><button class="tb-btn" title={a.status === 'paused' ? 'Resume' : 'Pause'} aria-label={a.status === 'paused' ? 'Resume' : 'Pause'} onClick={() => act(setAuto(a, a.status === 'paused'), 'change it')}>{a.status === 'paused' ? <Play size={13} /> : <Pause size={13} />}</button></Show>
            <button class="tb-btn" title="Delete" aria-label="Delete" onClick={() => act(dropAuto(a.id), 'delete it')}><Trash2 size={13} /></button></div>
        )}</For>
        <Show when={!work.autos.length && !adding()}><p class="wk-none">{state.active ? 'No schedules yet.' : 'Open a chat to schedule work in it.'}</p></Show>
      </div>
    </aside>
  );
}
/** title bar button, only there while something runs in the background */
export function WorkBadge() {
  const n = () => work.jobs.filter((j) => j.status === 'running').length;
  onMount(() => { if (state.online) loadWork(); });
  return <Show when={n()}><button class="tb-btn wk-badge" title={`${n()} running in the background`} aria-label="Background work" onClick={() => setPanel('tasks')}><Layers size={15} /><b>{n()}</b></button></Show>;
}
