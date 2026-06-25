# Server Monitor

Мониторинг Windows-серверов в реальном времени.  
Стек: Python-агент → Node.js сервис → Next.js дашборд.

---

## 1. Центральный сервис (server/)

```bash
cd server
cp .env.example .env
# Заполните TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID
npm install
npm start
# → http://localhost:3001
```

**Деплой на Railway/VPS**: установить Node.js 18+, скопировать папку `server/`, запустить `npm start`. Запомните публичный URL — он пойдёт в `central_url` конфигов агентов.

---

## 2. Дашборд (dashboard/)

```bash
cd dashboard
npm install

# Укажите адрес сервера (если не localhost):
echo "NEXT_PUBLIC_SERVER_URL=https://ВАШ_СЕРВЕР" > .env.local

npm run dev    # разработка → http://localhost:3000
npm run build  # продакшен-сборка
npm start
```

**Деплой на Vercel**: подключить репозиторий, добавить переменную `NEXT_PUBLIC_SERVER_URL`.

---

## 3. Агент на каждый Windows-сервер

1. Скопировать папку `agent/` на сервер
2. Взять нужный конфиг из `agent/config_templates/`
3. Переименовать его в `config.json` (рядом с `agent.py`)
4. Вписать реальный `central_url` (URL вашего сервиса + `/api/heartbeat`)
5. Запустить **от имени администратора**:

```bat
install.bat
```

6. Проверить: `services.msc` → найти **MonitorAgent** → статус "Работает"

### Ручное управление сервисом

```bat
python agent.py install   # установить
python agent.py start     # запустить
python agent.py stop      # остановить
python agent.py remove    # удалить
```

### Логи агента

`agent/agent.log` — все события и ошибки.

---

## Конфиги серверов

| Файл | server_id | expected_count |
|------|-----------|---------------|
| config_server1.json | server1 | 4 |
| config_server2.json | server2 | 4 |
| config_server3.json | server3 | 4 |
| config_server4.json | server4 | 4 |
| config_server5.json | server5 | 3 |
| config_server6.json | server6 | 3 |
| config_server7.json | server7 | 5 |

---

## Статусы

| Статус | Условие |
|--------|---------|
| 🟢 OK | все процессы запущены |
| 🟡 Warning | запущено меньше expected, но > 0 |
| 🔴 Critical | все процессы упали (running = 0) |
| ⚫ Offline | нет heartbeat более 2 минут |

Critical и Offline — строка мигает красным, звуковой сигнал в браузере.

---

## Telegram алерты

Заполните в `server/.env`:
```
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHAT_ID=-100123456789
```

Повторный алерт одного типа — не чаще раза в 10 минут (`ALERT_COOLDOWN_MINUTES`).
