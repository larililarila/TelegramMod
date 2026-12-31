// Hao Messenger — прямая версия без локального сервера.
// GramJS (MTProto) работает прямо в браузере и подключается к серверам
// Telegram сам; сессия и настройки хранятся в localStorage этого браузера.
window.__tgDirectBooted = true;
import * as TG from 'https://esm.sh/telegram@2.26.22';
import * as SS from 'https://esm.sh/telegram@2.26.22/sessions/StringSession';
import * as NM from 'https://esm.sh/telegram@2.26.22/events/NewMessage';
import * as DM from 'https://esm.sh/telegram@2.26.22/events/DeletedMessage';
import * as PW from 'https://esm.sh/telegram@2.26.22/Password';
import * as UP from 'https://esm.sh/telegram@2.26.22/client/uploads';

const { TelegramClient, Api } = TG.default ?? TG;
const StringSession = SS.StringSession || SS.default.StringSession;
const NewMessage = NM.NewMessage || NM.default.NewMessage;
const DeletedMessage = DM.DeletedMessage || DM.default.DeletedMessage;
const computeCheck = PW.computeCheck || PW.default.computeCheck;
const CustomFile = UP.CustomFile || UP.default.CustomFile;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

const LS = {
  get(key, def) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? def : JSON.parse(v);
    } catch { return def; }
  },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} },
  del(key) { try { localStorage.removeItem(key); } catch {} },
};

// Вшитые ключи приложения Hao Messenger: используются, пока пользователь
// не введёт свои. Внимание: ключи уезжают в публичный репозиторий и в IPA —
// любой может их вытащить из бандла. При злоупотреблении квотой пересоздай
// приложение на my.telegram.org и замени эти две строки.
const EMBEDDED_API_ID = '31609644';
const EMBEDDED_API_HASH = '59610d2be133ee7cc22d496b21cc7a71';

let settings = { hideOnline: false, noReadReceipts: false, keepDeleted: false, ...LS.get('tg-settings', {}) };
let deletedStore = LS.get('tg-deleted', {});
function saveSettings() { LS.set('tg-settings', settings); }

const state = {
  me: null,
  chats: [],
  contacts: [],
  calls: [],
  peer: null,
  settings,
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
function errText(e) { return String((e && (e.errorMessage || e.message)) || e); }
function friendlyError(e) {
  const t = errText(e);
  const m = t.match(/FLOOD_WAIT_(\d+)/i);
  if (m) return `Telegram временно ограничил запросы. Подожди ${m[1]} сек. и попробуй ещё раз.`;
  return t;
}
function entityName(entity) {
  if (!entity) return '';
  if (entity.title) return entity.title;
  return [entity.firstName, entity.lastName].filter(Boolean).join(' ') || 'Без имени';
}
function avatarHTML(id, name, cls = '') {
  const data = id ? ` data-avatar-id="${esc(id)}"` : '';
  return `<div class="avatar ${cls}"${data} style="background:${avatarColor(name)}">${esc(initials(name))}</div>`;
}
function mapMe(u) {
  return {
    id: String(u.id), firstName: u.firstName || '', lastName: u.lastName || '',
    username: u.username || '', phone: u.phone || '',
  };
}

// ---------- темы / стекло / энергия ----------
const LS_DEFAULTS = { notifSound: '1', notifVibrate: '1', notifPreview: '1', energySave: '0' };
function lsGet(key) { return localStorage.getItem(key) ?? LS_DEFAULTS[key] ?? '0'; }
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
function applyEnergy() {
  document.body.classList.toggle('no-anim', lsGet('energySave') === '1');
}

// ---------- GramJS клиент (прямо в браузере) ----------
let client = null;
const entities = new Map();
const avatarCache = new Map(); // id -> {url, size}
const mediaCache = new Map();  // peer-msg -> {url, size}
let pendingPhone = '';
let pendingHash = '';

function readKeys() {
  // Полей ввода ключей в интерфейсе нет: берём сохранённые в браузере,
  // иначе — вшитые ключи приложения (EMBEDDED_API_* выше).
  const apiId = parseInt(localStorage.getItem('tg-api-id') || EMBEDDED_API_ID, 10);
  const apiHash = localStorage.getItem('tg-api-hash') || EMBEDDED_API_HASH;
  return { apiId, apiHash };
}
function saveKeys(apiId, apiHash) {
  localStorage.setItem('tg-api-id', String(apiId));
  localStorage.setItem('tg-api-hash', apiHash);
}
function saveSession() {
  if (!client) return;
  try { localStorage.setItem('tg-session', client.session.save()); } catch {}
}
setInterval(async () => {
  try { if (client && await client.isUserAuthorized()) saveSession(); } catch {}
}, 15000);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveSession(); });

