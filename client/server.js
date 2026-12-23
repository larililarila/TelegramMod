// TelegramMod client server: MTProto через GramJS + веб-интерфейс
require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { computeCheck } = require('telegram/Password');
const { NewMessage } = require('telegram/events');

const PORT = process.env.PORT || 8090;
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
  fs.writeFileSync(dataPath(name), JSON.stringify(val, null, 2));
}

let settings = loadJson('settings.json', { hideOnline: false, noReadReceipts: false, keepDeleted: false });
const deletedStore = loadJson('deleted.json', {}); // peerId -> [{id,text,date,out}]

// ---------- состояние ----------
let client = null;
const entities = new Map(); // String(id) -> entity из диалогов
const state = { needsCode: false, needsPassword: false, phone: '', phoneCodeHash: '' };
const sseClients = new Set();

function broadcast(event, payload) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) res.write(data);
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
    deviceModel: 'TelegramMod',
    appVersion: '1.0',
  });
  await client.connect();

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

// Периодически сохраняем сессию: после миграции между дата-центрами
// ключ меняется, и одноразового сохранения при входе недостаточно.
setInterval(() => { try { saveSession(); } catch {} }, 15000);

// ---------- сериализация ----------
function entityName(entity) {
  if (!entity) return '';
  if (entity.title) return entity.title;
  return [entity.firstName, entity.lastName].filter(Boolean).join(' ') || 'Без имени';
}

function serializeMessage(m) {
  const sender = m.sender;
  return {
    id: m.id,
    peerId: String(m.chatId || m.peerId?.userId || m.senderId || ''),
    text: m.message || '',
    date: m.date,
    outgoing: !!m.out,
    senderName: sender ? entityName(sender) : '',
    senderId: sender ? String(sender.id) : null,
  };
}

// ---------- приложение ----------
const app = express();
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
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
    const phone = String(req.body.phone || '').trim();
    if (!phone) return res.status(400).json({ error: 'Введите номер телефона' });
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
    const code = String(req.body.code || '').trim();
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
    const password = await computeCheck(passwordInfo, String(req.body.password || ''));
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
  client = null;
  entities.clear();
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
    const c = await getClient();
    const peer = String(req.query.peer || '');
    const entity = entities.get(peer) || await c.getEntity(BigInt(peer));
    const msgs = (await c.getMessages(entity, { limit: 60 })).reverse();

    // отслеживание удалённых сообщений
    const seen = loadJson('seen.json', {});
    const cur = msgs.map((m) => ({ id: m.id, text: m.message || '', date: m.date, out: !!m.out }));
    const prev = seen[peer] || [];
    const curIds = new Set(cur.map((m) => m.id));
    const vanished = prev.filter((m) => !curIds.has(m.id));
    if (vanished.length) {
      if (settings.keepDeleted) {
        deletedStore[peer] = (deletedStore[peer] || []).concat(vanished.map((m) => ({ ...m, deleted: true })));
        saveJson('deleted.json', deletedStore);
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
    const c = await getClient();
    const peer = String(req.body.peer || '');
    const text = String(req.body.text || '');
    const entity = entities.get(peer) || await c.getEntity(BigInt(peer));
    const m = await c.sendMessage(entity, { message: text });
    res.json({ ok: true, message: serializeMessage(m) });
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

app.get('/api/contacts', async (req, res) => {
  try {
    const c = await getClient();
    const r = await c.invoke(new Api.contacts.GetContacts({ hash: BigInt(0) }));
    const contacts = (r.users || []).map((u) => ({
      id: String(u.id),
      name: entityName(u),
      username: u.username || '',
      phone: u.phone || '',
      status: u.status ? 'в сети' : '',
    }));
    res.json({ contacts });
  } catch (e) {
    res.json({ contacts: [], error: errText(e) });
  }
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
  for (const k of ['hideOnline', 'noReadReceipts', 'keepDeleted']) {
    if (k in req.body) settings[k] = !!req.body[k];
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

app.listen(PORT, () => {
  console.log(`TelegramMod client: http://localhost:${PORT}`);
  if (!API_ID || !API_HASH) console.log('! TELEGRAM_API_ID / TELEGRAM_API_HASH не заданы (см. README)');
});
