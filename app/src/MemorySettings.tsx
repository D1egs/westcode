// Settings: what the agent remembers, and which actions it must ask about or never do.
import { createResource, createSignal, For, Show } from 'solid-js';
import { quiet } from './quiet';
import { Plus, Trash2, X } from 'lucide-solid';
import { state } from './store';
import { baseName } from './api';
import { dirKey, dropSaved, factsOf, forget, learn, listSaved, memory, rewrite, RULE_ACTIONS, ruleList, setRules, toast, why, type Rule } from './harness';
import './harness.css';

export function MemorySettings() {
  const here = () => state.sessions.find((x) => x.id === state.active)?.location?.directory || state.project || '';
  const others = () => Object.keys(memory.projects).filter((k) => memory.projects[k].length && k !== dirKey(here()));
  const [show, setShow] = createSignal('');
  return (
    <>
      <h2>Memory</h2>
      <p class="mem-p">Facts the agent keeps between chats. They stay on this computer and are sent to the model you use with each chat. The agent adds to them when it learns something lasting.</p>
      <Facts title="Everywhere" eg="I use pnpm, not npm" />
      <Show when={here()}><Facts title={baseName(here())} dir={here()} eg="Tests run with npm run test:unit" /></Show>
      <Show when={others().length}>
        <h2>Other projects</h2>
        <For each={others()}>{(k) => <Show when={show() === k} fallback={<button class="mem-more" onClick={() => setShow(k)}>{baseName(k)}<small>{memory.projects[k].length}</small></button>}><Facts title={baseName(k)} dir={k} eg="" /></Show>}</For>
      </Show>
    </>
  );
}
function Facts(props: { title: string; dir?: string; eg: string }) {
  const [t, setT] = createSignal('');
  const add = () => { if (!t().trim()) return; if (learn(t(), props.dir)) setT(''); else toast('Already remembered'); };
  return (
    <div class="mem"><h3>{props.title}</h3>
      <For each={factsOf(props.dir)}>{(x, i) => <div class="mem-r"><input value={x} aria-label="Fact" onChange={(e) => rewrite(i(), e.currentTarget.value, props.dir)} /><button class="tb-btn" aria-label="Forget this" title="Forget" onClick={() => forget(i(), props.dir)}><X size={14} /></button></div>}</For>
      <form class="mem-r new" onSubmit={(e) => { e.preventDefault(); add(); }}><input value={t()} placeholder={props.eg ? `Add a fact, like “${props.eg}”` : 'Add a fact'} onInput={(e) => setT(e.currentTarget.value)} /><button class="tb-btn" aria-label="Add" disabled={!t().trim()}><Plus size={15} /></button></form>
    </div>
  );
}

const EFFECT = [['allow', 'Allow'], ['ask', 'Ask'], ['deny', 'Never']] as const;
export function RulesSettings() {
  const [saved, { refetch }] = createResource(() => listSaved().catch(() => null));
  const set = (i: number, p: Partial<Rule>) => setRules(ruleList().map((r, k) => (k === i ? { ...r, ...p } : r)));
  const label = (a: string) => RULE_ACTIONS.find((x) => x.id === a)?.label || a;
  return (
    <>
      <h2>Rules<button class="tb-btn" title="Add a rule" aria-label="Add a rule" onClick={() => setRules([...ruleList(), { action: 'shell', pattern: 'git push *', effect: 'ask' }])}><Plus size={15} /></button></h2>
      <p class="mem-p">Checked before the mode above, from your next message on. When two rules match, the lower one wins. Use * for anything.</p>
      <div class="rl">
        <For each={ruleList()} fallback={<p class="mem-p">No rules. The mode above decides.</p>}>{(r, i) => (
          <div class="rl-r">
            <select aria-label="Action" value={r.action} onChange={(e) => set(i(), { action: e.currentTarget.value })}><For each={RULE_ACTIONS}>{(a) => <option value={a.id}>{a.label}</option>}</For></select>
            <input aria-label="Pattern" value={r.pattern} placeholder={RULE_ACTIONS.find((a) => a.id === r.action)?.eg} onChange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(i(), { pattern: v }); else e.currentTarget.value = r.pattern; }} />
            <div class="mp-lv" role="radiogroup" aria-label="What happens"><For each={EFFECT}>{([v, l]) => <button role="radio" aria-checked={r.effect === v} classList={{ on: r.effect === v }} onClick={() => set(i(), { effect: v })}>{l}</button>}</For></div>
            <button class="tb-btn" aria-label="Delete rule" title="Delete" onClick={() => setRules(ruleList().filter((_, k) => k !== i()))}><Trash2 size={14} /></button>
          </div>)}</For>
      </div>
      <Show when={quiet(saved)?.length}>
        <h2>Always allowed</h2>
        <p class="mem-p">Approvals you gave with “Always allow”.</p>
        <For each={quiet(saved)!}>{(s) => <div class="mem-r"><span><b>{label(s.action)}</b> <code>{s.resource}</code></span><button class="tb-btn" aria-label="Take back" title="Take back" onClick={() => dropSaved(s.id).then(refetch).catch((e) => toast('Could not remove it: ' + why(e)))}><X size={14} /></button></div>}</For>
      </Show>
    </>
  );
}
