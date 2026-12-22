// Profile links: a clean address, a short name and the right brand icon.
import { Globe } from 'lucide-solid';
import { SiBluesky, SiDiscord, SiGithub, SiGitlab, SiInstagram, SiReddit, SiRoblox, SiSteam, SiTiktok, SiTwitch, SiX, SiYoutube } from 'solid-icons/si';

const BRAND: [RegExp, any][] = [[/(^|\.)github\.com$/, SiGithub], [/(^|\.)(x|twitter)\.com$/, SiX], [/(^|\.)(discord\.gg|discord\.com)$/, SiDiscord], [/(^|\.)(youtube\.com|youtu\.be)$/, SiYoutube], [/(^|\.)instagram\.com$/, SiInstagram], [/(^|\.)tiktok\.com$/, SiTiktok], [/(^|\.)twitch\.tv$/, SiTwitch], [/(^|\.)gitlab\.com$/, SiGitlab], [/(^|\.)bsky\.app$/, SiBluesky], [/(^|\.)reddit\.com$/, SiReddit], [/(^|\.)roblox\.com$/, SiRoblox], [/(^|\.)steamcommunity\.com$/, SiSteam]];
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** "github.com/you" becomes https://github.com/you; anything that is not a plain web address becomes null */
export function toLink(raw: string): string | null {
  const t = raw.trim(); if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[\w.-]+\.\w+:\d/.test(t) ? t.replace(/^http:/i, 'https:') : 'https://' + t);
    if (u.protocol !== 'https:' || u.username || u.password || !/\.[a-z]{2,}$/i.test(u.hostname)) return null;
    const out = u.href.replace(/\/$/, '').replace(/@/g, '%40').replace(/'/g, '%27'); return out.length <= 198 ? out : null;
  } catch { return null; }
}
/** known sites show just the name on them ("d1egs"), others their address */
export function linkName(u: string): string {
  const h = host(u); let path = ''; try { path = decodeURIComponent(new URL(u).pathname).replace(/^\/|\/$/g, ''); } catch { /* keep the address */ }
  const known = BRAND.some(([r]) => r.test(h));
  return known && path && !path.includes('/') ? path.replace(/^@/, '') : h + (path ? '/' + path : '');
}
export function LinkIcon(p: { url: string }) { const I = BRAND.find(([r]) => r.test(host(p.url)))?.[1]; return I ? <I size={14} /> : <Globe size={14} />; }
