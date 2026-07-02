'use strict';
const db = require('./db');
const { checkAndAlert } = require('./alerts');

const OFFLINE_MS = () => (parseInt(process.env.OFFLINE_TIMEOUT_SECONDS) || 120) * 1000;

// Servers whose agent should send its next heartbeat immediately instead of
// waiting out its normal interval. Agents poll /api/command/:id for this.
const pendingRefresh = new Set();

function requestRefresh(server_id) {
  pendingRefresh.add(server_id);
}

function requestRefreshAll() {
  const ids = db.prepare('SELECT server_id FROM server_status').all().map(r => r.server_id);
  ids.forEach(id => pendingRefresh.add(id));
  return ids;
}

function consumeRefresh(server_id) {
  return pendingRefresh.delete(server_id);
}

function computeStatus(processes) {
  for (const data of Object.values(processes)) {
    if (data.running === 0) return 'critical';
    if (data.running < data.expected) return 'warning';
  }
  return 'ok';
}

function handleHeartbeat(payload, broadcast) {
  if (payload.secret_key !== (process.env.SECRET_KEY || 'SECRET123')) {
    throw Object.assign(new Error('Invalid secret key'), { status: 401 });
  }

  const {
    server_id, server_name, timestamp,
    uptime_seconds, cpu_percent,
    ram_total_gb, ram_used_gb,
    processes = {},
  } = payload;

  const prev = db.prepare('SELECT status FROM server_status WHERE server_id=?').get(server_id);
  const status = computeStatus(processes);

  db.prepare(`
    INSERT INTO server_status
      (server_id,server_name,last_seen,uptime_seconds,cpu_percent,ram_total_gb,ram_used_gb,processes_json,status)
    VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(server_id) DO UPDATE SET
      server_name=excluded.server_name, last_seen=excluded.last_seen,
      uptime_seconds=excluded.uptime_seconds, cpu_percent=excluded.cpu_percent,
      ram_total_gb=excluded.ram_total_gb, ram_used_gb=excluded.ram_used_gb,
      processes_json=excluded.processes_json, status=excluded.status
  `).run(server_id, server_name, timestamp, uptime_seconds, cpu_percent,
        ram_total_gb, ram_used_gb, JSON.stringify(processes), status);

  db.prepare(`
    INSERT INTO history (server_id,timestamp,ram_used_gb,cpu_percent,processes_json)
    VALUES (?,?,?,?,?)
  `).run(server_id, timestamp, ram_used_gb, cpu_percent, JSON.stringify(processes));

  checkAndAlert(server_id, server_name, processes, uptime_seconds, prev?.status);
  broadcast({ type: 'update', servers: getAllStatuses() });
}

function getAllStatuses() {
  return db.prepare('SELECT * FROM server_status').all().map(row => {
    const age = Date.now() - new Date(row.last_seen || 0).getTime();
    return {
      ...row,
      status: age > OFFLINE_MS() ? 'offline' : row.status,
      processes: JSON.parse(row.processes_json || '{}'),
    };
  });
}

function getHistory(server_id) {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  return db.prepare(
    'SELECT * FROM history WHERE server_id=? AND timestamp>? ORDER BY timestamp ASC'
  ).all(server_id, since);
}

function getAlerts(server_id) {
  return db.prepare(
    'SELECT * FROM alerts_log WHERE server_id=? ORDER BY sent_at DESC LIMIT 30'
  ).all(server_id);
}

function deleteServer(server_id) {
  db.prepare('DELETE FROM server_status WHERE server_id=?').run(server_id);
}

module.exports = {
  handleHeartbeat, getAllStatuses, getHistory, getAlerts, deleteServer,
  requestRefresh, requestRefreshAll, consumeRefresh,
};
