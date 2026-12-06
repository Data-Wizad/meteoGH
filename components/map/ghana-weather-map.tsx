'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Layers, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { escapeHtml } from '@/lib/security/sanitize.ts';
import {
  degreesToCompass,
  formatPrecipitationMm,
  formatTempValue,
  formatWindSpeedKmh,
} from '@/lib/weather/haversine.ts';
import type {
  StationWithObservation,
  WeatherAlertItem,
  WeatherLayer,
} from '@/lib/weather/types.ts';

interface MapLayersResponse {
  regionsGeoJson: GeoJSON.FeatureCollection;
  stations: StationWithObservation[];
  regionalSummaries: Array<{
    regionName: string;
    avgTempC: number | null;
    avgHumidityPct: number | null;
    maxWindMs: number | null;
    totalPrecipMm: number | null;
    avgPressureHpa: number | null;
    stationCount: number;
    reportingCount: number;
  }>;
  alerts: WeatherAlertItem[];
  generatedAt: string;
}

const LAYER_OPTIONS: Array<{ id: WeatherLayer; label: string }> = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'rainfall', label: 'Rainfall' },
  { id: 'wind', label: 'Wind' },
  { id: 'humidity', label: 'Humidity' },
  { id: 'pressure', label: 'Pressure' },
  { id: 'alerts', label: 'Warning Zones' },
];

function getLayerColor(layer: WeatherLayer, value: number | null | undefined, alertSeverity?: string | null): string {
  if (layer === 'alerts') {
    if (alertSeverity === 'emergency') return '#dc2626';
    if (alertSeverity === 'warning') return '#ea580c';
    if (alertSeverity === 'watch') return '#d97706';
    if (alertSeverity === 'advisory') return '#0284c7';
    return '#64748b';
  }
  if (value === null || value === undefined || !Number.isFinite(value)) return '#94a3b8';

  if (layer === 'temperature') {
    if (value >= 35) return '#dc2626';
    if (value >= 31) return '#f97316';
    if (value >= 27) return '#eab308';
    if (value >= 23) return '#0ea5e9';
    return '#2563eb';
  }
  if (layer === 'rainfall') {
    if (value >= 20) return '#1e3a8a';
    if (value >= 10) return '#1d4ed8';
    if (value >= 2) return '#0284c7';
    if (value > 0) return '#38bdf8';
    return '#64748b';
  }
  if (layer === 'wind') {
    if (value >= 10) return '#dc2626';
    if (value >= 6) return '#f59e0b';
    if (value >= 3) return '#0ea5e9';
    return '#14b8a6';
  }
  if (layer === 'humidity') {
    if (value >= 85) return '#0369a1';
    if (value >= 65) return '#0ea5e9';
    if (value >= 40) return '#10b981';
    return '#f59e0b';
  }
  if (layer === 'pressure') {
    if (value >= 1014) return '#0f766e';
    if (value >= 1008) return '#0284c7';
    return '#d97706';
  }
  return '#0284c7';
}

