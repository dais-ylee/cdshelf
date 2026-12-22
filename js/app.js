// Mixcase: find songs, play them, put them on a CD, decorate the cover, send it.
import { MAX_DISCS, TO_NAME } from './config.js';
import { state, save, reset, uid, find, packed, loose, isPacked, openGift, isGift } from './store.js';
import * as yt from './youtube.js';
import { createDeck } from './deck.js';
import { draggable } from './drag.js';
import { STICKERS } from './stickers.js';
import { giftLink, giftCode, readGift, shipCase, mailReady } from './ship.js';
import { shelfReady, readShelf, shelve } from './shelf.js';
import { findCover, findRecord, coversById, recordSrc, safeArt } from './art.js';
import { h, $, ICON } from './dom.js';

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const name = (d) => d.title || 'Untitled';
const say = (el, ...parts) => el.replaceChildren(...parts);
const picture = (src) => (src ? `url("${src}")` : 'none');
const two = (n) => String(n).padStart(2, '0');
const NUMBERED = /^(\d+\.){3}\d+$|^\[.*\]$/.test(location.hostname);   // opened by an IP address, not a name

// A link that carries a whole case opens it for looking and listening only.
const gift = readGift(location.hash);
if (gift) openGift(gift);
// The address also says when the shelf is showing (#shelf), so it can be linked to and the
// phone's back button leaves it.
addEventListener('hashchange', () => {
  if (isGift() || readGift(location.hash)) {
    location.reload();
    return;
  }
  drawn.clear();
  renderStage();
  scrollTo({ top: 0 });
  if (onShelf()) loadShelf();
});

// ---------- Movement ----------
// Someone who has asked their phone for less movement gets none of the movement made here either.
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

// Only the rows that are new since a list was last drawn pop in. Gives each row its turn
// (0, 1, 2… among the new ones), or -1 for a row that was already there.
const drawn = new Map();
function turns(list, ids) {
  const before = drawn.get(list) || new Set();
  drawn.set(list, new Set(ids));
  let n = 0;
  return (id) => (before.has(id) ? -1 : n++);
}
const entering = (i, base) => ({ class: i < 0 ? base : `${base} new`, style: `--i:${Math.max(i, 0)}` });

// Where each row of a list is, and then: slide every row from where it was to where it is now.
const tops = (host) => new Map([...host.children].map((row) => [row.dataset.id, row.getBoundingClientRect().top]));
function settle(host, before) {
  if (STILL) return;
  for (const row of host.children) {
    const was = before.get(row.dataset.id);
    if (was == null) continue;
    const dy = was - row.getBoundingClientRect().top;
    if (dy) row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: EASE });
  }
}

// Where a disc is on the screen right now, if it is showing.
function spot(selector) {
  const el = !open && document.querySelector(selector);
  const box = el ? el.getBoundingClientRect() : null;
  return box && box.width ? box : null;
}

// A disc crossing the page: a copy travels from where it was to where it is now.
function fly(from, to, d) {
  if (STILL || !from || !to) return;
  const end = to.getBoundingClientRect();
  if (!end.width) return;
  const copy = discEl(d);
  copy.removeAttribute('data-disc');
  copy.classList.add('flyer');
  copy.style.left = `${from.left}px`;
  copy.style.top = `${from.top}px`;
  copy.style.setProperty('--size', `${from.width}px`);
  document.body.append(copy);
  to.style.visibility = 'hidden';
  const dx = end.left + end.width / 2 - (from.left + from.width / 2);
  const dy = end.top + end.height / 2 - (from.top + from.height / 2);
  const move = copy.animate(
    [{ transform: 'translate(0, 0) scale(1) rotate(0deg)' }, { transform: `translate(${dx}px, ${dy}px) scale(${end.width / from.width}) rotate(360deg)` }],
    { duration: 560, easing: 'cubic-bezier(.5, 0, .2, 1)' });
  // The timer is for a phone that stops drawing mid-flight (the screen locks): the disc still lands.
  const land = () => {
    copy.remove();
    to.style.visibility = '';
  };
  move.onfinish = move.oncancel = land;
  setTimeout(land, 900);
}

// Plays a one-off animation that is written in the style sheet, from its start.
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// Brings a card on the desk into view, sideways only.
function reveal(card) {
  const shelf = $('desk');
  const left = shelf.scrollLeft + card.getBoundingClientRect().left - shelf.getBoundingClientRect().left - 16;
  shelf.scrollTo({ left, behavior: 'auto' });
}

// ---------- The player ----------
let playing = false;    // sound is coming out
let loading = false;    // play was pressed and the song has not started yet
let length = 0;         // seconds in the song on the player
let scrubbing = false;  // he is dragging along the bars
let open = false;       // the player is showing
let held = false;       // play was pressed and YouTube has still not started the song
let shown = '';         // YouTube's window: '' out of sight, 'auto' the page brought it out, 'hand' he asked for it

// The player is a screen of its own. It only opens when he reaches for it:
// the button in the top bar, or a tap on a disc on the desk. Songs keep playing after it is shut.
function setOpen(next) {
  open = next;
  document.body.classList.toggle('open', open);
  $('rig').inert = !open;
  $('openDeck').setAttribute('aria-expanded', String(open));
  if (!open) { showSource(''); return; }
  $('toast').hidden = true;
  // The record is set down as the player comes up, unless it is already turning.
  if (find(state.deck) && !playing && !loading) replay($('record'), 'drop');
}

// A line about the player, shown at the foot of the screen while the player is shut.
let toastTimer = 0;
function toast(...parts) {
  say($('toast'), ...parts);
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, held ? 12000 : 6000);
}

// YouTube's own window. It stays out of sight and comes out in two cases only: he asks for it,
// or a phone will not start a song until the video itself has been tapped. A window the page
// brought out goes away again as soon as the song plays. One he asked for stays until he hides
// it or shuts the player.
function showSource(how) {
  shown = how;
  $('source').classList.toggle('show', Boolean(how));
  $('ytShow').textContent = how ? 'Hide it' : 'Show it';
  $('ytShow').setAttribute('aria-expanded', String(Boolean(how)));
}

