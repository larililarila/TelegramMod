// TelegramMod client server: MTProto через GramJS + веб-интерфейс
// TGMOD_ENV_FILE позволяет десктоп-приложению читать .env из userData,
// чтобы ключи не попадали в установщик.
require('dotenv').config(
  process.env.TGMOD_ENV_FILE ? { path: process.env.TGMOD_ENV_FILE } : undefined
);
const express = require('express');
const fs = require('fs');
const path = require('path');
const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { computeCheck } = require('telegram/Password');
const { NewMessage } = require('telegram/events');
const { CustomFile } = require('telegram/client/uploads');

const PORT = process.env.PORT || 8090;
// По умолчанию слушаем только localhost: API без авторизации (чаты, отправка
// сообщений) нельзя выставлять в локальную сеть открыто. Для доступа с
// iPhone задай HOST=0.0.0.0 и TGMOD_TOKEN — тогда API потребует токен.
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = process.env.TGMOD_TOKEN || '';
const API_ID = parseInt(process.env.TELEGRAM_API_ID || '0', 10);
const API_HASH = process.env.TELEGRAM_API_HASH || '';

const DATA = process.env.TGMOD_DATA || path.join(__dirname, 'data');
fs.mkdirSync(DATA, { recursive: true });

// ---------- мелкие хранилища ----------
function dataPath(name) { return path.join(DATA, name); }
function loadJson(name, def) {
  try { return JSON.parse(fs.readFileSync(dataPath(name), 'utf8')); } catch { return def; }
}
function saveJson(name, val) {
  // атомарная запись: временный файл + rename, чтобы краш посреди записи
  // не портил хранилище
  const tmp = dataPath(name) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(val, null, 2));
  fs.renameSync(tmp, dataPath(name));
}

let settings = {
  hideOnline: false, noReadReceipts: false, keepDeleted: false,
  ...loadJson('settings.json', {}),
};
const deletedStore = loadJson('deleted.json', {}); // peerId -> [{id,text,date,out}]

// ---------- состояние ----------
let client = null;
const entities = new Map(); // String(id) -> entity из диалогов
const state = { needsCode: false, needsPassword: false, phone: '', phoneCodeHash: '' };
const sseClients = new Set();

function broadcast(event, payload) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try { res.write(data); } catch { sseClients.delete(res); }
  }
}

// heartbeat, чтобы SSE-соединения не умирали молча на NAT/прокси
setInterval(() => {
  for (const res of sseClients) {
    try { res.write(': ping\n\n'); } catch { sseClients.delete(res); }
  }
}, 25000).unref();

function parsePeerId(raw) {
  const s = String(raw || '').trim();
  return /^-?\d+$/.test(s) ? s : null;
}

function errText(e) { return String((e && (e.errorMessage || e.message)) || e); }

// ---------- клиент ----------
async function getClient() {
  if (client) return client;
  if (!API_ID || !API_HASH) throw new Error('NO_API_KEYS');
  let session = '';
  try { session = fs.readFileSync(dataPath('session.txt'), 'utf8'); } catch {}
  client = new TelegramClient(new StringSession(session), API_ID, API_HASH, {
    connectionRetries: 3,
    floodSleepThreshold: 5,
    deviceModel: 'Hao Messenger',
    appVersion: '1.0',
  });
  try {
    await client.connect();
  } catch (e) {
    client = null; // не кешируем полуживой клиент: следующий запрос попробует снова
    throw e;
  }

  client.addEventHandler(async (event) => {
    try {
      const m = event.message;
      broadcast('message', serializeMessage(m));
    } catch {}
  }, new NewMessage({}));

  if (settings.hideOnline) await setPresence(false);
  return client;
}

async function setPresence(online) {
  if (!client) return;
  try {
    await client.invoke(new Api.account.UpdateStatus({ offline: !online }));
  } catch {}
}

function saveSession() {
  if (client) fs.writeFileSync(dataPath('session.txt'), client.session.save(), 'utf8');
}

