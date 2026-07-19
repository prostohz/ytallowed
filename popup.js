const $ = id => document.getElementById(id);

let channels = [];

const norm = s => (s || '').trim().toLowerCase().replace(/^@/, '');

const asEntry = c =>
  typeof c === 'string'
    ? /^@/.test(c)
      ? { id: c, name: '' }
      : { id: '', name: c }
    : c;

let statusTimer;
function flash(text, isError) {
  const s = $('status');
  s.textContent = text;
  s.classList.toggle('error', !!isError);
  s.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => s.classList.remove('show'), 1800);
}

function load() {
  chrome.storage.sync.get({ channels: [], enabled: true }, d => {
    channels = d.channels.map(asEntry);
    $('enabled').checked = d.enabled;
    render();
    fillMissingNames();
  });
}

function persist(msg) {
  chrome.storage.sync.set({ channels, enabled: $('enabled').checked }, () =>
    flash(msg || 'Сохранено')
  );
}

function render() {
  const box = $('list');
  box.innerHTML = '';
  channels.forEach((c, i) => {
    const row = document.createElement('div');
    row.className = 'chan';
    const span = document.createElement('span');
    span.textContent = c.name && c.id ? `${c.name} · ${c.id}` : c.name || c.id;
    const del = document.createElement('button');
    del.className = 'del';
    del.title = 'Удалить';
    del.textContent = '✕';
    del.onclick = () => {
      channels.splice(i, 1);
      render();
      persist('Удалено');
    };
    row.append(span, del);
    box.appendChild(row);
  });
  $('empty').style.display = channels.length ? 'none' : '';
}

function hasEntry(e) {
  return channels.some(
    c =>
      (e.id && norm(c.id) === norm(e.id)) ||
      (e.name && norm(c.name) === norm(e.name))
  );
}

async function resolveName(id) {
  try {
    const r = await fetch(`https://www.youtube.com/${id}`);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const og = doc.querySelector('meta[property="og:title"]');
    if (og && og.content) return og.content.trim();
    const t = (doc.title || '').replace(/ - YouTube$/, '').trim();
    return t && t !== 'YouTube' ? t : '';
  } catch (err) {
    console.warn('resolveName failed', id, err);
    return '';
  }
}

async function fillMissingNames() {
  let changed = false;
  for (const c of channels) {
    if (c.id && !c.name) {
      c.name = await resolveName(c.id);
      if (c.name) changed = true;
    }
  }
  if (changed) {
    render();
    persist('Названия обновлены');
  }
}

async function addEntry(e) {
  if (hasEntry(e)) return flash('Уже в списке');
  if (e.id && !e.name) {
    flash('Ищу название…');
    e.name = await resolveName(e.id);
    if (hasEntry(e)) return flash('Уже в списке');
  }
  channels.push(e);
  render();
  persist(e.id && !e.name ? 'Добавлено без названия' : 'Добавлено');
}

function parseInput(v) {
  v = v.trim();
  if (!v) return null;
  if (v.includes('youtube.com')) {
    try {
      const u = new URL(v.startsWith('http') ? v : `https://${v}`);
      const m = u.pathname.match(/^\/(@[^/]+)/);
      if (m) return { id: m[1], name: '' };
      return null;
    } catch {
      return null;
    }
  }
  if (/^@/.test(v)) return { id: v, name: '' };
  return null;
}

async function addFromInput() {
  const e = parseInput($('input').value);
  if (!e) return flash('Не понял — нужен @handle или ссылка на канал', true);
  await addEntry(e);
  $('input').value = '';
}

$('add').onclick = addFromInput;
$('input').addEventListener('keydown', e => {
  if (e.key === 'Enter') addFromInput();
});
$('enabled').onchange = () => persist();

$('addCurrent').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: 'getCurrentChannel' }, ch => {
    if (chrome.runtime.lastError || !ch) {
      flash('Канал не найден — открой видео или страницу канала', true);
      return;
    }
    addEntry({ id: ch.id || '', name: ch.name || '' });
  });
};

load();
