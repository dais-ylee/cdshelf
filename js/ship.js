// Shipping: packs the case into a link she can open, writes the email, and sends it.
import { MAILBOX, MAIL_FROM } from './config.js';
import { watchUrl } from './youtube.js';

export const mailReady = Boolean(MAILBOX);

const pad = (n) => String(n).padStart(2, '0');
const round = (n) => Math.round(n * 1000) / 1000;
const inCase = (state) => state.order.map((id) => state.discs.find((d) => d.id === id)).filter(Boolean);

// The whole case written as a short code. `open` is for the copy that goes on the shelf,
// where anyone can read it: the note stays out of that one.
export function giftCode(state, open = false) {
  const data = {
    v: 1,
    t: state.cover.title,
    f: state.cover.from,
    n: open ? '' : state.cover.note,
    // The pictures travel as short names, not whole addresses, so the link stays short:
    // Apple's number for the song, the scan of the record, and how that scan sits (0 = it shows the whole record).
    d: inCase(state).map((d) => [d.vid, d.title, d.artist, d.hue, open ? '' : d.note || '',
      Number(d.aid) || 0, d.rec || '', d.rec && d.whole ? 0 : Math.round((Number(d.zoom) || 1) * 100)]),
    s: state.cover.stickers.map((s) => [s.k, round(s.x), round(s.y), s.r, s.s]),
  };
  let text = '';
  for (const byte of new TextEncoder().encode(JSON.stringify(data))) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// The case as a link. Opening it shows the case.
export const giftLink = (state) => `${location.origin}${location.pathname}#gift=${giftCode(state)}`;

// Reads a case back out of a link. Gives null for anything that is not one.
// The link can be typed by anyone, so every field is checked.
export function readGift(hash) {
  const found = /^#gift=([\w-]+)$/.exec(hash || '');
  if (!found) return null;
  try {
    const text = atob(found[1].replace(/-/g, '+').replace(/_/g, '/'));
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (c) => c.charCodeAt(0))));
    if (data.v !== 1 || !Array.isArray(data.d)) return null;
    const words = (v) => (typeof v === 'string' ? v : '');
    const discs = data.d
      .filter((row) => Array.isArray(row) && /^[\w-]{11}$/.test(row[0]))
      .map(([vid, title, artist, hue, note, aid, rec, fit], i) => ({
        id: `g${i}`, vid, title: words(title), artist: words(artist), hue: Number(hue) || 222, note: words(note),
        art: '',
        aid: Number(aid) > 0 ? Math.floor(Number(aid)) : 0,
        rec: words(rec),
        whole: words(rec) && Number(fit) === 0 ? 1 : 0,
        zoom: Math.min(2, Math.max(1, (Number(fit) || 100) / 100)),
      }));
    const stickers = (Array.isArray(data.s) ? data.s : [])
      .filter((row) => Array.isArray(row) && typeof row[0] === 'string')
      .map(([k, x, y, r, s], i) => ({
        id: `s${i}`, k, x: Number(x) || 0, y: Number(y) || 0, r: Number(r) || 0, s: Number(s) || 1,
      }));
    return {
      discs,
      order: discs.map((d) => d.id),
      cover: { title: words(data.t), from: words(data.f), note: words(data.n), stickers },
    };
  } catch {
    return null;
  }
}

// The words of the email: the note, every song with its YouTube link, and the link that opens the CD.
export function letter(state, link) {
  const lines = [`${state.cover.title.trim() || 'A CD for you'}${state.cover.from.trim() ? `, from ${state.cover.from.trim()}` : ''}`, ''];
  if (state.cover.note.trim()) lines.push(state.cover.note.trim(), '');
  inCase(state).forEach((d, i) => {
    lines.push(`${pad(i + 1)}. ${d.title || 'Untitled'}${d.artist ? ` / ${d.artist}` : ''}`, `    ${watchUrl(d.vid)}`);
    if (d.note && d.note.trim()) lines.push(`    "${d.note.trim()}"`);
  });
  lines.push('', `Open the CD: ${link}`);
  return lines.join('\n');
}

// Posts the case to the mail script, which emails it on.
export async function shipCase(state) {
  if (!MAILBOX) throw new Error('no mailbox');
  const count = inCase(state).length;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    // No headers on purpose: a plain post is the kind the script accepts from another site.
    const res = await fetch(MAILBOX, {
      method: 'POST',
      body: JSON.stringify({
        id: `case-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        t: Date.now(),
        from: MAIL_FROM,
        noteText: letter(state, giftLink(state)),
        trail: [`A CD with ${count} ${count === 1 ? 'song' : 'songs'}`],
      }),
      signal: stop.signal,
    });
    if (!res.ok) throw new Error(res.status);
    const said = await res.json();
    if (!said || !said.ok) throw new Error('mail');
  } finally {
    clearTimeout(timer);
  }
}
