# Server Monitor

Система мониторинга Windows-серверов.

## Структура

```
agent/          — Python Windows Service (psutil + requests)
server/         — Node.js API (Express + WebSocket + SQLite)
dashboard/      — Next.js 14 дашборд (Tailwind, recharts)
```

## Запуск

```bash
# Сервис
cd server && npm install && npm start

# Дашборд
cd dashboard && npm install && npm run dev
```

## Переменные

`server/.env` — PORT, SECRET_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID  
`dashboard/.env.local` — NEXT_PUBLIC_SERVER_URL

## Ключевые файлы

- `server/src/heartbeat.js` — обработка heartbeat, расчёт статусов
- `server/src/alerts.js` — логика Telegram-алертов с cooldown
- `dashboard/components/ServerTable.tsx` — WebSocket + таблица
- `dashboard/components/ServerModal.tsx` — детали сервера + график
- `agent/agent.py` — Windows Service, сбор метрик, отправка heartbeat
