// Shared tasks run on your computer but may be written by someone else. This is
// the one place that knows which chats those are, so everything that trusts a
// chat (automatic approvals, app actions, hooks, your memory) can step aside.
const KEY = 'oc:team-sids';
const ids = new Set<string>((() => { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } })());
const DIR = /[\\/]ai\.olliecode\.[a-z.]+[\\/]team[\\/][a-z0-9-]+(?:[\\/]|$)/i;
export const markShared = (sid: string) => { ids.add(sid); localStorage.setItem(KEY, JSON.stringify([...ids].slice(-600))); };
export const isShared = (sid: string, dir?: string) => ids.has(sid) || (!!dir && DIR.test(dir));

/** what the agent of a shared task may do; the engine checks these on every step (the last match wins) */
const SECRETS = ['*.env', '*.env.*', '*.pem', '*.key', '*id_rsa*', '*id_ed25519*', '*.npmrc', '*.netrc', '*.pfx', '*.p12'];
export const SHARED_RULES = [
  { action: '*', resource: '*', effect: 'deny' }, { action: 'execute', resource: '*', effect: 'allow' },
  { action: 'read', resource: '*', effect: 'allow' }, { action: 'edit', resource: '*', effect: 'allow' },
  { action: 'shell', resource: '*', effect: 'ask' }, { action: 'webfetch', resource: '*', effect: 'ask' }, { action: 'websearch', resource: '*', effect: 'ask' },
  { action: 'external_directory', resource: '*', effect: 'deny' },
  ...SECRETS.map((resource) => ({ action: 'read', resource, effect: 'deny' })),
];
