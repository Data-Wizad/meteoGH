'use client';

import React, { useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  Gauge,
  Radio,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
} from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card } from '@/components/ui/primitives.tsx';
import {
  HourlyRainfallChart,
  HourlyTemperatureChart,
  RegionalComparisonBarChart,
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
  NearestStationResult,
  ProviderStatus,
  WeatherAlertItem,
} from '@/lib/weather/types.ts';

const GhanaWeatherMap = dynamic(
  () => import('@/components/map/ghana-weather-map.tsx').then((m) => m.GhanaWeatherMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[420px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading interactive Ghana GIS map...
      </div>
    ),
  }
);

interface CurrentBundleResponse {
  locationName: string;
  regionName: string;
  nearestStationAnalysis: NearestStationResult;
  current: CurrentConditions;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  airQuality?: AirQualitySummary | null;
  providers: ProviderStatus[];
  activeSupplementaryProvider?: 'open-meteo' | 'met-no' | 'wttr' | '7timer' | 'openweathermap';
}

export function OverviewDashboard() {
  const { activeLocation, unitSystem, supplementaryProvider, saveLocationItem } = useWeatherApp();

  const { data: weatherBundle, isLoading, isError, refetch } = useQuery<CurrentBundleResponse>({
    queryKey: [
      'current-weather',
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
      const res = await fetch(`/api/weather/current?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load weather bundle');
      return res.json();
    },
    staleTime: 60000,
  });

  const { data: regionsData } = useQuery<{
    regions: Array<{
      regionName: string;
      avgTempC: number | null;
      avgHumidityPct: number | null;
      totalPrecipMm: number | null;
      maxWindMs: number | null;
      stationCount: number;
      reportingCount: number;
    }>;
  }>({
    queryKey: ['regional-summaries'],
    queryFn: async () => {
      const res = await fetch('/api/weather/regions');
      if (!res.ok) throw new Error('Failed to load regional summaries');
      return res.json();
    },
    staleTime: 60000,
  });

  const { data: alertsData } = useQuery<{
    officialGmetAlerts: WeatherAlertItem[];
    informationalAdvisories: WeatherAlertItem[];
  }>({
    queryKey: ['weather-alerts'],
    queryFn: async () => {
      const res = await fetch('/api/weather/alerts');
      if (!res.ok) throw new Error('Failed to load alerts');
      return res.json();
    },
    staleTime: 60000,
  });

  const nearest = weatherBundle?.nearestStationAnalysis;
  const selectedStation = nearest?.selectedStation ?? nearest?.nearestStation ?? null;
  const officialObs = selectedStation?.observation ?? null;
  const modelCurrent = weatherBundle?.current ?? null;

  // Prefer verified GMet SYNOP temperature/humidity/pressure/wind when station is suitable;
  // clearly attribute source!
  const useOfficialPrimary = Boolean(nearest?.selectedStation && officialObs && !nearest?.shouldFallbackToForecast);
  const primaryTempC = useOfficialPrimary
    ? officialObs?.temperatureC ?? modelCurrent?.temperatureC
    : modelCurrent?.temperatureC;
  const primaryFeelsLikeC = useOfficialPrimary
    ? officialObs?.apparentTempC ?? modelCurrent?.apparentTempC
    : modelCurrent?.apparentTempC;
  const primaryHumidity = useOfficialPrimary
    ? officialObs?.relativeHumidityPct ?? modelCurrent?.relativeHumidityPct
    : modelCurrent?.relativeHumidityPct;
  const primaryPressure = useOfficialPrimary
    ? officialObs?.pressureHpa ?? modelCurrent?.pressureHpa
    : modelCurrent?.pressureHpa;
  const primaryWindKmh = useOfficialPrimary
    ? officialObs?.windSpeedMs !== null && officialObs?.windSpeedMs !== undefined
      ? officialObs.windSpeedMs * 3.6
      : modelCurrent?.windSpeedKmh
    : modelCurrent?.windSpeedKmh;
  const primaryWindDir = useOfficialPrimary
    ? officialObs?.windDirectionDeg ?? modelCurrent?.windDirectionDeg
    : modelCurrent?.windDirectionDeg;
  const primaryRainMm = useOfficialPrimary
    ? officialObs?.precipitationMm ?? modelCurrent?.precipitationMm
    : modelCurrent?.precipitationMm;

  const activeAlertsCount = useMemo(() => {
    if (!alertsData) return 0;
    return (
      alertsData.officialGmetAlerts.filter((a) => a.isActive).length +
      alertsData.informationalAdvisories.filter((a) => a.isActive).length
    );
  }, [alertsData]);

  if (isError) {
    return (
      <Card className="p-8 text-center">
        <h2 className="font-display text-lg font-semibold">Telemetry Feed Temporarily Unavailable</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Unable to retrieve current weather telemetry for {activeLocation.name}.
        </p>
        <Button onClick={() => refetch()} className="mt-4">
          Retry Connection
        </Button>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      {/* Top Hero Atmospheric Section */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#081C3A] via-[#0E2F5E] to-[#15488A] p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium tracking-wide text-sky-200/90">
                {weatherBundle?.regionName || activeLocation.regionName} ·{' '}
                <span className="font-mono tabular-nums">
                  {activeLocation.latitude.toFixed(4)}°, {activeLocation.longitude.toFixed(4)}°
                </span>
              </p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl">
                {activeLocation.name}
              </h1>
              <p className="mt-1 text-sm text-sky-100/90">
                {modelCurrent?.conditionLabel || 'Loading meteorological conditions...'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  saveLocationItem({
                    name: activeLocation.name,
                    regionName: weatherBundle?.regionName || activeLocation.regionName,
                    latitude: activeLocation.latitude,
                    longitude: activeLocation.longitude,
                    nearestWigosId: selectedStation?.station.wigosId ?? null,
                  })
                }
              >
                <Bookmark className="h-3.5 w-3.5" />
                Save Location
              </Button>
            </div>
          </div>

          <div className="mt-8 space-y-5">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <div className="font-display text-5xl font-bold tracking-tight font-mono tabular-nums sm:text-6xl whitespace-nowrap">
                {isLoading ? '—' : formatTempValue(primaryTempC, unitSystem)}
              </div>
              <div className="text-sm text-sky-100/90 space-y-0.5 whitespace-nowrap">
                <div>
                  Feels like{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatTempValue(primaryFeelsLikeC, unitSystem)}
                  </span>
                </div>
                {weatherBundle?.daily[0] && (
                  <div className="font-mono text-xs text-sky-200/85 tabular-nums">
                    H: {formatTempValue(weatherBundle.daily[0].tempMaxC, unitSystem)} · L:{' '}
                    {formatTempValue(weatherBundle.daily[0].tempMinC, unitSystem)}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs backdrop-blur-xs">
              <div className="font-semibold text-white">
                {useOfficialPrimary
                  ? 'Primary Source: GMet WIS 2.0 SYNOP Observation'
                  : `Primary Source: ${modelCurrent?.source || 'Open-Meteo Numerical Forecast Model'}`}
              </div>
              <div className="mt-1 text-sky-100/85">
                {useOfficialPrimary && officialObs
                  ? `${selectedStation?.station.name} (${selectedStation?.distanceKm} km) · Observed ${new Date(
                      officialObs.reportTime
                    )
                      .toUTCString()
                      .slice(5, 22)} (${officialObs.freshness.label})`
                  : nearest?.fallbackReason ||
                    `Model run ${modelCurrent?.observationTime || 'current'} · Supplementary forecast`}
              </div>
            </div>
          </div>
        </div>

        {/* Nearest GMet Station Diagnostic Card */}
        <Card className="lg:col-span-4 flex flex-col justify-between p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">Nearest GMet Station</h2>
              <Radio className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {nearest?.algorithm || 'Haversine (R = 6371 km)'}
            </p>

            {isLoading ? (
              <div className="mt-6 space-y-3">
                <div className="h-5 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-20 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ) : selectedStation ? (
              <div className="mt-4 space-y-3">
                <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {selectedStation.station.name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {selectedStation.station.regionName} · WIGOS {selectedStation.station.wigosId}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Haversine Distance</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {selectedStation.distanceKm} km {selectedStation.compassDirection}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Station Status</dt>
                    <dd className="mt-0.5 font-medium capitalize">
                      {selectedStation.station.status}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Station Temp</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatTempValue(officialObs?.temperatureC, unitSystem)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Data Completeness</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {officialObs ? `${Math.round(officialObs.completenessScore * 100)}%` : '0%'}
                    </dd>
                  </div>
                </dl>

                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {selectedStation.reason}
                </p>
              </div>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                No operational station found in range. Using Open-Meteo coordinate forecast.
              </p>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <Link
              href="/stations"
              className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              Inspect all 37 stations
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/explorer"
              className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Live SYNOP Feed
            </Link>
          </div>
        </Card>
      </section>

      {/* Current Parameters Grid (8 Meteorological Telemetry Metrics in 2 balanced rows of 4) */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          {
            label: 'Humidity',
            value:
              primaryHumidity !== null && primaryHumidity !== undefined
                ? `${Math.round(primaryHumidity)}%`
                : '—',
            icon: Droplets,
          },
          {
            label: 'Wind Speed',
            value: formatWindSpeedKmh(primaryWindKmh, unitSystem),
            icon: Wind,
          },
          {
            label: 'Wind Direction',
            value:
              primaryWindDir !== null && primaryWindDir !== undefined
                ? `${Math.round(primaryWindDir)}° ${degreesToCompass(primaryWindDir)}`
                : '—',
            icon: Compass,
          },
          {
            label: 'Pressure',
            value:
              primaryPressure !== null && primaryPressure !== undefined
                ? `${primaryPressure.toFixed(1)} hPa`
                : '—',
            icon: Gauge,
          },
          {
            label: 'Rainfall',
            value: formatPrecipitationMm(primaryRainMm, unitSystem),
            icon: CloudRain,
          },
          {
            label: 'UV Index',
            value:
              modelCurrent?.uvIndex !== null && modelCurrent?.uvIndex !== undefined
                ? modelCurrent.uvIndex.toFixed(1)
                : '—',
            icon: Sun,
          },
          {
            label: 'Visibility',
            value:
              modelCurrent?.visibilityKm !== null && modelCurrent?.visibilityKm !== undefined
                ? `${modelCurrent.visibilityKm} km`
                : '—',
            icon: Eye,
          },
          {
            label: 'Sunrise / Sunset',
            value:
              modelCurrent?.sunrise && modelCurrent?.sunset
                ? `${modelCurrent.sunrise.slice(11, 16)} / ${modelCurrent.sunset.slice(11, 16)}`
                : '—',
            icon: Sunrise,
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <Card key={metric.label} className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{metric.label}</span>
                <Icon className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="mt-2 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                {isLoading ? '—' : metric.value}
              </div>
            </Card>
          );
        })}
      </section>

      {/* Hourly Forecast & Alerts Strip */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8 p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                24-Hour Temperature & Apparent Heat Curve
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {weatherBundle?.activeSupplementaryProvider === 'met-no'
                  ? 'MET Norway Locationforecast 2.0 (ECMWF) forecast'
                  : weatherBundle?.activeSupplementaryProvider === 'wttr'
                  ? 'Wttr.in 3-hourly global forecast'
                  : weatherBundle?.activeSupplementaryProvider === '7timer'
                  ? '7Timer! NOAA/GFS 3-hourly civil forecast'
                  : weatherBundle?.activeSupplementaryProvider === 'openweathermap'
                  ? 'OpenWeatherMap 3-hourly forecast'
                  : 'Open-Meteo hourly numerical forecast'}{' '}
                for {activeLocation.name} (Africa/Accra GMT)
              </p>
            </div>
            <Link
              href="/forecast"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              Full 7-day forecast
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {weatherBundle?.hourly.length ? (
            <HourlyTemperatureChart data={weatherBundle.hourly} unitSystem={unitSystem} />
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              {isLoading ? 'Loading hourly temperature curve...' : 'Hourly forecast unavailable.'}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4 flex flex-col justify-between p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">Weather Warning Center</h2>
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Official GMet warnings vs automated SYNOP threshold advisories ({activeAlertsCount} active)
            </p>

            <div className="mt-4 space-y-3">
              {alertsData &&
              alertsData.officialGmetAlerts.length === 0 &&
              alertsData.informationalAdvisories.length === 0 ? (
                <div className="rounded-lg border border-slate-200 p-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  No active severe weather warnings or threshold advisories across Ghana at this time.
                </div>
              ) : (
                [
                  ...(alertsData?.officialGmetAlerts ?? []),
                  ...(alertsData?.informationalAdvisories ?? []),
                ]
                  .slice(0, 3)
                  .map((alert) => (
                    <div
                      key={alert.id}
                      className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase ${
                            alert.severity === 'emergency' || alert.severity === 'warning'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {alert.severity}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {alert.isOfficialGmet ? 'Official GMet' : 'Informational Advisory'}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                        {alert.title}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Regions: {alert.affectedRegions.join(', ')}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
            <Link
              href="/alerts"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              Open Warning & Advisory Center
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      </section>

      {/* Interactive Ghana Map & Hourly Rainfall */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                Interactive Ghana Meteorological Map
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All 16 administrative regions and 37 GMet SYNOP stations
              </p>
            </div>
            <Link
              href="/map"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              Expand Full Map
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <GhanaWeatherMap
            heightClass="h-[400px]"
            nearestStationWigosId={selectedStation?.station.wigosId ?? null}
          />
        </Card>

        <Card className="lg:col-span-5 flex flex-col justify-between p-6">
          <div>
            <h2 className="font-display text-base font-semibold">
              24-Hour Rainfall & Precipitation Probability
            </h2>
            <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
              Projected rainfall accumulation (mm) and convective probability (%)
            </p>
            {weatherBundle?.hourly.length ? (
              <HourlyRainfallChart data={weatherBundle.hourly} />
            ) : (
              <div className="flex h-64 items-center justify-center text-xs text-slate-500">
                Loading rainfall projection...
              </div>
            )}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Thermometer className="h-3.5 w-3.5" />
                7-Day Outlook
              </span>
              <span className="inline-flex items-center gap-2">
                <Sunset className="h-3.5 w-3.5" />
                {modelCurrent?.sunset ? `Sunset ${modelCurrent.sunset.slice(11, 16)} GMT` : ''}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1.5 text-center">
              {(weatherBundle?.daily ?? []).slice(0, 7).map((d) => (
                <div
                  key={d.date}
                  className="rounded-lg border border-slate-200 px-1 py-2 text-[11px] dark:border-slate-800"
                >
                  <div className="font-medium text-slate-600 dark:text-slate-300">
                    {new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-GB', {
                      weekday: 'short',
                    })}
                  </div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {formatTempValue(d.tempMaxC, unitSystem).replace(/°[CF]/, '°')}
                  </div>
                  <div className="font-mono text-slate-400 tabular-nums">
                    {formatTempValue(d.tempMinC, unitSystem).replace(/°[CF]/, '°')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </section>

      {/* Regional Comparison Summary */}
      <Card className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">
              Regional SYNOP Temperature Comparison Across Ghana
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aggregated from verified GMet WIS 2.0 station reports across reporting regions
            </p>
          </div>
          <Link
            href="/analytics"
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
          >
            Explore Full Analytics
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {regionsData?.regions?.length ? (
          <RegionalComparisonBarChart
            regions={regionsData.regions}
            metric="temperature"
            unitSystem={unitSystem}
          />
        ) : (
          <div className="flex h-64 items-center justify-center text-xs text-slate-500">
            Loading regional comparison...
          </div>
        )}
      </Card>

      {/* Modular Data Provider Status */}
      {weatherBundle?.providers && weatherBundle.providers.length > 0 && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {weatherBundle.providers.map((p) => {
            const aq = weatherBundle.airQuality;
            return (
              <Card key={p.providerKey} className="p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {p.name}
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap font-medium capitalize ${
                      p.status === 'connected'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : p.status === 'degraded'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {p.isOfficial
                    ? 'Official WMO WIGOS SYNOP observations'
                    : p.providerKey === 'met_no_locationforecast'
                    ? 'Public ECMWF/MET Norway global forecast (key-free)'
                    : p.providerKey === 'wttr_in'
                    ? 'Public 3-day global forecast & astronomy feed (key-free)'
                    : p.providerKey === 'seventimer_gfs'
                    ? 'Public NOAA/GFS 8-day civil forecast (key-free)'
                    : p.providerKey === 'openweathermap'
                    ? 'Optional keyed current & 5-day forecast'
                    : p.providerKey === 'open_meteo_air_quality'
                    ? aq
                      ? `${aq.aqiLabel} · Dust ${aq.dustUgM3 ?? 0} μg/m³ · PM2.5 ${aq.pm25 ?? '—'}`
                      : 'CAMS PM2.5, PM10 & Harmattan dust index (key-free)'
                    : 'ECMWF/GFS coordinate forecast & fallback (key-free)'}
                </p>
              </Card>
            );
          })}
        </section>
      )}
    </div>
  );
}
