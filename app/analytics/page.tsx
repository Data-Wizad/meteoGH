'use client';

import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, BarChart3, Download, RefreshCw } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, SelectField } from '@/components/ui/primitives.tsx';
import {
  HourlyRainfallChart,
  HourlyTemperatureChart,
  HumidityTrendChart,
  RegionalComparisonBarChart,
  SevenDayComparisonChart,
  WindAndPressureChart,
} from '@/components/charts/weather-charts.tsx';
import { sanitizeDownloadFilename } from '@/lib/security/sanitize.ts';
import { GHANA_16_REGIONS, GMET_WIS2_CATALOG_FALLBACK } from '@/lib/weather/ghana-data.ts';
import { downloadCsvFile } from '@/lib/weather/download.ts';
import { buildRegionalComparisonView } from '@/lib/weather/regional-comparison.ts';
import type {
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  WeatherObservation,
} from '@/lib/weather/types.ts';

interface AnalyticsResponse {
  locationName: string;
  regionName: string;
  currentConditions?: CurrentConditions;
  hourlyForecast: HourlyForecastPoint[];
  dailyForecast: DailyForecastPoint[];
  regionalSummaries: Array<{
    regionName: string;
    avgTempC: number | null;
    avgHumidityPct: number | null;
    totalPrecipMm: number | null;
    maxWindMs: number | null;
    reportingCount?: number;
    stationCount?: number;
  }>;
  stationObservations: WeatherObservation[];
  selectedStationHistory: WeatherObservation[];
  selectedStationWigos: string | null;
}

