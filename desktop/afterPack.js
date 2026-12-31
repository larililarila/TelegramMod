// Хук electron-builder: докладывает node_modules клиента после упаковки,
// если они установлены (npm install в client/). Если их нет — не падаем:
// сервер тогда берёт express/telegram из node_modules самого приложения
// (desktop/package.json дублирует зависимости клиента, main.js задаёт NODE_PATH).
const fs = require('fs');
const path = require('path');

module.exports = async (context) => {
  const target = path.join(context.appOutDir, 'resources', 'client', 'node_modules');
  const source = path.join(__dirname, 'client-runtime', 'node_modules');
  if (!fs.existsSync(source)) {
    console.log('afterPack: client/node_modules нет — используются модули приложения');
    return;
  }
  fs.cpSync(source, target, { recursive: true });
  console.log('afterPack: node_modules клиента добавлены');
};
