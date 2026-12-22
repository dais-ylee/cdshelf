// Everything he has made so far. It is kept in this browser, so a reload loses nothing.

const KEY = 'mixcase.v1';

const blank = () => ({
  // Every burned disc: { id, vid, title, artist, hue, note } plus its pictures once found:
  // art (album cover), aid (Apple's number for the song), rec (scan of the record), zoom, whole, tried.
  discs: [],
  order: [],    // ids of the discs packed in the case, in running order
  cover: { title: '', from: '', note: '', stickers: [] },   // stickers: { id, k, x, y, r, s }
  seen: false,  // he has read the opening page and pressed start
  stage: 'dig', // dig | arrange | ship
  deck: null,   // id of the disc on the player
  shipped: 0,   // when the case was last sent
  shelf: true,  // he wants this CD shown on the shelf
  shelved: false, // it is on the shelf now
  key: '',      // the secret that lets this browser update or remove its CD on the shelf
});

// True while showing a case that arrived by link: nothing is saved then.
let frozen = false;

function restore() {
  const start = blank();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.discs)) {
      Object.assign(start, saved, { cover: { ...start.cover, ...saved.cover } });
    }
  } catch { /* nothing saved, or storage is off */ }
  const ids = new Set(start.discs.map((d) => d.id));
  start.order = (start.order || []).filter((id) => ids.has(id));
  if (!ids.has(start.deck)) start.deck = null;
  if (!Array.isArray(start.cover.stickers)) start.cover.stickers = [];
  return start;
}

export const state = restore();

let timer = 0;
function write() {
  clearTimeout(timer);
  timer = 0;
  if (frozen) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage is off */ }
}
export function save() {
  if (frozen || timer) return;
  timer = setTimeout(write, 200);
}
addEventListener('pagehide', () => { if (timer) write(); });

function replace(next) {
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, next);
}

// Empties everything for a new case.
export function reset() {
  replace(blank());
  write();
}

// Shows a case that arrived by link instead of his own work.
export function openGift(data) {
  frozen = true;
  replace({ ...blank(), ...data });
}
export const isGift = () => frozen;

export const uid = () => Math.random().toString(36).slice(2, 9);
export const find = (id) => state.discs.find((d) => d.id === id) || null;
export const isPacked = (id) => state.order.includes(id);
export const packed = () => state.order.map(find).filter(Boolean);
export const loose = () => state.discs.filter((d) => !isPacked(d.id));
