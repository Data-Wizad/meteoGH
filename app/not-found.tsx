import React from 'react';
import Link from 'next/link';
import { Compass, ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui/primitives.tsx';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center p-4">
      <Card className="w-full p-8 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
          <Compass className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight">404 — Page Not Found</h1>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          The requested Ghana meteorological station, regional projection, or resource could not be found.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-4 text-xs font-semibold text-white hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Weather Overview
          </Link>
        </div>
      </Card>
    </div>
  );
}
