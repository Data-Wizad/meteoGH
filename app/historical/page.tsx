'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, History, RefreshCw } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import { HistoricalClimateChart } from '@/components/charts/weather-charts.tsx';
import { sanitizeDownloadFilename, validateDateRange } from '@/lib/security/sanitize.ts';
import { GHANA_CITIES_AND_TOWNS } from '@/lib/weather/ghana-data.ts';
import { downloadCsvFile } from '@/lib/weather/download.ts';
import { formatPrecipitationMm, formatTempValue } from '@/lib/weather/haversine.ts';
import type { HistoricalWeatherRecord } from '@/lib/weather/types.ts';

interface HistoricalResponse {
  locationName: string;
  regionName: string;
  startDate: string;
  endDate: string;
  reanalysisRecords: HistoricalWeatherRecord[];
  measuredArchiveRecords: HistoricalWeatherRecord[];
}

export default function HistoricalExplorerPage() {
  const { activeLocation, unitSystem, logUsageActivity } = useWeatherApp();

  const [selectedCityId, setSelectedCityId] = useState<string>('active');
  const [startDate, setStartDate] = useState(() =>
    new Date(Date.now() - 93 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10)
  );
  const [datasetFilter, setDatasetFilter] = useState<'reanalysis' | 'measured'>('reanalysis');

  const dateValidation = useMemo(
    () => validateDateRange(startDate, endDate, 730),
    [startDate, endDate]
  );

  const targetCoords = useMemo(() => {
    if (selectedCityId === 'active') {
      return {
        lat: activeLocation.latitude,
        lon: activeLocation.longitude,
        name: activeLocation.name,
      };
    }
    const found = GHANA_CITIES_AND_TOWNS.find((c) => c.id === selectedCityId);
    return found
      ? { lat: found.latitude, lon: found.longitude, name: found.name }
      : { lat: activeLocation.latitude, lon: activeLocation.longitude, name: activeLocation.name };
  }, [activeLocation, selectedCityId]);

  const { data, isLoading, isError, error, refetch } = useQuery<HistoricalResponse>({
    queryKey: ['historical-weather', targetCoords.lat, targetCoords.lon, startDate, endDate],
    enabled: dateValidation.valid,
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(targetCoords.lat),
        lon: String(targetCoords.lon),
        name: targetCoords.name,
        startDate,
        endDate,
      });
      const res = await fetch(`/api/weather/historical?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Failed to load historical records');
      }
      return res.json();
    },
  });

  const activeRecords =
    datasetFilter === 'reanalysis'
      ? data?.reanalysisRecords ?? []
      : data?.measuredArchiveRecords ?? [];

  const monthlySummary = useMemo(() => {
    const map = new Map<
      string,
      { month: string; totalRainMm: number; tempMaxSum: number; tempMinSum: number; count: number }
    >();
    for (const r of data?.reanalysisRecords ?? []) {
      const month = r.date.slice(0, 7);
      const curr = map.get(month) ?? {
        month,
        totalRainMm: 0,
        tempMaxSum: 0,
        tempMinSum: 0,
        count: 0,
      };
      curr.totalRainMm += r.precipitationMm ?? 0;
      curr.tempMaxSum += r.tempMaxC ?? 0;
      curr.tempMinSum += r.tempMinC ?? 0;
      curr.count += 1;
      map.set(month, curr);
    }
    return Array.from(map.values()).map((m) => ({
      month: m.month,
      totalRainMm: Number(m.totalRainMm.toFixed(1)),
      avgMaxC: m.count ? Number((m.tempMaxSum / m.count).toFixed(1)) : null,
      avgMinC: m.count ? Number((m.tempMinSum / m.count).toFixed(1)) : null,
    }));
  }, [data?.reanalysisRecords]);

  const handleExportCsv = () => {
    const filename = sanitizeDownloadFilename(
      `meteogh-historical-${targetCoords.name.toLowerCase()}-${startDate}-to-${endDate}.csv`
    );
    downloadCsvFile(
      filename,
      activeRecords.map((r) => ({ ...r }))
    );
    logUsageActivity(
      'historical_export',
      `Exported ${activeRecords.length} ${datasetFilter} records for ${targetCoords.name} (${startDate} to ${endDate})`,
      data?.regionName ?? activeLocation.regionName
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Historical Weather Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Analyze historical ERA5 climate reanalysis alongside archived GMet SYNOP station
            observations. Reanalysis model outputs are strictly separated from measured station logs.
          </p>
        </div>

        <Button onClick={handleExportCsv} disabled={activeRecords.length === 0} size="sm">
          <Download className="h-4 w-4" />
          Download CSV
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Location</label>
            <SelectField
              aria-label="Select historical location"
              value={selectedCityId}
              onChange={(e) => setSelectedCityId(e.target.value)}
              className="w-full"
            >
              <option value="active">Active Location ({activeLocation.name})</option>
              {GHANA_CITIES_AND_TOWNS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.regionName.replace(' Region', '')})
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Start Date</label>
            <Input
              type="date"
              aria-label="Historical start date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">End Date</label>
            <Input
              type="date"
              aria-label="Historical end date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Dataset Type</label>
            <SelectField
              aria-label="Select historical dataset type"
              value={datasetFilter}
              onChange={(e) => setDatasetFilter(e.target.value as 'reanalysis' | 'measured')}
              className="w-full"
            >
              <option value="reanalysis">ERA5 Climate Reanalysis (Model)</option>
              <option value="measured">GMet SYNOP Archive (Measured)</option>
            </SelectField>
          </div>
        </div>

        {!dateValidation.valid && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{dateValidation.error}</span>
          </div>
        )}
      </Card>

      {/* Historical Chart */}
      <Card className="p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold">
              Temperature & Rainfall Time Series ({targetCoords.name})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {datasetFilter === 'reanalysis'
                ? 'Source: Open-Meteo ERA5 Reanalysis Model'
                : 'Source: Archived Ghana Meteorological Agency SYNOP Observations'}
            </p>
          </div>
          <History className="h-4 w-4 text-sky-600" />
        </div>

        {!dateValidation.valid ? (
          <div className="flex h-64 items-center justify-center text-sm text-amber-700 dark:text-amber-300">
            {dateValidation.error}
          </div>
        ) : isLoading ? (
          <div className="h-72 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : isError ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
            <AlertTriangle className="h-6 w-6 text-rose-500" />
            <p className="text-sm text-rose-700 dark:text-rose-300">
              {error instanceof Error ? error.message : 'Unable to load historical weather data.'}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Query
            </Button>
          </div>
        ) : activeRecords.length > 0 ? (
          <HistoricalClimateChart records={activeRecords} unitSystem={unitSystem} />
        ) : (
          <div className="flex h-64 items-center justify-center text-sm text-slate-500">
            {datasetFilter === 'measured'
              ? 'No archived SYNOP database rows match yet — live stations begin archiving into Cloud SQL as they sync.'
              : 'No historical records available for the selected range.'}
          </div>
        )}
      </Card>

      {/* Monthly Summaries */}
      {monthlySummary.length > 0 && (
        <Card className="p-6">
          <h2 className="mb-4 font-display text-base font-semibold">
            Monthly Rainfall & Temperature Summary (ERA5 Reanalysis)
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {monthlySummary.map((m) => (
              <div
                key={m.month}
                className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="font-mono text-xs font-semibold text-slate-500">{m.month}</div>
                <div className="mt-2 font-mono text-xl font-bold tabular-nums">
                  {formatPrecipitationMm(m.totalRainMm, unitSystem)}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Mean Max: {formatTempValue(m.avgMaxC, unitSystem)} · Mean Min:{' '}
                  {formatTempValue(m.avgMinC, unitSystem)}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
