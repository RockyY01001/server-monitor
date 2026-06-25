import StatusBadge, { type Status } from './StatusBadge';
import ProcessBar from './ProcessBar';
import type { ServerStatus } from './ServerTable';

function formatUptime(sec: number): string {
  if (!sec) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}д ${h}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

const ROW_CLS: Record<Status, string> = {
  ok:       'hover:bg-gray-800/60',
  warning:  'bg-yellow-900/20 hover:bg-yellow-900/30',
  critical: 'row-critical',
  offline:  'row-offline',
};

interface Props {
  server: ServerStatus;
  onClick: () => void;
}

export default function ServerRow({ server, onClick }: Props) {
  const status = server.status as Status;
  const proc   = Object.values(server.processes)[0];

  return (
    <tr
      className={`cursor-pointer transition-colors ${ROW_CLS[status]}`}
      onClick={onClick}
    >
      <td className="px-4 py-3 font-medium text-white">{server.server_name}</td>
      <td className="px-4 py-3"><StatusBadge status={status} /></td>
      <td className="px-4 py-3">
        {proc
          ? <ProcessBar running={proc.running} expected={proc.expected} />
          : <span className="text-gray-500">—</span>
        }
      </td>
      <td className="px-4 py-3 text-blue-300">
        {server.ram_used_gb ? `${server.ram_used_gb.toFixed(1)} ГБ` : '—'}
      </td>
      <td className="px-4 py-3 text-gray-400">{formatUptime(server.uptime_seconds)}</td>
    </tr>
  );
}
