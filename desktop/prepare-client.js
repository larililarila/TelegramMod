// Копирует client в client-runtime для упаковки в установщик
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'client');
const dst = path.join(__dirname, 'client-runtime');

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, {
  recursive: true,
  filter: (p) => {
    const rel = path.relative(src, p);
    return !rel.startsWith('data') && !rel.startsWith('.git');
  },
});
console.log('client-runtime готов');