async function setPresence(online) {
  if (!client) return;
  try { await client.invoke(new Api.account.UpdateStatus({ offline: !online })); } catch {}
}

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error(message)), ms)),
  ]);
}
let clientPromise = null;
function setStage(text) {
  const el = $('loginStage');
  if (el) el.textContent = text || '';
}
function resetClient() {
  const c = client;
  client = null;
  clientPromise = null;
  setStage('');
  if (c) {
    try { const p = c.disconnect(); if (p && p.catch) p.catch(() => {}); } catch {}
  }
}

// Одно соединение на всё приложение: если ensureClient() вызвали одновременно
// из автоподключения при старте и по клику «Продолжить», второй вызов ждёт
// тот же промис. Раньше в этой гонке создавались ДВА клиента с одной сессией,
// и запрос кода зависал.
function ensureClient() {
  if (client) return Promise.resolve(client);
  if (clientPromise) return clientPromise;
  clientPromise = connectClient().catch((e) => { clientPromise = null; throw e; });
  return clientPromise;
}

async function connectClient() {
  const { apiId, apiHash } = readKeys();
  if (!apiId || !apiHash) {
    throw new Error('Не настроены ключи приложения (EMBEDDED_API_* в коде)');
  }
  saveKeys(apiId, apiHash);
  const saved = localStorage.getItem('tg-session') || '';
  const c = new TelegramClient(new StringSession(saved), apiId, apiHash, {
    connectionRetries: 2,
    // Не спать молча при FLOOD_WAIT от Telegram: ошибка сразу наружу
    floodSleepThreshold: 5,
    deviceModel: 'Hao Messenger Web',
    appVersion: '1.1',
  });
  setStage('Подключение к Telegram…');
  try {
    // Таймаут: без него кнопка «Продолжить» может висеть молча, если
    // соединение не устанавливается (плохая сеть, блокировки и т.п.).
    await withTimeout(c.connect(), 30000,
      'Не удалось подключиться к Telegram за 30 секунд. Проверь интернет и попробуй ещё раз.');
  } catch (e) {
    try { const p = c.disconnect(); if (p && p.catch) p.catch(() => {}); } catch {}
    setStage('');
    throw e; // клиент не кешируем: следующий клик попробует снова
  }
  client = c;
  setStage('Подключено к Telegram');

  client.addEventHandler(async (event) => {
    try {
      saveSession();
      onNewMessage(serializeMessage(event.message));
    } catch {}
  }, new NewMessage({}));

  client.addEventHandler(async () => {
    try {
      if (state.peer && !$('chatView').classList.contains('hidden')) loadMessages();
    } catch {}
  }, new DeletedMessage({}));

  if (settings.hideOnline) await setPresence(false);
  return c;
}

async function entityFor(id) {
  const key = String(id);
  if (entities.has(key)) return entities.get(key);
  const ent = await client.getEntity(BigInt(key));
  entities.set(key, ent);
  return ent;
}

// ---------- сериализация (та же, что на сервере в client/server.js) ----------
function serializeMessage(m) {
  const sender = m.sender;
  const out = {
    id: m.id,
    peerId: String(m.chatId || m.peerId?.channelId || m.peerId?.chatId || m.peerId?.userId || m.senderId || ''),
    text: m.message || '',
    date: m.date,
    outgoing: !!m.out,
    senderName: sender ? entityName(sender) : '',
    senderId: sender ? String(sender.id) : null,
    mediaType: null,
    fileName: null,
    mimeType: null,
  };
  const media = m.media;
  if (media) {
    const cls = media.className || '';
    if (cls === 'MessageMediaPhoto') out.mediaType = 'photo';
    else if (cls === 'MessageMediaDocument') {
      const doc = media.document || m.document;
      const mime = (doc && doc.mimeType) || '';
      const attrs = (doc && doc.attributes) || [];
      const isSticker = attrs.some((a) => a.className === 'DocumentAttributeSticker');
      const isVoice = attrs.some((a) => a.className === 'DocumentAttributeAudio' && a.voice);
      const fname = attrs.find((a) => a.className === 'DocumentAttributeFilename');
      if (isSticker) out.mediaType = mime.includes('tgsticker') ? 'sticker-anim' : 'sticker';
      else if (isVoice) out.mediaType = 'voice';
      else if (mime.startsWith('image/')) out.mediaType = 'photo';
      else if (mime.startsWith('video/')) out.mediaType = 'video';
      else if (mime.startsWith('audio/')) out.mediaType = 'audio';
      else out.mediaType = 'file';
      out.fileName = fname ? fname.fileName : (mime ? mime.split('/')[1] : 'файл');
      out.mimeType = mime || null;
    } else if (cls === 'MessageMediaWebPage') out.mediaType = 'link';
    else if (cls === 'MessageMediaGeo' || cls === 'MessageMediaVenue') out.mediaType = 'geo';
    else if (cls === 'MessageMediaPoll') out.mediaType = 'poll';
    else if (cls === 'MessageMediaContact') out.mediaType = 'contact';
    else out.mediaType = 'other';
  }
  if (m.action) out.service = m.action.className || 'service';
  return out;
}

