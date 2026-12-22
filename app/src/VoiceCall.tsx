// A live voice call with the agent in the chat you have open.
// Everything runs on this PC: Whisper hears you, Kokoro speaks (see voice/engine.ts).
// The reply is spoken sentence by sentence while it is written. Talk over it and it stops to listen.
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { quiet } from './quiet';
import { Mic, MicOff, PhoneOff, Minimize2, Maximize2, ChevronDown, Check, Download, X, Trash2 } from 'lucide-solid';
import { Buddy } from './Buddy';
import { CAST, castOf, dropVoice, KINDS, myVoices } from './voice/cast';
import { state, send, stop, answer } from './store';
import { castVoices, downloaded, downloadSize, hasGpu, NATURAL, systemVoices, VoiceEngine, type Voice } from './voice/engine';
import { isEcho, isHangUp, isNoise, isStop, nextChunk, sentences } from './voice/text';
import './voicecall.css';

type Line = { who: 'you' | 'agent'; text: string };

const [open, setOpen] = createSignal(false);
export const callOpen = open;
export const startCall = () => setOpen(true);
export const endCall = () => setOpen(false);
export const toggleCall = () => setOpen(!open());

const VOICE_KEY = 'oc:call-voice';
const [voiceId, setVoiceId] = createSignal(localStorage.getItem(VOICE_KEY) || CAST[0].id);
/** choose who speaks from the next call on (or right now, during one) */
export const useVoice = (id: string) => { setVoiceId(id); localStorage.setItem(VOICE_KEY, id); };
/** whoever you talk to also greets you on the home page */
export const chosenCast = () => castOf(voiceId()) || CAST[0];
const SPOKEN_MAX = 6; // sentences per message; the rest stays in the chat
const HINT = '\n\n(Live voice call: your text is read aloud. Say what you are doing in one or two short plain sentences, then work. Keep the final answer to a few spoken sentences and leave code, tables and long lists out unless asked. Reply in the language I speak.)';
const manner = () => { const c = castOf(voiceId()); return c?.manner ? `\n(You speak as ${c.name}. Manner: ${c.manner} This changes only how you talk, not what you do.)` : ''; };

export function VoiceCall() {
  const [gpu] = createResource(open, async (o) => (o ? hasGpu() : undefined));
  return <Show when={open() && !gpu.loading && quiet(gpu) !== undefined}><Call gpu={!!quiet(gpu)} /></Show>;
}