// YouTube's window is the last thing in the player, so this brings it into view.
const toSource = () => { $('rig').scrollTop = $('rig').scrollHeight; };

// Opens the player with YouTube's window showing.
function bringSource(how, words) {
  showSource(how);
  say($('rigMsg'), words);
  setOpen(true);
  toSource();
}

const deck = createDeck({
  mount: 'yt',
  onState(now) {
    playing = now === 'playing';
    loading = now === 'buffering';
    if (now === 'ended') paintTime(0, length);
    if (held && !loading) {
      // The wait is over: the song started, or he gave up on it.
      held = false;
      say($('rigMsg'));
      $('toast').hidden = true;
    }
    if (playing) {
      // Whatever was wrong, it is playing now, and a window the page brought out can go back.
      say($('rigMsg'));
      if (shown === 'auto') showSource('');
    }
    paintDeck();
  },
  onTime: paintTime,
  onMeta: fillBlanks,
  // Something went wrong. The reason shows wherever he is.
  onError(why) {
    held = false;
    say($('rigMsg'), ...reason(why));
    if (touched && !open) toast(...reason(why));
  },
  // Play was pressed and YouTube has still not started the song.
  onHold(tap) {
    if (tap) {
      // Some phones only start a song from a tap on YouTube's own window, so the player opens on it.
      bringSource('auto', 'Tap the YouTube window below once. After that the buttons work.');
      return;
    }
    // Most often YouTube is playing an ad first. The Skip button is in its own window,
    // which is out of sight, so he is offered the way to it. Nothing opens by itself.
    held = true;
    if (shown) { say($('rigMsg'), WAITING); toSource(); return; }
    const offer = () => ['Not playing yet? It may be a YouTube ad. ', h('button', {
      class: 'link', type: 'button', text: 'Show YouTube', onclick: () => bringSource('auto', WAITING),
    })];
    say($('rigMsg'), ...offer());
    if (!open) toast(...offer());
  },
});
const WAITING = 'Skip the ad in the YouTube window below, or tap the video if it has not started.';

// Why a song would not play. She cannot swap the upload for another one,
// so in the case she is sent the way out is a link to the song on YouTube.
function reason(why) {
  const d = find(state.deck);
  // YouTube refuses most label music when the site is opened by a number (192.168.0.5) instead of a name.
  if (NUMBERED && why.includes('outside YouTube')) {
    return ['YouTube will not play most music on an address made of numbers, like this one. It plays once the site has a real web address.'];
  }
  if (!isGift() || !d) return [why];
  return [
    why.replace(' Try another upload of the song.', ''), ' ',
    h('a', { href: `https://youtu.be/${d.vid}`, target: '_blank', rel: 'noopener', text: 'Open it on YouTube.' }),
  ];
}
// False until he first puts a disc on or presses play, so a disc that is only being
// put back after a reload cannot interrupt him with a message.
let touched = false;

// Puts a disc on the player. It only plays when asked to, and that only happens from a play button.
function putOnDeck(id, { play = false, asked = false } = {}) {
  const d = find(id);
  if (!d) return;
  const swapped = state.deck !== id;
  touched = true;
  state.deck = id;
  save();
  say($('rigMsg'));
  held = false;
  $('toast').hidden = true;
  if (swapped) {
    // A window the page brought out belonged to the last song.
    if (shown === 'auto') showSource('');
    paintTime(0, 0);
    // A new record starts the right way up, not at the angle the last one stopped at.
    const turning = $('turning');
    turning.style.animation = 'none';
    void turning.offsetWidth;
    turning.style.animation = '';
    replay($('record'), 'drop');
  }
  if (asked) setOpen(true);
  if (play) deck.play(d.vid);
  else if (swapped) deck.cue(d.vid);
  paintDeck();
}

function playOrPause(id) {
  if (state.deck === id && (playing || loading)) deck.pause();
  else putOnDeck(id, { play: true });
}

// The disc before or after the one on the player: through the CD if it is on it, the desk if not.
function step(by) {
  const here = find(state.deck);
  const list = here ? (isPacked(here.id) ? packed() : loose()) : (packed().length ? packed() : state.discs);
  if (!list.length) return;
  const at = here ? list.indexOf(here) : (by > 0 ? -1 : 0);
  putOnDeck(list[(at + by + list.length) % list.length].id);
}

// The bars under the turntable show how far the song is. Their heights are made up from the
// song's YouTube id, so every song has its own shape and keeps it.
const BARS = 44;
let shaped = '';    // the song the bars are shaped for
let filled = -1;    // how many bars are black

function shapeWave(vid) {
  let seed = 7;
  for (const ch of vid) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const dice = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  let level = 0.55;
  for (const bar of $('wave').children) {
    level = Math.min(1, Math.max(0.2, level + (dice() - 0.5) * 0.75));
    bar.style.setProperty('--h', vid ? (0.14 + 0.86 * level * (0.55 + 0.45 * dice())).toFixed(2) : '.1');
  }
}

// `done` runs from 0 to 1. The arm follows it across the record.
function paintWave(done) {
  $('arm').style.setProperty('--at', done.toFixed(3));
  const n = Math.round(done * BARS);
  if (n === filled) return;
  filled = n;
  [...$('wave').children].forEach((bar, i) => bar.classList.toggle('done', i < n));
}

// How far along the bars a pointer is, from 0 to 1.
function waveAt(e) {
  const box = $('wave').getBoundingClientRect();
  return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
}

function paintTime(now, total) {
  length = total;
  if (scrubbing) return;
  const done = total ? Math.min(1, now / total) : 0;
  $('tCur').textContent = clock(now);
  $('tDur').textContent = total ? clock(total) : '-:--';
  $('seek').value = Math.round(done * 1000);
  $('seek').disabled = !total;
  paintWave(done);
}

