// Settings for the whole site. Change things here.

// Where a finished case goes: the same Google mail script the earlier sites use.
// It emails whoever deployed it, so no email address is written in this site.
// The subject line reads "<MAIL_FROM> sent the form". Leave MAILBOX empty to switch emailing off.
export const MAILBOX = 'https://script.google.com/macros/s/AKfycbwL7ep2CXvKdKsTaQJO0sLN1lcS0f0yl6A0yEkN86cnh_NSW_lEVwrCgkuuN8fOCyeoXg/exec';
export const MAIL_FROM = 'CD case';

// The name on the "To" line of the shipping slip.
export const TO_NAME = 'Daisy';

// A YouTube Data API key lets him search by song name inside the site.
// While this is empty, the search box takes pasted YouTube links only.
// Anyone can read this key in the page's source, so in Google Cloud limit it to
// the YouTube Data API and to this site's address once the site is hosted.
export const YOUTUBE_KEY = 'AIzaSyD4rvDLmhi8SUac9nDxrNG9tIsMOnhShIA';

// How many discs the case holds.
export const MAX_DISCS = 12;

// Where the shelf is kept: the address of the Google script in shelf-script.gs, once you have
// deployed it (the steps are at the top of that file). It ends in /exec.
// While this is empty, the real site has no shelf and everything else works as before.
export const SHELF = 'https://script.google.com/macros/s/AKfycby-4g575DDq65q0BXaVTr8blozF1jcU1DITaB71-ZOkpJLGC0NpTXA5Se26fz0fDza3eA/exec';
