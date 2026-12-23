// TelegramMod Desktop: запускает сервер клиента и открывает окно приложения
const { app, BrowserWindow, shell, Menu } = require('electron');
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

function serverAlive() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port: PORT, path: '/api/state', timeout: 800 },
      (res) => { res.resume(); resolve(true); }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await serverAlive()) return;
  const dataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  serverProc = spawn(process.execPath, [path.join(CLIENT_DIR, 'server.js')], {
    cwd: CLIENT_DIR,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(PORT),
      TGMOD_DATA: dataDir,
      NODE_PATH: path.join(__dirname, 'node_modules'),
    },
    stdio: 'ignore',
    windowsHide: true,
  });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await serverAlive()) return;
  }
}

async function createWindow() {
  await ensureServer();
  const win = new BrowserWindow({
    width: 430,
    height: 900,
    minWidth: 380,
    minHeight: 600,
    title: 'Hao Messenger',
    backgroundColor: '#000000',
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

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (serverProc) serverProc.kill();
  app.quit();
});
