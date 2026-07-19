const ITEM_SELECTOR = [
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-playlist-video-renderer',
  'ytd-reel-item-renderer',
  'ytd-radio-renderer',
  'ytd-compact-radio-renderer',
  'yt-lockup-view-model',
  'ytm-shorts-lockup-view-model'
].join(',');

let allowed = new Set();
let enabled = true;
let ready = false;

const norm = s => s.trim().toLowerCase().replace(/^@/, '');
const active = () => enabled && allowed.size > 0;

function loadSettings() {
  chrome.storage.sync.get({ channels: [], enabled: true }, d => {
    allowed = new Set();
    for (const c of d.channels) {
      if (typeof c === 'string') allowed.add(norm(c));
      else {
        if (c.id) allowed.add(norm(c.id));
        if (c.name) allowed.add(norm(c.name));
      }
    }
    allowed.delete('');
    enabled = d.enabled;
    ready = true;
    applyAll();
  });
}

function candidates(item) {
  const out = [];
  for (const a of item.querySelectorAll('a[href]')) {
    const h = a.getAttribute('href') || '';
    let m = h.match(/^\/(@[^/?]+)/);
    if (m) out.push(m[1]);
    m = h.match(/\/channel\/(UC[\w-]+)/);
    if (m) out.push(m[1]);
  }
  for (const el of item.querySelectorAll(
    'ytd-channel-name, [class*="ContentMetadataViewModelMetadataRow"], .yt-content-metadata-view-model__metadata-text'
  )) {
    const t = el.textContent.trim();
    if (t) out.push(t);
  }
  return out;
}

function pageChannel() {
  const m = location.pathname.match(/^\/(@[^/]+)/);
  return m ? m[1] : null;
}

function isAllowed(item) {
  return candidates(item).some(c => allowed.has(norm(c)));
}

const SHELF_SELECTOR = [
  'ytd-rich-section-renderer',
  'ytd-reel-shelf-renderer',
  'ytd-shelf-renderer',
  'grid-shelf-view-model',
  'ytd-horizontal-card-list-renderer'
].join(',');

function applyAll() {
  if (!ready) return;
  document.documentElement.toggleAttribute('data-ytallowed-on', active());
  const pc = pageChannel();
  // на странице разрешённого канала весь контент принадлежит ему — не фильтруем
  const pageOk = pc && allowed.has(norm(pc));
  for (const item of document.querySelectorAll(ITEM_SELECTOR)) {
    if (!active() || pageOk || isAllowed(item)) item.removeAttribute('data-ytallowed-hidden');
    else item.setAttribute('data-ytallowed-hidden', '');
  }
  for (const entry of document.querySelectorAll('ytd-guide-entry-renderer')) {
    if (!entry.querySelector('a[href^="/@"], a[href*="/channel/"]')) continue;
    entry.toggleAttribute('data-ytallowed-hidden', active() && !isAllowed(entry));
  }
  for (const shelf of document.querySelectorAll(SHELF_SELECTOR)) {
    const items = [...shelf.querySelectorAll(ITEM_SELECTOR)];
    const empty =
      active() && items.length > 0 &&
      items.every(i => i.hasAttribute('data-ytallowed-hidden'));
    if (empty) shelf.setAttribute('data-ytallowed-hidden', '');
    else if (!shelf.matches(ITEM_SELECTOR)) shelf.removeAttribute('data-ytallowed-hidden');
  }
  enforcePage();
}

function currentWatchChannel() {
  const a = document.querySelector(
    '#owner ytd-channel-name a, ytd-video-owner-renderer ytd-channel-name a'
  );
  if (!a) return null;
  const href = a.getAttribute('href') || '';
  const m = href.match(/^\/(@[^/?]+)/) || href.match(/\/channel\/(UC[\w-]+)/);
  return { id: m ? m[1] : '', name: a.textContent.trim() };
}

let blockedNow = false;

function enforcePage() {
  if (!active()) return setBlocked(false);
  if (location.pathname.startsWith('/shorts')) return setBlocked(true);
  const isWatch = location.pathname === '/watch';
  const pc = pageChannel();
  if (!isWatch && !pc) return setBlocked(false);

  let ch;
  if (isWatch) {
    ch = currentWatchChannel();
    if (!ch) return;
  } else {
    ch = { id: pc, name: pc };
  }
  const ok = allowed.has(norm(ch.id)) || allowed.has(norm(ch.name));
  setBlocked(!ok);
}

function setBlocked(block) {
  const ov = document.getElementById('ytallowed-overlay');
  if (!block) {
    if (ov) ov.remove();
    blockedNow = false;
    return;
  }
  blockedNow = true;
  document.querySelectorAll('video').forEach(v => v.pause());
  if (document.title !== 'YouTube') document.title = 'YouTube';
  if (!document.body) return;
  if (!ov) {
    const el = document.createElement('div');
    el.id = 'ytallowed-overlay';
    el.innerHTML =
      '<div class="ytallowed-title">Это видео не из списка разрешённых</div>' +
      '<div class="ytallowed-hint">Добавить канал можно через иконку расширения</div>';
    document.body.appendChild(el);
  }
}

document.addEventListener(
  'play',
  e => {
    if (blockedNow && e.target.tagName === 'VIDEO') e.target.pause();
  },
  true
);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'getCurrentChannel') {
    let ch = null;
    if (location.pathname === '/watch') ch = currentWatchChannel();
    else {
      const pc = pageChannel();
      if (pc) ch = { id: pc, name: pc };
    }
    sendResponse(ch);
  }
});

let scheduled = false;
function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    applyAll();
  }, 200);
}

document.documentElement.setAttribute('data-ytallowed-active', '1');
new MutationObserver(schedule).observe(document.documentElement, {
  childList: true,
  subtree: true
});
document.addEventListener('yt-navigate-finish', schedule);
chrome.storage.onChanged.addListener(loadSettings);
loadSettings();