function paintDeck() {
  const d = find(state.deck);
  const busy = playing || loading;

  // The record wears the scan of its real label when there is one, the album cover when there is not,
  // and a plain white label with the title on it when there is neither.
  const cover = d ? safeArt(d.art) : '';
  const scan = d ? recordSrc(d.rec) : '';
  const whole = Boolean(scan && d.whole);
  const label = whole ? '' : scan || cover;
  const record = $('record');
  record.classList.toggle('empty', !d);
  record.classList.toggle('spin', playing);
  record.classList.toggle('whole', whole);
  record.classList.toggle('pictured', Boolean(label));
  record.style.setProperty('--label', picture(label));
  record.style.setProperty('--under', picture(scan && !whole ? cover : ''));
  record.style.setProperty('--zoom', scan && !whole ? Number(d.zoom) || 1 : 1);
  record.style.setProperty('--photo', picture(whole ? scan : ''));
  $('inkTitle').textContent = d ? name(d) : '';
  $('inkBy').textContent = d ? d.artist : '';
  $('ytLink').href = d ? `https://youtu.be/${d.vid}` : 'https://www.youtube.com/';
  $('arm').classList.toggle('on', Boolean(d) && busy);
  // With the real label on the record, the cover sits beside the title instead.
  $('sleeve').hidden = !(scan && cover);
  $('sleeve').style.backgroundImage = scan && cover ? picture(cover) : '';

  $('nowTitle').textContent = d ? name(d) : 'No song';
  $('nowBy').textContent = d ? d.artist : '';
  if (shaped !== (d ? d.vid : '')) {
    shaped = d ? d.vid : '';
    shapeWave(shaped);
  }
  $('wave').classList.toggle('live', playing);

  for (const b of [$('play'), $('miniPlay')]) {
    b.innerHTML = busy ? ICON.pause : ICON.play;
    b.setAttribute('aria-label', busy ? 'Pause' : 'Play');
    b.disabled = !d;
  }
  $('prev').disabled = $('next').disabled = state.discs.length < 2;
  $('packBtn').disabled = !d;
  $('packBtn').textContent = d && isPacked(d.id) ? 'Remove from CD' : 'Add to CD';

  // The button in the top bar: what is on, and play or pause without opening anything.
  dress($('chipDisc'), d);
  $('chipDisc').classList.toggle('spin', playing);
  $('chipText').textContent = d ? name(d) : 'Player';
  $('openDeck').setAttribute('aria-label', d ? `Open the player: ${name(d)}` : 'Open the player');
  $('miniPlay').hidden = !d;

  // Every play button in a list. The one for the song that is playing turns black and shows pause,
  // and its disc turns.
  for (const b of document.querySelectorAll('[data-play]')) {
    const on = b.dataset.play === state.deck && busy;
    b.classList.toggle('on', on);
    b.innerHTML = on ? ICON.pause : ICON.play;
    b.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${b.dataset.name}`);
  }
  for (const el of document.querySelectorAll('[data-disc]')) el.classList.toggle('spin', playing && el.dataset.disc === state.deck);
}

// A pasted link can arrive before its title is known. Once the video loads, the player tells us.
function fillBlanks({ vid, title, artist }) {
  let changed = false;
  for (const d of state.discs) {
    if (d.vid !== vid || d.title) continue;
    Object.assign(d, yt.tidy(title, artist));
    findArt(d);
    changed = true;
  }
  if (!changed) return;
  save();
  renderStage();
}

// ---------- Discs ----------
// A small disc is printed with its album cover, or plain silver until one is found.
function dress(el, d) {
  const art = d ? safeArt(d.art) : '';
  el.classList.toggle('none', !d);
  el.classList.toggle('printed', Boolean(art));
  el.style.setProperty('--art', picture(art));
}

function discEl(d) {
  const el = h('span', { class: 'disc', data: { disc: d.id } }, h('span', { class: 'face' }));
  dress(el, d);
  return el;
}

// Redraws one disc everywhere it shows, without disturbing anything he is typing.
function repaint(d) {
  for (const el of document.querySelectorAll(`[data-disc="${d.id}"]`)) dress(el, d);
  if (state.deck === d.id) paintDeck();
}

// Finds the album cover for a disc, then a scan of the record itself if collectors have made one.
// `again` looks afresh, for after he has retyped the title or artist. Gives true when there is a cover.
const seeking = new Set();
async function findArt(d, again = false) {
  if (isGift() || seeking.has(d.id) || !d.title || (d.tried && !again)) return Boolean(d.art);
  seeking.add(d.id);
  let found = Boolean(d.art);
  try {
    const hit = await findCover(d.title, d.artist);
    found = Boolean(hit && hit.cover);
    if (found) Object.assign(d, { art: hit.cover, aid: hit.id, rec: '', zoom: 1, whole: 0 });
    else if (again) Object.assign(d, { art: '', aid: 0, rec: '', zoom: 1, whole: 0 });
    d.tried = 1;
    save();
    repaint(d);
    if (found && hit.album) findScan(d, hit);
  } catch { /* offline, or the catalogue is busy: it is tried again on the next visit */ }
  seeking.delete(d.id);
  return found;
}

async function findScan(d, hit) {
  try {
    const scan = await findRecord(hit.album, hit.artist);
    if (!scan || find(d.id) !== d || d.art !== hit.cover) return;
    Object.assign(d, { rec: scan.key, zoom: scan.zoom, whole: scan.whole ? 1 : 0 });
    save();
    repaint(d);
  } catch { /* no scan this time: the cover stays on the record */ }
}

function playButton(d) {
  return h('button', {
    class: 'key', type: 'button', html: ICON.play, data: { play: d.id, name: name(d) },
    onclick: () => playOrPause(d.id),
  });
}

// One song in a list: its number, its disc, its name, a play button, then whatever else that list lets him do.
// `turn` is its turn to pop in, or -1 if it was already there.
function songRow(d, { no = 0, turn = -1, note = false, extra = [] } = {}) {
  return h('li', { ...entering(turn, 'row'), data: { id: d.id } },
    no ? h('span', { class: 'row-no', text: two(no) }) : null,
    discEl(d),
    h('div', { class: 'row-text' },
      h('p', { class: 'row-title', text: name(d) }),
      h('p', { class: 'row-by', text: d.artist }),
      note && d.note.trim() ? h('p', { class: 'row-note', text: d.note.trim() }) : null),
    playButton(d), ...extra);
}

// Puts a song he found on the desk.
function toDesk({ vid, title, artist }) {
  const busy = playing || loading;
  let d = state.discs.find((x) => x.vid === vid);
  if (d) {
    say($('findMsg'), 'Already added.');
  } else {
    d = { id: uid(), vid, ...yt.tidy(title, artist), hue: 0, note: '', art: '' };
    state.discs.push(d);
    say($('findMsg'));
    findArt(d);
  }
  // It goes straight on the player, unless a song is playing: a new one never cuts that off.
  if (!busy) putOnDeck(d.id);
  save();
  renderStage();
  const card = document.querySelector(`#desk [data-id="${d.id}"]`);
  if (card) reveal(card);
}

function pack(id) {
  const d = find(id);
  if (!d || isPacked(id)) return;
  if (state.order.length >= MAX_DISCS) {
    const full = 'The CD is full.';
    say($('rigMsg'), full);
    if (!open) toast(full);
    return;
  }
  const from = spot(`#desk [data-id="${id}"] .disc`);
  state.order.push(id);
  state.shipped = 0;
  save();
  renderStage();
  fly(from, document.querySelector(`#tray [data-id="${id}"] .disc`), d);
  replay($('cdArt'), 'bump');
}

function unpack(id) {
  const d = find(id);
  if (!d || !isPacked(id)) return;
  const from = spot(`#tray [data-id="${id}"] .disc`);
  state.order = state.order.filter((x) => x !== id);
  state.shipped = 0;
  if (!state.order.length) state.stage = 'dig';
  save();
  renderStage();
  const card = document.querySelector(`#desk [data-id="${id}"]`);
  if (!card || !from) return;
  reveal(card);
  fly(from, card.querySelector('.disc'), d);
}

function trash(id) {
  const gone = () => {
    state.discs = state.discs.filter((d) => d.id !== id);
    state.order = state.order.filter((x) => x !== id);
    if (state.deck === id) {
      state.deck = null;
      deck.stop();
      paintTime(0, 0);
    }
    save();
    renderStage();
  };
  const card = document.querySelector(`#desk [data-id="${id}"]`);
  if (!card || STILL) { gone(); return; }
  const shrink = card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.8) rotate(-4deg)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
  shrink.onfinish = shrink.oncancel = gone;
}

