'use strict';
require('dotenv').config();

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const {
  handleHeartbeat, getAllStatuses, getHistory, getAlerts, deleteServer,
  requestRefresh, requestRefreshAll, consumeRefresh,
} = require('./heartbeat');
const { sendMessage } = require('./telegram');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: '1mb' }));
app.use((_, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

function broadcast(data) {
  const msg = typeof data === 'string' ? data : JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  }
}

// ── Routes ────────────────────────────────────────────────────────────────────

app.post('/api/heartbeat', (req, res) => {
  try {
    handleHeartbeat(req.body, broadcast);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

app.get('/api/status', (_req, res) => res.json(getAllStatuses()));

app.get('/api/history/:id', (req, res) => res.json(getHistory(req.params.id)));

app.get('/api/alerts/:id', (req, res) => res.json(getAlerts(req.params.id)));

app.delete('/api/server/:id', (req, res) => {
  if (req.query.secret_key !== (process.env.SECRET_KEY || 'SECRET123')) {
    return res.status(401).json({ error: 'Invalid secret key' });
  }
  deleteServer(req.params.id);
  broadcast({ type: 'update', servers: getAllStatuses() });
  res.json({ ok: true });
});

app.post('/api/test-alert', (_req, res) => {
  sendMessage('🔔 Тестовый алерт от системы мониторинга\n' + new Date().toLocaleString('ru-RU'));
  res.json({ ok: true });
});

// Ask every known agent to send its next heartbeat immediately instead of
// waiting out its normal interval — used by the dashboard's "Обновить" button.
app.post('/api/refresh', (_req, res) => {
  const ids = requestRefreshAll();
  res.json({ ok: true, servers: ids });
});

app.post('/api/refresh/:id', (req, res) => {
  requestRefresh(req.params.id);
  res.json({ ok: true });
});

// Agents poll this after each heartbeat to check for a pending refresh request.
app.get('/api/command/:id', (req, res) => {
  res.json({ refresh: consumeRefresh(req.params.id) });
});

// ── WebSocket ─────────────────────────────────────────────────────────────────

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'init', servers: getAllStatuses() }));
});

// Push offline updates every 30 s
setInterval(() => broadcast({ type: 'update', servers: getAllStatuses() }), 30_000);

server.listen(PORT, () => console.log(`Monitor server on http://localhost:${PORT}`));
