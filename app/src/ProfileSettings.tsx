// Your profile: what friends see, and who else may see it. Saves by itself when you leave a field.
import { createSignal, For, Show, type JSX } from 'solid-js';
import { Globe, Lock, LogOut, Plus, ShieldCheck, Trash2, X } from 'lucide-solid';
import { account, acct, offline } from './account';
import { Avatar, choosePic, clearPic, myPic } from './Avatar';
import { prefs, setPref } from './prefs';
import { ask } from './dialog';
import { toast } from './ui';
import { Icon } from './icons';
import { LinkIcon, linkName, toLink } from './links';
import './profile.css';

const WAIT = 30 * 864e5;
const say = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Field(p: { t: string; n?: string; max?: number; len?: number; children: JSX.Element }) {
  return <label class="pf-f"><span class="pf-l"><b>{p.t}</b><Show when={p.max}><i classList={{ near: (p.len || 0) > p.max! * .9 }}>{p.len || 0}/{p.max}</i></Show></span>{p.children}<Show when={p.n}><small>{p.n}</small></Show></label>;
}

export function ProfileSettings(p: { more: JSX.Element }) {
  let file!: HTMLInputElement;
  const [bye, setBye] = createSignal<string | null>(null); // the username typed to confirm
  const sure = () => (bye() || '').trim().replace(/^@/, '').toLowerCase() === me()?.username?.toLowerCase();
  const remove = async () => {
    if (!sure() || busy()) return; setBusy(true);
    try { await acct()!.deleteAccount(bye()!); clearPic(); setPref('profileName', ''); setBye(null); toast('Your account is deleted'); } catch (e) { toast(say(e)); } finally { setBusy(false); }
  };
  const me = () => account.me;
  const on = () => !offline() && !!me()?.username;
  const [name, setName] = createSignal<string | null>(null);
  const [bio, setBio] = createSignal<string | null>(null);
  const [user, setUser] = createSignal<string | null>(null);
  const [link, setLink] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const nameNow = () => name() ?? (on() ? me()!.name || me()!.username! : prefs.profileName);
  const bioNow = () => bio() ?? me()?.bio ?? '';
  const save = async (patch: Record<string, unknown>, done = 'Saved') => {
    setBusy(true);
    try { await acct()!.saveProfile(patch); toast(done); return true; } catch (e) { toast(say(e)); return false; } finally { setBusy(false); }
  };
  const saveName = async () => {
    const v = nameNow().trim(); if (name() === null) return;
    if (!on()) { setPref('profileName', v); setName(null); return; }
    if (v === me()!.name) { setName(null); return; }
    if (!v) { setName(null); toast('Your name cannot be empty'); return; }
    if (await save({ display_name: v })) { setPref('profileName', v); setName(null); }
  };
  const saveBio = async () => { if (bio() === null) return; if (bio()!.trim() === me()!.bio || await save({ bio: bio()!.trim() || null })) setBio(null); };
  const next = () => (me()?.changed ? Date.parse(me()!.changed!) + WAIT : 0);
  const locked = () => next() > Date.now();
  const saveUser = async () => {
    const v = user()!.trim().toLowerCase().replace(/^@/, '');
    if (v === me()!.username) { setUser(null); return; }
    if (!/^[a-z0-9_]{3,20}$/.test(v)) { toast('3 to 20 characters: letters, numbers and _'); return; }
    if (!(await ask(`Change your username to @${v}?\n\nYou can change it again in 30 days. Friends stay connected.`, { ok: 'Change' }))) return;
    if (await save({ username: v }, `You are now @${v}`)) setUser(null);
  };
  const addLink = async () => {
    const v = toLink(link() || ''); if (!link()?.trim()) { setLink(null); return; }
    if (!v) { toast('That does not look like a web address'); return; }
    if (me()!.links.includes(v)) { setLink(null); return; }
    if (await save({ links: [...me()!.links, v] })) setLink(null);
  };
  const picture = async (f?: File) => {
    if (!f) return; setBusy(true);
    try { await choosePic(f); if (on()) await acct()!.savePicture(await (await fetch(myPic()!)).blob()); toast('Picture saved'); }
    catch (e) { toast(say(e)); } finally { setBusy(false); }
  };
  const noPicture = async () => { clearPic(); if (on() && me()!.avatar_url) try { await acct()!.savePicture(null); } catch (e) { toast(say(e)); } };
  const enter = (f: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); f(); } };
  const esc = (f: () => void) => (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); f(); } };

  return <div class="pf" aria-busy={busy()}>
    <h2>Profile</h2>
    <div class="pf-top">
      <button class="pfp-pick" title="Change picture" aria-label="Change picture" onClick={() => file.click()}><Avatar src={me()?.avatar_url} size={72} /><span class="pfp-edit"><Icon.pencil /></span></button>
      <input type="file" hidden ref={file} accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Change picture" onChange={(e) => { void picture(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      <div class="pf-id"><span class="pf-n"><b>{nameNow() || 'You'}</b><Show when={on()}><em>{me()!.is_public ? 'Public' : 'Friends only'}</em></Show></span>
        <small>{on() ? `@${me()!.username}` : offline() ? 'Offline mode: this stays on your PC' : 'Connecting to your account…'}</small>
        <Show when={myPic() || me()?.avatar_url}><button class="link" onClick={noPicture}>Remove picture</button></Show></div>
    </div>
    <div class="pf-cols">
      <div class="pf-col">
        <Field t="Name" max={50} len={nameNow().length}><input class="inp" maxLength={50} value={nameNow()} placeholder="Your name" onInput={(e) => setName(e.currentTarget.value)} onBlur={saveName} onKeyDown={enter(() => (document.activeElement as HTMLElement)?.blur())} /></Field>
        <Show when={on()}>
          <div class="pf-f"><span class="pf-l"><b>Username</b></span>
            <Show when={user() !== null} fallback={<div class="pf-u"><span>@{me()!.username}</span><button class="btn" disabled={locked()} onClick={() => setUser(me()!.username!)}>Change</button></div>}>
              <div class="pf-u"><input class="inp" aria-label="New username" maxLength={20} spellcheck={false} value={user()!} ref={(el) => queueMicrotask(() => el.select())} onInput={(e) => setUser(e.currentTarget.value)} onKeyDown={(e) => { enter(saveUser)(e); esc(() => setUser(null))(e); }} /><button class="btn" onClick={() => setUser(null)}>Cancel</button><button class="btn primary" disabled={busy()} onClick={saveUser}>Save</button></div>
            </Show>
            <small>{locked() ? `You can change it again on ${new Date(next()).toLocaleDateString([], { month: 'long', day: 'numeric' })}.` : 'You can change it once every 30 days.'}</small></div>
          <Field t="Bio" max={280} len={bioNow().length}><textarea class="inp" rows={3} maxLength={280} value={bioNow()} placeholder="A few words about you" onInput={(e) => setBio(e.currentTarget.value)} onBlur={saveBio} /></Field>
        </Show>
      </div>
      <Show when={on()}>
        <div class="pf-col">
          <div class="pf-f"><span class="pf-l"><b>Links</b><i>{me()!.links.length}/5</i></span>
            <For each={me()!.links}>{(l) => <div class="pf-link"><span title={l}><LinkIcon url={l} /><span>{linkName(l)}</span></span><button aria-label={`Remove ${linkName(l)}`} title="Remove" onClick={() => save({ links: me()!.links.filter((x) => x !== l) })}><X size={15} /></button></div>}</For>
            <Show when={link() !== null} fallback={<Show when={me()!.links.length < 5}><button class="pf-add" onClick={() => setLink('')}><Plus size={15} />Add link</button></Show>}>
              <div class="pf-u"><input class="inp" aria-label="Link" placeholder="github.com/you" value={link()!} ref={(el) => queueMicrotask(() => el.focus())} onInput={(e) => setLink(e.currentTarget.value)} onKeyDown={(e) => { enter(addLink)(e); esc(() => setLink(null))(e); }} /><button class="btn" onClick={() => setLink(null)}>Cancel</button><button class="btn primary" disabled={busy()} onClick={addLink}>Add</button></div>
            </Show></div>
          <div class="pf-box"><span class="pf-ic">{me()!.is_public ? <Globe size={17} /> : <Lock size={16} />}</span>
            <span><b>Public profile</b><small>{me()!.is_public ? 'Anyone on WestCode who meets you in a chat or request can see your bio and links.' : 'Only friends can see your bio and links.'}</small></span>
            <button class="switch" role="switch" aria-label="Public profile" aria-checked={me()!.is_public} disabled={busy()} onClick={() => save({ is_public: !me()!.is_public }, me()!.is_public ? 'Only friends see your bio and links now' : 'Your profile is public')}><i /></button></div>
        </div>
      </Show>
    </div>
    {p.more}
    <Show when={on()}>
      <h3 class="s-h3">Account</h3>
      <div class="pf-acc"><span><b>{me()!.email}</b><small>{me()!.twoStep ? 'Two-step sign-in is on' : 'Two-step sign-in is off'}</small></span>
        <button class="btn" onClick={() => acct()!.open('security')}><ShieldCheck size={14} />Security</button>
        <button class="btn" onClick={async () => { if (await ask('Sign out of WestCode?\n\nYour chats stay on this PC.', { ok: 'Sign out', danger: true })) await acct()!.signOut(); }}><LogOut size={14} />Sign out</button></div>
      <Show when={bye() !== null} fallback={<button class="pf-bye" onClick={() => setBye('')}><Trash2 size={14} />Delete account</button>}>
        <div class="pf-del" role="group" aria-label="Delete account" onKeyDown={esc(() => setBye(null))}>
          <b>Delete your account for good?</b>
          <p>This removes your profile, picture, memories, friends, direct messages and the chats you own, also for the people in them. Your messages in other people's chats are emptied. Tasks you gave the agent there stay, without your name.</p>
          <p>Chats with the agent and your projects on this PC stay.</p>
          <label>Type <b>{me()!.username}</b> to confirm<input class="inp" autocomplete="off" spellcheck={false} value={bye()!} ref={(el) => queueMicrotask(() => { el.focus(); el.scrollIntoView({ block: 'center' }); })} onInput={(e) => setBye(e.currentTarget.value)} onKeyDown={enter(remove)} /></label>
          <div class="pf-u"><button class="btn" disabled={busy()} onClick={() => setBye(null)}>Cancel</button><button class="btn danger" disabled={!sure() || busy()} onClick={remove}>{busy() ? 'Deleting…' : 'Delete forever'}</button></div>
        </div>
      </Show>
    </Show>
  </div>;
}