// ---------- Step 1: find ----------
let results = [];

function renderResults() {
  $('resultsBox').hidden = !results.length;
  const turn = turns('results', results.map((r) => r.vid));
  $('results').replaceChildren(...results.map((r) => {
    const have = state.discs.some((d) => d.vid === r.vid);
    return h('li', entering(turn(r.vid), 'row'),
      h('div', { class: 'row-text' }, h('p', { class: 'row-title', text: r.title }), h('p', { class: 'row-by', text: r.artist })),
      h('button', { class: 'pill', type: 'button', disabled: have, text: have ? 'Added' : '+ Desk', onclick: () => toDesk(r) }));
  }));
}

// The desk: every song he has found and not put on the CD, as a row of cards to swipe along.
// Tapping a card's disc opens the player with it on; it does not start it.
function renderDesk() {
  const list = loose();
  const turn = turns('desk', list.map((d) => d.id));
  $('desk').replaceChildren(...list.map((d) => h('li', { ...entering(turn(d.id), 'card'), data: { id: d.id } },
    h('button', { class: 'card-x', type: 'button', 'aria-label': `Delete ${name(d)}`, html: ICON.x, onclick: () => trash(d.id) }),
    h('button', { class: 'card-disc', type: 'button', 'aria-label': `Open the player with ${name(d)}`, onclick: () => putOnDeck(d.id, { asked: true }) }, discEl(d)),
    h('p', { class: 'card-title', text: name(d) }),
    h('p', { class: 'card-by', text: d.artist }),
    h('div', { class: 'card-acts' },
      playButton(d),
      h('button', { class: 'pill', type: 'button', text: '+ CD', 'aria-label': `Add ${name(d)} to the CD`, onclick: () => pack(d.id) })))));
  $('desk').hidden = !list.length;
  $('deskEmpty').hidden = list.length > 0;
  $('deskCount').textContent = list.length ? `(${list.length})` : '';
}

function renderTray() {
  const list = packed();
  const turn = turns('tray', list.map((d) => d.id));
  $('tray').replaceChildren(...list.map((d, i) => songRow(d, { no: i + 1, turn: turn(d.id), extra: [
    h('button', { class: 'icon', type: 'button', 'aria-label': `Take ${name(d)} off the CD`, html: ICON.x, onclick: () => unpack(d.id) }),
  ] })));
  $('trayEmpty').hidden = list.length > 0;
  $('trayCount').textContent = `(${list.length}/${MAX_DISCS})`;
}

async function onFind(e) {
  e.preventDefault();
  const text = $('findInput').value.trim();
  const msg = $('findMsg');
  if (!text) return;

  const vid = yt.videoId(text);
  if (vid) {
    say(msg);
    let info = {};
    try { info = await yt.lookup(vid); } catch { /* the player fills the name in once the video loads */ }
    $('findInput').value = '';
    toDesk({ vid, title: info.title || '', artist: info.artist || '' });
    return;
  }

  if (!yt.canSearch) {
    say(msg, 'Searching by name is not switched on yet. ',
      h('a', { href: yt.searchUrl(text), target: '_blank', rel: 'noopener', text: `Find “${text}” on YouTube` }),
      ', copy its link, and paste it here.');
    return;
  }

  say(msg, 'Searching…');
  try {
    results = await yt.search(text);
    say(msg, results.length ? '' : 'Nothing found.');
  } catch {
    results = [];
    say(msg, 'The search did not work. Try a YouTube link.');
  }
  drawn.delete('results');
  renderResults();
}

