'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, MapPin, RefreshCw, Search, Star } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';
import {
  degreesToCompass,
  formatPrecipitationMm,
  formatTempValue,
  formatWindSpeedKmh,
} from '@/lib/weather/haversine.ts';
import type { StationWithObservation, WeatherObservation } from '@/lib/weather/types.ts';

interface StationDirectoryItem extends StationWithObservation {
  distanceKm: number;
  recentHistory: WeatherObservation[];
}

export default function WeatherStationsPage() {
  const {
    activeLocation,
    setActiveLocation,
    unitSystem,
    favoriteStationIds,
    toggleFavoriteStation,
  } = useWeatherApp();

  const [queryText, setQueryText] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedWigosId, setSelectedWigosId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<{ stations: StationDirectoryItem[] }>({
    queryKey: ['stations-directory', activeLocation.latitude, activeLocation.longitude],
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(activeLocation.latitude),
        lon: String(activeLocation.longitude),
      });
      const res = await fetch(`/api/weather/stations?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load stations');
      return res.json();
    },
  });

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return (data?.stations ?? []).filter((s) => {
      if (onlyFavorites && !favoriteStationIds.includes(s.wigosId)) return false;
      if (regionFilter !== 'all' && s.regionName !== regionFilter) return false;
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
  }, [data?.stations, favoriteStationIds, onlyFavorites, queryText, regionFilter]);

  const activeStation =
    filtered.find((s) => s.wigosId === selectedWigosId) ?? filtered[0] ?? null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          GMet Weather Station Network
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Verified WMO WIGOS synoptic & automatic weather stations operated by the Ghana
          Meteorological Agency across all 16 regions.
        </p>
      </div>

      {isError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              {error instanceof Error ? error.message : 'Unable to load GMet station directory.'}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </Card>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search weather stations"
              placeholder="Search station name, WIGOS identifier, or region..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              className="pl-9"
            />
          </div>

          <SelectField
            aria-label="Filter stations by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
          >
            <option value="all">All Regions</option>
            {GHANA_16_REGIONS.map((r) => (
              <option key={r.isoCode} value={r.name}>
                {r.name}
              </option>
            ))}
          </SelectField>

          <Button
            variant={onlyFavorites ? 'default' : 'outline'}
            size="sm"
            onClick={() => setOnlyFavorites((prev) => !prev)}
          >
            <Star className={`h-4 w-4 ${onlyFavorites ? 'fill-current' : ''}`} />
            Favorites ({favoriteStationIds.length})
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Station Cards Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="h-44 animate-pulse p-5" />
            ))
          ) : filtered.length === 0 ? (
            <Card className="col-span-full p-8 text-center text-sm text-slate-500">
              No stations match the active filter.
            </Card>
          ) : (
            filtered.map((s) => {
              const isFav = favoriteStationIds.includes(s.wigosId);
              const isSelected = activeStation?.wigosId === s.wigosId;
              const obs = s.latestObservation;
              return (
                <Card
                  key={s.wigosId}
                  className={`p-5 transition-colors ${
                    isSelected ? 'border-sky-500 dark:border-sky-500' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedWigosId(s.wigosId)}
                        className="text-left font-display text-base font-bold text-slate-900 hover:text-sky-700 dark:text-white dark:hover:text-sky-400"
                      >
                        {s.name}
                      </button>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {s.regionName} · <span className="font-mono">{s.wigosId}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={`Toggle favorite for ${s.name}`}
                      onClick={() => toggleFavoriteStation(s.wigosId, s.name)}
                      className={`rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        isFav ? 'text-amber-500' : 'text-slate-400'
                      }`}
                    >
                      <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <div>
                      <div className="text-slate-500">Temp</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {formatTempValue(obs?.temperatureC, unitSystem)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Distance</div>
                      <div className="font-mono font-semibold tabular-nums">{s.distanceKm} km</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Status</div>
                      <div className="font-medium capitalize">{s.status}</div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {obs ? obs.freshness.label : 'No recent report'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWigosId(s.wigosId);
                        setActiveLocation({
                          name: s.name,
                          regionName: s.regionName,
                          latitude: s.latitude,
                          longitude: s.longitude,
                          source: 'search',
                        });
                      }}
                      className="font-medium text-sky-700 hover:underline dark:text-sky-400"
                    >
                      Set Active Location
                    </button>
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Station Detail Inspector */}
        <Card className="lg:col-span-4 h-fit p-6">
          {activeStation ? (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-sky-700 dark:text-sky-400">
                  Station Metadata & SYNOP Log
                </div>
                <h2 className="mt-1 font-display text-xl font-bold">{activeStation.name}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeStation.regionName} · {activeStation.facilityType}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                <div>
                  <dt className="text-slate-500">WIGOS ID</dt>
                  <dd className="font-mono font-semibold">{activeStation.wigosId}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Coordinates</dt>
                  <dd className="font-mono tabular-nums">
                    {activeStation.latitude.toFixed(3)}°, {activeStation.longitude.toFixed(3)}°
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Elevation</dt>
                  <dd className="font-mono tabular-nums">{activeStation.elevationM ?? '—'} m</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Barometer Height</dt>
                  <dd className="font-mono tabular-nums">
                    {activeStation.barometerHeightM ?? '—'} m
                  </dd>
                </div>
              </dl>

              {activeStation.latestObservation && (
                <div className="space-y-2 text-xs">
                  <div className="font-semibold">Latest SYNOP Observation</div>
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div>
                      Temp:{' '}
                      <strong className="font-mono">
                        {formatTempValue(activeStation.latestObservation.temperatureC, unitSystem)}
                      </strong>
                    </div>
                    <div>
                      RH:{' '}
                      <strong className="font-mono">
                        {activeStation.latestObservation.relativeHumidityPct ?? '—'}%
                      </strong>
                    </div>
                    <div>
                      Wind:{' '}
                      <strong className="font-mono">
                        {activeStation.latestObservation.windSpeedMs !== null
                          ? `${formatWindSpeedKmh(
                              activeStation.latestObservation.windSpeedMs * 3.6,
                              unitSystem
                            )} ${degreesToCompass(activeStation.latestObservation.windDirectionDeg)}`
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      Rain:{' '}
                      <strong className="font-mono">
                        {formatPrecipitationMm(
                          activeStation.latestObservation.precipitationMm,
                          unitSystem
                        )}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {activeStation.recentHistory.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-semibold">Recent SYNOP Transmissions</div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                    {activeStation.recentHistory.slice(0, 8).map((obs) => (
                      <div
                        key={obs.reportTime}
                        className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5 dark:border-slate-800"
                      >
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {obs.reportTime.slice(0, 16).replace('T', ' ')}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatTempValue(obs.temperatureC, unitSystem)} ·{' '}
                          {obs.relativeHumidityPct ?? '—'}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeStation.oscarUrl && (
                <a
                  href={activeStation.oscarUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  WMO OSCAR Surface Station Record
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Select a station to inspect telemetry.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