export function GhanaWeatherMap({
  heightClass = 'h-[540px]',
  nearestStationWigosId,
  onStationSelect,
  interactivePick = true,
}: {
  heightClass?: string;
  nearestStationWigosId?: string | null;
  onStationSelect?: (station: StationWithObservation) => void;
  interactivePick?: boolean;
}) {
  const { activeLocation, setActiveLocation, unitSystem, theme } = useWeatherApp();
  const [layer, setLayer] = useState<WeatherLayer>('temperature');
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const geoJsonLayerRef = useRef<L.GeoJSON | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<MapLayersResponse>({
    queryKey: ['map-layers'],
    queryFn: async () => {
      const res = await fetch('/api/weather/map-layers');
      if (!res.ok) throw new Error('Failed to load Ghana map layers');
      return res.json();
    },
  });

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [7.95, -1.03],
      zoom: 7,
      minZoom: 6,
      maxZoom: 13,
      zoomControl: true,
    });

    const markersGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersGroup;

    if (interactivePick) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        const lat = Number(e.latlng.lat.toFixed(4));
        const lon = Number(e.latlng.lng.toFixed(4));
        setActiveLocation({
          name: `Selected Point (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
          regionName: 'Ghana',
          latitude: lat,
          longitude: lon,
          source: 'map_click',
        });
      });
    }

    return () => {
      try {
        map.remove();
      } catch {
        // ignore cleanup race on fast unmount
      }
      mapRef.current = null;
      tileLayerRef.current = null;
      geoJsonLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [interactivePick, setActiveLocation]);

  // Switch basemap tiles cleanly with Light/Dark theme
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    tileLayerRef.current = L.tileLayer(tileUrl, {
      attribution: '&copy; OpenStreetMap contributors | Boundaries: geoBoundaries GHA ADM1',
      maxZoom: 18,
    }).addTo(map);
  }, [theme]);

  // Render 16 regional boundaries & 37 GMet stations + user marker
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup || !data) return;

    if (geoJsonLayerRef.current) {
      map.removeLayer(geoJsonLayerRef.current);
    }
    markersGroup.clearLayers();

    const geoLayer = L.geoJSON(data.regionsGeoJson, {
      style: (feature) => {
        const props = (feature?.properties ?? {}) as {
          summary?: {
            avgTempC?: number | null;
            totalPrecipMm?: number | null;
            maxWindMs?: number | null;
            avgHumidityPct?: number | null;
            avgPressureHpa?: number | null;
          } | null;
          highestSeverity?: string | null;
        };
        const summary = props.summary;
        let metricVal: number | null | undefined = null;
        if (layer === 'temperature') metricVal = summary?.avgTempC;
        if (layer === 'rainfall') metricVal = summary?.totalPrecipMm;
        if (layer === 'wind') metricVal = summary?.maxWindMs;
        if (layer === 'humidity') metricVal = summary?.avgHumidityPct;
        if (layer === 'pressure') metricVal = summary?.avgPressureHpa;

        const fillColor = getLayerColor(layer, metricVal, props.highestSeverity);
        return {
          color: theme === 'dark' ? '#334155' : '#475569',
          weight: 1.2,
          fillColor,
          fillOpacity: layer === 'alerts' ? (props.highestSeverity ? 0.35 : 0.08) : 0.22,
        };
      },
      onEachFeature: (feature, leafletLayer) => {
        const props = (feature.properties ?? {}) as {
          shapeName?: string;
          summary?: {
            avgTempC?: number | null;
            avgHumidityPct?: number | null;
            totalPrecipMm?: number | null;
            stationCount?: number;
            reportingCount?: number;
          } | null;
          activeAlertsCount?: number;
        };
        const name = escapeHtml(props.shapeName || 'Region');
        const s = props.summary;
        const avgTempLabel = escapeHtml(formatTempValue(s?.avgTempC, unitSystem));
        leafletLayer.bindTooltip(
          `<div style="font-size:12px;">
            <strong>${name}</strong><br/>
            Stations: ${Number(s?.reportingCount ?? 0)}/${Number(s?.stationCount ?? 0)} reporting<br/>
            Avg Temp: ${avgTempLabel}<br/>
            Alerts: ${Number(props.activeAlertsCount ?? 0)}
          </div>`,
          { sticky: true }
        );
      },
    }).addTo(map);

    geoJsonLayerRef.current = geoLayer;

    // Render GMet Weather Stations
    for (const station of data.stations) {
      const obs = station.latestObservation;
      let val: number | null | undefined = null;
      if (layer === 'temperature') val = obs?.temperatureC;
      if (layer === 'rainfall') val = obs?.precipitationMm;
      if (layer === 'wind') val = obs?.windSpeedMs;
      if (layer === 'humidity') val = obs?.relativeHumidityPct;
      if (layer === 'pressure') val = obs?.pressureHpa;

      const color =
        station.status !== 'operational'
          ? '#64748b'
          : getLayerColor(layer, val, null);
      const isNearest = nearestStationWigosId === station.wigosId;

      const marker = L.circleMarker([station.latitude, station.longitude], {
        radius: isNearest ? 9 : 6.5,
        color: isNearest ? '#0f172a' : '#ffffff',
        weight: isNearest ? 2.5 : 1.5,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const windText =
        obs?.windSpeedMs !== null && obs?.windSpeedMs !== undefined
          ? `${formatWindSpeedKmh(obs.windSpeedMs * 3.6, unitSystem)} ${degreesToCompass(obs.windDirectionDeg)}`
          : '—';

      const safeStationName = escapeHtml(station.name);
      const safeRegionName = escapeHtml(station.regionName);
      const safeWigosId = escapeHtml(station.wigosId);
      const safeTemp = escapeHtml(formatTempValue(obs?.temperatureC, unitSystem));
      const safeHumidity =
        obs?.relativeHumidityPct !== null && obs?.relativeHumidityPct !== undefined
          ? `${escapeHtml(obs.relativeHumidityPct)}%`
          : '—';
      const safeWind = escapeHtml(windText);
      const safeRain = escapeHtml(formatPrecipitationMm(obs?.precipitationMm, unitSystem));
      const safePressure = obs?.pressureHpa ? `${escapeHtml(obs.pressureHpa)} hPa` : '—';
      const safeStatus = escapeHtml(station.status);
      const safeObserved = obs
        ? `Observed: ${escapeHtml(new Date(obs.reportTime).toUTCString().slice(5, 22))} (${escapeHtml(obs.freshness.label)})`
        : 'No recent SYNOP report';

      const popupHtml = `
        <div style="min-width:210px;font-size:12px;line-height:1.45;">
          <div style="font-weight:700;font-size:13px;margin-bottom:2px;">${safeStationName}</div>
          <div style="color:#64748b;margin-bottom:6px;">${safeRegionName} · WIGOS ${safeWigosId}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin-bottom:6px;">
            <div>Temp: <strong>${safeTemp}</strong></div>
            <div>RH: <strong>${safeHumidity}</strong></div>
            <div>Wind: <strong>${safeWind}</strong></div>
            <div>Rain: <strong>${safeRain}</strong></div>
            <div>Pressure: <strong>${safePressure}</strong></div>
            <div>Status: <strong>${safeStatus}</strong></div>
          </div>
          <div style="font-size:11px;color:#64748b;">
            ${safeObserved}
          </div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        if (onStationSelect) onStationSelect(station);
      });
      marker.addTo(markersGroup);
    }

    // Active / User Location Pin + line to nearest station
    const activeIcon = L.divIcon({
      className: 'meteogh-active-pin',
      html: `<div style="width:16px;height:16px;border-radius:9999px;background:#0284c7;border:3px solid #ffffff;box-shadow:0 0 0 2px #0284c7;"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    L.marker([activeLocation.latitude, activeLocation.longitude], { icon: activeIcon })
      .bindPopup(
        `<strong>${escapeHtml(activeLocation.name)}</strong><br/>${activeLocation.latitude.toFixed(4)}°, ${activeLocation.longitude.toFixed(4)}°`
      )
      .addTo(markersGroup);

    if (nearestStationWigosId) {
      const targetStation = data.stations.find((s) => s.wigosId === nearestStationWigosId);
      if (targetStation) {
        L.polyline(
          [
            [activeLocation.latitude, activeLocation.longitude],
            [targetStation.latitude, targetStation.longitude],
          ],
          {
            color: '#0284c7',
            weight: 2,
            dashArray: '5, 6',
            opacity: 0.85,
          }
        ).addTo(markersGroup);
      }
    }
  }, [activeLocation, data, layer, nearestStationWigosId, onStationSelect, theme, unitSystem]);

  const legendItems = useMemo(() => {
    if (layer === 'temperature') {
      return [
        { color: '#2563eb', label: '< 23°C' },
        { color: '#0ea5e9', label: '23–27°C' },
        { color: '#eab308', label: '27–31°C' },
        { color: '#f97316', label: '31–35°C' },
        { color: '#dc2626', label: '≥ 35°C' },
      ];
    }
    if (layer === 'rainfall') {
      return [
        { color: '#64748b', label: '0 mm' },
        { color: '#38bdf8', label: '0.1–2 mm' },
        { color: '#0284c7', label: '2–10 mm' },
        { color: '#1d4ed8', label: '10–20 mm' },
        { color: '#1e3a8a', label: '≥ 20 mm' },
      ];
    }
    if (layer === 'wind') {
      return [
        { color: '#14b8a6', label: '< 3 m/s' },
        { color: '#0ea5e9', label: '3–6 m/s' },
        { color: '#f59e0b', label: '6–10 m/s' },
        { color: '#dc2626', label: '≥ 10 m/s' },
      ];
    }
    if (layer === 'humidity') {
      return [
        { color: '#f59e0b', label: '< 40%' },
        { color: '#10b981', label: '40–65%' },
        { color: '#0ea5e9', label: '65–85%' },
        { color: '#0369a1', label: '≥ 85%' },
      ];
    }
    if (layer === 'pressure') {
      return [
        { color: '#d97706', label: '< 1008 hPa' },
        { color: '#0284c7', label: '1008–1014 hPa' },
        { color: '#0f766e', label: '≥ 1014 hPa' },
      ];
    }
    return [
      { color: '#0284c7', label: 'Advisory' },
      { color: '#d97706', label: 'Watch' },
      { color: '#ea580c', label: 'Warning' },
      { color: '#dc2626', label: 'Emergency' },
    ];
  }, [layer]);

  return (
    <div className="space-y-3">
      {/* Layer Switcher Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Layers className="h-3.5 w-3.5" />
            Layer:
          </span>
          {LAYER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLayer(opt.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                layer === opt.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-sky-600" />
            37 GMet Stations · 16 Regions
          </span>
          {interactivePick && (
            <span className="hidden sm:inline-flex items-center gap-1">
              <Navigation className="h-3.5 w-3.5" />
              Click map to inspect point
            </span>
          )}
        </div>
      </div>

      {/* Map Viewport */}
      <div
        data-testid="ghana-leaflet-map"
        className={`relative w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 ${heightClass}`}
      >
        <div ref={mapContainerRef} className="h-full w-full" />
        {isLoading && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/15 backdrop-blur-[1px]">
            <div className="rounded-lg bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow dark:bg-slate-900 dark:text-slate-200">
              Loading Ghana 16-region GIS layers...
            </div>
          </div>
        )}
        {isError && !isLoading && (
          <div className="absolute inset-0 z-[500] flex items-center justify-center bg-slate-900/35 backdrop-blur-[1px] p-4">
            <div className="flex flex-col items-center gap-2 rounded-xl border border-rose-200 bg-white px-5 py-4 text-center shadow-lg dark:border-rose-900 dark:bg-slate-900">
              <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Unable to load Ghana GIS map layers right now.
              </p>
              <button
                type="button"
                onClick={() => refetch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B2545] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Map Load
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-medium text-slate-700 dark:text-slate-300">Legend:</span>
          {legendItems.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-xs border border-black/15"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
        <span className="font-mono text-[11px]">
          Active Target: {activeLocation.latitude.toFixed(3)}°, {activeLocation.longitude.toFixed(3)}°
        </span>
      </div>
    </div>
  );
}