// ---------- Step 2: arrange ----------
// A song in the order. Its title and artist can be typed over if YouTube's were wrong;
// the cover is looked up again once he is done.
function trackRow(d, i, list, turn) {
  const again = () => findArt(d, true);
  return h('li', { ...entering(turn, 'row'), data: { id: d.id } },
    h('span', { class: 'row-no', text: two(i + 1) }),
    h('div', { class: 'row-text' },
      h('input', { class: 'row-title', type: 'text', value: d.title, maxlength: '120', placeholder: 'Title', 'aria-label': 'Song title',
        oninput: (e) => { d.title = e.target.value; save(); paintDeck(); }, onchange: again }),
      h('input', { class: 'row-by', type: 'text', value: d.artist, maxlength: '120', placeholder: 'Artist', 'aria-label': 'Artist',
        oninput: (e) => { d.artist = e.target.value; save(); paintDeck(); }, onchange: again })),
    playButton(d),
    h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${name(d)} up`, html: ICON.up, disabled: i === 0, data: { shift: '-1' }, onclick: () => shift(d.id, -1) }),
    h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${name(d)} down`, html: ICON.down, disabled: i === list.length - 1, data: { shift: '1' }, onclick: () => shift(d.id, 1) }));
}

function renderTracks() {
  const list = packed();
  const turn = turns('tracks', list.map((d) => d.id));
  $('tracks').replaceChildren(...list.map((d, i) => trackRow(d, i, list, turn(d.id))));
}

function shift(id, by) {
  const at = state.order.indexOf(id);
  const to = at + by;
  if (to < 0 || to >= state.order.length) return;
  const before = tops($('tracks'));
  state.order.splice(to, 0, ...state.order.splice(at, 1));
  state.shipped = 0;
  save();
  renderTracks();
  settle($('tracks'), before);
  paintDeck();
  // The same arrow, so he can keep pressing it. At the end of the list it is switched off, so the other one.
  const row = document.querySelector(`#tracks [data-id="${id}"]`);
  const arrow = row && (row.querySelector(`[data-shift="${by}"]:not(:disabled)`) || row.querySelector('[data-shift]:not(:disabled)'));
  if (arrow) arrow.focus({ preventScroll: true });
}

// The CD case and the cover in it. `edit` is true in step 2: the case lies flat, the name can be
// typed on the cover and stickers moved. Everywhere else it is a case with sides, a back and a CD in it.
let picked = null;   // id of the sticker being adjusted

// A box for typing the name that is as tall as what is typed in it.
function fit(box) {
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight}px`;
}

// The front of a case: the hinge, and the paper cover with its name, who it is from and its stickers.
function caseFront(c, edit) {
  const title = edit
    ? h('textarea', { class: 'paper-title', rows: '1', maxlength: '48', value: c.title, placeholder: 'CD name', 'aria-label': 'Name of the CD',
      oninput: (e) => { c.title = e.target.value; save(); fit(e.target); } })
    : h('p', { class: 'paper-title', text: c.title.trim() });
  return h('div', { class: 'case-front' },
    h('i', { class: 'case-spine' }),
    h('div', { class: 'paper' },
      h('i', { class: 'paper-art' }),
      h('div', { class: 'paper-in' },
        title,
        h('p', { class: 'paper-from', text: c.from.trim() ? `From ${c.from.trim()}` : '' })),
      h('div', { class: 'stuck' }, c.stickers.filter((s) => STICKERS[s.k]).map((s) => stuckEl(s, edit)))),
    h('i', { class: 'case-gloss' }));
}

// A whole case, with sides and a back, and a CD inside it when `disc` is set.
function caseBox(c, disc) {
  return h('div', { class: 'case' },
    h('i', { class: 'case-back' }),
    h('i', { class: 'case-side l' }), h('i', { class: 'case-side t' }), h('i', { class: 'case-side b' }),
    disc ? h('span', { class: 'disc case-disc' }, h('span', { class: 'face' })) : null,
    caseFront(c, false));
}

function renderCover(host, edit) {
  if (!edit) {
    host.replaceChildren(h('div', { class: 'sway' }, caseBox(state.cover, true)));
    return;
  }
  host.replaceChildren(h('div', { class: 'case' }, caseFront(state.cover, true)));
  fit(host.querySelector('textarea'));
}

// A floating case leans toward the finger that is on it, and goes back when it is let go.
function tiltable(host) {
  const lean = (e) => {
    const box = host.getBoundingClientRect();
    const x = Math.min(0.6, Math.max(-0.6, (e.clientX - box.left) / box.width - 0.5));
    const y = Math.min(0.6, Math.max(-0.6, (e.clientY - box.top) / box.height - 0.5));
    host.style.setProperty('--ry', `${(x * 64).toFixed(1)}deg`);
    host.style.setProperty('--rx', `${(-y * 44).toFixed(1)}deg`);
  };
  const rest = () => {
    host.classList.remove('held');
    host.style.removeProperty('--rx');
    host.style.removeProperty('--ry');
  };
  host.addEventListener('pointerdown', (e) => { host.classList.add('held'); lean(e); });
  host.addEventListener('pointermove', (e) => { if (host.classList.contains('held')) lean(e); });
  for (const on of ['pointerup', 'pointercancel', 'pointerleave']) host.addEventListener(on, rest);
}

function place(el, s) {
  el.style.cssText = `left:${(s.x * 100).toFixed(2)}%;top:${(s.y * 100).toFixed(2)}%;--r:${Number(s.r) || 0}deg;--s:${Number(s.s) || 1};--w:${STICKERS[s.k].w}`;
}
const offCover = (s) => s.x < -0.04 || s.x > 1.04 || s.y < -0.04 || s.y > 1.04;

function stuckEl(s, edit) {
  const el = h(edit ? 'button' : 'span', { class: 'stuck-one', type: edit ? 'button' : null, html: STICKERS[s.k].svg, data: { sid: s.id }, 'aria-label': edit ? `${s.k} sticker` : null });
  place(el, s);
  if (!edit) return el;
  el.addEventListener('click', () => pick(s.id));
  draggable(el, {
    slack: 3,
    start: () => pick(s.id),
    move: (e) => {
      const box = el.parentElement.getBoundingClientRect();
      s.x = (e.clientX - box.left) / box.width;
      s.y = (e.clientY - box.top) / box.height;
      place(el, s);
    },
    // Dragged off the cover: it comes off.
    end: () => (offCover(s) ? peel(s.id) : save()),
  });
  return el;
}

function pick(id) {
  picked = id;
  for (const el of document.querySelectorAll('#coverEdit .stuck-one')) el.classList.toggle('picked', el.dataset.sid === id);
  for (const b of $('stickerTools').children) b.disabled = !id;
}

function stick(k, x, y) {
  if (state.cover.stickers.length >= 30) return;
  const s = { id: uid(), k, x, y, r: Math.round(Math.random() * 28 - 14), s: 1 };
  state.cover.stickers.push(s);
  save();
  const el = stuckEl(s, true);
  $('coverEdit').querySelector('.stuck').append(el);
  // It is slapped on: big, then down to size.
  if (!STILL) el.animate([{ scale: 1.7, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 260, easing: EASE });
  pick(s.id);
}

function peel(id) {
  state.cover.stickers = state.cover.stickers.filter((s) => s.id !== id);
  save();
  const el = document.querySelector(`#coverEdit [data-sid="${id}"]`);
  if (el) el.remove();
  pick(null);
}