// Периодически сохраняем сессию, но только если она реально авторизована:
// сохранять «мусор» во время миграции между дата-центрами нельзя.
setInterval(async () => {
  try {
    if (client && await client.isUserAuthorized()) saveSession();
  } catch {}
}, 15000);

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    try { saveSession(); } catch {}
    process.exit(0);
  });
}

// ---------- сериализация ----------
function entityName(entity) {
  if (!entity) return '';
  if (entity.title) return entity.title;
  return [entity.firstName, entity.lastName].filter(Boolean).join(' ') || 'Без имени';
}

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
    } else if (cls === 'MessageMediaWebPage') out.mediaType = 'link';
    else if (cls === 'MessageMediaGeo' || cls === 'MessageMediaVenue') out.mediaType = 'geo';
    else if (cls === 'MessageMediaPoll') out.mediaType = 'poll';
    else if (cls === 'MessageMediaContact') out.mediaType = 'contact';
    else out.mediaType = 'other';
  }
  if (m.action) out.service = m.action.className || 'service';
  return out;
}

// ---------- приложение ----------
const app = express();
// CORS намеренно убран: раньше `Access-Control-Allow-Origin: *` позволял
// любому сайту в браузере дергать API (читать чаты, отправлять сообщения).
// Веб-интерфейс и API отдаются с одного origin, CORS не нужен.
// Если задан TGMOD_TOKEN — все /api/* требуют заголовок x-tgmod-token
// (для SSE и картинок токен также принимается в query ?token=).
app.use('/api', (req, res, next) => {
  if (!TOKEN) return next();
  const given = req.headers['x-tgmod-token'] || req.query.token || '';
  if (given === TOKEN) return next();
  return res.status(401).json({ error: 'Требуется токен сервера (TGMOD_TOKEN)' });
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/state', async (req, res) => {
  const out = {
    authorized: false,
    me: null,
    needsCode: state.needsCode,
    needsPassword: state.needsPassword,
    apiConfigured: !!(API_ID && API_HASH),
    settings,
  };
  try {
    const c = await getClient();
    out.authorized = await c.isUserAuthorized();
    if (out.authorized) {
      const u = await c.getMe();
      out.me = {
        id: String(u.id), firstName: u.firstName || '', lastName: u.lastName || '',
        username: u.username || '', phone: u.phone || '',
      };
    }
  } catch (e) {
    if (errText(e) !== 'NO_API_KEYS') out.error = errText(e);
  }
  res.json(out);
});

// ---------- вход ----------
app.post('/api/login/sendCode', async (req, res) => {
  try {
    const phone = String((req.body || {}).phone || '').trim();
    if (!/^\+?[0-9\s\-()]{7,20}$/.test(phone)) {
      return res.status(400).json({ error: 'Проверьте номер телефона (формат +7...)' });
    }
    const c = await getClient();
    const r = await c.sendCode({ apiId: API_ID, apiHash: API_HASH }, phone);
    state.phone = phone;
    state.phoneCodeHash = r.phoneCodeHash;
    state.needsCode = true;
    res.json({ ok: true, isCodeViaApp: !!r.isCodeViaApp });
  } catch (e) {
    const t = errText(e);
    const msg = t === 'NO_API_KEYS'
      ? 'Не настроены TELEGRAM_API_ID/TELEGRAM_API_HASH (см. README)'
      : t;
    res.status(400).json({ error: msg });
  }
});

app.post('/api/login/signIn', async (req, res) => {
  try {
    const c = await getClient();
    const code = String((req.body || {}).code || '').trim();
    await c.invoke(new Api.auth.SignIn({
      phoneNumber: state.phone,
      phoneCodeHash: state.phoneCodeHash,
      phoneCode: code,
    }));
    await afterLogin(res);
  } catch (e) {
    const t = errText(e);
    if (t.includes('SESSION_PASSWORD_NEEDED')) {
      state.needsCode = false;
      state.needsPassword = true;
      return res.json({ needsPassword: true });
    }
    res.status(400).json({ error: t });
  }
});

app.post('/api/login/password', async (req, res) => {
  try {
    const c = await getClient();
    const passwordInfo = await c.invoke(new Api.account.GetPassword());
    const password = await computeCheck(passwordInfo, String((req.body || {}).password || ''));
    await c.invoke(new Api.auth.CheckPassword({ password }));
    await afterLogin(res);
  } catch (e) {
    res.status(400).json({ error: errText(e) });
  }
});

