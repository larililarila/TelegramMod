// Копирует client в client-runtime для упаковки в установщик.
// Секреты (.env) и тяжёлые папки (node_modules, data) в установщик НЕ попадают:
// .env для установленного приложения кладётся в %APPDATA%\Hao Messenger\.env
// (см. desktop/main.js — TGMOD_ENV_FILE), модули берутся из node_modules приложения.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'client');
const dst = path.join(__dirname, 'client-runtime');
const skipTop = new Set(['data', 'node_modules', '.git', '.env']);

if (fs.existsSync(path.join(src, '.env'))) {
  console.log('ВНИМАНИЕ: client/.env не будет скопирован в установщик.');
  console.log('Для установленного приложения положи .env с TELEGRAM_API_ID/HASH в:');
  console.log('  %APPDATA%\\Hao Messenger\\.env');
}

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, {
  recursive: true,
  filter: (p) => {
    const rel = path.relative(src, p);
    if (!rel) return true;
    return !skipTop.has(rel.split(path.sep)[0]);
  },
});
console.log('client-runtime готов');
