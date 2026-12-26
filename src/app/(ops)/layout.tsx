import type { Metadata, Viewport } from 'next';
import './globals.css';
import './ops-desk.css';
import './ops-report.css';
import './demo.css';
import './theme.css';

export const metadata: Metadata = {
  title: 'Dellivery NDR Rescue — Ops Cockpit',
  description:
    'Multilingual WhatsApp-style AI agent that rescues failed cash-on-delivery deliveries, writes outcomes back to the TMS, and hands exceptions to ops.',
  applicationName: 'Dellivery NDR Rescue',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