// ---------- вход ----------
function loginError(text) { $('loginError').textContent = text || ''; }
function showStep(step) {
  for (const s of ['stepPhone', 'stepCode', 'stepPassword']) {
    $(s).classList.toggle('hidden', s !== step);
  }
  const titles = {
    stepPhone: ['Телефон', 'Проверьте код страны и введите свой номер телефона.'],
    stepCode: ['Код подтверждения', ''],
    stepPassword: ['Пароль 2FA', 'Включена двухфакторная защита'],
  };
  const [title, sub] = titles[step] || titles.stepPhone;
  if ($('loginTitle')) $('loginTitle').textContent = title;
  if ($('loginSub')) $('loginSub').textContent = sub;
}

// ---------- телефон: страны, маска, кнопка «Продолжить» ----------
const COUNTRIES = [
  { flag: '🇷🇺', name: 'Россия', code: '+7', len: 10 },
  { flag: '🇰🇿', name: 'Казахстан', code: '+7', len: 10 },
  { flag: '🇺🇦', name: 'Украина', code: '+380', len: 9 },
  { flag: '🇧🇾', name: 'Беларусь', code: '+375', len: 9 },
  { flag: '🇺🇸', name: 'США', code: '+1', len: 10 },
  { flag: '🇹🇷', name: 'Турция', code: '+90', len: 10 },
  { flag: '🇩🇪', name: 'Германия', code: '+49', len: 10 },
  { flag: '🇬🇧', name: 'Великобритания', code: '+44', len: 10 },
  { flag: '🇫🇷', name: 'Франция', code: '+33', len: 9 },
  { flag: '🇪🇸', name: 'Испания', code: '+34', len: 9 },
];
function currentCountry() {
  const sel = $('countrySelect');
  const idx = sel ? parseInt(sel.value || '0', 10) : 0;
  return COUNTRIES[idx] || COUNTRIES[0];
}
function phoneDigits() {
  return ($('phoneInput').value || '').replace(/\D/g, '');
}
function fullPhone() {
  return currentCountry().code + phoneDigits();
}
function formatPhone(digits) {
  // Группировка 3-3-4 (как маска +7 000 000 0000), остаток — тройками.
  const parts = [];
  let pos = 0;
  for (const size of [3, 3, 4]) {
    if (pos >= digits.length) break;
    parts.push(digits.slice(pos, pos + size));
    pos += size;
  }
  while (pos < digits.length) {
    parts.push(digits.slice(pos, pos + 3));
    pos += 3;
  }
  return parts.join(' ');
}
function updateContinueBtn() {
  const btn = $('sendCodeBtn');
  if (!btn || btn.dataset.busy) return;
  btn.disabled = phoneDigits().length < currentCountry().len;
}
function initPhoneStep() {
  const sel = $('countrySelect');
  if (sel && !sel.options.length) {
    COUNTRIES.forEach((c, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${c.flag} ${c.name}`;
      sel.appendChild(opt);
    });
  }
  const applyCountry = () => {
    const c = currentCountry();
    if ($('phonePrefix')) $('phonePrefix').textContent = c.code;
    const input = $('phoneInput');
    input.value = formatPhone(phoneDigits().slice(0, c.len));
    updateContinueBtn();
  };
  if (sel) sel.addEventListener('change', applyCountry);
  $('phoneInput').addEventListener('input', () => {
    const c = currentCountry();
    $('phoneInput').value = formatPhone(phoneDigits().slice(0, c.len));
    updateContinueBtn();
  });
  const sync = $('syncContactsSwitch');
  if (sync) {
    const setSync = (on) => {
      sync.classList.toggle('on', on);
      sync.setAttribute('aria-checked', on ? 'true' : 'false');
      localStorage.setItem('syncContacts', on ? '1' : '0');
    };
    setSync(localStorage.getItem('syncContacts') !== '0');
    sync.onclick = () => setSync(!sync.classList.contains('on'));
  }
  applyCountry();
}

async function afterLogin() {
  saveSession();
  enterApp(mapMe(await client.getMe()));
}

$('sendCodeBtn').onclick = async () => {
  loginError('');
  if (phoneDigits().length < currentCountry().len) {
    return loginError('Введите номер телефона полностью');
  }
  const btn = $('sendCodeBtn');
  btn.disabled = true;
  btn.dataset.busy = '1';
  btn.textContent = 'Подключение…';
  try {
    let c = await ensureClient();
    const { apiId, apiHash } = readKeys();
    const phone = fullPhone();
    const TIMEOUT_MSG = 'Telegram не ответил за 20 секунд.';
    btn.textContent = 'Отправка кода…';
    setStage('Запрашиваем код у Telegram…');
    let r;
    try {
      r = await withTimeout(c.sendCode({ apiId, apiHash }, phone), 20000, TIMEOUT_MSG);
    } catch (e) {
      if (!errText(e).includes('не ответил')) throw e;
      // Зависший запрос мог отравить соединение: сбрасываем и повторяем один раз на свежем.
      resetClient();
      btn.textContent = 'Повторное подключение…';
      setStage('Соединение зависло — подключаемся заново…');
      c = await ensureClient();
      btn.textContent = 'Отправка кода…';
      r = await withTimeout(c.sendCode({ apiId, apiHash }, phone), 20000, TIMEOUT_MSG);
    }
    pendingPhone = phone;
    pendingHash = r.phoneCodeHash;
    showStep('stepCode');
    $('codeHint').textContent = r.isCodeViaApp
      ? 'Код отправлен в приложение Telegram (служебное сообщение с кодом), а не по SMS. Если его там нет — нажми «Отправить по SMS».'
      : 'Код отправлен по SMS';
  } catch (e) {
    if (errText(e).includes('не ответил')) resetClient(); // зависший запрос мог отравить соединение
    setStage('');
    loginError(friendlyError(e));
  } finally {
    delete btn.dataset.busy;
    btn.textContent = 'Продолжить';
    updateContinueBtn();
  }
};

$('smsBtn').onclick = async () => {
  loginError('');
  if (!pendingPhone) return loginError('Сначала запроси код кнопкой «Продолжить»');
  const btn = $('smsBtn');
  btn.disabled = true;
  try {
    const c = await ensureClient();
    const { apiId, apiHash } = readKeys();
    // forceSMS: GramJS сам вызовет ResendCode, если код ушёл только в приложение
    const r = await withTimeout(c.sendCode({ apiId, apiHash }, pendingPhone, true), 20000,
      'Telegram не ответил за 20 секунд. Попробуй ещё раз.');
    pendingHash = r.phoneCodeHash;
    $('codeHint').textContent = r.isCodeViaApp
      ? 'Telegram снова отправил код в приложение, а не по SMS. Подожди минуту и попробуй ещё раз.'
      : 'Код отправлен по SMS';
  } catch (e) {
    if (errText(e).includes('не ответил')) resetClient();
    loginError(friendlyError(e));
  } finally {
    btn.disabled = false;
  }
};

$('signInBtn').onclick = async () => {
  loginError('');
  const code = $('codeInput').value.trim();
  if (!code) return loginError('Введите код');
  const btn = $('signInBtn');
  btn.disabled = true;
  btn.textContent = 'Вход…';
  try {
    const c = await ensureClient();
    await withTimeout(c.invoke(new Api.auth.SignIn({
      phoneNumber: pendingPhone,
      phoneCodeHash: pendingHash,
      phoneCode: code,
    })), 30000, 'Telegram не ответил за 30 секунд. Попробуй ещё раз.');
    await afterLogin();
  } catch (e) {
    if (errText(e).includes('SESSION_PASSWORD_NEEDED')) return showStep('stepPassword');
    if (errText(e).includes('не ответил')) resetClient();
    loginError(friendlyError(e));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Войти';
  }
};

$('passwordBtn').onclick = async () => {
  loginError('');
  const btn = $('passwordBtn');
  btn.disabled = true;
  btn.textContent = 'Вход…';
  try {
    const c = await ensureClient();
    const passwordInfo = await withTimeout(c.invoke(new Api.account.GetPassword()), 30000,
      'Telegram не ответил за 30 секунд. Попробуй ещё раз.');
    const password = await computeCheck(passwordInfo, $('passwordInput').value);
    await withTimeout(c.invoke(new Api.auth.CheckPassword({ password })), 30000,
      'Telegram не ответил за 30 секунд. Попробуй ещё раз.');
    await afterLogin();
  } catch (e) {
    if (errText(e).includes('не ответил')) resetClient();
    loginError(friendlyError(e));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Войти';
  }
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

// ---------- аватарки (подгрузка blob URL) ----------
async function hydrateAvatars(scope) {
  const root = scope || document;
  root.querySelectorAll('[data-avatar-id]').forEach(async (el) => {
    const id = el.dataset.avatarId;
    if (!id || el.querySelector('img')) return;
    try {
      let hit = avatarCache.get(id);
      if (!hit) {
        const ent = await entityFor(id);
        const buf = await client.downloadProfilePhoto(ent, { isBig: false });
        if (!buf || !buf.length) return;
        hit = { url: URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })), size: buf.length };
        avatarCache.set(id, hit);
      }
      if (el.isConnected && !el.querySelector('img')) {
        const img = document.createElement('img');
        img.src = hit.url;
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = () => img.remove();
        el.appendChild(img);
      }
    } catch {}
  });
}

// ---------- чаты ----------
async function loadChats() {
  try {
    const dialogs = await client.getDialogs({ limit: 100 });
    state.chats = [];
    for (const d of dialogs) {
      const ent = d.entity;
      if (!ent) continue;
      entities.set(String(ent.id), ent);
      state.chats.push({
        id: String(ent.id),
        title: entityName(ent),
        unread: d.unreadCount || 0,
        pinned: !!d.pinned,
        isUser: !!d.isUser,
        isGroup: !!d.isGroup,
        isChannel: !!d.isChannel,
        lastMessage: d.message ? (d.message.message || '[медиа]') : '',
        date: d.message ? d.message.date : null,
      });
    }
  } catch { state.chats = []; }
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
  hydrateAvatars(list);
}

$('chatSearch').addEventListener('input', (e) => renderChats(e.target.value));

// ---------- чат ----------
async function openChat(chat) {
  state.peer = chat;
  $('chatView').classList.remove('hidden');
  $('chatTitle').textContent = chat.title;
  const av = $('chatAvatar');
  av.innerHTML = esc(initials(chat.title));
  av.dataset.avatarId = chat.id;
  av.style.background = avatarColor(chat.title);
  hydrateAvatars(av.parentElement);
  $('chatStatus').textContent = 'Telegram';
  $('messages').innerHTML = '';
  resetGrouping();
  await loadMessages();
}

async function loadMessages() {
  if (!state.peer || !client) return;
  const peerId = state.peer.id;
  try {
    const entity = await entityFor(peerId);
    const msgs = (await client.getMessages(entity, { limit: 60 })).reverse();
    if (!state.peer || state.peer.id !== peerId) return; // пока грузили — открыли другой чат

    // удалённые сообщения (та же логика окна, что на сервере)
    const seen = LS.get('tg-seen', {});
    const cur = msgs.map((m) => ({ id: m.id, text: m.message || '', date: m.date, out: !!m.out }));
    const prev = seen[peerId] || [];
    const curIds = new Set(cur.map((m) => m.id));
    const minCurId = cur.length ? Math.min(...cur.map((m) => m.id)) : Infinity;
    const vanished = prev.filter((m) => m.id >= minCurId && !curIds.has(m.id));
    if (vanished.length && settings.keepDeleted) {
      const known = new Set((deletedStore[peerId] || []).map((m) => m.id));
      const fresh = vanished.filter((m) => !known.has(m.id)).map((m) => ({ ...m, deleted: true }));
      if (fresh.length) {
        deletedStore[peerId] = (deletedStore[peerId] || []).concat(fresh);
        LS.set('tg-deleted', deletedStore);
      }
    }
    seen[peerId] = cur;
    LS.set('tg-seen', seen);

    if (!settings.noReadReceipts && msgs.length) {
      try { await client.invoke(new Api.messages.ReadHistory({ peer: entity, maxId: 0 })); } catch {}
    }

    const list = msgs.map(serializeMessage);
    if (settings.keepDeleted && deletedStore[peerId]) {
      for (const d of deletedStore[peerId]) {
        list.push({ id: d.id, peerId, text: d.text, date: d.date, outgoing: d.out, senderName: '', deleted: true });
      }
      list.sort((a, b) => a.id - b.id);
    }
    $('messages').innerHTML = '';
    resetGrouping();
    for (const m of list) addMessage(m);
    $('messages').scrollTop = $('messages').scrollHeight;
    hydrateMedia();
  } catch (e) {
    $('chatStatus').textContent = 'Ошибка: ' + errText(e);
  }
}

// ---------- группировка сообщений ----------
let lastDay = '';
let lastSender = '';
let lastMsgDate = 0;
function resetGrouping() { lastDay = ''; lastSender = ''; lastMsgDate = 0; }

function dayLabel(unix) {
  const d = new Date(unix * 1000);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, new Date())) return 'Сегодня';
  if (same(d, new Date(Date.now() - 86400000))) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

// медиа подгружается по месту (placeholder -> blob URL после downloadMedia)
function mediaPlaceholderHTML(m) {
  const peer = m.peerId || (state.peer && state.peer.id) || '';
  return `<div class="m-media-ph" data-media-peer="${esc(peer)}" data-media-id="${m.id}" data-media-type="${esc(m.mediaType || '')}" data-media-mime="${esc(m.mimeType || '')}" data-media-name="${esc(m.fileName || '')}">медиа…</div>`;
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
  const day = m.date ? new Date(m.date * 1000).toDateString() : '';
  if (day && day !== lastDay) {
    const div = document.createElement('div');
    div.className = 'date-divider';
    div.textContent = dayLabel(m.date);
    box.appendChild(div);
    lastDay = day;
    lastSender = '';
  }
  const sender = m.outgoing ? 'me' : 'them';
  const grouped = sender === lastSender && m.date - lastMsgDate < 300;
  lastSender = sender;
  lastMsgDate = m.date || 0;

  const el = document.createElement('div');
  el.className = 'msg ' + (m.outgoing ? 'out' : 'in') + (grouped ? ' grouped' : ' first') + (m.deleted ? ' deleted' : '');
  el.dataset.mid = m.id;

  if (m.mediaType && m.mediaType !== 'link') {
    const wrap = document.createElement('div');
    wrap.className = 'm-media';
    wrap.innerHTML = mediaPlaceholderHTML(m);
    el.appendChild(wrap);
  }
  if (m.text) {
    const txt = document.createElement('span');
    txt.className = 'txt';
    txt.textContent = m.text;
    el.appendChild(txt);
  }
  if (!m.mediaType && !m.text) {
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

function mediaFillHTML(type, url, mime, fileName) {
  switch (type) {
    case 'photo': return `<img class="m-photo" src="${url}" alt="" onclick="window.open('${url}')">`;
    case 'sticker': return `<img class="m-sticker" src="${url}" loading="lazy" alt="">`;
    case 'sticker-anim': return '<div class="m-other">🎞 анимированный стикер</div>';
    case 'video': return `<video class="m-video" src="${url}" controls preload="metadata"></video>`;
    case 'voice':
    case 'audio': return `<audio class="m-audio" src="${url}" controls preload="none"></audio>`;
    case 'file': return `<a class="m-file" href="${url}" download="${esc(fileName || 'файл')}">📎 ${esc(fileName || 'файл')}</a>`;
    case 'geo': return '<div class="m-other">📍 геопозиция</div>';
    case 'poll': return '<div class="m-other">📊 опрос</div>';
    case 'contact': return '<div class="m-other">👤 контакт</div>';
    default: return `<div class="m-other">📎 ${esc(type)}</div>`;
  }
}

async function hydrateMedia() {
  document.querySelectorAll('.m-media-ph[data-media-id]').forEach(async (ph) => {
    if (ph.dataset.done) return;
    ph.dataset.done = '1';
    const peer = ph.dataset.mediaPeer;
    const msgId = parseInt(ph.dataset.mediaId, 10);
    const type = ph.dataset.mediaType;
    const key = `${peer}-${msgId}`;
    try {
      let hit = mediaCache.get(key);
      if (!hit) {
        const ent = await entityFor(peer);
        const msgs = await client.getMessages(ent, { ids: [msgId] });
        const msg = msgs && msgs[0];
        if (!msg || !msg.media) { ph.textContent = 'медиа недоступно'; return; }
        const buf = await client.downloadMedia(msg, {});
        if (!buf || !buf.length) { ph.textContent = 'медиа недоступно'; return; }
        const mime = ph.dataset.mediaMime || (msg.document && msg.document.mimeType) || 'application/octet-stream';
        hit = { url: URL.createObjectURL(new Blob([buf], { type: mime })), size: buf.length };
        mediaCache.set(key, hit);
      }
      if (ph.isConnected) ph.outerHTML = mediaFillHTML(type, hit.url, ph.dataset.mediaMime, ph.dataset.mediaName);
    } catch {
      if (ph.isConnected) ph.textContent = 'медиа';
    }
  });
}

async function sendMessage() {
  const text = $('msgInput').value.trim();
  if (!text || !state.peer || !client) return;
  $('msgInput').value = '';
  try {
    const ent = await entityFor(state.peer.id);
    const m = await client.sendMessage(ent, { message: text });
    addMessage(serializeMessage(m));
    if (m) { const sm = serializeMessage(m); if (sm.peerId) { /* событие придёт само */ } }
  } catch (e) {
    $('msgInput').value = text;
    $('chatStatus').textContent = 'Ошибка: ' + errText(e);
  }
}
$('sendBtn').onclick = sendMessage;
$('msgInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMessage(); });
$('chatBack').onclick = () => { $('chatView').classList.add('hidden'); state.peer = null; };

// ---------- отправка медиа ----------
async function uploadMedia(blob, kind, name) {
  if (!state.peer || !client) return;
  const caption = (kind === 'photo' || kind === 'video') ? $('msgInput').value.trim() : '';
  $('msgInput').value = '';
  $('chatStatus').textContent = 'Отправка...';
  try {
    const ent = await entityFor(state.peer.id);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const file = new CustomFile(name || blob.name || 'file', bytes.length, blob.type || 'application/octet-stream', bytes);
    const opts = { file, caption, supportsStreaming: true };
    if (kind === 'voice') opts.voiceNote = true;
    if (kind === 'video-note') opts.videoNote = true;
    const sent = await client.sendFile(ent, opts);
    $('chatStatus').textContent = 'Telegram';
    if (sent) addMessage(serializeMessage(sent));
  } catch (e) {
    $('chatStatus').textContent = 'Telegram';
    if (caption && !$('msgInput').value) $('msgInput').value = caption;
    // видео-сообщение не принялось — отправляем как обычное видео
    if (kind === 'video-note') return uploadMedia(blob, 'video', 'video.mp4');
    alert('Не отправлено: ' + errText(e));
  }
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
  try {
    const r = await client.invoke(new Api.contacts.GetContacts({ hash: BigInt(0) }));
    state.contacts = (r.users || []).map((u) => ({
      id: String(u.id),
      name: entityName(u),
      username: u.username || '',
      phone: u.phone || '',
      status: u.status && u.status.className === 'UserStatusOnline' ? 'в сети' : '',
    }));
  } catch { state.contacts = []; }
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
  hydrateAvatars(list);
}
$('contactSearch').addEventListener('input', (e) => renderContacts(e.target.value));

// ---------- звонки ----------
async function loadCalls() {
  const list = $('callList');
  try {
    const r = await client.invoke(new Api.messages.Search({
      peer: new Api.InputPeerEmpty(),
      q: '',
      filter: new Api.InputMessagesFilterPhoneCalls({}),
      minDate: 0, maxDate: 0, offsetId: 0, addOffset: 0, limit: 50, maxId: 0, minId: 0, hash: BigInt(0),
    }));
    const users = new Map((r.users || []).map((u) => [String(u.id), entityName(u)]));
    state.calls = [];
    for (const m of r.messages || []) {
      const act = m.action;
      if (!act) continue;
      const uid = m.fromId?.userId ? String(m.fromId.userId) : '';
      state.calls.push({
        id: m.id,
        userId: uid,
        name: users.get(uid) || 'Неизвестный',
        date: m.date,
        outgoing: !!act.outgoing,
        missed: act.reason?.className === 'PhoneCallDiscardReasonMissed',
        duration: act.duration || 0,
      });
    }
  } catch { state.calls = []; }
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
  hydrateAvatars(list);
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
      ${rowStatic('#ff453a', '🚪', 'Выйти из аккаунта', '', 'logout')}
    </div>`;
  $('settingsRoot').querySelectorAll('[data-sub]').forEach((el) => {
    el.onclick = () => handleSub(el.dataset.sub);
  });
  hydrateAvatars($('settingsRoot'));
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
    case 'data': return openSub('Данные и память', cacheHTML(), bindCache);
    case 'notif': return openSub('Уведомления и звуки', notifHTML(), bindToggles);
    case 'energy': return openSub('Энергосбережение', energyHTML(), bindToggles);
    case 'lang': return openSub('Язык', langHTML());
    case 'privacy': return openSub('Конфиденциальность', privacyHTML(), () => {
      const el = $('subContent').querySelector('[data-sub2]');
      if (el) el.onclick = () => handleSub('ghost');
    });
    default: return openSub('Раздел', '<div class="empty-hint">В разработке</div>');
  }
}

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
function infoHTML(text) { return `<div class="empty-hint">${esc(text)}</div>`; }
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
  try {
    const r = await client.invoke(new Api.account.GetAuthorizations());
    const rows = (r.authorizations || []).map((a) => {
      const app = [a.appName, a.deviceModel].filter(Boolean).join(' · ') || a.deviceModel || 'Устройство';
      const date = a.dateActive || a.dateCreated || 0;
      return `
    <div class="settings-row">
      <div class="s-icon" style="background:${a.current ? '#30d158' : '#3a3a3c'}">${a.current ? '📱' : '💻'}</div>
      <div class="s-label">${esc(app)}${a.current ? ' · это устройство' : ''}
        <div class="row-sub">${esc([a.platform, a.ip ? String(a.ip) : '', a.country].filter(Boolean).join(' · '))}</div>
      </div>
      <span class="s-value">${date ? new Date(date * 1000).toLocaleDateString('ru-RU') : ''}</span>
    </div>`;
    }).join('');
    $('subContent').innerHTML = `<div class="settings-card">${rows || '<div class="empty-hint">Нет данных</div>'}</div>`;
  } catch (e) {
    $('subContent').innerHTML = `<div class="settings-card"><div class="empty-hint">${esc(errText(e))}</div></div>`;
  }
}

async function loadFolders() {
  try {
    const r = await client.invoke(new Api.messages.GetDialogFilters());
    const rows = (r.filters || []).map((f) => {
      const t = f.title;
      const title = (t && typeof t === 'object') ? (t.text || 'Все чаты') : (t || 'Все чаты');
      const count = (f.includePeers || []).length;
      return `
    <div class="settings-row">
      <div class="s-icon" style="background:#64d2ff">🗂</div>
      <div class="s-label">${esc(title)}</div>
      <span class="s-value">${count ? count + ' чатов' : ''}</span>
    </div>`;
    }).join('');
    $('subContent').innerHTML = `<div class="settings-card">${rows || '<div class="empty-hint">Папок нет</div>'}</div>`;
  } catch (e) {
    $('subContent').innerHTML = `<div class="settings-card"><div class="empty-hint">${esc(errText(e))}</div></div>`;
  }
}

function cacheBytes() {
  let total = 0;
  for (const v of avatarCache.values()) total += v.size || 0;
  for (const v of mediaCache.values()) total += v.size || 0;
  return total;
}
function cacheHTML() {
  const mb = (cacheBytes() / 1048576).toFixed(1);
  return `<div class="settings-card">
    <div class="settings-row"><div class="s-icon" style="background:#30d158">📦</div><div class="s-label">Кэш медиа и аватарок в памяти</div><span class="s-value">${mb} МБ</span></div>
    <div class="settings-row" id="clearCache"><div class="s-icon" style="background:#ff453a">🗑</div><div class="s-label" style="color:#ff453a">Очистить кэш</div></div>
  </div>
  <p class="sub-note">Прямая версия ничего не пишет на диск: медиа и аватарки живут только в памяти страницы.</p>`;
}
function bindCache() {
  $('clearCache').onclick = () => {
    for (const v of avatarCache.values()) URL.revokeObjectURL(v.url);
    for (const v of mediaCache.values()) URL.revokeObjectURL(v.url);
    avatarCache.clear();
    mediaCache.clear();
    $('subContent').innerHTML = cacheHTML();
    bindCache();
    hydrateMedia();
    hydrateAvatars(document);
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
  const s = settings;
  return `
    <div class="section-label">Призрачный режим</div>
    <div class="settings-card">
      ${switchRow('ghostOnline', 'Скрыть онлайн-статус', s.hideOnline)}
      ${switchRow('ghostReceipts', 'Не отправлять галочки прочтения', s.noReadReceipts)}
      ${switchRow('ghostDeleted', 'Показывать удалённые сообщения', s.keepDeleted)}
    </div>
    <p style="color:var(--sub);font-size:13px;line-height:1.5;margin:14px 24px">
      Настройки хранятся в этом браузере. Помни: это может нарушать условия использования Telegram — на твой риск.
    </p>`;
}
function bindGhost() {
  const map = { ghostOnline: 'hideOnline', ghostReceipts: 'noReadReceipts', ghostDeleted: 'keepDeleted' };
  for (const [id, key] of Object.entries(map)) {
    $(id).onclick = async () => {
      settings[key] = !settings[key];
      saveSettings();
      $(id).classList.toggle('on', settings[key]);
      if (key === 'hideOnline') await setPresence(!settings.hideOnline);
    };
  }
}

// ---------- новое сообщение / выход ----------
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
  hydrateAvatars($('subContent'));
}
$('newChatBtn').onclick = () => handleSub('newchat');

async function logout() {
  if (!confirm('Выйти из аккаунта Telegram?')) return;
  try { if (client) await client.logOut(); } catch {}
  try { if (client) await client.disconnect(); } catch {}
  LS.del('tg-session');
  location.reload();
}

// ---------- события GramJS ----------
function onNewMessage(m) {
  if (!m || m.service) return;
  const chatOpen = state.peer && !$('chatView').classList.contains('hidden');
  const chat = state.chats.find((c) => c.id === m.peerId);
  if (chat) {
    chat.lastMessage = m.text || '[медиа]';
    chat.date = m.date;
    if (!(chatOpen && state.peer.id === m.peerId) && !m.outgoing) {
      chat.unread = (chat.unread || 0) + 1;
    }
    renderChats($('chatSearch').value);
  }
  if (chatOpen && state.peer.id === m.peerId) {
    if (!document.querySelector(`#messages [data-mid="${m.id}"]`)) addMessage(m);
    hydrateMedia();
  }
}

// ---------- запуск ----------
(async function boot() {
  applyTheme(localStorage.getItem('theme') || 'night');
  applyGlass(glassOn());
  applyEnergy();
  initPhoneStep();

  const { apiId, apiHash } = readKeys();
  if (!apiId || !apiHash) return; // логин с полями ключей уже на экране
  try {
    const c = await ensureClient();
    if (await c.isUserAuthorized()) {
      enterApp(mapMe(await c.getMe()));
    }
  } catch (e) {
    if (localStorage.getItem('tg-session')) {
      loginError('Не удалось восстановить сессию: ' + errText(e));
    }
  }
})();
