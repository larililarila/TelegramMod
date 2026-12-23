// Хук electron-builder: докладывает node_modules клиента после упаковки
const fs = require('fs');
const path = require('path');

module.exports = async (context) => {
  const target = path.join(context.appOutDir, 'resources', 'client', 'node_modules');
  const source = path.join(__dirname, 'client-runtime', 'node_modules');
  fs.cpSync(source, target, { recursive: true });
  console.log('afterPack: node_modules клиента добавлены');
};
