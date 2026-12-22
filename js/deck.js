// The player's sound: a small YouTube window at the foot of the player.
// Nothing here starts by itself. cue() only loads a song and waits;
// play() is only ever called from a play button.

const WHY = {
  2: 'That link does not point to a video.',
  5: 'This one would not play here. Try another upload of the song.',
  100: 'That video is gone or private. Try another upload of the song.',
  101: 'Its owner does not let it play outside YouTube. Try another upload of the song.',
  150: 'Its owner does not let it play outside YouTube. Try another upload of the song.',
  153: 'YouTube would not start its player on this page.',
};

// YouTube's player code, fetched once.
let api = null;
function loadApi() {
  if (api) return api;
  api = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) { resolve(window.YT); return; }
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (before) before();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = () => { api = null; reject(new Error('offline')); };
    document.head.append(tag);
  });
  return api;
}

// How long after a press on play the song may take to start before the page says so.
const HOLD = 4000;

// mount: id of the element the player takes over.
// onState: 'cued' | 'buffering' | 'playing' | 'paused' | 'ended' | 'error'
// onTime(seconds, length), onMeta({ vid, title, artist }), onError(words)
// onHold(tap): play was pressed and YouTube has still not started the song. Most often it is
//   playing an ad first. `tap` is true when the browser has said it will not start a song
//   until YouTube's own window is tapped.
export function createDeck({ mount, onState, onTime, onMeta, onError, onHold }) {
  let built = null;     // promise for the player, from the first disc on
  let player = null;
  let current = null;   // video id on the deck
  let ticking = 0;
  let stall = 0;
  let failed = null;    // { vid, why } for a video that would not play, so asking again says why at once
  let wanted = false;   // play was pressed and the song has not started yet
  let blocked = false;  // the browser will not start a song without a tap on YouTube's window

  // The wait for a song to start is over, whichever way it went.
  function settle() {
    wanted = false;
    clearTimeout(stall);
  }

  const videoOf = (p) => {
    try { return p.getVideoData().video_id || null; } catch { return null; }
  };

  function meta() {
    if (!player) return;
    try {
      const d = player.getVideoData();
      if (d && d.video_id && d.title) onMeta({ vid: d.video_id, title: d.title, artist: d.author || '' });
    } catch { /* not ready yet */ }
  }
  function tick() {
    if (!player) return;
    try { onTime(player.getCurrentTime() || 0, player.getDuration() || 0); } catch { /* not ready yet */ }
  }
  function startTick() {
    stopTick();
    ticking = setInterval(tick, 250);
    tick();
  }
  function stopTick() {
    clearInterval(ticking);
    ticking = 0;
  }

  // YouTube's codes: -1 not started, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  function change(code) {
    if (code === 1) { settle(); blocked = false; startTick(); meta(); onState('playing'); return; }
    if (code === 0) { settle(); stopTick(); onState('ended'); return; }
    // While a press on play is being waited on, YouTube goes through "not started", "loading" and
    // sometimes "paused": an ad does that, and so does a phone that wants a tap. None of them is
    // the song, so the wait goes on and the page keeps showing that it is loading.
    if (wanted) { if (code === 5) meta(); return; }
    clearTimeout(stall);
    if (code === 3) onState('buffering');
    else if (code === 2) { stopTick(); tick(); onState('paused'); }
    else if (code === 5) { stopTick(); meta(); onState('cued'); }
    else if (code === -1) stall = setTimeout(() => onState('cued'), 2500);
  }

  function build(vid, autoplay) {
    built = loadApi().then((YT) => new Promise((resolve) => {
      const p = new YT.Player(mount, {
        width: '100%',
        height: '100%',
        videoId: vid,
        playerVars: { autoplay: autoplay ? 1 : 0, controls: 1, rel: 0, playsinline: 1, origin: location.origin },
        events: {
          onReady: () => { player = p; meta(); resolve(p); },
          onStateChange: (e) => change(e.data),
          onAutoplayBlocked: () => {
            blocked = true;
            if (!wanted) return;
            clearTimeout(stall);
            onHold(true);
          },
          onError: (e) => {
            settle();
            stopTick();
            failed = { vid: current, why: WHY[e.data] || 'This one would not play.' };
            onError(failed.why);
            onState('error');
          },
        },
      });
    }));
    built.catch(() => {
      built = null;
      onError('YouTube did not load. Check the connection and try again.');
      onState('error');
    });
  }

  return {
    // Fetches YouTube's player code early, so the first play is quick. Loads no song.
    warm() { loadApi().catch(() => {}); },

    // Puts a song on the deck without playing it.
    cue(vid) {
      current = vid;
      settle();
      stopTick();
      onState('cued');
      if (!built) { build(vid, false); return; }
      built.then((p) => { if (current === vid) p.cueVideoById(vid); }).catch(() => {});
    },

    // Plays a song. Call this only from a click on a play button.
    play(vid) {
      const swapped = vid !== current;
      current = vid;
      settle();
      if (failed && failed.vid === vid) {
        onError(failed.why);
        onState('error');
        return;
      }
      wanted = true;
      onState('buffering');
      // An ad first, or a phone that wants the first tap on the video itself.
      stall = setTimeout(() => { if (wanted) onHold(blocked); }, HOLD);
      if (!built) { build(vid, true); return; }
      built.then((p) => {
        if (current !== vid) return;
        if (swapped || videoOf(p) !== vid) p.loadVideoById(vid);
        else p.playVideo();
      }).catch(() => {});
    },

    pause() {
      const waiting = wanted;
      settle();
      if (player) player.pauseVideo();
      // It had not started, so YouTube has nothing to report. The page is told here instead.
      if (waiting) { stopTick(); onState('cued'); }
    },

    seek(seconds) {
      if (player) player.seekTo(seconds, true);
    },

    // Takes the song off the deck.
    stop() {
      current = null;
      settle();
      stopTick();
      if (player) player.stopVideo();
      onState('cued');
    },
  };
}
