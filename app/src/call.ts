// One-to-one calls. The server checks who may call whom and hands over the
// connection details (003_voice_calls.sql); sound and picture then go straight
// between the two apps, encrypted by WebRTC.
import { createSignal } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { team, rpc, msgOf, onCallPing, teamOn, openRoom, type Person } from './team';
import { deviceError, pauseVoice } from './voiceNote';
import { prefs } from './prefs';
import { toast } from './ui';

export type Call = { id: string; room: string; with: Person; dir: 'in' | 'out'; state: 'ringing' | 'joining' | 'on' | 'weak' | 'over'; note: string; since: number; mic: boolean; cam: boolean; theirMic: boolean; theirCam: boolean; small: boolean; video: boolean };
const [call, setCall] = createSignal<Call | null>(null);
const [streams, setStreams] = createSignal<{ mine: MediaStream | null; theirs: MediaStream | null }>({ mine: null, theirs: null });
export { call, streams };
const up = (x: Partial<Call>) => { const c = call(); if (c) setCall({ ...c, ...x }); };
type Info = { id: string; room: string; video: boolean; status: string; live: boolean; mine: boolean; with: Person; offer: string | null; answer: string | null };

let pc: RTCPeerConnection | null = null; let side: RTCDataChannel | null = null; let offer = ''; let beat = 0; let giveUp = 0; let weak = 0; let run = 0;
// only used to find out how this computer is reached from outside; no sound or picture passes through them
const ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

