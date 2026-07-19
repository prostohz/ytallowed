const $ = id => document.getElementById(id);

let channels = [];

const norm = s => (s || '').trim().toLowerCase().replace(/^@/, '');

const asEntry = c =>
  typeof c === 'string'
    ? /^@|^UC[\w-]{20,}$/.test(c)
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
    const path = id.startsWith('@') ? `/${id}` : `/channel/${id}`;
    const r = await fetch(`https://www.youtube.com${path}`);
    const m = (await r.text()).match(/<meta property="og:title" content="([^"]+)"/);
    return m ? m[1] : '';
  } catch {
    return '';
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
  persist('Добавлено');
}

function parseInput(v) {
  v = v.trim();
  if (!v) return null;
  if (v.includes('youtube.com')) {
    try {
      const u = new URL(v.startsWith('http') ? v : `https://${v}`);
      const m =
        u.pathname.match(/^\/(@[^/]+)/) || u.pathname.match(/\/channel\/(UC[\w-]+)/);
      if (m) return { id: m[1], name: '' };
      return null;
    } catch {
      return null;
    }
  }
  if (/^@/.test(v) || /^UC[\w-]{20,}$/.test(v)) return { id: v, name: '' };
  return { id: '', name: v };
}

async function addFromInput() {
  const e = parseInput($('input').value);
  if (!e) return flash('Не понял — нужен @handle, ссылка или название', true);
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
