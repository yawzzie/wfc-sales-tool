// Local preview only: node serve.js  ->  http://localhost:5180
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { join, extname, sep } = require('node:path');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(req.url.split('?')[0]);
    const file = join(__dirname, path.endsWith('/') ? path + 'index.html' : path);
    // Dot check is on the part inside this folder: the folder itself may sit under a dot directory.
    if (!file.startsWith(__dirname + sep) || file.slice(__dirname.length).includes(`${sep}.`)) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${types[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(5180, '127.0.0.1');
