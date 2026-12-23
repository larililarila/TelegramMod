// TelegramMod web client
const $ = (id) => document.getElementById(id);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

// адрес сервера клиента (если интерфейс открыт не с него, например с GitHub Pages)
let API_BASE = (localStorage.getItem('serverUrl') || '').replace(/\/+$/, '');

const api = async (path, opts) => {
  try {
    const r = await fetch(API_BASE + path, opts
      ? { headers: { 'Content-Type': 'application/json' }, ...opts }
      : undefined);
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
    ? `<img src="${API_BASE}/api/avatar/${encodeURIComponent(id)}" alt="" loading="lazy" onerror="this.remove()">`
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
  $('chatAvatar').innerHTML = `${esc(initials(chat.title))}<img src="${API_BASE}/api/avatar/${encodeURIComponent(chat.id)}" alt="" onerror="this.remove()">`;
  $('chatAvatar').style.background = avatarColor(chat.title);
  $('chatStatus').textContent = 'Telegram';
  $('messages').innerHTML = '';
  await loadMessages();
}

async function loadMessages() {
  if (!state.peer) return;
  const r = await api('/api/messages?peer=' + encodeURIComponent(state.peer.id));
  if (r.error) return;
  $('messages').innerHTML = '';
  for (const m of r.messages || []) addMessage(m);
  $('messages').scrollTop = $('messages').scrollHeight;
}

function addMessage(m) {
  const box = $('messages');
  const el = document.createElement('div');
  el.className = 'msg ' + (m.outgoing ? 'out' : 'in') + (m.deleted ? ' deleted' : '');
  const txt = document.createElement('span');
  txt.className = 'txt';
  txt.textContent = m.text || '[медиа]';
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = fmtTime(m.date * 1000);
  el.append(txt, meta);
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
}

async function sendMessage() {
  const text = $('msgInput').value.trim();
  if (!text || !state.peer) return;
  $('msgInput').value = '';
  const r = await api('/api/send', { method: 'POST', body: JSON.stringify({ peer: state.peer.id, text }) });
  if (r.ok) addMessage(r.message);
  else { $('msgInput').value = text; loginError(r.error); }
}
$('sendBtn').onclick = sendMessage;
$('msgInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMessage(); });
$('chatBack').onclick = () => { $('chatView').classList.add('hidden'); state.peer = null; };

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
        <div class="row-sub">${esc(c.username ? '@' + c.username : c.phone || '')}</div>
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
      ${rowStatic('#0a84ff', '✎', 'Добавить аккаунт')}
    </div>
    <div class="settings-card">
      ${rowStatic('#30d158', '📞', 'Недавние звонки')}
      ${rowStatic('#5e5ce6', '👤', 'Контакты')}
      ${rowStatic('#ff9f0a', '💻', 'Устройства')}
      ${rowStatic('#64d2ff', '🗂', 'Папки с чатами')}
    </div>
    <div class="settings-card">
      ${rowStatic('#ff453a', '🔔', 'Уведомления и звуки')}
      ${rowStatic('#8e8e93', '🔒', 'Конфиденциальность')}
      ${rowStatic('#30d158', '📦', 'Данные и память')}
      ${rowStatic('#32ade6', '🎨', 'Оформление', '', 'appearance')}
      ${rowStatic('#bf5af2', '👻', 'Призрачный режим', '', 'ghost')}
      ${rowStatic('#ffd60a', '🔋', 'Энергосбережение', 'Вкл.')}
      ${rowStatic('#bf5af2', '🌐', 'Язык', 'Русский')}
    </div>
    <div class="settings-card">
      ${rowStatic('#5b8def', '⭐', 'Telegram Premium')}
    </div>
    <div class="settings-card">
      ${rowStatic('#ff453a', '🚪', 'Выйти из аккаунта', '', 'logout')}
    </div>`;

  $('settingsRoot').querySelectorAll('[data-sub]').forEach((el) => {
    el.onclick = () => handleSub(el.dataset.sub);
  });
}

function handleSub(kind) {
  if (kind === 'appearance') return openSub('Оформление', appearanceHTML(), bindAppearance);
  if (kind === 'ghost') return openSub('Призрачный режим', ghostHTML(), bindGhost);
  if (kind === 'logout') return logout();
  if (kind === 'newchat') return openSub('Новое сообщение', contactsPickerHTML(), bindContactsPicker);
  if (kind === 'contacts') return switchTab('contacts');
  if (kind === 'calls') return switchTab('calls');
  const titles = { notif: 'Уведомления и звуки', privacy: 'Конфиденциальность', data: 'Данные и память', devices: 'Устройства', folders: 'Папки с чатами', premium: 'Telegram Premium', addacc: 'Добавить аккаунт' };
  openSub(titles[kind] || 'Раздел', `<div class="empty-hint">Раздел в разработке 🙌</div>`);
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
      <div class="settings-row"><div class="s-label">Ночной режим</div><div class="switch on"></div></div>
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
  const es = new EventSource(API_BASE + '/api/events');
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
  es.addEventListener('deleted', () => {
    if (state.peer && !$('chatView').classList.contains('hidden')) loadMessages();
  });
}

// ---------- запуск ----------
(async function boot() {
  applyTheme(localStorage.getItem('theme') || 'night');
  applyGlass(glassOn());

  // поле адреса сервера, если интерфейс открыт не с сервера (например, с GitHub Pages)
  const host = location.hostname;
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host);
  const remote = location.protocol === 'file:' || (!isIp && host !== 'localhost' && host !== '127.0.0.1');
  if (remote || API_BASE) {
    $('serverRow').classList.remove('hidden');
    $('serverInput').value = API_BASE;
  }
  $('serverSave').onclick = () => {
    localStorage.setItem('serverUrl', $('serverInput').value.trim());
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
