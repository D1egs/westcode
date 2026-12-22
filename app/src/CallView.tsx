// The call on screen: ringing card, full view, and a small one while you keep working.
import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js';
import { MessageSquare, Mic, MicOff, Minimize2, Phone, PhoneOff, Video, VideoOff, X } from 'lucide-solid';
import { accept, call, dismiss, hangUp, openCallChat, shrink, streams, toggleCam, toggleMic } from './call';
import { clock } from './voiceNote';
import { Face } from './Face';
import { setTeamOn } from './team';

const Cam = (p: { s: MediaStream | null; class: string; mine?: boolean }) => { let v!: HTMLVideoElement; createEffect(() => { const s = p.s; if (v.srcObject !== s) { v.srcObject = s; if (s) void v.play().catch(() => {}); } }); onCleanup(() => { v.srcObject = null; }); return <video ref={v} class={p.class} autoplay playsinline muted={p.mine} />; };
export function CallView() {
  const live = () => { const c = call(); return !!c && c.state !== 'over'; };
  const [now, setNow] = createSignal(Date.now()); createEffect(on(live, (l) => { if (!l) return; const t = setInterval(() => setNow(Date.now()), 500); onCleanup(() => clearInterval(t)); }));
  const line = () => { const c = call()!; return c.state === 'over' ? c.note : c.state === 'weak' ? 'Reconnecting' : c.state === 'on' ? clock(Math.max(0, now() - c.since) / 1000) : c.state === 'joining' ? 'Connecting' : c.dir === 'in' ? (c.video ? 'Incoming video call' : 'Incoming call') : c.id ? 'Ringing' : 'Calling'; };
  const incoming = () => call()!.dir === 'in' && call()!.state === 'ringing'; const big = () => !incoming() && !call()!.small; const pic = () => call()!.theirCam && ['on', 'weak'].includes(call()!.state);
  let box!: HTMLDivElement; createEffect(on(() => !!call() && big(), (b) => { if (b) queueMicrotask(() => box?.focus({ preventScroll: true })); }));
  return <Show when={call()}>
    <div ref={box} tabindex="-1" class="pcall" classList={{ 'pc-big': big(), 'pc-mini': !big() && !incoming(), 'pc-ask': incoming(), 'pc-pic': pic() }} role="dialog" aria-label={`Call with ${call()!.with.name}`} onKeyDown={(e) => { if (e.key === 'Escape' && big()) { e.stopPropagation(); shrink(true); } }}>
      {/* one player for the whole call, so changing the size never cuts the sound */}
      <Cam s={streams().theirs} class="call-theirs" />
      <div class="call-who" onClick={() => { if (!big() && !incoming()) shrink(false); }}><Show when={!pic() || !big()}><Face p={call()!.with} size={big() ? 112 : 40} /></Show><span><b>{call()!.with.name}</b><small role={call()!.state === 'on' ? 'timer' : 'status'}>{line()}<Show when={!call()!.theirMic && call()!.state === 'on'}> · muted</Show></small></span></div>
      <Show when={call()!.cam && big()}><Cam s={streams().mine} class="call-mine" mine /></Show>
      <div class="call-b">
        <Show when={call()!.state !== 'over'} fallback={<button class="call-x" aria-label="Close" onClick={dismiss}><X size={18} /></button>}>
          <Show when={incoming()} fallback={<>
            <button class="call-x" classList={{ off: !call()!.mic }} aria-pressed={!call()!.mic} title={call()!.mic ? 'Mute' : 'Unmute'} aria-label={call()!.mic ? 'Mute' : 'Unmute'} onClick={toggleMic}>{call()!.mic ? <Mic size={18} /> : <MicOff size={18} />}</button>
            <Show when={big()}>
              <button class="call-x" classList={{ off: !call()!.cam }} aria-pressed={call()!.cam} title={call()!.cam ? 'Turn camera off' : 'Turn camera on'} aria-label={call()!.cam ? 'Turn camera off' : 'Turn camera on'} onClick={() => void toggleCam()}>{call()!.cam ? <Video size={18} /> : <VideoOff size={18} />}</button>
              <button class="call-x" title="Open chat" aria-label="Open chat" onClick={() => { openCallChat(); setTeamOn(true); }}><MessageSquare size={18} /></button>
              <button class="call-x" title="Make smaller" aria-label="Make smaller" onClick={() => shrink(true)}><Minimize2 size={18} /></button>
            </Show>
            <button class="call-x end" title="Hang up" aria-label="Hang up" onClick={() => hangUp()}><PhoneOff size={18} /></button></>}>
            <button class="call-x end" title="Decline" aria-label="Decline" onClick={() => hangUp('Declined')}><PhoneOff size={18} /></button>
            <Show when={call()!.video}><button class="call-x yes" title="Answer with camera" aria-label="Answer with camera" onClick={() => void accept(true)}><Video size={18} /></button></Show>
            <button class="call-x yes" title="Answer" aria-label="Answer" onClick={() => void accept(false)}><Phone size={18} /></button>
          </Show>
        </Show>
      </div>
    </div></Show>;
}