export default function WeatherAnalyticsPage() {
  const { activeLocation, setActiveLocation, unitSystem } = useWeatherApp();
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [selectedWigos, setSelectedWigos] = useState<string>('auto');
  const [regionalMetric, setRegionalMetric] = useState<
    'temperature' | 'humidity' | 'rainfall' | 'wind'
  >('temperature');
  const [intervalHours, setIntervalHours] = useState<number>(24);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<AnalyticsResponse>({
    queryKey: [
      'analytics-suite',
      activeLocation.latitude,
      activeLocation.longitude,
      selectedWigos,
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(activeLocation.latitude),
        lon: String(activeLocation.longitude),
        name: activeLocation.name,
        ...(selectedWigos !== 'auto' ? { wigosId: selectedWigos } : {}),
      });
      const res = await fetch(`/api/weather/analytics?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load analytics');
      return res.json();
    },
  });

  const stationObservations = data?.stationObservations;
  const selectedStationObs = useMemo(() => {
    if (selectedWigos === 'auto' || !stationObservations) return null;
    return stationObservations.find((o) => o.wigosId === selectedWigos) ?? null;
  }, [stationObservations, selectedWigos]);

  const regionalComparison = useMemo(
    () =>
      buildRegionalComparisonView({
        regionalSummaries: data?.regionalSummaries ?? [],
        selectedRegion,
        metric: regionalMetric,
        unitSystem,
        currentConditions: data?.currentConditions,
        selectedStationObs,
      }),
    [
      data?.currentConditions,
      data?.regionalSummaries,
      regionalMetric,
      selectedRegion,
      selectedStationObs,
      unitSystem,
    ]
  );

  const slicedHourly = useMemo(
    () => (data?.hourlyForecast ?? []).slice(0, intervalHours),
    [data?.hourlyForecast, intervalHours]
  );

  const handleExportCsv = () => {
    if (!data) return;
    downloadCsvFile(
      sanitizeDownloadFilename(
        `meteogh-analytics-${activeLocation.name.toLowerCase().replace(/\s+/g, '-')}.csv`
      ),
      slicedHourly.map((h) => ({ ...h }))
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Weather Analytics · {activeLocation.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Interactive meteorological parameter analytics combining GMet WIS 2.0 regional telemetry
            and Open-Meteo numerical models.
          </p>
        </div>

        <Button size="sm" onClick={handleExportCsv} disabled={slicedHourly.length === 0}>
          <Download className="h-4 w-4" />
          Download Filtered CSV
        </Button>
      </div>

      {/* Filters Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Region Filter</label>
            <SelectField
              aria-label="Filter analytics by region"
              value={selectedRegion}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedRegion(val);
                if (val !== 'all' && selectedWigos !== 'auto') {
                  const currentStn = GMET_WIS2_CATALOG_FALLBACK.find(
                    (s) => s.wigosId === selectedWigos
                  );
                  if (currentStn && currentStn.regionName !== val) {
                    setSelectedWigos('auto');
                  }
                }
                const reg = GHANA_16_REGIONS.find((r) => r.name === val);
                if (reg) {
                  setActiveLocation({
                    name: reg.capital,
                    regionName: reg.name,
                    latitude: reg.centroidLat,
                    longitude: reg.centroidLon,
                    source: 'search',
                  });
                }
              }}
              className="w-full"
            >
              <option value="all">All 16 Regions</option>
              {GHANA_16_REGIONS.map((r) => (
                <option key={r.isoCode} value={r.name}>
                  {r.name}
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">GMet Station</label>
            <SelectField
              aria-label="Filter analytics by weather station"
              value={selectedWigos}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedWigos(val);
                if (val !== 'auto') {
                  const stn = GMET_WIS2_CATALOG_FALLBACK.find((s) => s.wigosId === val);
                  if (stn) {
                    setActiveLocation({
                      name: stn.name,
                      regionName: stn.regionName,
                      latitude: stn.latitude,
                      longitude: stn.longitude,
                      source: 'search',
                    });
                  }
                }
              }}
              className="w-full"
            >
              <option value="auto">Nearest Suitable Station (Auto)</option>
              {GMET_WIS2_CATALOG_FALLBACK.map((s) => (
                <option key={s.wigosId} value={s.wigosId}>
                  {s.name} ({s.regionName.replace(' Region', '')})
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Regional Comparison Metric
            </label>
            <SelectField
              aria-label="Select regional comparison metric"
              value={regionalMetric}
              onChange={(e) =>
                setRegionalMetric(
                  e.target.value as 'temperature' | 'humidity' | 'rainfall' | 'wind'
                )
              }
              className="w-full"
            >
              <option value="temperature">Temperature</option>
              <option value="humidity">Relative Humidity</option>
              <option value="rainfall">Precipitation</option>
              <option value="wind">Wind Speed</option>
            </SelectField>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Hourly Horizon
            </label>
            <SelectField
              aria-label="Select hourly horizon"
              value={String(intervalHours)}
              onChange={(e) => setIntervalHours(Number(e.target.value))}
              className="w-full"
            >
              <option value="12">Next 12 Hours</option>
              <option value="24">Next 24 Hours</option>
              <option value="48">Next 48 Hours</option>
            </SelectField>
          </div>
        </div>
      </Card>

      {isLoading && !data ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="h-80 animate-pulse p-6" />
          ))}
        </div>
      ) : isError ? (
        <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <AlertTriangle className="h-6 w-6 text-rose-500" />
          <p className="text-sm text-rose-700 dark:text-rose-300">
            {error instanceof Error ? error.message : 'Unable to load meteorological analytics.'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Analytics
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <h2 className="mb-1 font-display text-base font-semibold">
                Temperature & Heat Index Trend
              </h2>
              <p className="mb-4 text-xs text-slate-500">Open-Meteo Numerical Model</p>
              <HourlyTemperatureChart data={slicedHourly} unitSystem={unitSystem} />
            </Card>

            <Card className="p-6">
              <h2 className="mb-1 font-display text-base font-semibold">
                Hourly Rainfall & Probability
              </h2>
              <p className="mb-4 text-xs text-slate-500">Open-Meteo Numerical Model</p>
              <HourlyRainfallChart data={slicedHourly} />
            </Card>

            <Card className="p-6">
              <h2 className="mb-1 font-display text-base font-semibold">
                Wind Velocity & Atmospheric Pressure
              </h2>
              <p className="mb-4 text-xs text-slate-500">Surface wind speed and hPa trends</p>
              <WindAndPressureChart data={slicedHourly} />
            </Card>

            <Card className="p-6">
              <h2 className="mb-1 font-display text-base font-semibold">
                Relative Humidity & Cloud Cover
              </h2>
              <p className="mb-4 text-xs text-slate-500">Moisture saturation profile</p>
              <HumidityTrendChart data={slicedHourly} />
            </Card>
          </div>

          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold">
                  Regional Comparison Across Ghana{' '}
                  {selectedRegion === 'all'
                    ? '(GMet SYNOP Network)'
                    : `· ${selectedRegion}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedRegion === 'all'
                    ? 'Measured station aggregates across reporting administrative regions'
                    : regionalComparison.isShowingModelFallback
                    ? 'Latest SYNOP packet lacked this metric — showing Open-Meteo model value alongside national SYNOP average'
                    : 'Selected region SYNOP aggregate compared with national reporting average'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isFetching && (
                  <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
                    Updating...
                  </span>
                )}
                {selectedRegion !== 'all' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedRegion('all')}
                  >
                    Show All 16 Regions
                  </Button>
                )}
                <BarChart3 className="h-4 w-4 text-sky-600" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {regionalComparison.metricSnapshots.map((snap) => {
                const isActive = regionalMetric === snap.key;
                return (
                  <button
                    key={snap.key}
                    type="button"
                    onClick={() => setRegionalMetric(snap.key)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      isActive
                        ? 'border-sky-600 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/30'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {snap.label}
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                      {snap.formattedValue}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] ${
                        snap.isSynop
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-sky-700 dark:text-sky-400'
                      }`}
                    >
                      {snap.sourceLabel}
                    </div>
                  </button>
                );
              })}
            </div>

            <RegionalComparisonBarChart
              bars={regionalComparison.bars}
              metric={regionalMetric}
              unitSystem={unitSystem}
              onResetFilter={
                selectedRegion !== 'all' ? () => setSelectedRegion('all') : undefined
              }
            />
          </Card>

          <Card className="p-6">
            <h2 className="mb-1 font-display text-base font-semibold">
              7-Day Temperature & Daily Rainfall Outlook
            </h2>
            <p className="mb-4 text-xs text-slate-500">Daily summary envelope</p>
            <SevenDayComparisonChart data={data?.dailyForecast ?? []} unitSystem={unitSystem} />
          </Card>
        </>
      )}
    </div>
  );
}
