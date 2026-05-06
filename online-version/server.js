const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GAME_DIR = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html',
  '.js':   'application/javascript',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.mp3':  'audio/mpeg',
  '.ogg':  'audio/ogg',
  '.wav':  'audio/wav',
  '.css':  'text/css',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
  '.ttf':  'font/ttf',
  '.svg':  'image/svg+xml',
};

function mime(fp) {
  return MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
}

function serveFile(res, fp) {
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime(fp) });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400); res.end(); return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    serveFile(res, path.join(__dirname, 'game-online.html'));
    return;
  }

  if (pathname === '/multiplayer.js') {
    serveFile(res, path.join(__dirname, 'multiplayer.js'));
    return;
  }

  // Serve game assets from parent directory
  const fp = path.resolve(GAME_DIR, pathname.replace(/^\//, ''));
  if (!fp.startsWith(GAME_DIR + path.sep) && fp !== GAME_DIR) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.stat(fp, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    serveFile(res, fp);
  });
});

// ---- WebSocket rooms ----
// rooms: Map<roomId, { host: WebSocket|null, guest: WebSocket|null }>
const rooms = new Map();

const wss = new WebSocket.Server({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  let params;
  try { params = new URL(req.url, 'http://x').searchParams; } catch { ws.close(); return; }

  const roomId = params.get('room');
  const role   = params.get('role');

  if (!roomId || (role !== 'host' && role !== 'guest')) {
    ws.close(1008, 'Bad params'); return;
  }

  if (!rooms.has(roomId)) rooms.set(roomId, { host: null, guest: null });
  const room = rooms.get(roomId);

  // Replace stale connection for this role
  if (room[role] && room[role].readyState === WebSocket.OPEN) room[role].close();
  room[role] = ws;

  const peer = () => room[role === 'host' ? 'guest' : 'host'];

  const send = (socket, obj) => {
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
  };

  const p = peer();
  if (p && p.readyState === WebSocket.OPEN) {
    send(ws, { type: 'peer_connected' });
    send(p,  { type: 'peer_connected' });
  } else {
    send(ws, { type: 'waiting' });
  }

  ws.on('message', (data) => {
    const p = peer();
    if (p && p.readyState === WebSocket.OPEN) p.send(data.toString());
  });

  ws.on('close', () => {
    if (room[role] === ws) room[role] = null;
    send(peer(), { type: 'peer_disconnected' });
    if (!room.host && !room.guest) rooms.delete(roomId);
  });

  ws.on('error', () => {});
});

server.listen(PORT, () => {
  console.log(`Fireboy & Watergirl Online → http://localhost:${PORT}`);
});