function Call(props: { gpu: boolean }) {
  const [stage, setStage] = createSignal<'setup' | 'loading' | 'on' | 'error'>(downloaded(props.gpu) ? 'loading' : 'setup');
  const [load, setLoad] = createSignal({ p: 0, mb: 0 });
  const cached = downloaded(props.gpu);
  const [err, setErr] = createSignal('');
  const [note, setNote] = createSignal('');
  const [muted, setMuted] = createSignal(false);
  const [mini, setMini] = createSignal(false);
  const [hearing, setHearing] = createSignal(false);
  const [speaking, setSpeaking] = createSignal(false);
  const [partial, setPartial] = createSignal('');
  const [lines, setLines] = createSignal<Line[]>([]);
  const [menu, setMenu] = createSignal(false);
  const [secs, setSecs] = createSignal(0);
  const [sys, setSys] = createSignal(systemVoices());
  const voices = createMemo<Voice[]>(() => [...castVoices(props.gpu, sys()), ...(props.gpu ? NATURAL : []), ...sys()]);
  const voice = () => voices().find((v) => v.id === voiceId()) || voices()[0] || NATURAL[0];

  const sid = () => state.active;
  const live = () => !!(sid() && state.live[sid()!]);
  const perm = () => (sid() ? state.perms[sid()!]?.[0] : undefined);

  let recent = '';             // what the agent said lately, to recognise its echo
  let recentAt = 0;
  let quietSince = Date.now();
  let hinted: string | null = null; let told = '';

  const add = (who: Line['who'], text: string) => setLines((l) => {
    const last = l[l.length - 1];
    return last?.who === who && who === 'agent' ? [...l.slice(0, -1), { who, text: last.text + ' ' + text }] : [...l.slice(-40), { who, text }];
  });
  const say = (text: string) => { if (!text) return; recent = (recent + ' ' + text).slice(-1200); recentAt = quietSince = Date.now(); add('agent', text); eng.say(text); };

  const eng = new VoiceEngine({
    progress: (p, mb) => setLoad({ p, mb }),
    partial: (t) => { if (!echo(t) && !isNoise(t)) setPartial(t); },
    final: (t) => { setPartial(''); if (t && !isNoise(t) && !echo(t)) heard(t); },
    interrupt: () => { eng.hush(); skip(); },
    speaking: (on) => { setSpeaking(on); quietSince = Date.now(); if (on) recentAt = Date.now(); },
    hearing: (on) => { setHearing(on); if (!on) setPartial(''); },
    error: (m) => setNote(m),
  }, props.gpu);
  const echo = (t: string) => Date.now() - recentAt < 12000 && isEcho(t, recent);

  // ---------- what the agent writes becomes speech ----------
  const spoken = new Map<string, { pos: number; n: number }>();
  let since = Date.now();
  const textOf = (m: any) => (m.content || []).filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n\n');
  const fresh = () => (sid() ? state.msgs[sid()!] || [] : []).filter((m) => m.type === 'assistant' && m.time.created >= since);
  /** you cut in: do not come back to what it was saying */
  const skip = () => { for (const m of fresh()) spoken.set(m.id, { pos: textOf(m).length, n: spoken.get(m.id)?.n ?? 0 }); };

  createEffect(on(sid, (now, before) => { if (before && now !== before) { eng.hush(); since = Date.now(); spoken.clear(); setLines([]); } }, { defer: true }));
  createEffect(() => {
    if (stage() !== 'on') return;
    for (const m of fresh()) {
      const raw = textOf(m); const at = spoken.get(m.id) || { pos: 0, n: 0 };
      if (raw.length <= at.pos) continue;
      const c = nextChunk(raw, at.pos, !live() || !!m.time.completed);
      if (c.pos === at.pos) continue;
      const parts = sentences(c.text); const room = SPOKEN_MAX - at.n;
      spoken.set(m.id, { pos: c.pos, n: at.n + parts.length });
      if (room <= 0 || !parts.length) continue;
      say(parts.slice(0, room).join(' ') + (parts.length > room ? ' The rest is in the chat.' : ''));
    }
  });
  // approvals need your eyes: say so, and put the buttons in the call
  createEffect(on(() => perm()?.id, (id) => { if (id && stage() === 'on' && voice().lang === 'en') say('I need your okay for something. It is on screen.'); }));

  const heard = (text: string) => {
    if (isHangUp(text)) { endCall(); return; }
    add('you', text); setNote('');
    if (isStop(text)) { eng.hush(); skip(); if (live()) stop(); return; }
    quietSince = Date.now();
    const chat = sid(); const first = !chat || hinted !== chat;
    send(text + (first || told !== voiceId() ? HINT + manner() : '\n\n(voice)'), [], { display: text, onFailure: () => setNote("That didn't send. Say it again.") }).then(() => { hinted = state.active; told = voiceId(); });
  };

  // ---------- lifecycle ----------
  let gone = false;
  const begin = async () => {
    setErr(''); setStage('loading'); eng.voice = voice();
    try {
      await eng.load(); if (gone) return;
      await eng.listen(); if (gone) return;
      since = Date.now(); setStage('on');
      if (voice().lang === 'en') say(live() ? "I'm here. Still working on it." : "I'm listening.");
    } catch (e: any) { if (!gone) { setErr(String(e?.message || e)); setStage('error'); } }
  };
  const onFailed = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.sid === sid()) setNote(d.text); };
  const onVoices = () => setSys(systemVoices());
  const timer = setInterval(() => {
    if (stage() !== 'on') return;
    setSecs((s) => s + 1);
    // a long silent stretch of work gets one short update
    if (live() && !speaking() && !hearing() && !perm() && voice().lang === 'en' && Date.now() - quietSince > 25000) say('Still working on it.');
  }, 1000);
  onMount(() => {
    addEventListener('oc:turn-failed', onFailed);
    window.speechSynthesis?.addEventListener('voiceschanged', onVoices);
    if (stage() === 'loading') begin();
  });
  onCleanup(() => {
    gone = true; eng.close(); clearInterval(timer);
    removeEventListener('oc:turn-failed', onFailed);
    window.speechSynthesis?.removeEventListener('voiceschanged', onVoices);
  });

  const pick = (v: Voice) => { setVoiceId(v.id); localStorage.setItem(VOICE_KEY, v.id); eng.hush(); eng.voice = v; if (stage() === 'on') { const t = v.lang === 'de' ? 'So klinge ich.' : v.cast ? `Hi, I'm ${v.name}.` : 'This is how I sound.'; recent += ' ' + t; recentAt = Date.now(); eng.say(t); } };
  // a voice made during the call takes over at once
  createEffect(on(voiceId, () => { if (stage() === 'on' && eng.voice.id !== voice().id) pick(voice()); }, { defer: true }));
  const forget = (v: Voice) => { if (voice().id === v.id) pick(voices().find((x) => x.id === CAST[0].id) || voices()[0]); dropVoice(v.id); };
  const toggleMute = () => { setMuted(!muted()); eng.mute(muted()); };

  const mode = () => (stage() !== 'on' ? 'idle' : speaking() ? 'speaking' : hearing() ? 'listening' : live() ? (state.live[sid()!]?.verb === 'Thinking' ? 'thinking' : 'working') : muted() ? 'idle' : 'listening');
  const status = () => {
    if (stage() === 'setup') return 'Voice call';
    if (stage() === 'loading') return load().p > 0 && load().p < 1 && !cached ? `Downloading ${Math.round(load().p * 100)}%` : 'Connecting';
    if (stage() === 'error') return "Couldn't start";
    if (perm()) return 'Needs your approval';
    return speaking() ? 'Speaking' : hearing() ? 'Hearing you' : live() ? state.live[sid()!]?.verb || 'Working' : muted() ? 'Muted' : 'Listening';
  };
  const clock = () => `${Math.floor(secs() / 60)}:${String(secs() % 60).padStart(2, '0')}`;

  let feed: HTMLDivElement | undefined;
  createEffect(on([lines, partial], () => queueMicrotask(() => { if (feed) feed.scrollTop = feed.scrollHeight; })));

  return (
    <section class="vc" classList={{ 'vc-mini': mini() }} data-stage={stage()} aria-label="Voice call">
      <button class="vc-orb" tabIndex={mini() ? 0 : -1} aria-label={mini() ? 'Expand call' : undefined} onClick={() => mini() && setMini(false)}>
        <Buddy cast={voice().cast || CAST[0]} state={mode()} level={() => eng.level()} size={mini() ? 40 : menu() ? 96 : 168} />
      </button>
      <div class="vc-status" role="status"><span>{status()}</span><Show when={stage() === 'on'}><time>{clock()}</time></Show></div>

      <Show when={!mini()}>
        <Show when={stage() === 'setup'}>
          <div class="vc-setup">
            <p>Talk with the agent while it works. Speech runs on this PC, so your voice never leaves it.</p>
            <p class="vc-small">Needs a one-time download of about {downloadSize(props.gpu)} from Hugging Face.</p>
            <button class="vc-go" onClick={begin}><Download size={15} />Download and call</button>
          </div>
        </Show>
        <Show when={stage() === 'loading' && !cached}><div class="vc-track"><i style={{ transform: `scaleX(${load().p})` }} /></div></Show>
        <Show when={stage() === 'error'}><div class="vc-setup"><p class="vc-err">{err()}</p><button class="vc-go" onClick={begin}>Try again</button></div></Show>
        <Show when={stage() === 'on' && !menu()}>
          <div class="vc-feed" ref={feed} aria-live="polite">
            <For each={lines()}>{(l) => <p class={'vc-line ' + l.who}>{l.text}</p>}</For>
            <Show when={partial()}><p class="vc-line you now">{partial()}</p></Show>
            <Show when={!lines().some((l) => l.who === 'you') && !partial()}><p class="vc-small">Just talk. Say "stop" to stop the agent, or "hang up" to end.</p></Show>
          </div>
          <Show when={perm()}>{(p) => (
            <div class="vc-ask"><p><b>{p().action}</b><code>{(p().resources || [])[0] || p().message}</code></p>
              <div><button onClick={() => answer(sid()!, p().id, 'reject')}>Deny</button><button class="yes" onClick={() => answer(sid()!, p().id, 'once')}>Allow once</button></div></div>
          )}</Show>
          <Show when={note()}><p class="vc-note">{note()}</p></Show>
        </Show>
      </Show>

      <Show when={menu() && !mini()}>
        <div class="vc-cast" role="radiogroup" aria-label="Voice">
          <For each={voices().filter((v) => v.cast?.kind === 'default')}>{(v) => <button class="vc-first" role="radio" aria-checked={voice().id === v.id} onClick={() => pick(v)}><Buddy cast={v.cast!} size={30} still /><span>{v.name}</span><small>Default</small></button>}</For>
          <Show when={myVoices().length}><h5>Yours</h5><div class="vc-grid"><For each={voices().filter((v) => v.cast?.mine)}>{(v) => (
            <div class="vc-own"><button class="vc-who" role="radio" aria-checked={voice().id === v.id} title={v.cast!.manner} onClick={() => pick(v)}><Buddy cast={v.cast!} size={52} still />{v.name}<small>{v.note}</small></button>
              <button class="vc-del" aria-label={`Delete ${v.name}`} title="Delete" onClick={() => forget(v)}><Trash2 size={12} /></button></div>)}</For></div></Show>
          <For each={KINDS}>{([k, label]) => <Show when={voices().some((v) => v.cast?.kind === k && !v.cast.mine)}><h5>{label}</h5><div class="vc-grid"><For each={voices().filter((v) => v.cast?.kind === k && !v.cast.mine)}>{(v) => (
            <button class="vc-who" role="radio" aria-checked={voice().id === v.id} onClick={() => pick(v)}><Buddy cast={v.cast!} size={52} still />{v.name}<small>{v.note}</small></button>)}</For></div></Show>}</For>
          <details><summary>More voices</summary><For each={voices().filter((v) => !v.cast)}>{(v) => <VoiceRow v={v} on={voice().id === v.id} pick={pick} />}</For></details>
        </div>
      </Show>

      <div class="vc-bar">
        <Show when={!mini()}>
          <div class="vc-voice">
            <button class="vc-pill" aria-expanded={menu()} title="Choose a voice" onClick={() => setMenu(!menu())}><span>{voice().name}</span><ChevronDown size={13} /></button>
          </div>
        </Show>
        <Show when={stage() === 'on'}>
          <button class="vc-btn" classList={{ on: muted() }} onClick={toggleMute} aria-pressed={muted()} aria-label={muted() ? 'Unmute' : 'Mute'} title={muted() ? 'Unmute' : 'Mute'}>{muted() ? <MicOff size={17} /> : <Mic size={17} />}</button>
          <button class="vc-btn" onClick={() => setMini(!mini())} aria-label={mini() ? 'Expand' : 'Minimise'} title={mini() ? 'Expand' : 'Minimise'}>{mini() ? <Maximize2 size={15} /> : <Minimize2 size={15} />}</button>
        </Show>
        <button class="vc-btn" classList={{ end: stage() === 'on' }} onClick={endCall} aria-label={stage() === 'on' ? 'End call' : 'Close'} title={stage() === 'on' ? 'End call' : 'Close'}>{stage() === 'on' ? <PhoneOff size={17} /> : <X size={17} />}</button>
      </div>
    </section>
  );
}

function VoiceRow(props: { v: Voice; on: boolean; pick: (v: Voice) => void }) {
  return <button class="menu-i" role="menuitemradio" aria-checked={props.on} onClick={() => props.pick(props.v)}><span>{props.v.name}</span><small>{props.v.note}</small><Show when={props.on}><Check size={14} /></Show></button>;
}
