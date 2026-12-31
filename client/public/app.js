// TelegramMod web client
const $ = (id) => document.getElementById(id);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

// адрес сервера клиента (если интерфейс открыт не с него, например с GitHub Pages)
let API_BASE = (localStorage.getItem('serverUrl') || '').replace(/\/+$/, '');

// токен сервера (TGMOD_TOKEN на сервере), если задан: заголовок для fetch,
// ?token= — для EventSource и <img>, куда заголовок поставить нельзя
let TOKEN = localStorage.getItem('tgmodToken') || '';
function apiUrl(path) {
  if (!TOKEN) return API_BASE + path;
  return API_BASE + path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN);
}

const api = async (path, opts) => {
  try {
    const init = opts ? { ...opts } : {};
    init.headers = {
      ...((opts && opts.headers) || {}),
      'Content-Type': 'application/json',
      ...(TOKEN ? { 'x-tgmod-token': TOKEN } : {}),
    };
    const r = await fetch(API_BASE + path, init);
    return await r.json();
  } catch {
    return { error: 'server_unreachable' };
  }
};

const state = {
  me: null,
  chats: [],
  contacts: [],
  calls: [],
  peer: null, // { id, title }
  settings: { hideOnline: false, noReadReceipts: false, keepDeleted: false },
};

const THEMES = {
  night:  { name: 'Ночная',        bubble: 'linear-gradient(135deg,#5b8def,#8b5cf6)', accent: '#8b5cf6', emoji: '🌙' },
  velvet: { name: 'Velvety Ebony', bubble: 'linear-gradient(135deg,#f472b6,#a855f7)', accent: '#e879f9', emoji: '🖤' },
  xmas:   { name: 'Новогодняя',    bubble: 'linear-gradient(135deg,#ef4444,#22c55e)', accent: '#22c55e', emoji: '🎄' },
  mint:   { name: 'Мятная',        bubble: 'linear-gradient(135deg,#34d399,#06b6d4)', accent: '#2dd4bf', emoji: '💎' },
  sunset: { name: 'Закат',         bubble: 'linear-gradient(135deg,#fb923c,#ec4899)', accent: '#fb7185', emoji: '🌅' },
  ocean:  { name: 'Океан',         bubble: 'linear-gradient(135deg,#22d3ee,#3b82f6)', accent: '#38bdf8', emoji: '🌊' },
};

