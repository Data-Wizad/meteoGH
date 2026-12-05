'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download } from 'lucide-react';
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
import { GHANA_16_REGIONS, GMET_WIS2_CATALOG_FALLBACK } from '@/lib/weather/ghana-data.ts';
import { downloadCsvFile } from '@/lib/weather/download.ts';
import type {
  DailyForecastPoint,
  HourlyForecastPoint,
  WeatherObservation,
} from '@/lib/weather/types.ts';

interface AnalyticsResponse {
  locationName: string;
  regionName: string;
  hourlyForecast: HourlyForecastPoint[];
  dailyForecast: DailyForecastPoint[];
  regionalSummaries: Array<{
    regionName: string;
    avgTempC: number | null;
    avgHumidityPct: number | null;
    totalPrecipMm: number | null;
    maxWindMs: number | null;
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

  const { data, isLoading } = useQuery<AnalyticsResponse>({
    queryKey: [
      'analytics-suite',
      activeLocation.latitude,
      activeLocation.longitude,
      selectedWigos,
    ],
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

  const filteredRegions = useMemo(() => {
    const list = data?.regionalSummaries ?? [];
    if (selectedRegion === 'all') return list;
    return list.filter((r) => r.regionName === selectedRegion);
  }, [data?.regionalSummaries, selectedRegion]);

  const slicedHourly = useMemo(
    () => (data?.hourlyForecast ?? []).slice(0, intervalHours),
    [data?.hourlyForecast, intervalHours]
  );

  const handleExportCsv = () => {
    if (!data) return;
    downloadCsvFile(
      `meteogh-analytics-${activeLocation.name.toLowerCase().replace(/\s+/g, '-')}.csv`,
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
              onChange={(e) => setSelectedWigos(e.target.value)}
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

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="h-80 animate-pulse p-6" />
          ))}
        </div>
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

          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold">
                  Regional Comparison Across Ghana (GMet SYNOP Network)
                </h2>
                <p className="text-xs text-slate-500">
                  Measured station aggregates across reporting administrative regions
                </p>
              </div>
              <BarChart3 className="h-4 w-4 text-sky-600" />
            </div>
            <RegionalComparisonBarChart
              regions={filteredRegions}
              metric={regionalMetric}
              unitSystem={unitSystem}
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
