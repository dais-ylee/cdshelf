// Pictures for a song: its album cover and, when collectors have scanned one, the record itself.
// Both come from public catalogues that need no key. The site only points at the pictures.

// Lowercase letters and digits only, brackets dropped, so two spellings of a name can be compared.
const plain = (s) => s.toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Pictures are only ever loaded from these places.
const HOSTS = [/\.mzstatic\.com$/, /^coverartarchive\.org$/];
export function safeArt(url) {
  if (typeof url !== 'string' || !url) return '';
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && HOSTS.some((host) => host.test(u.hostname)) ? u.href : '';
  } catch {
    return '';
  }
}

const larger = (url) => url.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, '/600x600bb.$1');

async function songs(words) {
  const res = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=10&term=${encodeURIComponent(words)}`);
  if (!res.ok) throw new Error(`cover ${res.status}`);
  return (await res.json()).results || [];
}

// The album cover, from Apple's music search. Gives { cover, id, album, artist } or null.
export async function findCover(title, artist) {
  const song = plain(title);
  const by = plain(artist);
  if (!song) return null;
  const same = (a, b) => a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a));

  // The same song by the same artist first; failing that, the same song by anyone.
  let list = await songs(`${artist} ${title}`);
  let hit = list.find((r) => same(plain(r.trackName || ''), song) && same(plain(r.artistName || ''), by))
    || list.find((r) => same(plain(r.trackName || ''), song));
  if (!hit) {
    list = await songs(song);
    hit = list.find((r) => plain(r.trackName || '') === song);
  }
  if (!hit || !hit.artworkUrl100) return null;
  return {
    cover: safeArt(larger(hit.artworkUrl100)),
    id: hit.trackId,
    album: hit.collectionName || '',
    artist: hit.collectionArtistName || hit.artistName || '',
  };
}

// The covers for songs already looked up once, by Apple's number for each. Gives a Map of number to picture.
export async function coversById(ids) {
  const list = [...new Set(ids.map(String).filter((id) => /^\d{1,14}$/.test(id)))];
  const found = new Map();
  if (!list.length) return found;
  const res = await fetch(`https://itunes.apple.com/lookup?id=${list.join(',')}`);
  if (!res.ok) throw new Error(`cover ${res.status}`);
  for (const r of (await res.json()).results || []) {
    const cover = r.artworkUrl100 ? safeArt(larger(r.artworkUrl100)) : '';
    if (cover) found.set(String(r.trackId), cover);
  }
  return found;
}

// ---------- The record itself ----------
// A scan is named by its pressing and its picture number: "<pressing>/<picture>".
const KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\/\d{1,16}$/;
export const recordSrc = (key) => (typeof key === 'string' && KEY.test(key) ? `https://coverartarchive.org/release/${key}-500.jpg` : '');

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// MusicBrainz answers about one question a second, so they wait in line.
let line = Promise.resolve();
function inTurn(job) {
  const mine = line.then(job, job);
  line = mine.then(() => pause(1100), () => pause(1100));
  return mine;
}

async function pressings(album, artist) {
  const name = album.replace(/\s*[-–]\s*(single|ep)$/i, '').replace(/\s*[([][^)\]]*[)\]]\s*$/, '').replace(/["\\]/g, '').trim();
  const by = plain(artist);
  if (!name || !by) return [];
  const ask = `release:"${name}" AND artist:(${by}) AND format:(vinyl OR "12\\" Vinyl" OR "7\\" Vinyl" OR "10\\" Vinyl")`;
  const url = `https://musicbrainz.org/ws/2/release/?fmt=json&limit=4&query=${encodeURIComponent(ask)}`;
  for (let go = 0; go < 2; go++) {
    const res = await inTurn(() => fetch(url));
    if (res.ok) return ((await res.json()).releases || []).slice(0, 4);
    if (res.status !== 503) break;
    await pause(2500);   // 503 means busy: wait a little and ask once more
  }
  return [];
}

// Looks at a scan to see how it should sit on the record.
// Gives { zoom, whole }: how far to zoom so the paper label fills the middle,
// or whole = true when the picture shows the entire record. Gives null if it will not load.
function measure(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => resolve(null);
    img.onload = () => {
      const wide = img.naturalWidth;
      const tall = img.naturalHeight;
      const side = Math.min(wide, tall);
      if (side < 120 || Math.max(wide, tall) / side > 1.5) { resolve(null); return; }
      try {
        const n = 64;
        const canvas = Object.assign(document.createElement('canvas'), { width: n, height: n });
        const pen = canvas.getContext('2d', { willReadFrequently: true });
        pen.drawImage(img, (wide - side) / 2, (tall - side) / 2, side, side, 0, 0, n, n);
        const px = pen.getImageData(0, 0, n, n).data;
        // How much of a circle at this distance from the middle is black vinyl (dark and colourless).
        const black = (r) => {
          let dark = 0;
          for (let i = 0; i < 48; i++) {
            const turn = (i / 48) * Math.PI * 2;
            const x = Math.min(n - 1, Math.max(0, Math.floor(n / 2 + Math.cos(turn) * r * n / 2)));
            const y = Math.min(n - 1, Math.max(0, Math.floor(n / 2 + Math.sin(turn) * r * n / 2)));
            const k = (y * n + x) * 4;
            const hi = Math.max(px[k], px[k + 1], px[k + 2]);
            const lo = Math.min(px[k], px[k + 1], px[k + 2]);
            if (hi < 85 && hi - lo < 45) dark++;
          }
          return dark / 48;
        };
        // Walk outward until the paper label gives way to vinyl.
        let edge = 0;
        for (let r = 0.25; r <= 0.9 && !edge; r += 0.05) {
          if (black(r) >= 0.8 && black(r + 0.05) >= 0.8) edge = r;
        }
        if (edge > 0.3 && edge < 0.5) resolve({ zoom: 1, whole: true });
        else if (edge >= 0.5) resolve({ zoom: Math.min(2, Math.round((0.98 / (edge - 0.03)) * 100) / 100), whole: false });
        else resolve({ zoom: 1, whole: false });
      } catch {
        resolve({ zoom: 1, whole: false });
      }
    };
    img.src = src;
  });
}

// A picture of the vinyl record, where one exists. Most albums have none.
// Looks for vinyl pressings of the album on MusicBrainz, then for a scan of the disc in the Cover Art Archive.
// Gives { key, zoom, whole } or null.
export async function findRecord(album, artist) {
  for (const pressing of await pressings(album, artist)) {
    try {
      const shelf = await fetch(`https://coverartarchive.org/release/${pressing.id}`);
      if (!shelf.ok) continue;
      const scans = ((await shelf.json()).images || []).filter((img) => (img.types || []).join() === 'Medium').slice(0, 3);
      for (const scan of scans) {
        const key = `${pressing.id}/${scan.id}`;
        const src = recordSrc(key);
        const fit = src ? await measure(src) : null;
        if (fit) return { key, ...fit };
      }
    } catch { /* this pressing has no pictures */ }
  }
  return null;
}
