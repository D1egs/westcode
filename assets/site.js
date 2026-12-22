// Nav state, hero mock animation, scroll reveals and live release info.
(() => {
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DE = document.documentElement.lang === 'de';
  document.documentElement.classList.remove('no-js');

  /* ---- nav border once scrolled ---- */
  const nav = document.querySelector('.nav');
  if (nav) { const on = () => nav.classList.toggle('scrolled', scrollY > 8); addEventListener('scroll', on, { passive: true }); on(); }

  /* ---- hero mock: tool rows appear one by one ---- */
  const rows = [...document.querySelectorAll('.mock .tool')];
  if (rows.length && !CALM) {
    rows.forEach((r) => r.classList.add('pending'));
    rows.forEach((r, i) => setTimeout(() => { r.classList.remove('pending'); r.classList.add('shown'); }, 700 + i * 420));
  }

  /* ---- reveals ---- */
  const io = 'IntersectionObserver' in window && new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  document.querySelectorAll('.reveal').forEach((el) => (io && !CALM ? io.observe(el) : el.classList.add('in')));
  document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ---- live release info from the public GitHub API (no cookies; cached 10 min) ---- */
  const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const safeUrl = (u) => (/^https:\/\/(github\.com|objects\.githubusercontent\.com)\//.test(u || '') ? u : '#');
  const fmtNum = (n) => n.toLocaleString(DE ? 'de-DE' : 'en-US');
  const fmtSize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const getReleases = async () => {
    const KEY = 'wc-releases-2';
    try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.t < 6e5) return c.d; } catch (e) {}
    const r = await fetch('https://api.github.com/repos/D1egs/westcode/releases', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (!Array.isArray(d)) throw new Error('bad');
    try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d })); } catch (e) {}
    return d;
  };
  // release notes are Markdown: headings, lists, quotes, tables, bold, code and links
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (m, a, u) => `<a href="${/^https:\/\/(github\.com|d1egs\.github\.io)\//.test(u.replace(/&amp;/g, '&')) ? u : '#'}">${a}</a>`);
  // the notes also carry GitHub-only HTML (centred badges, folded parts): keep the words, drop the tags. Every release lists its files below.
  const plain = (t) => t.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<a\b[^>]*>\s*(?:<img\b[^>]*>\s*)+<\/a>/gi, '').replace(/<img\b[^>]*>/gi, '').replace(/\[?!\[[^\]]*\]\([^)]*\)(?:\]\([^)]*\))?/g, '')
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)').replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, x) => '\n' + '#'.repeat(Math.max(2, +n)) + ' ' + x.trim() + '\n')
    .replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, (m, x) => '\n### ' + x.replace(/<[^>]+>/g, '').trim() + '\n').replace(/<\/?(?:b|strong)>/gi, '**').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|span|center|details|sub|sup|i|em|kbd|picture|source)\b[^>]*>/gi, '');
  const md = (src) => {
    const L = plain(src).split('\n'); let out = '', list = false, tbl = [], quote = [];
    const flush = () => { if (quote.length) { out += `<blockquote>${quote.map(inline).join('<br>')}</blockquote>`; quote = []; } if (list) { out += `</${list}>`; list = false; } if (tbl.length) { out += '<div class="tw"><table>' + tbl.filter((r) => !/^\|?\s*:?-+/.test(r)).map((r, i) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map((c) => `<${i ? 'td' : 'th'}>${inline(c.trim())}</${i ? 'td' : 'th'}>`).join('') + '</tr>').join('') + '</table></div>'; tbl = []; } };
    for (const l of L) {
      if (/^\s*\|/.test(l)) { if (!tbl.length) flush(); tbl.push(l.trim()); continue; }
      if (tbl.length) flush();
      let m;
      if ((m = /^(#{1,4})\s+(.*)/.exec(l))) { flush(); const n = Math.min(4, m[1].length + 1); if (m[1].length > 1) out += `<h${n}>${inline(m[2])}</h${n}>`; }
      else if ((m = /^\s*(?:[-*]|(\d+)\.)\s+(.*)/.exec(l))) { const k = m[1] ? 'ol' : 'ul'; if (list !== k) { flush(); out += `<${k}>`; list = k; } out += `<li>${inline(m[2])}</li>`; }
      else if ((m = /^>\s?(.*)/.exec(l))) {
        if (!quote.length) flush();
        const c = /^\[!(\w+)\]\s*$/.exec(m[1]); const N = DE ? { NOTE: 'Hinweis', TIP: 'Tipp', IMPORTANT: 'Wichtig', WARNING: 'Achtung', CAUTION: 'Vorsicht' } : { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' };
        if (c) quote.push(`**${N[c[1].toUpperCase()] || c[1]}**`); else if (m[1].trim()) quote.push(m[1]);
      }
      else if (/^\s*-{3,}\s*$/.test(l)) flush();
      else if (l.trim()) { flush(); out += `<p>${inline(l)}</p>`; }
      else flush();
    }
    flush(); return out;
  };
  const isExe = (a) => /\.exe$/i.test(a.name || '');

  /* OS detection: non-Windows visitors get pointed to the FAQ */
  const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.userAgent || '';
  const WIN = /win/i.test(plat);
  const hero = document.getElementById('heroDl');
  if (hero && !WIN) {
    const t = hero.querySelector('[data-dltext]');
    if (t) t.textContent = DE ? 'Vorerst nur für Windows' : 'Windows only for now';
    hero.setAttribute('href', '#faq');
    document.querySelectorAll('[data-osnote]').forEach((el) => (el.hidden = false));
  }

  const needInfo = document.querySelector('[data-ver],[data-dls],#releases');
  if (needInfo) getReleases().then((rels) => {
    rels = rels.filter((r) => !r.draft);
    const latest = rels.find((r) => (r.assets || []).some(isExe)) || rels[0]; // newest first, early versions included
    if (!latest) return;
    const exe = (latest.assets || []).find(isExe);
    document.querySelectorAll('[data-ver]').forEach((el) => (el.textContent = latest.tag_name || latest.name || el.textContent));
    if (exe) {
      document.querySelectorAll('a.dl').forEach((a) => (!WIN && a.id === 'heroDl') || a.setAttribute('href', safeUrl(exe.browser_download_url)));
      document.querySelectorAll('[data-fname]').forEach((el) => (el.textContent = exe.name));
    }
    const total = rels.reduce((s, r) => s + (r.assets || []).filter(isExe).reduce((x, a) => x + (a.download_count || 0), 0), 0);
    if (total > 0) document.querySelectorAll('[data-dls]').forEach((el) => { el.textContent = fmtNum(total) + (DE ? ' Downloads' : (total === 1 ? ' download' : ' downloads')); el.hidden = false; });

    const box = document.getElementById('releases');
    if (box && rels.length) {
      box.innerHTML = rels.map((r) => {
        const date = r.published_at ? new Date(r.published_at).toLocaleDateString(DE ? 'de-DE' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
        const body = md(r.body || '');
        const assets = (r.assets || []).map((a) => `<li><a href="${esc(safeUrl(a.browser_download_url))}">${esc(a.name)}</a> · ${esc(fmtSize(a.size || 0))}</li>`).join('');
        return `<section><h2>${esc(r.name || r.tag_name)}</h2><p class="stand">${esc(r.tag_name)}${date ? ' · ' + esc(date) : ''}${r.prerelease ? ' · pre-release' : ''}</p>${body}${assets ? '<ul>' + assets + '</ul>' : ''}</section>`;
      }).join('');
    }
  }).catch(() => {});
})();
