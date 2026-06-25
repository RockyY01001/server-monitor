export type Status = 'ok' | 'warning' | 'critical' | 'offline';

const MAP: Record<Status, { label: string; cls: string }> = {
  ok:       { label: '🟢 OK',      cls: 'text-green-400' },
  warning:  { label: '🟡 ⚠️',      cls: 'text-yellow-400' },
  critical: { label: '🔴 ❌',      cls: 'text-red-400 font-bold' },
  offline:  { label: '⚫ Offline', cls: 'text-gray-500' },
};

export default function StatusBadge({ status }: { status: Status }) {
  const { label, cls } = MAP[status] ?? MAP.offline;
  return <span className={cls}>{label}</span>;
}