function renderSheet() {
  $('sheet').replaceChildren(...Object.entries(STICKERS).map(([k, st]) => {
    const button = h('button', { class: 'sheet-one', type: 'button', html: st.svg, 'aria-label': `Add the ${k} sticker`,
      onclick: () => stick(k, 0.3 + Math.random() * 0.4, 0.35 + Math.random() * 0.4) });
    draggable(button, {
      ghost: () => h('span', null, h('span', { class: 'ghost-sticker', html: st.svg, style: `--w:${st.w}` })),
      end: (e, dropped) => {
        const box = $('coverEdit').querySelector('.paper').getBoundingClientRect();
        const x = (e.clientX - box.left) / box.width;
        const y = (e.clientY - box.top) / box.height;
        if (dropped && x >= 0 && x <= 1 && y >= 0 && y <= 1) stick(k, x, y);
      },
    });
    return h('li', { class: st.w > 1.4 ? 'wide' : null }, button);
  }));
}

function onStickerTool(e) {
  const button = e.target.closest('[data-act]');
  const s = state.cover.stickers.find((x) => x.id === picked);
  if (!button || !s) return;
  const act = button.dataset.act;
  if (act === 'peel') { peel(s.id); return; }
  if (act === 'left') s.r -= 12;
  if (act === 'right') s.r += 12;
  if (act === 'bigger') s.s = Math.min(2.2, Math.round((s.s + 0.15) * 100) / 100);
  if (act === 'smaller') s.s = Math.max(0.5, Math.round((s.s - 0.15) * 100) / 100);
  const el = document.querySelector(`#coverEdit [data-sid="${s.id}"]`);
  if (el) place(el, s);
  save();
}

// ---------- Step 3: name it and send it, and the CD as she sees it ----------
function renderShip() {
  renderCover($('coverShip'), false);
  if (document.activeElement !== $('caseName')) $('caseName').value = state.cover.title;
  if (document.activeElement !== $('fromName')) $('fromName').value = state.cover.from;
  paintShip();
}

// The buttons on the last page, and the case: the CD peeks out of it until it has been sent.
function paintShip() {
  $('shelfRow').hidden = !shelfReady;
  $('shelfSwitch').setAttribute('aria-checked', String(Boolean(state.shelf)));
  $('shelfWord').textContent = state.shelf ? 'On' : 'Off';
  $('coverShip').classList.toggle('out', !state.shipped);
  $('fresh').hidden = !state.shipped;
  $('fresh').textContent = 'New CD';
  $('fresh').dataset.sure = '';
  $('shipBtn').textContent = state.shipped ? 'Send again' : `Send to ${TO_NAME}`;
}

