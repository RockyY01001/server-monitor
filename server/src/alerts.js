'use strict';
const db = require('./db');
const { sendMessage } = require('./telegram');

function cooldownMs() {
  return (parseInt(process.env.ALERT_COOLDOWN_MINUTES) || 10) * 60 * 1000;
}

function formatUptime(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}д ${h}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function lastAlertTime(server_id, alert_type) {
  const row = db
    .prepare('SELECT sent_at FROM alerts_log WHERE server_id=? AND alert_type=? ORDER BY sent_at DESC LIMIT 1')
    .get(server_id, alert_type);
  return row ? new Date(row.sent_at).getTime() : 0;
}

function canSend(server_id, alert_type) {
  return Date.now() - lastAlertTime(server_id, alert_type) > cooldownMs();
}

function log(server_id, alert_type, message) {
  db.prepare('INSERT INTO alerts_log (server_id,alert_type,message,sent_at) VALUES (?,?,?,?)')
    .run(server_id, alert_type, message, new Date().toISOString());
}

function now() {
  return new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
}

function checkAndAlert(server_id, server_name, processes, uptime_seconds, prevStatus) {
  for (const [, data] of Object.entries(processes)) {
    const { running, expected } = data;

    if (running === 0) {
      const type = `critical_${server_id}`;
      if (canSend(server_id, type)) {
        const msg =
          `🔴 ТРЕВОГА | ${server_name}\n` +
          `Все процессы FastExecuteScript упали!\n` +
          `Запущено: 0 из ${expected}\n` +
          `Uptime: ${formatUptime(uptime_seconds)} (возможна перезагрузка)\n` +
          `Время: ${now()}`;
        sendMessage(msg);
        log(server_id, type, msg);
      }
    } else if (running < expected) {
      const type = `warning_${server_id}`;
      if (canSend(server_id, type)) {
        const lost = expected - running;
        const msg =
          `⚠️ ВНИМАНИЕ | ${server_name}\n` +
          `Упал ${lost} экз. FastExecuteScript\n` +
          `Запущено: ${running} из ${expected}\n` +
          `Время: ${now()}`;
        sendMessage(msg);
        log(server_id, type, msg);
      }
    } else if (running >= expected && prevStatus && prevStatus !== 'ok') {
      const type = `recovery_${server_id}`;
      if (canSend(server_id, type)) {
        const msg =
          `✅ ВОССТАНОВЛЕНО | ${server_name}\n` +
          `FastExecuteScript снова работает\n` +
          `Запущено: ${running} из ${expected}\n` +
          `Время: ${now()}`;
        sendMessage(msg);
        log(server_id, type, msg);
      }
    }
  }
}

module.exports = { checkAndAlert };
