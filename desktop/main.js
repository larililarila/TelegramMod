// TelegramMod Desktop: запускает сервер клиента и открывает окно приложения
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');

const PORT = 8090;

// в упакованном приложении сервер лежит в resources/client
const CLIENT_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'client')
  : path.join(__dirname, '..', 'client');

let serverProc = null;

// .env с ключами Telegram лежит в userData приложения (не в установщике).
// В dev-режиме для удобства подхватываем client/.env, если userData/.env нет.
function envFilePath() {
  const userEnv = path.join(app.getPath('userData'), '.env');
  if (fs.existsSync(userEnv)) return userEnv;
  const clientEnv = path.join(CLIENT_DIR, '.env');
  return fs.existsSync(clientEnv) ? clientEnv : userEnv;
}

function serverAlive() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port: PORT, path: '/api/state', timeout: 800 },
      (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve(body.includes('apiConfigured')));
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await serverAlive()) return true;
  const dataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  serverProc = spawn(process.execPath, [path.join(CLIENT_DIR, 'server.js')], {
    cwd: CLIENT_DIR,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(PORT),
      TGMOD_DATA: dataDir,
      TGMOD_ENV_FILE: envFilePath(),
      NODE_PATH: [
        path.join(__dirname, 'node_modules'),
        path.join(CLIENT_DIR, 'node_modules'),
      ].join(path.delimiter),
    },
    stdio: 'ignore',
    windowsHide: true,
  });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await serverAlive()) return true;
  }
  return false;
}

async function createWindow() {
  if (!(await ensureServer())) {
    dialog.showErrorBox(
      'Hao Messenger',
      `Сервер клиента не запустился на порту ${PORT}.\n` +
      'Возможно, порт уже занят другим приложением или серверу не хватило модулей.'
    );
    app.quit();
    return;
  }
  const win = new BrowserWindow({
    width: 430,
    height: 900,
    minWidth: 380,
    minHeight: 600,
    title: 'Hao Messenger',
    backgroundColor: '#0b1020',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
  });
  Menu.setApplicationMenu(null);
  win.loadURL(`http://127.0.0.1:${PORT}`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function stopServer() {
  if (serverProc) {
    try { serverProc.kill(); } catch {}
    serverProc = null;
  }
}

app.whenReady().then(createWindow);
app.on('before-quit', stopServer);
app.on('window-all-closed', () => {
  stopServer();
  app.quit();
});