// The CD goes into the case, the case takes off, and it comes back to rest.
function sendOff(host) {
  if (STILL) return;
  const away = host.animate([
    { transform: 'none', opacity: 1 },
    { transform: 'translateY(16px) scale(.94)', opacity: 1, offset: 0.3 },
    { transform: 'translate(46%, -170%) rotate(18deg) scale(.45)', opacity: 0 },
  ], { duration: 800, delay: 950, easing: 'ease-in', fill: 'forwards' });
  away.onfinish = () => {
    host.animate([{ transform: 'translateY(70px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, easing: EASE });
    away.cancel();
  };
}

// Sends the CD: to her by email, and onto the shelf if the switch is on.
// With the switch off, a CD that was on the shelf is taken back down.
async function onShip() {
  const msg = $('shipMsg');
  if (!state.order.length) return;
  const toShelf = shelfReady && (state.shelf || state.shelved);
  if (!mailReady && !toShelf) {
    say(msg, 'Email is not set up yet.');
    return;
  }
  $('shipBtn').disabled = true;
  say(msg, 'Sending…');
  const up = Boolean(state.shelf);
  if (toShelf && !state.key) state.key = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : uid() + uid() + uid());
  const [mail, shelf] = await Promise.allSettled([
    mailReady ? shipCase(state) : null,
    toShelf ? shelve(state.key, up ? giftCode(state, true) : '', {
      name: state.cover.title.trim(), by: state.cover.from.trim(), songs: state.order.length,
    }) : null,
  ]);
  const mailed = mailReady && mail.status === 'fulfilled';
  const shelved = toShelf && shelf.status === 'fulfilled';
  if (shelved) {
    state.shelved = up;
    albums = null;   // the shelf is read again the next time it is opened
  }

  // What happened, a sentence for each place it went. A sentence is a list of words and links.
  const failed = (mailReady && !mailed) || (toShelf && !shelved);
  const lines = [];
  if (mailReady) lines.push([mailed ? `Sent to ${TO_NAME}.` : `It did not reach ${TO_NAME}.`]);
  if (toShelf && shelved) lines.push(up ? ['It is on ', h('a', { href: '#shelf', text: 'the shelf' }), '.'] : ['It is off the shelf.']);
  if (toShelf && !shelved) lines.push(['It did not reach the shelf.']);
  if (failed) lines.push(['Try again.']);
  if (!mailed && !shelved) say(msg, 'It did not send. Try again.');
  else say(msg, ...lines.flatMap((line, i) => (i ? [' ', ...line] : line)));
  if (!failed) {
    state.shipped = Date.now();
    sendOff($('coverShip'));
  }
  save();
  $('shipBtn').disabled = false;
  paintShip();
  paintDeck();
}

// Asks twice before emptying everything.
function onFresh() {
  const button = $('fresh');
  if (button.dataset.sure !== 'yes') {
    button.dataset.sure = 'yes';
    button.textContent = 'Erase everything?';
    return;
  }
  button.dataset.sure = '';
  deck.stop();
  reset();
  state.seen = true;   // he knows how it goes by now
  save();
  results = [];
  drawn.clear();
  say($('shipMsg'));
  say($('findMsg'));
  paintTime(0, 0);
  renderStage();
}

// What she is sent. The case arrives shut; "Open" slides the CD out and shows the note and the songs.
let unwrapped = false;

function renderGift() {
  const c = state.cover;
  const list = packed();
  const turn = turns('gift', list.map((d) => d.id));
  $('giftTitle').textContent = c.title.trim() || 'A CD';
  $('giftNote').textContent = c.note.trim();
  renderCover($('coverGift'), false);
  $('giftList').replaceChildren(...list.map((d, i) => songRow(d, { no: i + 1, turn: turn(d.id), note: true })));
  $('giftCount').textContent = `(${list.length})`;
  $('coverGift').classList.toggle('out', unwrapped);
  $('unwrap').hidden = unwrapped;
  $('giftNoteBox').hidden = !unwrapped || !c.note.trim();
  $('giftSongs').hidden = !unwrapped;
  $('backShelf').hidden = !unwrapped || !shelfReady;
}

function unwrap() {
  if (unwrapped) return;
  unwrapped = true;
  drawn.delete('gift');
  $('coverGift').classList.add('out');
  $('unwrap').hidden = true;
  $('giftNoteBox').hidden = !state.cover.note.trim();
  $('giftSongs').hidden = false;
  $('backShelf').hidden = !shelfReady;
  for (const row of $('giftList').children) row.classList.add('new');
}

// ---------- The shelf ----------
// CDs their makers chose to show to everyone. Each one is the same code a CD link carries,
// so opening one from the shelf is the same as opening a CD that was sent.
let albums = null;     // what was on the shelf when it was last read; null until it has been
let reading = false;

const onShelf = () => shelfReady && !isGift() && location.hash === '#shelf';
function offShelf() {
  if (location.hash === '#shelf') history.replaceState(null, '', location.pathname + location.search);
}

async function loadShelf() {
  if (reading) return;
  reading = true;
  if (!albums) say($('shelfMsg'), 'Loading…');
  try {
    albums = await readShelf();
    say($('shelfMsg'));
  } catch {
    say($('shelfMsg'), 'The shelf did not load. ', h('button', { class: 'link', type: 'button', text: 'Try again', onclick: loadShelf }));
  }
  reading = false;
  paintShelf();
}

function paintShelf() {
  const list = albums || [];
  const turn = turns('wall', list.map((a) => a.code));
  const cells = list.map((a) => {
    const c = a.data.cover;
    const n = a.data.discs.length;
    const title = c.title.trim() || 'Untitled';
    const by = [c.from.trim(), `${n} ${n === 1 ? 'song' : 'songs'}`].filter(Boolean).join(' · ');
    return h('li', entering(turn(a.code), 'album'),
      h('a', { class: 'album-open', href: `#gift=${a.code}`, 'aria-label': `Open ${title}` },
        h('div', { class: 'stand' }, caseBox(c, false)),
        h('i', { class: 'plank' }),
        h('div', { class: 'tag' }, h('p', { class: 'tag-name', text: title }), h('p', { class: 'tag-by', text: by }))));
  });
  // A row with one CD on it still gets a whole board.
  if (list.length % 2) cells.push(h('li', { class: 'album blank', 'aria-hidden': 'true' }, h('div', { class: 'stand' }, h('div', { class: 'case' })), h('i', { class: 'plank' })));
  $('wall').replaceChildren(...cells);
  $('shelfCount').textContent = albums ? `(${list.length})` : '';
  $('shelfEmpty').hidden = !albums || list.length > 0;
}

// ---------- Moving between steps ----------
function renderStage() {
  const now = isGift() ? 'gift' : onShelf() ? 'shelf' : state.seen ? state.stage : 'intro';
  const n = state.order.length;
  document.body.classList.toggle('intro', now === 'intro');
  document.body.classList.toggle('browse', now === 'shelf');
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== now;
  for (const b of document.querySelectorAll('.step')) {
    if (b.dataset.go === now) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
    b.disabled = b.dataset.go !== 'dig' && !n;
  }

  if (now === 'dig') { renderResults(); renderDesk(); renderTray(); }
  if (now === 'arrange') {
    renderTracks();
    renderCover($('coverEdit'), true);
    pick(null);
    if (document.activeElement !== $('caseNote')) $('caseNote').value = state.cover.note;
  }
  if (now === 'ship') renderShip();
  if (now === 'gift') renderGift();
  if (now === 'shelf') paintShelf();

  $('toArrange').disabled = !n;
  $('toShip').disabled = !n;
  paintDeck();
}

function go(stage) {
  if (isGift() || (stage !== 'dig' && !state.order.length)) return;
  offShelf();
  state.stage = stage;
  state.seen = true;
  save();
  drawn.clear();   // on a page he has just come to, every row comes in
  renderStage();
  scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------- Wiring ----------
function boot() {
  document.body.classList.toggle('gift', isGift());
  if (!isGift() && state.stage !== 'dig' && !state.order.length) state.stage = 'dig';

  $('prev').innerHTML = ICON.prev;
  $('next').innerHTML = ICON.next;
  $('findIcon').innerHTML = ICON.search;
  $('wave').replaceChildren(...Array.from({ length: BARS }, (_, i) => h('i', { style: `--i:${i};--h:.1` })));

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) go(b.dataset.go);
  });
  // The name in the corner leads back to the opening page. Nothing he has made is lost.
  $('logo').addEventListener('click', (e) => {
    if (isGift()) return;
    e.preventDefault();
    offShelf();
    state.seen = false;
    save();
    renderStage();
    scrollTo({ top: 0 });
  });
  $('start').addEventListener('click', () => go(state.stage));
  // The shelf, from the opening page. From the shelf, "Make a CD" leads to her letter first
  // for someone who has not read it yet.
  $('toShelf').hidden = !shelfReady;
  $('toShelf').addEventListener('click', () => { location.hash = 'shelf'; });
  $('make').addEventListener('click', () => {
    if (state.seen) { go(state.stage); return; }
    offShelf();
    renderStage();
    scrollTo({ top: 0 });
  });
  $('shelfSwitch').addEventListener('click', () => {
    state.shelf = !state.shelf;
    save();
    paintShip();
  });
  $('findForm').addEventListener('submit', onFind);
  $('clearResults').addEventListener('click', () => {
    results = [];
    $('findInput').value = '';
    say($('findMsg'));
    renderResults();
  });

  $('openDeck').addEventListener('click', () => setOpen(true));
  $('closeDeck').addEventListener('click', () => setOpen(false));
  $('ytShow').addEventListener('click', () => {
    showSource(shown ? '' : 'hand');
    if (shown) toSource();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) setOpen(false); });
  $('play').addEventListener('click', () => state.deck && playOrPause(state.deck));
  $('miniPlay').addEventListener('click', () => state.deck && playOrPause(state.deck));
  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  $('packBtn').addEventListener('click', () => {
    if (!state.deck) return;
    if (isPacked(state.deck)) unpack(state.deck);
    else pack(state.deck);
  });

  // Dragging along the bars jumps through the song.
  const wave = $('wave');
  const scrub = (e) => {
    const at = waveAt(e);
    paintWave(at);
    $('tCur').textContent = clock(at * length);
    return at;
  };
  wave.addEventListener('pointerdown', (e) => {
    if (!length) return;
    scrubbing = true;
    wave.setPointerCapture(e.pointerId);
    scrub(e);
  });
  wave.addEventListener('pointermove', (e) => { if (scrubbing && wave.hasPointerCapture(e.pointerId)) scrub(e); });
  wave.addEventListener('pointerup', (e) => {
    if (!scrubbing || !wave.hasPointerCapture(e.pointerId)) return;
    wave.releasePointerCapture(e.pointerId);
    const at = scrub(e);
    scrubbing = false;
    deck.seek(at * length);
  });
  wave.addEventListener('pointercancel', () => { scrubbing = false; });
  // The same, from the keyboard.
  $('seek').addEventListener('input', (e) => {
    scrubbing = true;
    const at = e.target.value / 1000;
    paintWave(at);
    $('tCur').textContent = clock(at * length);
  });
  $('seek').addEventListener('change', (e) => {
    scrubbing = false;
    deck.seek((e.target.value / 1000) * length);
  });

  $('stickerTools').addEventListener('click', onStickerTool);
  $('coverEdit').addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.stuck-one')) pick(null);
  });
  $('caseNote').addEventListener('input', (e) => { state.cover.note = e.target.value; save(); });
  // Naming the CD on the last page writes the name onto the cover above it as he types.
  $('caseName').addEventListener('input', (e) => {
    state.cover.title = e.target.value;
    save();
    const line = $('coverShip').querySelector('.paper-title');
    if (line) line.textContent = e.target.value.trim();
  });
  $('fromName').addEventListener('input', (e) => {
    state.cover.from = e.target.value;
    save();
    const line = $('coverShip').querySelector('.paper-from');
    if (line) line.textContent = e.target.value.trim() ? `From ${e.target.value.trim()}` : '';
  });
  $('shipBtn').addEventListener('click', onShip);
  $('fresh').addEventListener('click', onFresh);
  // The preview link is written at the last moment, so it always carries the CD as it is now.
  for (const on of ['pointerdown', 'focus', 'click']) $('peek').addEventListener(on, () => { $('peek').href = giftLink(state); });

  tiltable($('coverShip'));
  tiltable($('coverGift'));
  $('unwrap').addEventListener('click', unwrap);
  $('coverGift').addEventListener('click', unwrap);

  setOpen(false);
  renderSheet();
  renderStage();
  if (onShelf()) loadShelf();
  // The name on the cover is measured again once the pixel letters have arrived.
  document.fonts.ready.then(() => {
    const title = document.querySelector('#coverEdit textarea');
    if (title) fit(title);
  });

  // Put back the disc that was on the player (or her first one). It is loaded, not played.
  const first = find(state.deck) || (isGift() ? packed()[0] : null);
  if (first) {
    state.deck = first.id;
    deck.cue(first.vid);
    paintDeck();
  } else {
    deck.warm();
  }

  // Pictures: hers come by the numbers in the link; his are looked up for any disc that has none yet.
  if (isGift()) {
    coversById(state.discs.map((d) => d.aid).filter(Boolean)).then((covers) => {
      for (const d of state.discs) {
        const cover = covers.get(String(d.aid));
        if (!cover) continue;
        d.art = cover;
        repaint(d);
      }
    }).catch(() => { /* the discs stay plain */ });
  } else {
    for (const d of state.discs) findArt(d);
  }
}

boot();
