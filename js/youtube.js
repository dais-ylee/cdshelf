// Finding songs on YouTube: reading a pasted link, searching by name, and looking up a title.
import { YOUTUBE_KEY } from './config.js';

const ID = /^[\w-]{11}$/;

// The video id inside a pasted YouTube link, or null if the text is not one.
export function videoId(text) {
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = (url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1];
  }
  return id && ID.test(id) ? id : null;
}

export const canSearch = Boolean(YOUTUBE_KEY);

// Turns "Tom &amp; Jerry" from the search results back into plain words.
const plain = (html) => new DOMParser().parseFromString(html, 'text/html').documentElement.textContent;

// Searches YouTube by name. Needs YOUTUBE_KEY in config.js.
export async function search(words) {
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.search = new URLSearchParams({
    // Only videos that are allowed to play on other sites: some record labels keep theirs on YouTube alone.
    part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '6', q: words,
  });
  // The key travels in a header, not in the address, so it stays out of logs and history.
  const res = await fetch(url, { headers: { 'X-Goog-Api-Key': YOUTUBE_KEY } });
  if (!res.ok) throw new Error(`search ${res.status}`);
  const data = await res.json();
  return (data.items || []).filter((it) => it.id && it.id.videoId).map((it) => ({
    vid: it.id.videoId,
    title: plain(it.snippet.title),
    artist: plain(it.snippet.channelTitle),
    thumb: thumb(it.id.videoId),
  }));
}

// The title and channel of one video. Needs no key.
export async function lookup(vid) {
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}`);
  if (!res.ok) throw new Error(`lookup ${res.status}`);
  const data = await res.json();
  return { title: data.title || '', artist: data.author_name || '' };
}

// YouTube titles are noisy ("Artist - Song (Official Video)"). This makes a first guess
// at a clean song and artist; he can still retype both in step 2.
export function tidy(title = '', channel = '') {
  let song = title.replace(/\s*[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|mv|hd|4k)\b[^)\]]*[)\]]/gi, '').trim();
  let artist = channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/, '').trim();
  const split = song.match(/^(.{1,60}?)\s+[-–—]\s+(.+)$/);
  if (split) {
    artist = split[1].trim();
    song = split[2].trim();
  }
  // "Song ft. Someone" and "Song (feat. Someone)": the guests come off the title.
  song = song.replace(/\s*[([]\s*(ft|feat|featuring)\b\.?[^)\]]*[)\]]/gi, '').replace(/\s+(ft|feat|featuring)\b\.?\s.*$/i, '').trim() || song;
  return { title: song || title, artist };
}

export const thumb = (vid) => `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;
export const watchUrl = (vid) => `https://youtu.be/${vid}`;
export const searchUrl = (words) => `https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`;
