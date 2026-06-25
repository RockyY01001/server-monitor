interface Props {
  running: number;
  expected: number;
}

export default function ProcessBar({ running, expected }: Props) {
  const filled = Math.min(running, expected);
  const empty  = Math.max(expected - running, 0);

  const bar = '█'.repeat(filled) + '░'.repeat(empty);

  let color = 'text-green-400';
  if (running === 0)        color = 'text-red-500';
  else if (running < expected) color = 'text-yellow-400';

  let label = `${running}/${expected} ✅`;
  if (running === 0)           label = `${running}/${expected} УПАЛИ`;
  else if (running < expected) label = `${running}/${expected} -${expected - running}`;

  return (
    <span className={`font-mono ${color}`}>
      {bar} {label}
    </span>
  );
}
