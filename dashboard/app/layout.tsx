import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Мониторинг серверов',
  description: 'Мониторинг Windows-серверов в реальном времени',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="dark">
      <body>{children}</body>
    </html>
  );
}
