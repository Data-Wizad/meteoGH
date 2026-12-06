'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CloudRain, RefreshCw, Sunrise, Wind } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, SelectField } from '@/components/ui/primitives.tsx';
import {
  HourlyRainfallChart,
  HourlyTemperatureChart,
  SevenDayComparisonChart,
} from '@/components/charts/weather-charts.tsx';
import {
  degreesToCompass,
  formatPrecipitationMm,
  formatTempValue,
  formatWindSpeedKmh,
} from '@/lib/weather/haversine.ts';
import type {
  AirQualitySummary,
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  ProviderStatus,
  SupplementaryForecastProvider,
} from '@/lib/weather/types.ts';

interface ForecastResponse {
  current: CurrentConditions;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  airQuality?: AirQualitySummary | null;
  status: ProviderStatus;
  providers?: ProviderStatus[];
  activeSupplementaryProvider?: 'open-meteo' | 'met-no' | 'wttr' | '7timer' | 'openweathermap';
}

export default function ForecastPage() {
  const { activeLocation, unitSystem, supplementaryProvider, setSupplementaryProvider } =
    useWeatherApp();

  const { data, isLoading, isError, error, refetch } = useQuery<ForecastResponse>({
    queryKey: [
      'forecast-page',
      activeLocation.latitude,
      activeLocation.longitude,
      activeLocation.name,
      supplementaryProvider,
    ],
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(activeLocation.latitude),
        lon: String(activeLocation.longitude),
        name: activeLocation.name,
        provider: supplementaryProvider,
      });
      const res = await fetch(`/api/weather/forecast?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load forecast');
      return res.json();
    },
  });

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Weather Forecast · {activeLocation.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Hourly and multi-day meteorological projection · Source:{' '}
            {data?.activeSupplementaryProvider === 'met-no'
              ? 'MET Norway Locationforecast 2.0 (ECMWF)'
              : data?.activeSupplementaryProvider === 'wttr'
              ? 'Wttr.in Global Weather JSON Feed'
              : data?.activeSupplementaryProvider === '7timer'
              ? '7Timer! NOAA/GFS Civil Model (Key-Free)'
              : data?.activeSupplementaryProvider === 'openweathermap'
              ? 'OpenWeatherMap Current & 5-Day Forecast'
              : 'Open-Meteo ECMWF/GFS Numerical Model'}{' '}
            (supplementary to GMet SYNOP observations)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <SelectField
            aria-label="Forecast provider"
            value={supplementaryProvider}
            onChange={(e) =>
              setSupplementaryProvider(e.target.value as SupplementaryForecastProvider)
            }
          >
            <option value="auto">Auto (Multi-Provider Failover)</option>
            <option value="open-meteo">Open-Meteo (ECMWF/GFS)</option>
            <option value="met-no">MET Norway (ECMWF)</option>
            <option value="wttr">Wttr.in (Global JSON)</option>
            <option value="7timer">7Timer! (NOAA/GFS)</option>
          </SelectField>
        </div>
      </div>

      {isError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              {error instanceof Error ? error.message : 'Unable to reach forecast provider right now.'}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </Card>
      )}

      {data?.airQuality && (
        <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="font-medium text-slate-800 dark:text-slate-200">
            CAMS Air Quality & Harmattan Dust ({activeLocation.name}):{' '}
            <span className="font-semibold text-sky-700 dark:text-sky-400">
              {data.airQuality.aqiLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
            <span>EAQI: {data.airQuality.europeanAqi ?? '—'}</span>
            <span>Harmattan Dust: {data.airQuality.dustUgM3 ?? 0} μg/m³</span>
            <span>PM2.5: {data.airQuality.pm25 ?? '—'} μg/m³</span>
            <span>PM10: {data.airQuality.pm10 ?? '—'} μg/m³</span>
          </div>
        </Card>
      )}

      {/* Multi-Day Forecast Cards */}
      <section
        className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
          (data?.daily?.length ?? 7) <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-7'
        }`}
      >
        {isLoading
          ? Array.from({ length: 7 }).map((_, i) => (
              <Card key={i} className="h-44 animate-pulse p-4" />
            ))
          : (data?.daily ?? []).map((day) => (
              <Card key={day.date} className="flex flex-col justify-between p-4">
                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {new Date(`${day.date}T12:00:00Z`).toLocaleDateString('en-GB', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {day.conditionLabel}
                  </div>
                </div>

                <div className="my-3 flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="text-lg font-bold">
                    {formatTempValue(day.tempMaxC, unitSystem)}
                  </span>
                  <span className="text-xs text-slate-400">
                    / {formatTempValue(day.tempMinC, unitSystem)}
                  </span>
                </div>

                <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1">
                      <CloudRain className="h-3 w-3" />
                      Rain
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatPrecipitationMm(day.precipSumMm, unitSystem)} (
                      {day.precipProbabilityMaxPct ?? 0}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1">
                      <Wind className="h-3 w-3" />
                      Wind
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatWindSpeedKmh(day.windSpeedMaxKmh, unitSystem)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1">
                      <Sunrise className="h-3 w-3" />
                      Sun
                    </span>
                    <span className="font-mono tabular-nums">
                      {day.sunrise?.slice(11, 16) || '—'}–{day.sunset?.slice(11, 16) || '—'}
                    </span>
                  </div>
                </div>
              </Card>
            ))}
      </section>

      {/* Forecast Charts */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-1 font-display text-base font-semibold">
            7-Day Temperature Envelope & Daily Precipitation
          </h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
            Daily minimum/maximum range and expected rainfall totals
          </p>
          {data?.daily.length ? (
            <SevenDayComparisonChart data={data.daily} unitSystem={unitSystem} />
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              Loading 7-day chart...
            </div>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="mb-1 font-display text-base font-semibold">
            24-Hour Temperature & Rainfall Probability
          </h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
            Hourly temperature trajectory for {activeLocation.name}
          </p>
          {data?.hourly.length ? (
            <HourlyTemperatureChart data={data.hourly} unitSystem={unitSystem} />
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              Loading hourly chart...
            </div>
          )}
        </Card>
      </section>

      <Card className="p-6">
        <h2 className="mb-1 font-display text-base font-semibold">
          24-Hour Rainfall & Precipitation Probability
        </h2>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Hourly precipitation volume and probability percentage
        </p>
        {data?.hourly.length ? (
          <HourlyRainfallChart data={data.hourly} />
        ) : (
          <div className="flex h-64 items-center justify-center text-xs text-slate-500">
            Loading rainfall chart...
          </div>
        )}
      </Card>

      {/* Hourly Forecast Table */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold">48-Hour Detailed Forecast Table</h2>
        </div>
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Time (GMT)</th>
                <th className="px-4 py-3 text-right">Temp</th>
                <th className="px-4 py-3 text-right">Feels Like</th>
                <th className="px-4 py-3 text-right">Humidity</th>
                <th className="px-4 py-3 text-right">Precip Prob</th>
                <th className="px-4 py-3 text-right">Rain</th>
                <th className="px-4 py-3 text-right">Wind</th>
                <th className="px-4 py-3 text-right">Pressure</th>
                <th className="px-4 py-3 text-right">UV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.hourly ?? []).map((h) => (
                <tr key={h.time} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 font-mono tabular-nums">
                    {h.time.replace('T', ' ')}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                    {formatTempValue(h.temperatureC, unitSystem)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatTempValue(h.apparentTempC, unitSystem)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {h.relativeHumidityPct ?? '—'}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {h.precipProbabilityPct ?? 0}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatPrecipitationMm(h.precipitationMm, unitSystem)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatWindSpeedKmh(h.windSpeedKmh, unitSystem)}{' '}
                    {degreesToCompass(h.windDirectionDeg)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {h.pressureHpa ? `${h.pressureHpa.toFixed(1)} hPa` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {h.uvIndex !== null ? h.uvIndex.toFixed(1) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
