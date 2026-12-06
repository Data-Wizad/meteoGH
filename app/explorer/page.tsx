'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, Radio, RefreshCw, Search, Star } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';
import { downloadCsvFile } from '@/lib/weather/download.ts';
import {
  degreesToCompass,
  formatPrecipitationMm,
  formatTempValue,
  formatWindSpeedKmh,
} from '@/lib/weather/haversine.ts';
import type { ProviderStatus, StationWithObservation } from '@/lib/weather/types.ts';

interface StationsResponse {
  stations: Array<StationWithObservation & { distanceKm: number }>;
  providers: ProviderStatus[];
  generatedAt: string;
}

export default function LiveExplorerPage() {
  const {
    activeLocation,
    setActiveLocation,
    unitSystem,
    favoriteStationIds,
    toggleFavoriteStation,
  } = useWeatherApp();

  const [regionFilter, setRegionFilter] = useState('all');
  const [freshnessFilter, setFreshnessFilter] = useState('all');
  const [queryText, setQueryText] = useState('');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<StationsResponse>({
    queryKey: ['stations-explorer', activeLocation.latitude, activeLocation.longitude],
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(activeLocation.latitude),
        lon: String(activeLocation.longitude),
      });
      const res = await fetch(`/api/weather/stations?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch live SYNOP stream');
      return res.json();
    },
  });

  const filteredStations = useMemo(() => {
    const list = data?.stations ?? [];
    const q = queryText.trim().toLowerCase();
    return list.filter((s) => {
      if (regionFilter !== 'all' && s.regionName !== regionFilter) return false;
      if (freshnessFilter === 'reporting' && !s.latestObservation) return false;
      if (freshnessFilter === 'fresh' && s.latestObservation?.freshness.status !== 'fresh')
        return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.wigosId.toLowerCase().includes(q) &&
        !s.regionName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.stations, freshnessFilter, queryText, regionFilter]);

  const gmetProvider = data?.providers?.[0];

  const handleExportCsv = () => {
    const rows = filteredStations.map((s) => ({
      wigosId: s.wigosId,
      stationName: s.name,
      regionName: s.regionName,
      latitude: s.latitude,
      longitude: s.longitude,
      distanceFromTargetKm: s.distanceKm,
      status: s.status,
      reportTimeUtc: s.latestObservation?.reportTime ?? '',
      temperatureC: s.latestObservation?.temperatureC ?? '',
      relativeHumidityPct: s.latestObservation?.relativeHumidityPct ?? '',
      pressureHpa: s.latestObservation?.pressureHpa ?? '',
      windSpeedMs: s.latestObservation?.windSpeedMs ?? '',
      windDirectionDeg: s.latestObservation?.windDirectionDeg ?? '',
      precipitationMm: s.latestObservation?.precipitationMm ?? '',
      completenessScore: s.latestObservation?.completenessScore ?? 0,
      source: s.latestObservation?.source ?? 'GMet WIS 2.0 Station Catalog',
    }));
    downloadCsvFile(`meteogh-live-synop-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Live Weather Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time SYNOP surface observations from Ghana Meteorological Agency WIS 2.0
            {gmetProvider?.lastSyncAt
              ? ` · Synced ${new Date(gmetProvider.lastSyncAt).toLocaleTimeString('en-GB', {
                  hour12: false,
                })} local`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            Sync Now
          </Button>
          <Button size="sm" onClick={handleExportCsv} disabled={filteredStations.length === 0}>
            <Download className="h-4 w-4" />
            Download CSV
          </Button>
        </div>
      </div>

      {isError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              {error instanceof Error ? error.message : 'Unable to fetch live SYNOP station stream.'}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Sync
          </Button>
        </Card>
      )}

      {/* Provider Telemetry Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>WIS 2.0 API Connection</span>
            <Radio className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 font-display text-lg font-semibold capitalize">
            {gmetProvider?.status || 'Connecting'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Official WMO WIS2 OGC API (wis2.meteo.gov.gh)
          </p>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Reporting Stations</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {(data?.stations ?? []).filter((s) => s.latestObservation !== null).length} /{' '}
            {data?.stations?.length ?? 37}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sorted by Haversine distance from {activeLocation.name}
          </p>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Latest SYNOP Report</div>
          <div className="mt-2 font-mono text-sm font-semibold tabular-nums">
            {data?.stations?.find((s) => s.latestObservation)?.latestObservation?.reportTime
              ? new Date(
                  data.stations.find((s) => s.latestObservation)!.latestObservation!.reportTime
                )
                  .toUTCString()
                  .slice(0, 25)
              : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Reporting timestamps reflect actual station transmission times
          </p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Filter stations by name, WIGOS ID, or region"
              placeholder="Filter by station name, WIGOS ID, or region..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              className="pl-9"
            />
          </div>

          <SelectField
            aria-label="Filter by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
          >
            <option value="all">All 16 Regions</option>
            {GHANA_16_REGIONS.map((r) => (
              <option key={r.isoCode} value={r.name}>
                {r.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            aria-label="Filter by observation availability"
            value={freshnessFilter}
            onChange={(e) => setFreshnessFilter(e.target.value)}
          >
            <option value="all">All Stations ({data?.stations?.length ?? 0})</option>
            <option value="reporting">With SYNOP Report</option>
            <option value="fresh">Fresh (&le; 3 hours)</option>
          </SelectField>
        </div>
      </Card>

      {/* Observations Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Station & WIGOS ID</th>
                <th className="px-4 py-3">Region</th>
                <th className="px-4 py-3 text-right">Distance</th>
                <th className="px-4 py-3 text-right">Temp</th>
                <th className="px-4 py-3 text-right">RH</th>
                <th className="px-4 py-3 text-right">Wind</th>
                <th className="px-4 py-3 text-right">Pressure</th>
                <th className="px-4 py-3 text-right">Rain</th>
                <th className="px-4 py-3">Observed (UTC)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={10} className="px-4 py-3">
                      <div className="h-5 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                    </td>
                  </tr>
                ))
              ) : filteredStations.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">
                    No weather stations match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredStations.map((s) => {
                  const obs = s.latestObservation;
                  const isFav = favoriteStationIds.includes(s.wigosId);
                  return (
                    <tr
                      key={s.wigosId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {s.name}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{s.wigosId}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {s.regionName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.distanceKm} km
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatTempValue(obs?.temperatureC, unitSystem)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {obs?.relativeHumidityPct !== null && obs?.relativeHumidityPct !== undefined
                          ? `${obs.relativeHumidityPct}%`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {obs?.windSpeedMs !== null && obs?.windSpeedMs !== undefined
                          ? `${formatWindSpeedKmh(obs.windSpeedMs * 3.6, unitSystem)} ${degreesToCompass(
                              obs.windDirectionDeg
                            )}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {obs?.pressureHpa !== null && obs?.pressureHpa !== undefined
                          ? `${obs.pressureHpa.toFixed(1)} hPa`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatPrecipitationMm(obs?.precipitationMm, unitSystem)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {obs ? (
                          <div>
                            <div className="font-mono tabular-nums">
                              {obs.reportTime.slice(0, 16).replace('T', ' ')}
                            </div>
                            <div
                              className={`text-[11px] ${
                                obs.freshness.status === 'fresh'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : obs.freshness.status === 'recent'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {obs.freshness.label} · {Math.round(obs.completenessScore * 100)}% fields
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">No recent SYNOP</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Favorite ${s.name}`}
                            onClick={() => toggleFavoriteStation(s.wigosId, s.name)}
                            className={`rounded p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                              isFav ? 'text-amber-500' : 'text-slate-400'
                            }`}
                          >
                            <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setActiveLocation({
                                name: s.name,
                                regionName: s.regionName,
                                latitude: s.latitude,
                                longitude: s.longitude,
                                source: 'search',
                              })
                            }
                          >
                            Inspect
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
