'use strict';
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'monitor.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS server_status (
    server_id       TEXT PRIMARY KEY,
    server_name     TEXT NOT NULL,
    last_seen       TEXT,
    uptime_seconds  INTEGER DEFAULT 0,
    cpu_percent     REAL    DEFAULT 0,
    ram_total_gb    REAL    DEFAULT 0,
    ram_used_gb     REAL    DEFAULT 0,
    processes_json  TEXT    DEFAULT '{}',
    status          TEXT    DEFAULT 'offline'
  );

  CREATE TABLE IF NOT EXISTS alerts_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    server_id   TEXT NOT NULL,
    alert_type  TEXT NOT NULL,
    message     TEXT NOT NULL,
    sent_at     TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS history (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    server_id     TEXT NOT NULL,
    timestamp     TEXT NOT NULL,
    ram_used_gb   REAL,
    cpu_percent   REAL,
    processes_json TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_history_server_ts ON history(server_id, timestamp);
  CREATE INDEX IF NOT EXISTS idx_alerts_server     ON alerts_log(server_id, sent_at);
`);

module.exports = db;