// ---------- helpers ----------
function initials(name) {
  return String(name || '?').split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
}
function avatarColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 45%)`;
}
function fmtTime(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}
function avatarHTML(id, name, cls = '') {
  const img = id
    ? `<img src="${apiUrl(`/api/avatar/${encodeURIComponent(id)}`)}" alt="" loading="lazy" onerror="this.remove()">`
    : '';
  return `<div class="avatar ${cls}" style="background:${avatarColor(name)}">${esc(initials(name))}${img}</div>`;
}

// ---------- темы / стекло ----------
function applyTheme(key) {
  const t = THEMES[key] || THEMES.night;
  document.documentElement.style.setProperty('--out-bubble', t.bubble);
  document.documentElement.style.setProperty('--accent', t.accent);
  localStorage.setItem('theme', key);
}
function glassOn() { return localStorage.getItem('glass') !== 'off'; }
function applyGlass(on) {
  document.body.classList.toggle('glass', on);
  localStorage.setItem('glass', on ? 'on' : 'off');
}

// ---------- вход ----------
function loginError(text) { $('loginError').textContent = text || ''; }

function showStep(step) {
  for (const s of ['stepPhone', 'stepCode', 'stepPassword']) {
    $(s).classList.toggle('hidden', s !== step);
  }
}

$('sendCodeBtn').onclick = async () => {
  loginError('');
  const phone = $('phoneInput').value.trim();
  if (!phone) return loginError('Введите номер телефона');
  $('sendCodeBtn').disabled = true;
  const r = await api('/api/login/sendCode', { method: 'POST', body: JSON.stringify({ phone }) });
  $('sendCodeBtn').disabled = false;
  if (r.error) return loginError(r.error);
  showStep('stepCode');
  $('codeHint').textContent = r.isCodeViaApp
    ? 'Код отправлен в приложение Telegram'
    : 'Код отправлен по SMS';
};

$('signInBtn').onclick = async () => {
  loginError('');
  const code = $('codeInput').value.trim();
  if (!code) return loginError('Введите код');
  const r = await api('/api/login/signIn', { method: 'POST', body: JSON.stringify({ code }) });
  if (r.error) return loginError(r.error);
  if (r.needsPassword) return showStep('stepPassword');
  enterApp(r.me);
};

$('passwordBtn').onclick = async () => {
  loginError('');
  const r = await api('/api/login/password', { method: 'POST', body: JSON.stringify({ password: $('passwordInput').value }) });
  if (r.error) return loginError(r.error);
  enterApp(r.me);
};

$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('signInBtn').click(); });
$('passwordInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('passwordBtn').click(); });
$('phoneInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('sendCodeBtn').click(); });

// ---------- приложение ----------
function enterApp(me) {
  state.me = me || state.me;
  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');
  loadChats();
  loadContacts();
  loadCalls();
  renderSettings();
  connectEvents();
}

function switchTab(name) {
  const map = { chats: 'screenChats', contacts: 'screenContacts', calls: 'screenCalls', settings: 'screenSettings' };
  for (const s of Object.values(map)) $(s).classList.add('hidden');
  $(map[name]).classList.remove('hidden');
  document.querySelectorAll('#tabbar .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $('subScreen').classList.add('hidden');
}
document.querySelectorAll('#tabbar .tab[data-tab]').forEach((btn) => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});
if ($('tabSearch')) {
  $('tabSearch').onclick = () => { switchTab('chats'); $('chatSearch').focus(); };
}

// ---------- чаты ----------
async function loadChats() {
  const r = await api('/api/chats');
  state.chats = r.chats || [];
  renderChats();
}

function renderChats(filter = '') {
  const list = $('chatList');
  const chats = state.chats.filter((c) => c.title.toLowerCase().includes(filter.toLowerCase()));
  if (!chats.length) {
    list.innerHTML = '<div class="empty-hint">Чатов пока нет</div>';
    return;
  }
  list.innerHTML = chats.map((c) => `
    <div class="row" data-peer="${esc(c.id)}">
      ${avatarHTML(c.id, c.title)}
      <div class="row-main">
        <div class="row-title">${esc(c.title)}</div>
        <div class="row-sub">${esc(c.lastMessage || '')}</div>
      </div>
      <div class="row-meta">
        <span>${c.date ? fmtTime(c.date * 1000) : ''}</span>
        ${c.unread ? `<span class="badge">${c.unread}</span>` : c.pinned ? '<span>📌</span>' : ''}
      </div>
    </div>`).join('');
  list.querySelectorAll('.row').forEach((row) => {
    row.onclick = () => {
      const chat = state.chats.find((c) => c.id === row.dataset.peer);
      if (chat) openChat(chat);
    };
  });
}

$('chatSearch').addEventListener('input', (e) => renderChats(e.target.value));

// ---------- чат ----------
async function openChat(chat) {
  state.peer = chat;
  $('chatView').classList.remove('hidden');
  $('chatTitle').textContent = chat.title;
  $('chatAvatar').innerHTML = `${esc(initials(chat.title))}<img src="${apiUrl(`/api/avatar/${encodeURIComponent(chat.id)}`)}" alt="" onerror="this.remove()">`;
  $('chatAvatar').style.background = avatarColor(chat.title);
  $('chatStatus').textContent = 'Telegram';
  $('messages').innerHTML = '';
  resetGrouping();
  await loadMessages();
}

async function loadMessages() {
  if (!state.peer) return;
  const peerId = state.peer.id;
  const r = await api('/api/messages?peer=' + encodeURIComponent(peerId));
  if (r.error) return;
  if (!state.peer || state.peer.id !== peerId) return; // пока грузили — открыли другой чат
  $('messages').innerHTML = '';
  resetGrouping();
  for (const m of r.messages || []) addMessage(m);
  $('messages').scrollTop = $('messages').scrollHeight;
}

// ---------- группировка сообщений ----------
let lastDay = '';
let lastSender = '';
let lastMsgDate = 0;

function resetGrouping() {
  lastDay = '';
  lastSender = '';
  lastMsgDate = 0;
}

function dayLabel(unix) {
  const d = new Date(unix * 1000);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, new Date())) return 'Сегодня';
  if (same(d, new Date(Date.now() - 86400000))) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function mediaHTML(m) {
  const src = apiUrl(`/api/media/${encodeURIComponent(m.peerId)}/${m.id}`);
  switch (m.mediaType) {
    case 'photo': return `<img class="m-photo" src="${src}" loading="lazy" alt="" onclick="window.open(this.src)">`;
    case 'sticker': return `<img class="m-sticker" src="${src}" loading="lazy" alt="">`;
    case 'sticker-anim': return '<div class="m-other">🎞 анимированный стикер</div>';
    case 'video': return `<video class="m-video" src="${src}" controls preload="metadata"></video>`;
    case 'voice':
    case 'audio': return `<audio class="m-audio" src="${src}" controls preload="none"></audio>`;
    case 'file': return `<a class="m-file" href="${src}" target="_blank" rel="noopener">📎 ${esc(m.fileName || 'файл')}</a>`;
    case 'link': return '';
    case 'geo': return '<div class="m-other">📍 геопозиция</div>';
    case 'poll': return '<div class="m-other">📊 опрос</div>';
    case 'contact': return '<div class="m-other">👤 контакт</div>';
    default: return m.mediaType ? `<div class="m-other">📎 ${esc(m.mediaType)}</div>` : '';
  }
}

function addMessage(m) {
  const box = $('messages');

  if (m.service) {
    const s = document.createElement('div');
    s.className = 'service';
    s.textContent = 'Служебное сообщение';
    box.appendChild(s);
    return;
  }

  // разделитель по датам
  const day = m.date ? new Date(m.date * 1000).toDateString() : '';
  if (day && day !== lastDay) {
    const div = document.createElement('div');
    div.className = 'date-divider';
    div.textContent = dayLabel(m.date);
    box.appendChild(div);
    lastDay = day;
    lastSender = '';
  }

  // группировка подряд идущих сообщений
  const sender = m.outgoing ? 'me' : 'them';
  const grouped = sender === lastSender && m.date - lastMsgDate < 300;
  lastSender = sender;
  lastMsgDate = m.date || 0;

  const el = document.createElement('div');
  el.className = 'msg ' + (m.outgoing ? 'out' : 'in') + (grouped ? ' grouped' : ' first') + (m.deleted ? ' deleted' : '');

  const media = m.mediaType ? mediaHTML(m) : '';
  if (media) {
    const wrap = document.createElement('div');
    wrap.className = 'm-media';
    wrap.innerHTML = media;
    el.appendChild(wrap);
  }
  if (m.text) {
    const txt = document.createElement('span');
    txt.className = 'txt';
    txt.textContent = m.text;
    el.appendChild(txt);
  }
  if (!media && !m.text) {
    const txt = document.createElement('span');
    txt.className = 'txt';
    txt.textContent = '...';
    el.appendChild(txt);
  }
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = fmtTime(m.date * 1000) + (m.outgoing ? ' ✓' : '');
  el.appendChild(meta);
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
}

async function sendMessage() {
  const text = $('msgInput').value.trim();
  if (!text || !state.peer) return;
  $('msgInput').value = '';
  const r = await api('/api/send', { method: 'POST', body: JSON.stringify({ peer: state.peer.id, text }) });
  if (r.ok) addMessage(r.message);
  else {
    $('msgInput').value = text;
    $('chatStatus').textContent = 'Ошибка: ' + (r.error || 'не отправлено');
  }
}
$('sendBtn').onclick = sendMessage;
$('msgInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMessage(); });
$('chatBack').onclick = () => { $('chatView').classList.add('hidden'); state.peer = null; };

// ---------- отправка медиа ----------
async function uploadMedia(blob, kind, name) {
  if (!state.peer) return;
  const caption = (kind === 'photo' || kind === 'video') ? $('msgInput').value.trim() : '';
  $('msgInput').value = '';
  $('chatStatus').textContent = 'Отправка...';
  const q = new URLSearchParams({
    kind,
    mime: blob.type || 'application/octet-stream',
    name: name || blob.name || 'file',
    caption,
  });
  const r = await fetch(`${API_BASE}/api/send-media/${encodeURIComponent(state.peer.id)}?${q}`, {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'application/octet-stream',
      ...(TOKEN ? { 'x-tgmod-token': TOKEN } : {}),
    },
    body: blob,
  }).then((x) => x.json()).catch(() => ({ error: 'Нет связи с сервером' }));
  $('chatStatus').textContent = 'Telegram';
  if (r.error) {
    if (caption && !$('msgInput').value) $('msgInput').value = caption;
    // видео-сообщение не принялось сервером — отправляем как обычное видео
    if (kind === 'video-note') return uploadMedia(blob, 'video', 'video.mp4');
    alert('Не отправлено: ' + r.error);
    return;
  }
  if (r.message) addMessage(r.message);
}

$('attachBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = async (e) => {
  for (const f of e.target.files) {
    const kind = f.type.startsWith('video/') ? 'video' : f.type.startsWith('image/') ? 'photo' : 'file';
    await uploadMedia(f, kind, f.name);
  }
  e.target.value = '';
};

// ---------- запись голосовых / видео-сообщений ----------
let recorder = null;
let recChunks = [];
let recKind = '';

function pickMime(kind) {
  const candidates = kind === 'voice'
    ? ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4', '']
    : ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm', ''];
  for (const c of candidates) {
    if (!c || (window.MediaRecorder && MediaRecorder.isTypeSupported(c))) return c;
  }
  return '';
}

function setRecUI(active, kind = '') {
  $('micBtn').classList.toggle('rec', active && kind === 'voice');
  $('camBtn').classList.toggle('rec', active && kind === 'video');
  $('chatStatus').textContent = active
    ? (kind === 'voice' ? '● Запись голосового… нажми 🎤 чтобы отправить' : '● Запись видео… нажми 🎥 чтобы отправить')
    : 'Telegram';
}

async function toggleRecord(kind) {
  if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
  try {
    const stream = kind === 'voice'
      ? await navigator.mediaDevices.getUserMedia({ audio: true })
      : await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 480 }, audio: true });
    const mime = pickMime(kind);
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    recChunks = [];
    recKind = kind;
    recorder.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const type = recorder.mimeType || (kind === 'voice' ? 'audio/webm' : 'video/webm');
      const blob = new Blob(recChunks, { type });
      setRecUI(false);
      const ext = type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : 'webm';
      await uploadMedia(blob, kind === 'voice' ? 'voice' : 'video-note',
        kind === 'voice' ? `voice.${ext}` : `video.${ext}`);
      recorder = null;
    };
    recorder.start();
    setRecUI(true, kind);
  } catch (err) {
    alert('Нет доступа к камере/микрофону: ' + err.message);
  }
}

$('micBtn').onclick = () => toggleRecord('voice');
$('camBtn').onclick = () => toggleRecord('video');

// ---------- контакты ----------
async function loadContacts() {
  const r = await api('/api/contacts');
  state.contacts = r.contacts || [];
  renderContacts();
}

function renderContacts(filter = '') {
  const list = $('contactList');
  const cs = state.contacts.filter((c) => c.name.toLowerCase().includes(filter.toLowerCase()));
  if (!cs.length) {
    list.innerHTML = '<div class="empty-hint">Контактов нет</div>';
    return;
  }
  list.innerHTML = cs.map((c) => `
    <div class="row" data-id="${esc(c.id)}">
      ${avatarHTML(c.id, c.name)}
      <div class="row-main">
        <div class="row-title">${esc(c.name)}</div>
        <div class="row-sub">${esc(c.username ? '@' + c.username : c.phone || '')}${c.status ? ' • ' + esc(c.status) : ''}</div>
      </div>
    </div>`).join('');
  list.querySelectorAll('.row').forEach((row) => {
    row.onclick = () => {
      const c = state.contacts.find((x) => x.id === row.dataset.id);
      if (c) openChat({ id: c.id, title: c.name });
    };
  });
}
$('contactSearch').addEventListener('input', (e) => renderContacts(e.target.value));

// ---------- звонки ----------
async function loadCalls() {
  const r = await api('/api/calls');
  state.calls = r.calls || [];
  const list = $('callList');
  if (!state.calls.length) {
    list.innerHTML = '<div class="empty-hint">Звонков нет</div>';
    return;
  }
  list.innerHTML = state.calls.map((c) => `
    <div class="row">
      ${avatarHTML(c.userId, c.name)}
      <div class="row-main">
        <div class="row-title" style="color:${c.missed ? '#ff453a' : 'inherit'}">${esc(c.name)}</div>
        <div class="row-sub">${c.outgoing ? 'Исходящий' : 'Входящий'}${c.duration ? ` (${Math.round(c.duration / 60)} мин.)` : ''}</div>
      </div>
      <div class="row-meta"><span>${fmtTime(c.date * 1000)}</span></div>
    </div>`).join('');
}

// ---------- настройки ----------
function rowStatic(bg, emoji, label, value = '', sub = '') {
  const chev = sub ? '<span class="chev">›</span>' : '';
  return `<div class="settings-row" ${sub ? `data-sub="${sub}"` : ''}>
    <div class="s-icon" style="background:${bg}">${emoji}</div>
    <div class="s-label">${esc(label)}</div>
    ${value ? `<span class="s-value">${esc(value)}</span>` : ''}${chev}
  </div>`;
}

function renderSettings() {
  const me = state.me || {};
  const name = [me.firstName, me.lastName].filter(Boolean).join(' ') || 'Профиль';
  $('settingsRoot').innerHTML = `
    <div class="profile-head">
      ${avatarHTML(me.id, name, 'lg')}
      <div class="profile-name">${esc(name)}</div>
      <div class="profile-phone">${esc(me.phone ? '+' + me.phone : '')}${me.username ? ' • @' + esc(me.username) : ''}</div>
      <div class="profile-phone">ID: ${esc(me.id || '')}</div>
    </div>
    <div class="settings-card">
      ${rowStatic('#0a84ff', '✎', 'Добавить аккаунт', '', 'addacc')}
    </div>
    <div class="settings-card">
      ${rowStatic('#30d158', '📞', 'Недавние звонки', '', 'calls')}
      ${rowStatic('#5e5ce6', '👤', 'Контакты', '', 'contacts')}
      ${rowStatic('#ff9f0a', '💻', 'Устройства', '', 'devices')}
      ${rowStatic('#64d2ff', '🗂', 'Папки с чатами', '', 'folders')}
    </div>
    <div class="settings-card">
      ${rowStatic('#ff453a', '🔔', 'Уведомления и звуки', '', 'notif')}
      ${rowStatic('#8e8e93', '🔒', 'Конфиденциальность', '', 'privacy')}
      ${rowStatic('#30d158', '📦', 'Данные и память', '', 'data')}
      ${rowStatic('#32ade6', '🎨', 'Оформление', '', 'appearance')}
      ${rowStatic('#bf5af2', '👻', 'Призрачный режим', '', 'ghost')}
      ${rowStatic('#ffd60a', '🔋', 'Энергосбережение', '', 'energy')}
      ${rowStatic('#bf5af2', '🌐', 'Язык', 'Русский', 'lang')}
    </div>
    <div class="settings-card">
      ${rowStatic('#5b8def', '⭐', 'Telegram Premium', '', 'premium')}
    </div>
    <div class="settings-card">
      ${rowStatic('#ff453a', '🚪', 'Выйти из аккаунта', '', 'logout')}
    </div>`;

  $('settingsRoot').querySelectorAll('[data-sub]').forEach((el) => {
    el.onclick = () => handleSub(el.dataset.sub);
  });
}

function handleSub(kind) {
  switch (kind) {
    case 'appearance': return openSub('Оформление', appearanceHTML(), bindAppearance);
    case 'ghost': return openSub('Призрачный режим', ghostHTML(), bindGhost);
    case 'logout': return logout();
    case 'newchat': return openSub('Новое сообщение', contactsPickerHTML(), bindContactsPicker);
    case 'contacts': return switchTab('contacts');
    case 'calls': return switchTab('calls');
    case 'devices': openSub('Устройства', '<div class="empty-hint">Загрузка...</div>'); return loadDevices();
    case 'folders': openSub('Папки с чатами', '<div class="empty-hint">Загрузка...</div>'); return loadFolders();
    case 'data': openSub('Данные и память', '<div class="empty-hint">Загрузка...</div>'); return loadCache();
    case 'notif': return openSub('Уведомления и звуки', notifHTML(), bindToggles);
    case 'energy': return openSub('Энергосбережение', energyHTML(), bindToggles);
    case 'lang': return openSub('Язык', langHTML());
    case 'privacy': return openSub('Конфиденциальность', privacyHTML(), () => {
      const el = $('subContent').querySelector('[data-sub2]');
      if (el) el.onclick = () => handleSub('ghost');
    });
    case 'premium': return openSub('Telegram Premium', infoHTML('Подписка Premium оформляется в официальном приложении Telegram.'));
    case 'addacc': return openSub('Добавить аккаунт', infoHTML('Поддержка нескольких аккаунтов появится позже.'));
    default: return openSub('Раздел', '<div class="empty-hint">В разработке</div>');
  }
}

// ---------- подэкраны настроек ----------
const LS_DEFAULTS = { notifSound: '1', notifVibrate: '1', notifPreview: '1', energySave: '0' };
function lsGet(key) { return localStorage.getItem(key) ?? LS_DEFAULTS[key] ?? '0'; }

function switchRowKey(key, label) {
  const on = lsGet(key) === '1';
  return `<div class="settings-row"><div class="s-label">${esc(label)}</div><div class="switch ${on ? 'on' : ''}" data-key="${key}"></div></div>`;
}

function bindToggles() {
  $('subContent').querySelectorAll('.switch[data-key]').forEach((sw) => {
    sw.onclick = () => {
      const on = lsGet(sw.dataset.key) !== '1';
      localStorage.setItem(sw.dataset.key, on ? '1' : '0');
      sw.classList.toggle('on', on);
      if (sw.dataset.key === 'energySave') applyEnergy();
    };
  });
}

function applyEnergy() {
  document.body.classList.toggle('no-anim', lsGet('energySave') === '1');
}

function infoHTML(text) {
  return `<div class="empty-hint">${esc(text)}</div>`;
}

function notifHTML() {
  return `<div class="settings-card">
    ${switchRowKey('notifSound', 'Звук')}
    ${switchRowKey('notifVibrate', 'Вибрация')}
    ${switchRowKey('notifPreview', 'Показывать текст сообщений')}
  </div>`;
}

function energyHTML() {
  return `<div class="settings-card">
    ${switchRowKey('energySave', 'Энергосбережение')}
  </div>
  <p class="sub-note">Убирает анимации интерфейса.</p>`;
}

function langHTML() {
  return `<div class="settings-card">
    <div class="settings-row"><div class="s-label">Русский</div><span class="s-value">✓</span></div>
    <div class="settings-row"><div class="s-label">English</div><span class="s-value" style="opacity:.5">скоро</span></div>
  </div>`;
}

function privacyHTML() {
  return `<div class="settings-card">
    <div class="settings-row" data-sub2="ghost"><div class="s-icon" style="background:#bf5af2">👻</div><div class="s-label">Призрачный режим</div><span class="chev">›</span></div>
  </div>
  <div class="empty-hint">Остальные настройки приватности доступны в официальном клиенте Telegram.</div>`;
}

async function loadDevices() {
  const r = await api('/api/devices');
  const rows = (r.devices || []).map((d) => `
    <div class="settings-row">
      <div class="s-icon" style="background:${d.current ? '#30d158' : '#3a3a3c'}">${d.current ? '📱' : '💻'}</div>
      <div class="s-label">${esc(d.app)}${d.current ? ' · это устройство' : ''}
        <div class="row-sub">${esc([d.platform, d.ip, d.country].filter(Boolean).join(' · '))}</div>
      </div>
      <span class="s-value">${d.date ? new Date(d.date * 1000).toLocaleDateString('ru-RU') : ''}</span>
    </div>`).join('');
  $('subContent').innerHTML = `<div class="settings-card">${rows || '<div class="empty-hint">' + esc(r.error || 'Нет данных') + '</div>'}</div>`;
}

async function loadFolders() {
  const r = await api('/api/folders');
  const rows = (r.folders || []).map((f) => `
    <div class="settings-row">
      <div class="s-icon" style="background:#64d2ff">🗂</div>
      <div class="s-label">${esc(f.title)}</div>
      <span class="s-value">${f.count ? f.count + ' чатов' : ''}</span>
    </div>`).join('');
  $('subContent').innerHTML = `<div class="settings-card">${rows || '<div class="empty-hint">' + esc(r.error || 'Папок нет') + '</div>'}</div>`;
}

async function loadCache() {
  const r = await api('/api/cache');
  const mb = ((r.bytes || 0) / 1048576).toFixed(1);
  $('subContent').innerHTML = `<div class="settings-card">
    <div class="settings-row"><div class="s-icon" style="background:#30d158">📦</div><div class="s-label">Кэш медиа и аватарок</div><span class="s-value">${mb} МБ</span></div>
    <div class="settings-row" id="clearCache"><div class="s-icon" style="background:#ff453a">🗑</div><div class="s-label" style="color:#ff453a">Очистить кэш</div></div>
  </div>`;
  $('clearCache').onclick = async () => {
    await api('/api/cache/clear', { method: 'POST' });
    loadCache();
  };
}

function openSub(title, html, bind) {
  $('subTitle').textContent = title;
  $('subContent').innerHTML = html;
  $('subScreen').classList.remove('hidden');
  if (bind) bind();
}
$('subBack').onclick = () => $('subScreen').classList.add('hidden');

// ---------- оформление ----------
function appearanceHTML() {
  const themeKey = localStorage.getItem('theme') || 'night';
  return `
    <div class="section-label">Цветовая тема — ночной режим</div>
    <div class="theme-preview">
      <div class="tp-in">Доброе утро! 👋</div>
      <div class="tp-out">В Токио утро 😎</div>
    </div>
    <div class="themes-scroller">
      ${Object.entries(THEMES).map(([k, t]) => `
        <div class="theme-card ${k === themeKey ? 'active' : ''}" data-theme="${k}">
          <div class="theme-name">${esc(t.name)}</div>
          <div class="theme-bubble" style="background:${t.bubble}"></div>
          <div class="theme-bubble in"></div>
          <div class="theme-emoji">${t.emoji}</div>
        </div>`).join('')}
    </div>
    <div class="settings-card">
      ${rowStatic('#32ade6', '🖼', 'Темы для чатов')}
      ${rowStatic('#64d2ff', '🌄', 'Обои для чатов')}
      ${rowStatic('#ff375f', '🎨', 'Персональные цвета')}
    </div>
    <div class="settings-card">
      <div class="settings-row"><div class="s-label">Жидкое стекло</div><div class="switch ${glassOn() ? 'on' : ''}" id="glassToggle"></div></div>
    </div>
    <div class="settings-card">
      <div class="settings-row"><div class="s-label">Ночная тема</div><span class="s-value">Системная</span><span class="chev">›</span></div>
      <div class="settings-row"><div class="s-label">Размер текста</div><span class="s-value">Системный</span><span class="chev">›</span></div>
    </div>`;
}

function bindAppearance() {
  $('subContent').querySelectorAll('.theme-card').forEach((card) => {
    card.onclick = () => {
      applyTheme(card.dataset.theme);
      $('subContent').innerHTML = appearanceHTML();
      bindAppearance();
    };
  });
  const gt = $('glassToggle');
  if (gt) gt.onclick = () => { applyGlass(!glassOn()); gt.classList.toggle('on', glassOn()); };
}

// ---------- призрачный режим ----------
function switchRow(id, label, on) {
  return `<div class="settings-row"><div class="s-label">${esc(label)}</div><div class="switch ${on ? 'on' : ''}" id="${id}"></div></div>`;
}

function ghostHTML() {
  const s = state.settings;
  return `
    <div class="section-label">Призрачный режим</div>
    <div class="settings-card">
      ${switchRow('ghostOnline', 'Скрыть онлайн-статус', s.hideOnline)}
      ${switchRow('ghostReceipts', 'Не отправлять галочки прочтения', s.noReadReceipts)}
      ${switchRow('ghostDeleted', 'Показывать удалённые сообщения', s.keepDeleted)}
    </div>
    <p style="color:var(--sub);font-size:13px;line-height:1.5;margin:14px 24px">
      Настройки сохраняются на сервере клиента. Помни: это может нарушать условия использования Telegram — на твой риск.
    </p>`;
}

function bindGhost() {
  const map = { ghostOnline: 'hideOnline', ghostReceipts: 'noReadReceipts', ghostDeleted: 'keepDeleted' };
  for (const [id, key] of Object.entries(map)) {
    $(id).onclick = async () => {
      state.settings[key] = !state.settings[key];
      $(id).classList.toggle('on', state.settings[key]);
      await api('/api/settings', { method: 'POST', body: JSON.stringify({ [key]: state.settings[key] }) });
    };
  }
}

// ---------- новое сообщение ----------
function contactsPickerHTML() {
  if (!state.contacts.length) return '<div class="empty-hint">Нет контактов</div>';
  return `<div class="list">${state.contacts.map((c) => `
    <div class="row" data-id="${esc(c.id)}">
      ${avatarHTML(c.id, c.name)}
      <div class="row-main">
        <div class="row-title">${esc(c.name)}</div>
        <div class="row-sub">${esc(c.username ? '@' + c.username : '')}</div>
      </div>
    </div>`).join('')}</div>`;
}

function bindContactsPicker() {
  $('subContent').querySelectorAll('.row').forEach((row) => {
    row.onclick = () => {
      const c = state.contacts.find((x) => x.id === row.dataset.id);
      $('subScreen').classList.add('hidden');
      if (c) openChat({ id: c.id, title: c.name });
    };
  });
}

$('newChatBtn').onclick = () => handleSub('newchat');

async function logout() {
  if (!confirm('Выйти из аккаунта Telegram?')) return;
  await api('/api/logout', { method: 'POST' });
  location.reload();
}

// ---------- события сервера ----------
function connectEvents() {
  const es = new EventSource(apiUrl('/api/events'));
  es.addEventListener('message', (ev) => {
    try {
      const m = JSON.parse(ev.data);
      const chat = state.chats.find((c) => c.id === m.peerId);
      if (chat) {
        chat.lastMessage = m.text || '[медиа]';
        chat.date = m.date;
        if (state.peer && state.peer.id === m.peerId && !$('chatView').classList.contains('hidden')) {
          addMessage(m);
        } else if (!m.outgoing) {
          chat.unread = (chat.unread || 0) + 1;
        }
        renderChats($('chatSearch').value);
      }
    } catch {}
  });
  es.addEventListener('deleted', (ev) => {
    let peer = null;
    try { peer = JSON.parse(ev.data).peer; } catch {}
    if (state.peer && state.peer.id === peer && !$('chatView').classList.contains('hidden')) loadMessages();
  });
}

// ---------- запуск ----------
(async function boot() {
  applyTheme(localStorage.getItem('theme') || 'night');
  applyGlass(glassOn());
  applyEnergy();

  // токен из ?token= (удобно для iPhone-обёртки: адрес с токеном один раз)
  const qsToken = new URLSearchParams(location.search).get('token');
  if (qsToken) {
    TOKEN = qsToken;
    localStorage.setItem('tgmodToken', qsToken);
  }

  // поле адреса сервера, если интерфейс открыт не с сервера (например, с GitHub Pages)
  const host = location.hostname;
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host);
  const remote = location.protocol === 'file:' || (!isIp && host !== 'localhost' && host !== '127.0.0.1');
  if (remote || API_BASE || TOKEN) {
    $('serverRow').classList.remove('hidden');
    $('serverInput').value = API_BASE;
    if ($('tokenInput')) $('tokenInput').value = TOKEN;
  }
  $('serverSave').onclick = () => {
    localStorage.setItem('serverUrl', $('serverInput').value.trim());
    localStorage.setItem('tgmodToken', $('tokenInput') ? $('tokenInput').value.trim() : '');
    location.reload();
  };

  const s = await api('/api/state');
  if (s.error === 'server_unreachable') {
    loginError('Сервер недоступен — укажи его адрес ниже');
    return;
  }
  state.settings = s.settings || state.settings;
  if (!s.apiConfigured) $('apiWarn').classList.remove('hidden');
  if (s.authorized) {
    state.me = s.me;
    enterApp(s.me);
  } else if (s.needsCode) {
    showStep('stepCode');
  } else if (s.needsPassword) {
    showStep('stepPassword');
  }
})();
