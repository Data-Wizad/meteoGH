'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { Button, Card } from '@/components/ui/primitives.tsx';

interface HealthResponse {
  status: 'healthy' | 'degraded';
  checkedAt: string;
  responseTimeMs: number;
  database: {
    status: 'connected' | 'unconfigured' | 'degraded';
    latencyMs: number | null;
    postgisAvailable: boolean;
  };
  providers: Array<{
    providerKey: string;
    name: string;
    status: 'connected' | 'degraded' | 'unavailable';
    lastSyncAt: string | null;
    lastError?: string | null;
  }>;
  securityPosture: {
    totpAesGcmEnabled: boolean;
    rbacVerifiedEmailRequired: boolean;
    csvFormulaSanitization: boolean;
    securityHeadersEnabled: boolean;
  };
}

export function SystemHealthPanel() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery<HealthResponse>({
    queryKey: ['system-health-diagnostics'],
    queryFn: async () => {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error('Failed to run system diagnostics');
      return res.json();
    },
    staleTime: 30000,
  });

  const postureChecks = [
    {
      label: 'TOTP MFA Key Encryption (AES-256-GCM)',
      active: data?.securityPosture.totpAesGcmEnabled ?? false,
    },
    {
      label: 'Verified Admin Email & Role Enforcement',
      active: data?.securityPosture.rbacVerifiedEmailRequired ?? false,
    },
    {
      label: 'Spreadsheet Export Formula Sanitization',
      active: data?.securityPosture.csvFormulaSanitization ?? false,
    },
    {
      label: 'HTTP Security Response Headers',
      active: data?.securityPosture.securityHeadersEnabled ?? false,
    },
  ];

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <h2 className="font-display text-lg font-semibold">
              04. Live System Health & Security Diagnostics
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Real-time operational readiness across Cloud SQL, PostGIS geospatial extensions, live
            meteorological providers, and platform security protections.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          {isFetching ? 'Checking...' : 'Run Diagnostics'}
        </Button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>Unable to retrieve system diagnostics.</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {/* Summary Row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Platform Readiness</span>
                <Server className="h-4 w-4 text-sky-600" />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <CheckCircle2
                  className={`h-4 w-4 ${
                    data?.status === 'healthy' ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                />
                <span className="font-display text-base font-bold capitalize">
                  {data?.status ?? 'Unknown'}
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                Response: {data?.responseTimeMs ?? 0} ms
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Cloud SQL & PostGIS</span>
                <Database className="h-4 w-4 text-sky-600" />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="font-display text-base font-bold capitalize">
                  {data?.database.status ?? 'unconfigured'}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    data?.database.postgisAvailable
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  PostGIS {data?.database.postgisAvailable ? 'Active' : 'Standby'}
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                {data?.database.latencyMs !== null && data?.database.latencyMs !== undefined
                  ? `Query Latency: ${data.database.latencyMs} ms`
                  : 'Read-only fallback active'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Live Telemetry Feeds</span>
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 font-mono text-lg font-bold tabular-nums">
                {data?.providers.filter((p) => p.status === 'connected').length ?? 0} /{' '}
                {data?.providers.length ?? 0} Connected
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Checked {data?.checkedAt ? new Date(data.checkedAt).toUTCString().slice(17, 25) : '—'} UTC
              </p>
            </div>
          </div>

          {/* Providers + Security Posture Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Meteorological Data Feeds
              </h3>
              <div className="space-y-2 text-xs">
                {(data?.providers ?? []).map((p, idx) => (
                  <div
                    key={`${p.providerKey}-${idx}`}
                    className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/50"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {p.name}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold capitalize ${
                        p.status === 'connected'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                Active Security Controls
              </h3>
              <div className="space-y-2 text-xs">
                {postureChecks.map((check) => (
                  <div
                    key={check.label}
                    className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/50"
                  >
                    <span className="text-slate-700 dark:text-slate-200">{check.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                        check.active
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {check.active ? 'Enforced' : 'Inactive'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
