// The sticker sheet. Every sticker is our own drawing, in black and white only.
// `w` is how wide one is next to the others (labels are wider than shapes).
// To add a sticker, add an entry here: it shows up on the sheet by itself.

const INK = '#0d0d0d';
const WHITE = '#fff';

// The white die-cut edge that goes round every sticker.
const edge = (shape, width) =>
  `<g fill="${WHITE}" stroke="${WHITE}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">${shape}</g>`;

// A black sticker. `shape` carries no colours of its own.
const solid = (shape, details = '') => `${edge(shape, 9)}<g fill="${INK}">${shape}</g>${details}`;

// A white sticker with a black line round it.
const lined = (shape, details = '') =>
  `${edge(shape, 15)}<g fill="${WHITE}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${shape}</g>${details}`;

const sticker = (box, body, w = 1) => ({
  w,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" aria-hidden="true">${body}</svg>`,
});

// The words on a sticker are in the pixel face. Its name has a number in it, so it has to be in quotes.
const words = (fill) => `font-family="'Jersey 25', monospace" text-anchor="middle" fill="${fill}"`;

export const STICKERS = {
  star: sticker('0 0 100 100', solid('<path d="M50 10 60.6 37.4 89.9 39 67.1 57.6 74.7 86 50 70 25.3 86 32.9 57.6 10.1 39 39.4 37.4z"/>')),
  heart: sticker('0 0 100 100', lined('<path d="M50 84C22 62 11 47 11 32c0-12 9-20 20-20 8 0 15 4 19 11 4-7 11-11 19-11 11 0 20 8 20 20 0 15-11 30-39 52z"/>')),
  spark: sticker('0 0 100 100', solid('<path d="M50 6c4 28 16 40 44 44-28 4-40 16-44 44-4-28-16-40-44-44 28-4 40-16 44-44z"/>')),
  bolt: sticker('0 0 100 100', lined('<path d="M57 9 24 56h23l-8 35 38-51H54z"/>')),
  flower: sticker('0 0 100 100', solid(
    '<circle cx="74" cy="50" r="16"/><circle cx="62" cy="70.8" r="16"/><circle cx="38" cy="70.8" r="16"/><circle cx="26" cy="50" r="16"/><circle cx="38" cy="29.2" r="16"/><circle cx="62" cy="29.2" r="16"/>',
    `<circle cx="50" cy="50" r="11" fill="${WHITE}"/>`)),
  smile: sticker('0 0 100 100', lined(
    '<circle cx="50" cy="50" r="38"/>',
    `<circle cx="37" cy="42" r="5" fill="${INK}"/><circle cx="63" cy="42" r="5" fill="${INK}"/><path d="M32 58c5 10 31 10 36 0" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`)),
  notes: sticker('0 0 100 100', solid(
    '<path d="M40 22 82 12v50h-9V27l-24 5.7V72h-9z"/><ellipse cx="34" cy="73" rx="13" ry="10" transform="rotate(-18 34 73)"/><ellipse cx="67" cy="63" rx="13" ry="10" transform="rotate(-18 67 63)"/>')),
  moon: sticker('0 0 100 100', solid('<path d="M64 10a40 40 0 1 0 26 60A33 33 0 0 1 64 10z"/>')),
  forYou: sticker('0 0 190 70', lined(
    '<rect x="9" y="11" width="172" height="48" rx="24"/>',
    `<text x="95" y="47" font-size="40" letter-spacing="1.5" ${words(INK)}>FOR YOU</text>`), 1.9),
  playLoud: sticker('0 0 190 70', solid(
    '<rect x="6" y="10" width="178" height="50" rx="8"/>',
    `<text x="95" y="47" font-size="38" letter-spacing="1" ${words(WHITE)}>PLAY LOUD</text>`), 1.9),
  noSkips: sticker('0 0 100 100', solid(
    '<circle cx="50" cy="50" r="42"/>',
    `<text x="50" y="47" font-size="31" ${words(WHITE)}>NO</text><text x="50" y="70" font-size="31" ${words(WHITE)}>SKIPS</text>`), 1.15),
  // A strip of striped tape, torn at both ends.
  tape: sticker('0 0 190 60',
    `<path fill="${WHITE}" stroke="${INK}" stroke-width="2" stroke-linejoin="round" d="M8 8h174l-7 11 7 11-7 11 7 11H8l7-11-7-11 7-11z"/>
     <path fill="${INK}" d="M37 8h13L37 52H24zM65 8h13L65 52H52zM93 8h13L93 52H80zM121 8h13l-13 44h-13zM149 8h13l-13 44h-13z"/>`, 1.9),
};
