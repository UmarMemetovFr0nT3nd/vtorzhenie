// Маленький локальный сервер. Запуск: node server.js
// Он виден только с этого компьютера и отдаёт только файлы из своей папки.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const server = http.createServer((req, res) => {
  let name;
  try {
    name = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (name === '/') name = '/index.html';

  const file = path.join(ROOT, name);
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(ROOT + path.sep) || !type) {
    res.writeHead(404).end('Not found');
    return;
  }

  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404).end('Not found');
      return;
    }
    // no-store: после правки кода достаточно обновить страницу
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Порт ${PORT} занят. Возможно, игра уже запущена в другом окне.`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Игра запущена: http://localhost:${PORT}`);
  console.log('Остановить: Ctrl+C');
});
