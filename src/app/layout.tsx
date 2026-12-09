import type { Metadata } from 'next';
import { GeistSans } from 'geist/font/sans';
import './globals.css';

export const metadata: Metadata = { title: 'Structly', description: 'BR18-konstruktionsdokumentation' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="da" className={GeistSans.variable}>
      <head><meta name="theme-color" content="#f4f4f2" /></head>
      <body>{children}</body>
    </html>
  );
}
