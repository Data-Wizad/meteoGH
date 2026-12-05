import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans, Public_Sans } from 'next/font/google';
import './globals.css';
import { AppProviders } from '@/components/providers/app-providers.tsx';
import { AppShell } from '@/components/layout/app-shell.tsx';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
});

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-public-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'meteoGH — Ghana Meteorological Agency Weather Intelligence',
  description:
    'National weather intelligence platform for the Ghana Meteorological Agency (GMet) featuring real-time WIS 2.0 SYNOP observations, Open-Meteo forecasts, 16-region interactive GIS mapping, Haversine nearest-station positioning, and historical climate analytics.',
  openGraph: {
    title: 'meteoGH — Ghana Meteorological Agency Weather Intelligence',
    description:
      'Real-time weather observations, forecasts, 16-region interactive mapping, and climate analytics across Ghana.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'meteoGH — Ghana Meteorological Agency Weather Intelligence',
    description:
      'National meteorological intelligence platform for Ghana (GMet WIS 2.0 & Open-Meteo).',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${jakarta.variable} ${publicSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 text-slate-900 antialiased dark:bg-[#070D1A] dark:text-slate-100"
      >
        <AppProviders>
          <AppShell>{children}</AppShell>
        </AppProviders>
      </body>
    </html>
  );
}