async function media(cam: boolean): Promise<MediaStream> {
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  let s: MediaStream; try { s = await navigator.mediaDevices.getUserMedia({ audio }); } catch (e) { throw new Error(deviceError(e)); }
  if (cam) try { s.addTrack((await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } })).getVideoTracks()[0]); } catch (e) { toast(deviceError(e, 'camera')); }
  return s;
}
const quietDown = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());
function build(): RTCPeerConnection {
  const p = new RTCPeerConnection({ iceServers: ICE }); pc = p;
  const theirs = new MediaStream();
  p.ontrack = (e) => { theirs.addTrack(e.track); setStreams({ ...streams(), theirs: new MediaStream(theirs.getTracks()) }); };
  const d = p.createDataChannel('state', { negotiated: true, id: 0 }); side = d;
  d.onopen = tell; d.onmessage = (e) => { if (pc !== p) return; try { const m = JSON.parse(String(e.data).slice(0, 200)); if (m.bye === true) return hangUp(); up({ theirMic: m.mic === true, theirCam: m.cam === true }); } catch { /* not for us */ } };
  p.onconnectionstatechange = () => {
    if (pc !== p || !call()) return; const s = p.connectionState;
    if (s === 'connected') { clearTimeout(giveUp); clearTimeout(weak); hush(); up({ state: 'on', since: call()!.since || Date.now() }); }
    else if (s === 'disconnected') { up({ state: 'weak' }); clearTimeout(weak); weak = window.setTimeout(() => hangUp('The connection was lost'), 15_000); }
    else if (s === 'failed') hangUp(call()!.since ? 'The connection was lost' : 'No direct connection was possible between your networks');
  };
  return p;
}
const tell = () => { const c = call(); if (side?.readyState === 'open' && c) side.send(JSON.stringify({ mic: c.mic, cam: c.cam })); };
/** all ways to reach this computer go out in one piece */
const gathered = (p: RTCPeerConnection) => new Promise<void>((ok) => { if (p.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 2500); p.addEventListener('icegatheringstatechange', () => { if (p.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });

export async function startCall(room: string, person: Person, video: boolean) {
  if (call() && call()!.state !== 'over') return toast('You are already in a call'); const mine = ++run; pauseVoice();
  setCall({ id: '', room, with: person, dir: 'out', state: 'ringing', note: '', since: 0, mic: true, cam: video, theirMic: true, theirCam: false, small: false, video });
  let s: MediaStream | null = null;
  try {
    s = await media(video); if (run !== mine) return quietDown(s);
    setStreams({ mine: s, theirs: null }); up({ cam: !!s.getVideoTracks().length });
    const p = build(); p.addTransceiver(s.getAudioTracks()[0], { direction: 'sendrecv' }); p.addTransceiver(s.getVideoTracks()[0] || 'video', { direction: 'sendrecv' });
    await p.setLocalDescription(await p.createOffer()); await gathered(p); if (run !== mine) return;
    const id = await rpc<string>('call_start', { r: room, video_: video, offer_: p.localDescription!.sdp });
    if (run !== mine) { void rpc('call_end', { call_: id }).catch(() => {}); return; } // hung up while it was being set up
    up({ id }); ring('out'); giveUp = window.setTimeout(() => hangUp('No answer'), 46_000);
  } catch (e) { if (run !== mine) return quietDown(s); finish(msgOf(e)); if (/calling you right now/.test(msgOf(e))) dismiss(); }
}
export async function accept(video: boolean) {
  const c = call(); if (!c || c.dir !== 'in' || c.state !== 'ringing') return; const mine = run; hush(); pauseVoice(); clearTimeout(giveUp); up({ state: 'joining', cam: video });
  let s: MediaStream | null = null;
  try {
    s = await media(video); if (run !== mine) return quietDown(s);
    setStreams({ mine: s, theirs: null }); up({ cam: !!s.getVideoTracks().length });
    const p = build(); await p.setRemoteDescription({ type: 'offer', sdp: offer });
    const [a, v] = p.getTransceivers(); if (!a || !v) throw new Error('The call could not be set up'); a.direction = v.direction = 'sendrecv';
    await a.sender.replaceTrack(s.getAudioTracks()[0]); await v.sender.replaceTrack(s.getVideoTracks()[0] || null);
    await p.setLocalDescription(await p.createAnswer()); await gathered(p); if (run !== mine) return;
    if (!(await rpc<boolean>('call_answer', { call_: c.id, answer_: p.localDescription!.sdp }))) return finish('The call is already over');
    if (run !== mine) return; joined();
  } catch (e) { if (run === mine) hangUp(msgOf(e)); else quietDown(s); }
}
function joined() {
  clearTimeout(giveUp); giveUp = window.setTimeout(() => { if (call() && !call()!.since) hangUp('No direct connection was possible between your networks'); }, 25_000);
  clearInterval(beat); const id = call()!.id; beat = window.setInterval(() => rpc<boolean>('call_beat', { call_: id }).then((ok) => { if (!ok && call()?.id === id) finish('Call ended'); }).catch(() => {}), 20_000);
}
export function hangUp(why = 'Call ended') {
  const c = call(); if (!c || c.state === 'over') return;
  if (side?.readyState === 'open') try { side.send('{"bye":true}'); } catch { /* closing anyway */ }
  if (c.id) void rpc('call_end', { call_: c.id }).catch(() => {}); finish(why);
}
/** everything closes here, whoever ended it: microphone and camera are off before anything else */
function finish(note: string) {
  run++; hush(); clearTimeout(giveUp); clearTimeout(weak); clearInterval(beat); quietDown(streams().mine); setStreams({ mine: null, theirs: null });
  const p = pc; pc = null; side = null; offer = ''; setTimeout(() => p?.close(), 150);
  const c = call(); if (!c) return; const at = run; setCall({ ...c, state: 'over', note, cam: false, theirCam: false }); setTimeout(() => { if (run === at) dismiss(); }, note === 'Call ended' || note === 'Declined' ? 1300 : 3500);
}
/** clear a finished call, then see whether someone rang in the meantime */
export const dismiss = () => { if (call()?.state === 'over') { run++; setCall(null); void look(); } };
export function toggleMic() { const c = call(); if (!c) return; const on = !c.mic; streams().mine?.getAudioTracks().forEach((t) => { t.enabled = on; }); up({ mic: on }); tell(); }
let switching = false;
export async function toggleCam() {
  const c = call(); const p = pc; const s = streams().mine; if (!c || !p || !s || switching) return; switching = true; const mine = run;
  try {
    const old = s.getVideoTracks()[0]; const v = p.getTransceivers()[1];
    if (old) { await v?.sender.replaceTrack(null); old.stop(); s.removeTrack(old); up({ cam: false }); }
    else { const t = (await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } })).getVideoTracks()[0]; if (run !== mine) return t.stop(); await v?.sender.replaceTrack(t); s.addTrack(t); up({ cam: true }); }
    if (run === mine) { setStreams({ ...streams(), mine: new MediaStream(s.getTracks()) }); tell(); }
  } catch (e) { toast(deviceError(e, 'camera')); } finally { switching = false; }
}
export const shrink = (small: boolean) => up({ small });

