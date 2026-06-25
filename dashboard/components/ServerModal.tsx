'use client';
import { useEffect, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from 'recharts';
import type { ServerStatus } from './ServerTable';

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3002';

interface HistoryPoint {
  timestamp: string;
  ram_used_gb: number;
  cpu_percent: number;
}

interface Alert {
  id: number;
  alert_type: string;
  message: string;
  sent_at: string;
}

interface Props {
  server: ServerStatus;
  onClose: () => void;
}

export default function ServerModal({ server, onClose }: Props) {
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [alerts, setAlerts]   = useState<Alert[]>([]);

  useEffect(() => {
    fetch(`${SERVER_URL}/api/history/${server.server_id}`)
      .then(r => r.json()).then(setHistory).catch(() => {});
    fetch(`${SERVER_URL}/api/alerts/${server.server_id}`)
      .then(r => r.json()).then(setAlerts).catch(() => {});
  }, [server.server_id]);

  const chartData = history.map(h => ({
    t: new Date(h.timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    ram: h.ram_used_gb,
    cpu: h.cpu_percent,
  }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
      onClick={onClose}
    >
      <div
        className="bg-gray-900 border border-gray-700 rounded-xl w-full max-w-3xl mx-4 p-6 overflow-y-auto max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-white">{server.server_name}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-2xl leading-none">×</button>
        </div>

        {/* Process instances */}
        {Object.entries(server.processes).map(([name, data]) => (
          <div key={name} className="mb-5">
            <div className="text-sm text-gray-400 mb-2">{name}</div>
            <div className="space-y-1">
              {data.instances.length === 0 ? (
                <div className="text-red-400 text-sm">Нет запущенных процессов</div>
              ) : (
                data.instances.map(inst => (
                  <div key={inst.pid} className="flex gap-6 bg-gray-800 rounded px-3 py-2 text-sm">
                    <span className="text-gray-400">PID <span className="text-white">{inst.pid}</span></span>
                    <span className="text-gray-400">RAM <span className="text-blue-300">{inst.ram_mb} МБ</span></span>
                  </div>
                ))
              )}
            </div>
          </div>
        ))}

        {/* RAM Chart */}
        {chartData.length > 0 && (
          <div className="mb-5">
            <div className="text-sm text-gray-400 mb-2">RAM за 24 часа (ГБ)</div>
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#9CA3AF' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} />
                <Tooltip
                  contentStyle={{ background: '#1F2937', border: 'none', borderRadius: 6 }}
                  labelStyle={{ color: '#D1D5DB' }}
                />
                <Line type="monotone" dataKey="ram" stroke="#60A5FA" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Alerts log */}
        {alerts.length > 0 && (
          <div>
            <div className="text-sm text-gray-400 mb-2">Последние алерты</div>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {alerts.map(a => (
                <div key={a.id} className="text-xs bg-gray-800 rounded px-3 py-2">
                  <span className="text-gray-500 mr-2">
                    {new Date(a.sent_at).toLocaleString('ru-RU')}
                  </span>
                  <span className="text-gray-300 whitespace-pre-wrap">{a.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
