'use strict';
const https = require('https');

function sendMessage(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const body = JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' });
  const req = https.request(
    {
      hostname: 'api.telegram.org',
      path: `/bot${token}/sendMessage`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    },
    (res) => {
      res.resume();
      if (res.statusCode !== 200) console.error('Telegram HTTP', res.statusCode);
    },
  );
  req.on('error', (e) => console.error('Telegram error:', e.message));
  req.write(body);
  req.end();
}

module.exports = { sendMessage };