async function afterLogin(res) {
  saveSession();
  state.needsCode = false;
  state.needsPassword = false;
  const u = await client.getMe();
  res.json({
    ok: true,
    me: { id: String(u.id), firstName: u.firstName || '', username: u.username || '' },
  });
}

app.post('/api/logout', async (req, res) => {
  try {
    if (client) await client.logOut();
  } catch {}
  try {
    if (client) await client.disconnect();
  } catch {}
  client = null;
  entities.clear();
  state.needsCode = false;
  state.needsPassword = false;
  state.phone = '';
  state.phoneCodeHash = '';
  try { fs.unlinkSync(dataPath('session.txt')); } catch {}
  res.json({ ok: true });
});

// ---------- данные ----------
app.get('/api/chats', async (req, res) => {
  try {
    const c = await getClient();
    if (!(await c.isUserAuthorized())) return res.json({ authorized: false, chats: [] });
    const dialogs = await c.getDialogs({ limit: 100 });
    const chats = [];
    for (const d of dialogs) {
      const ent = d.entity;
      if (!ent) continue;
      entities.set(String(ent.id), ent);
      chats.push({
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
    res.json({ authorized: true, chats });
  } catch (e) {
    res.status(500).json({ error: errText(e) });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const peer = parsePeerId(req.query.peer);
    if (!peer) return res.status(400).json({ error: 'Некорректный peer' });
    const c = await getClient();
    const entity = entities.get(peer) || await c.getEntity(BigInt(peer));
    const msgs = (await c.getMessages(entity, { limit: 60 })).reverse();

    // отслеживание удалённых сообщений
    const seen = loadJson('seen.json', {});
    const cur = msgs.map((m) => ({ id: m.id, text: m.message || '', date: m.date, out: !!m.out }));
    const prev = seen[peer] || [];
    const curIds = new Set(cur.map((m) => m.id));
    // В seen лежат только последние 60: сообщения, выпавшие из окна (старше
    // самого раннего в выборке), исчезли не из-за удаления — не считаем их.
    const minCurId = cur.length ? Math.min(...cur.map((m) => m.id)) : Infinity;
    const vanished = prev.filter((m) => m.id >= minCurId && !curIds.has(m.id));
    if (vanished.length) {
      if (settings.keepDeleted) {
        const known = new Set((deletedStore[peer] || []).map((m) => m.id));
        const fresh = vanished.filter((m) => !known.has(m.id))
          .map((m) => ({ ...m, deleted: true }));
        if (fresh.length) {
          deletedStore[peer] = (deletedStore[peer] || []).concat(fresh);
          saveJson('deleted.json', deletedStore);
        }
      }
      broadcast('deleted', { peer, ids: vanished.map((m) => m.id) });
    }
    seen[peer] = cur;
    saveJson('seen.json', seen);

    if (!settings.noReadReceipts && msgs.length) {
      try {
        await c.invoke(new Api.messages.ReadHistory({ peer: entity, maxId: 0 }));
      } catch {}
    }

    const list = msgs.map(serializeMessage);
    if (settings.keepDeleted && deletedStore[peer]) {
      for (const d of deletedStore[peer]) {
        list.push({ id: d.id, peerId: peer, text: d.text, date: d.date, outgoing: d.out, senderName: '', deleted: true });
      }
      list.sort((a, b) => a.id - b.id);
    }
    res.json({ messages: list });
  } catch (e) {
    res.status(500).json({ error: errText(e) });
  }
});

app.post('/api/send', async (req, res) => {
  try {
    const peer = parsePeerId((req.body || {}).peer);
    if (!peer) return res.status(400).json({ error: 'Некорректный peer' });
    const text = String((req.body || {}).text || '');
    if (!text.trim()) return res.status(400).json({ error: 'Пустое сообщение' });
    const c = await getClient();
    const entity = entities.get(peer) || await c.getEntity(BigInt(peer));
    const m = await c.sendMessage(entity, { message: text });
    res.json({ ok: true, message: serializeMessage(m) });
  } catch (e) {
    res.status(500).json({ error: errText(e) });
  }
});

// отправка медиа: тело запроса - сырые байты файла
app.post('/api/send-media/:peer', express.raw({ type: () => true, limit: '200mb' }), async (req, res) => {
  try {
    const c = await getClient();
    const peer = String(req.params.peer).replace(/[^0-9-]/g, '');
    const kind = String(req.query.kind || 'file');
    const caption = String(req.query.caption || '');
    const mime = String(req.query.mime || 'application/octet-stream');
    const name = String(req.query.name || 'file');
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Пустой файл' });

    const entity = entities.get(peer) || await c.getEntity(BigInt(peer));
    const opts = {
      file: new CustomFile(name, buf.length, mime, buf),
      caption,
      supportsStreaming: true,
    };
    if (kind === 'voice') opts.voiceNote = true;
    if (kind === 'video-note') opts.videoNote = true;

    const sent = await c.sendFile(entity, opts);
    res.json({ ok: true, message: sent ? serializeMessage(sent) : null });
  } catch (e) {
    res.status(500).json({ error: errText(e) });
  }
});

// ---------- аватарки ----------
const AVATARS = path.join(DATA, 'avatars');
fs.mkdirSync(AVATARS, { recursive: true });
app.get('/api/avatar/:id', async (req, res) => {
  const id = String(req.params.id).replace(/[^0-9-]/g, '');
  if (!id) return res.status(404).end();
  const file = path.join(AVATARS, id + '.jpg');
  if (fs.existsSync(file)) {
    return res.set('Content-Type', 'image/jpeg').send(fs.readFileSync(file));
  }
  try {
    const c = await getClient();
    const entity = entities.get(id) || await c.getEntity(BigInt(id));
    const buf = await c.downloadProfilePhoto(entity, { isBig: false });
    if (!buf || !buf.length) return res.status(404).end();
    fs.writeFileSync(file, buf);
    res.set('Content-Type', 'image/jpeg').send(buf);
  } catch {
    res.status(404).end();
  }
});

// ---------- медиа сообщений ----------
const MEDIA = path.join(DATA, 'media');
fs.mkdirSync(MEDIA, { recursive: true });

app.get('/api/media/:peer/:msgId', async (req, res) => {
  const peer = String(req.params.peer).replace(/[^0-9-]/g, '');
  const msgId = parseInt(req.params.msgId, 10);
  if (!peer || !msgId) return res.status(404).end();
  try {
    const c = await getClient();
    const entity = entities.get(peer) || await c.getEntity(BigInt(peer));
    const msgs = await c.getMessages(entity, { ids: [msgId] });
    const m = msgs && msgs[0];
    if (!m || !m.media) return res.status(404).end();

    const mime = (m.document && m.document.mimeType) || 'image/jpeg';
    let ext = (mime.split('/')[1] || 'bin').split(';')[0].replace(/[^a-z0-9]/gi, '');
    if (mime.includes('tgsticker')) ext = 'tgs';
    const file = path.join(MEDIA, `${peer}-${msgId}.${ext}`);

    if (!fs.existsSync(file)) {
      const buf = await c.downloadMedia(m, {});
      if (!buf || !buf.length) return res.status(404).end();
      fs.writeFileSync(file, buf);
    }
    res.set('Content-Type', mime);
    res.set('Cache-Control', 'private, max-age=86400');
    res.sendFile(file);
  } catch (e) {
    res.status(500).json({ error: errText(e) });
  }
});

app.get('/api/contacts', async (req, res) => {
  try {
    const c = await getClient();
    const r = await c.invoke(new Api.contacts.GetContacts({ hash: BigInt(0) }));
    const contacts = (r.users || []).map((u) => ({
      id: String(u.id),
      name: entityName(u),
      username: u.username || '',
      phone: u.phone || '',
      // u.status — объект всегда truthy; онлайн только UserStatusOnline
      status: u.status && u.status.className === 'UserStatusOnline' ? 'в сети' : '',
    }));
    res.json({ contacts });
  } catch (e) {
    res.json({ contacts: [], error: errText(e) });
  }
});

// ---------- устройства / папки / кэш ----------
app.get('/api/devices', async (req, res) => {
  try {
    const c = await getClient();
    const r = await c.invoke(new Api.account.GetAuthorizations());
    res.json({
      devices: (r.authorizations || []).map((a) => ({
        current: !!a.current,
        app: [a.appName, a.deviceModel].filter(Boolean).join(' · ') || a.deviceModel || 'Устройство',
        platform: a.platform || '',
        ip: a.ip ? String(a.ip) : '',
        country: a.country || '',
        date: a.dateActive || a.dateCreated || 0,
      })),
    });
  } catch (e) {
    res.json({ devices: [], error: errText(e) });
  }
});

app.get('/api/folders', async (req, res) => {
  try {
    const c = await getClient();
    const r = await c.invoke(new Api.messages.GetDialogFilters());
    res.json({
      folders: (r.filters || []).map((f) => ({
        title: (f.title && (f.title.text || f.title)) || 'Все чаты',
        count: (f.includePeers || []).length,
        pinned: (f.pinnedPeers || []).length,
      })),
    });
  } catch (e) {
    res.json({ folders: [], error: errText(e) });
  }
});

function dirSize(dir) {
  let total = 0;
  try {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      total += st.isDirectory() ? dirSize(p) : st.size;
    }
  } catch {}
  return total;
}

app.get('/api/cache', (req, res) => {
  res.json({ bytes: dirSize(MEDIA) + dirSize(AVATARS) });
});

app.post('/api/cache/clear', (req, res) => {
  for (const dir of [MEDIA, AVATARS]) {
    try {
      for (const name of fs.readdirSync(dir)) fs.rmSync(path.join(dir, name), { force: true });
    } catch {}
  }
  res.json({ ok: true });
});

app.get('/api/calls', async (req, res) => {
  try {
    const c = await getClient();
    const r = await c.invoke(new Api.messages.Search({
      peer: new Api.InputPeerEmpty(),
      q: '',
      filter: new Api.InputMessagesFilterPhoneCalls({}),
      minDate: 0,
      maxDate: 0,
      offsetId: 0,
      addOffset: 0,
      limit: 50,
      maxId: 0,
      minId: 0,
      hash: BigInt(0),
    }));
    const users = new Map((r.users || []).map((u) => [String(u.id), entityName(u)]));
    const calls = [];
    for (const m of r.messages || []) {
      const act = m.action;
      if (!act) continue;
      const uid = m.fromId?.userId ? String(m.fromId.userId) : '';
      calls.push({
        id: m.id,
        userId: uid,
        name: users.get(uid) || 'Неизвестный',
        date: m.date,
        outgoing: !!act.outgoing,
        missed: act.reason?.className === 'PhoneCallDiscardReasonMissed',
        duration: act.duration || 0,
      });
    }
    res.json({ calls });
  } catch (e) {
    res.json({ calls: [], error: errText(e) });
  }
});

// ---------- настройки (призрачный режим) ----------
app.get('/api/settings', (req, res) => res.json(settings));

app.post('/api/settings', async (req, res) => {
  const prev = { ...settings };
  const body = req.body || {};
  for (const k of ['hideOnline', 'noReadReceipts', 'keepDeleted']) {
    if (k in body) settings[k] = !!body[k];
  }
  saveJson('settings.json', settings);
  if (prev.hideOnline !== settings.hideOnline) {
    await setPresence(!settings.hideOnline);
  }
  res.json(settings);
});

// ---------- события ----------
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

app.listen(PORT, HOST, () => {
  console.log(`Hao Messenger client: http://${HOST}:${PORT}`);
  if (!API_ID || !API_HASH) console.log('! TELEGRAM_API_ID / TELEGRAM_API_HASH не заданы (см. README)');
  if (HOST !== '127.0.0.1' && HOST !== 'localhost' && !TOKEN) {
    console.log('! ВНИМАНИЕ: сервер виден из сети без токена. Задайте TGMOD_TOKEN или HOST=127.0.0.1');
  }
});
