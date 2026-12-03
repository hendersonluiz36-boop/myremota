const express = require('express');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// serve a pasta public
app.use(express.static(path.join(__dirname, 'public')));

// páginas
app.get('/viewer', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'viewer.html'));
});
app.get('/host', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

const rooms = {};

function genCode() {
  let c;
  do {
    c = String(Math.floor(100000 + Math.random() * 900000));
  } while (rooms[c]);
  return c;
}

wss.on('connection', (ws) => {
  ws.role = null;
  ws.code = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }

    // viewer cria/entra numa sala
    if (msg.type === 'room') {
      let code = (msg.code || '').trim();

      if (!code) {
        code = genCode();
        rooms[code] = { host: null, viewer: ws };
      } else {
        if (!rooms[code]) rooms[code] = { host: null, viewer: ws };
        else rooms[code].viewer = ws;
      }

      ws.role = 'viewer';
      ws.code = code;
      ws.send(JSON.stringify({ type: 'room', code }));
      return;
    }

    // host entra na sala do código
    if (msg.type === 'join') {
      const code = (msg.code || '').trim();
      if (!rooms[code]) {
        ws.send(JSON.stringify({ type: 'error', msg: 'Código inválido' }));
        return;
      }
      rooms[code].host = ws;
      ws.role = 'host';
      ws.code = code;
      ws.send(JSON.stringify({ type: 'joined' }));
      return;
    }

    // repassa mensagens para o outro lado da sala do host
    if (ws.role === 'host' && ws.code) {
      const room = rooms[ws.code];
      if (room && room.viewer && room.viewer.readyState === WebSocket.OPEN) {
        room.viewer.send(raw.toString());
      } else if (msg.type !== 'hello') {
        ws.send(JSON.stringify({ type: 'error', msg: 'Celular não conectado' }));
      }
    }
  });

  ws.on('close', () => {
    if (ws.code && rooms[ws.code]) {
      if (ws.role === 'host') rooms[ws.code].host = null;
      if (ws.role === 'viewer') {
        const room = rooms[ws.code];
        if (room && room.host && room.host.readyState === WebSocket.OPEN) {
          room.host.send(JSON.stringify({ type: 'viewer-gone' }));
        }
        delete rooms[ws.code];
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Rodando na porta ' + PORT));
