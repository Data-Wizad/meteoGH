'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { Compass, Crosshair, Navigation, Radio } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card } from '@/components/ui/primitives.tsx';
import { formatTempValue } from '@/lib/weather/haversine.ts';
import type { NearestStationResult, StationWithObservation } from '@/lib/weather/types.ts';

const GhanaWeatherMap = dynamic(
  () => import('@/components/map/ghana-weather-map.tsx').then((m) => m.GhanaWeatherMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[580px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Initializing Ghana GIS layers...
      </div>
    ),
  }
);

export default function InteractiveMapPage() {
  const { activeLocation, detectUserLocation, isLocating, unitSystem } = useWeatherApp();
  const [selectedStation, setSelectedStation] = useState<StationWithObservation | null>(null);

  const { data: nearestResult, isLoading } = useQuery<NearestStationResult>({
    queryKey: ['nearest-station', activeLocation.latitude, activeLocation.longitude],
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(activeLocation.latitude),
        lon: String(activeLocation.longitude),
      });
      const res = await fetch(`/api/weather/stations/nearest?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to run nearest-station query');
      return res.json();
    },
  });

  const bestCandidate = nearestResult?.selectedStation ?? nearestResult?.nearestStation ?? null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Interactive Ghana Weather Map
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Explore all 16 administrative regions, 37 GMet SYNOP stations, and click any point on the
            map to compute Haversine station proximity.
          </p>
        </div>

        <Button onClick={detectUserLocation} disabled={isLocating} size="sm">
          <Crosshair className={`h-4 w-4 ${isLocating ? 'animate-spin' : ''}`} />
          {isLocating ? 'Detecting GPS...' : 'Center on My Location'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8 p-5">
          <GhanaWeatherMap
            heightClass="h-[580px]"
            nearestStationWigosId={bestCandidate?.station.wigosId ?? null}
            onStationSelect={(st) => setSelectedStation(st)}
          />
        </Card>

        <div className="space-y-4 lg:col-span-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">
                Geospatial Nearest Station Lookup
              </h2>
              <Compass className="h-4 w-4 text-sky-600" />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {nearestResult?.algorithm || 'Haversine (R = 6371 km)'}
            </p>

            <div className="mt-4 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Target Coordinate</div>
              <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {activeLocation.name}
              </div>
              <div className="font-mono text-slate-500 tabular-nums">
                {activeLocation.latitude.toFixed(4)}° N, {activeLocation.longitude.toFixed(4)}° E
              </div>
            </div>

            {isLoading ? (
              <div className="mt-4 h-28 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ) : (
              <div className="mt-4 space-y-3">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Top 5 Nearest Stations by Great-Circle Distance
                </div>
                {(nearestResult?.candidates ?? []).slice(0, 5).map((cand, idx) => (
                  <div
                    key={cand.station.wigosId}
                    className={`rounded-lg border p-3 text-xs ${
                      idx === 0
                        ? 'border-sky-300 bg-sky-50/50 dark:border-sky-800 dark:bg-sky-950/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {idx + 1}. {cand.station.name}
                      </span>
                      <span className="font-mono font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                        {cand.distanceKm} km {cand.compassDirection}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span>{cand.station.regionName}</span>
                      <span className="font-mono tabular-nums">
                        {formatTempValue(cand.observation?.temperatureC, unitSystem)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">{cand.reason}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {selectedStation && (
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Selected Station Telemetry</h3>
                <Radio className="h-4 w-4 text-sky-600" />
              </div>
              <div className="mt-2 text-base font-bold">{selectedStation.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {selectedStation.regionName} · WIGOS {selectedStation.wigosId}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  Elevation:{' '}
                  <span className="font-mono font-semibold">
                    {selectedStation.elevationM ?? '—'} m
                  </span>
                </div>
                <div>
                  Barometer:{' '}
                  <span className="font-mono font-semibold">
                    {selectedStation.barometerHeightM ?? '—'} m
                  </span>
                </div>
                <div>
                  Temperature:{' '}
                  <span className="font-mono font-semibold">
                    {formatTempValue(selectedStation.latestObservation?.temperatureC, unitSystem)}
                  </span>
                </div>
                <div>
                  Humidity:{' '}
                  <span className="font-mono font-semibold">
                    {selectedStation.latestObservation?.relativeHumidityPct ?? '—'}%
                  </span>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
