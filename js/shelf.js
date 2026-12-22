// The shelf: CDs their makers chose to show to everyone who visits.
// A website on GitHub cannot keep anything itself, so the shelf lives in a Google Sheet,
// behind the small Google script in shelf-script.gs. This file talks to that script.
import { SHELF } from './config.js';
import { readGift } from './ship.js';

// In the preview on this computer, the preview server keeps a practice shelf, so the page can be
// tried before the Google script exists. The real site has no shelf until SHELF is filled in.
const PRACTICE = /(^|\.)localhost$/.test(location.hostname) ? '/practice-shelf' : '';
const WHERE = SHELF || PRACTICE;
export const shelfReady = Boolean(WHERE);

async function ask(options) {
  if (!WHERE) throw new Error('no shelf');
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    // No headers on purpose: a plain request is the kind the script accepts from another site.
    const res = await fetch(WHERE, { ...options, signal: stop.signal });
    if (!res.ok) throw new Error(res.status);
    const said = await res.json();
    if (!said || !said.ok) throw new Error('shelf');
    return said;
  } finally {
    clearTimeout(timer);
  }
}

// Every CD on the shelf, newest first: its code (what opens it) and what the code holds.
// The codes were written by other people, so each is read the careful way and dropped if it is not a CD.
export async function readShelf() {
  const said = await ask({});
  return (Array.isArray(said.list) ? said.list : [])
    .map((row) => {
      const code = row && typeof row.cd === 'string' ? row.cd : '';
      const data = readGift(`#gift=${code}`);
      return data && data.discs.length ? { code, data } : null;
    })
    .filter(Boolean);
}

// Puts a CD on the shelf. `key` is a secret only its maker's browser has: sending again with the
// same key replaces the CD, and sending an empty code takes it off the shelf.
export async function shelve(key, code, about = {}) {
  await ask({ method: 'POST', body: JSON.stringify({ key, cd: code, ...about }) });
}
