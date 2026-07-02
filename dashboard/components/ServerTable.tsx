'use client';
import { useEffect, useRef, useState } from 'react';
import ServerRow from './ServerRow';
import ServerModal from './ServerModal';

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3002';
const WS_URL     = SERVER_URL.replace(/^http/, 'ws') + '/ws';

export interface ProcessInstance { pid: number; ram_mb: number; }
export interface ProcessData     { running: number; expected: number; instances: ProcessInstance[]; }
export interface ServerStatus {
  server_id: string;
  server_name: string;
  last_seen: string;
  uptime_seconds: number;
  cpu_percent: number;
  ram_total_gb: number;
  ram_used_gb: number;
  processes: Record<string, ProcessData>;
  status: string;
}

function playBeep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch { /* ignore */ }
}

export default function ServerTable() {
  const [servers, setServers]       = useState<ServerStatus[]>([]);
  const [selected, setSelected]     = useState<ServerStatus | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [wsOk, setWsOk]             = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const prevStatuses                = useRef<Record<string, string>>({});

  function applyUpdate(list: ServerStatus[]) {
    const sorted = [...list].sort((a, b) =>
      a.server_id.localeCompare(b.server_id, undefined, { numeric: true }),
    );

    // sound on new critical
    for (const s of sorted) {
      const prev = prevStatuses.current[s.server_id];
      if ((s.status === 'critical' || s.status === 'offline') && prev !== s.status) {
        playBeep();
      }
      prevStatuses.current[s.server_id] = s.status;
    }

    setServers(sorted);
    setLastUpdate(new Date());
  }

  function fetchStatus() {
    fetch(`${SERVER_URL}/api/status`)
      .then(r => r.json())
      .then(applyUpdate)
      .catch(() => {});
  }

  useEffect(() => {
    let stopped = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout>;
    let reconnectDelay = 1000;

    function connect() {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        setWsOk(true);
        reconnectDelay = 1000;
        fetchStatus(); // catch up on anything missed while disconnected
      };
      ws.onclose = () => {
        setWsOk(false);
        if (stopped) return;
        reconnectTimer = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 15000);
      };
      ws.onerror = () => ws?.close();
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'init' || msg.type === 'update') applyUpdate(msg.servers);
        } catch { /* ignore */ }
      };
    }

    fetchStatus();
    connect();

    // Safety-net poll: keeps data fresh even if the WS looks open but is
    // actually a dead/half-open connection (no close event fired).
    const pollId = setInterval(fetchStatus, 30_000);

    return () => {
      stopped = true;
      clearTimeout(reconnectTimer);
      clearInterval(pollId);
      ws?.close();
    };
  }, []);

  const okCount  = servers.filter(s => s.status === 'ok').length;
  const badCount = servers.filter(s => s.status !== 'ok').length;

  function testAlert() {
    fetch(`${SERVER_URL}/api/test-alert`, { method: 'POST' }).catch(() => {});
  }

  function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    fetch(`${SERVER_URL}/api/refresh`, { method: 'POST' }).catch(() => {});
    // Agents pick up the refresh request within ~3s and reply within seconds;
    // WS pushes updates as they arrive, this just re-polls a few times so we
    // don't depend solely on the socket during the refresh window.
    [3000, 6000, 10000, 15000].forEach(ms => setTimeout(fetchStatus, ms));
    setTimeout(() => setRefreshing(false), 16000);
  }

  return (
    <div className="min-h-screen p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <span className="text-2xl font-bold text-white">🖥 Мониторинг серверов</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${wsOk ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
            {wsOk ? '● live' : '○ offline'}
          </span>
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-400">
          <span>
            <span className="text-green-400 font-medium">{okCount}</span> OK &nbsp;
            {badCount > 0 && <span className="text-red-400 font-medium">{badCount} проблем</span>}
          </span>
          {lastUpdate && (
            <span>обновлено {lastUpdate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          )}
          <button
            onClick={refreshAll}
            disabled={refreshing}
            className="px-3 py-1 bg-blue-700 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed rounded text-white text-xs"
          >
            {refreshing ? 'Обновление…' : '⟳ Обновить'}
          </button>
          <button
            onClick={testAlert}
            className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-gray-300 text-xs"
          >
            Тест алерта
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-800">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 text-gray-400 text-left">
              <th className="px-4 py-3 font-medium">Сервер</th>
              <th className="px-4 py-3 font-medium">Статус</th>
              <th className="px-4 py-3 font-medium">FastExecuteScript</th>
              <th className="px-4 py-3 font-medium">RAM</th>
              <th className="px-4 py-3 font-medium">Uptime</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {servers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                  Ожидание данных от агентов…
                </td>
              </tr>
            ) : (
              servers.map(s => (
                <ServerRow key={s.server_id} server={s} onClick={() => setSelected(s)} />
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected && <ServerModal server={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
