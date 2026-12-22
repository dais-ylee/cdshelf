// Small helpers for building the page.

export const $ = (id) => document.getElementById(id);

// h('button', { class: 'pill', onclick: fn }, 'Text', child) makes an element.
// `text` is always safe. `html` is only ever given our own drawings, never typed or fetched words.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'value') el.value = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key === 'data') Object.assign(el.dataset, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

const draw = (body) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">${body}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';

export const ICON = {
  play: draw('<path d="M7.5 4.6v14.8a1 1 0 0 0 1.52.85l12.1-7.4a1 1 0 0 0 0-1.7L9.02 3.75A1 1 0 0 0 7.5 4.6z"/>'),
  pause: draw('<rect x="5.5" y="4" width="4.6" height="16" rx="1.3"/><rect x="13.9" y="4" width="4.6" height="16" rx="1.3"/>'),
  prev: draw('<rect x="4.6" y="5" width="2.6" height="14" rx="1.3"/><path d="M19.4 6.2v11.6a1 1 0 0 1-1.55.83l-8.7-5.8a1 1 0 0 1 0-1.66l8.7-5.8a1 1 0 0 1 1.55.83z"/>'),
  next: draw('<rect x="16.8" y="5" width="2.6" height="14" rx="1.3"/><path d="M4.6 6.2v11.6a1 1 0 0 0 1.55.83l8.7-5.8a1 1 0 0 0 0-1.66l-8.7-5.8a1 1 0 0 0-1.55.83z"/>'),
  search: draw(`<circle cx="11" cy="11" r="6.5" ${line}/><path d="M16 16l4.5 4.5" ${line}/>`),
  up: draw(`<path d="M6 15l6-6 6 6" ${line}/>`),
  down: draw(`<path d="M6 9l6 6 6-6" ${line}/>`),
  x: draw(`<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" ${line}/>`),
  grip: draw('<circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/>'),
};