// ---- the server says something about a call changed ----
/** an answer that never comes must not block later calls */
const soon = <T,>(p: Promise<T>) => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('The server did not answer')), 12_000))]);
let looking = false; let lookAgain = false;
async function look() {
  if (looking) { lookAgain = true; return; } looking = true;
  try {
    const c = call();
    if (c && c.state !== 'over') {
      if (!c.id) return; const i = await soon(rpc<Info>('call_get', { call_: c.id })); if (call()?.id !== c.id || call()!.state === 'over') return;
      const gone = i.status === 'declined' ? 'Declined' : i.status === 'missed' ? (c.dir === 'out' ? 'No answer' : 'Missed call') : 'Call ended';
      if (!['ringing', 'active'].includes(i.status)) return finish(gone);
      if (i.status === 'active' && c.dir === 'in' && c.state === 'ringing') return finish('Answered on another device');
      if (i.status === 'active' && c.dir === 'out' && c.state === 'ringing' && i.answer && pc) { hush(); up({ state: 'joining' }); joined(); await pc.setRemoteDescription({ type: 'answer', sdp: i.answer }); }
      return;
    }
    const i = await soon(rpc<Info | null>('call_get')); if (!i?.offer || (call() && call()!.state !== 'over')) return;
    const mine = ++run; offer = i.offer; const muted = team.home?.rooms.find((r) => r.id === i.room)?.mute;
    setCall({ id: i.id, room: i.room, with: i.with, dir: 'in', state: 'ringing', note: '', since: 0, mic: true, cam: false, theirMic: true, theirCam: false, small: false, video: i.video });
    if (!muted) ring('in'); if (!document.hasFocus() && prefs.notify && !muted) invoke('notify', { title: i.with.name, body: i.video ? 'is video calling you' : 'is calling you' }).catch(() => {});
    giveUp = window.setTimeout(() => { if (run === mine && call()?.state === 'ringing') hangUp('Missed call'); }, 48_000);
  } catch (e) { const c = call(); if (c && c.state !== 'over') hangUp(msgOf(e)); }
  finally { looking = false; if (lookAgain) { lookAgain = false; void look(); } }
}
onCallPing(() => void look(), () => { hangUp(); });
export const openCallChat = () => { const c = call(); if (c) { shrink(true); void openRoom(c.room); } return teamOn(); };

// ---- ringing: soft tones made on the spot ----
let bell: AudioContext | null = null; let bells = 0;
function ring(dir: 'in' | 'out') {
  hush(); const ctx = (bell = new AudioContext());
  const note = (f: number, at: number, len: number, vol: number) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + len + 0.05); };
  const once = () => { const t = ctx.currentTime + 0.05; if (dir === 'in') [659, 784, 988, 784].forEach((f, i) => note(f, t + i * 0.17, 0.5, 0.13)); else { note(440, t, 1, 0.05); note(480, t, 1, 0.05); } };
  once(); bells = window.setInterval(once, dir === 'in' ? 2200 : 3200);
}
function hush() { clearInterval(bells); void bell?.close().catch(() => {}); bell = null; }
addEventListener('beforeunload', () => { if (call() && call()!.state !== 'over') hangUp(); });
