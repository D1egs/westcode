import { Avatar } from './Avatar';
import { me, type Person } from './team';
/** a friend's picture may only come from our own storage, never from an address they typed in */
const face = (p?: Person | null) => { const u = p?.avatar || '', base = (window as any).OllieCodeAccount?.url; return base && u.startsWith(base + '/storage/') ? u : null; };
export const Face = (p: { p?: Person | null; size?: number; on?: boolean }) => <span class="cw-face" classList={{ on: p.on }}><Avatar src={face(p.p)} other={p.p?.id !== me()} size={p.size || 28} /></span>;
