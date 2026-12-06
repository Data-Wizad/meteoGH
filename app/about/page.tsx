import React from 'react';
import { SystemHealthPanel } from '@/components/system/system-health-panel.tsx';
import { Card } from '@/components/ui/primitives.tsx';

export default function AboutMethodologyPage() {
  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          About meteoGH & Data Methodology
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          National meteorological intelligence architecture, data provenance standards, and
          geospatial positioning algorithms supporting the Ghana Meteorological Agency (GMet).
        </p>
      </div>

      <Card className="p-6 space-y-3">
        <h2 className="font-display text-lg font-semibold">
          01. Meteorological Data Sources & Transparency
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          meteoGH strictly separates verified surface observations from numerical weather prediction
          models. Every displayed metric carries its originating provider, observation or model-run
          timestamp, and freshness classification. Live observations are never fabricated.
        </p>
        <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Primary Source: GMet WIS 2.0 OGC API (Official SYNOP)
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Connected to <span className="font-mono break-all">https://wis2.meteo.gov.gh/oapi</span>{' '}
              retrieving WMO WIGOS station metadata and surface-based SYNOP telemetry (air
              temperature, relative humidity, station pressure, wind speed/direction, and
              precipitation).
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Supplementary Source: Open-Meteo Forecast & ERA5 Archive
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Provides 48-hour hourly forecasts, 7-day daily outlooks, UV index, visibility,
              cloud cover, sunrise/sunset times, and ERA5 historical reanalysis datasets when
              coordinate-level projections are required.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Supplementary Source: MET Norway Locationforecast 2.0
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Live key-free public API (<span className="font-mono break-all">https://api.met.no/weatherapi/locationforecast/2.0</span>)
              providing global hourly and 9-day ECMWF-backed forecasts.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Supplementary Source: Wttr.in Global Weather JSON
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Live key-free public API (<span className="font-mono break-all">https://wttr.in</span>)
              providing coordinate-level current weather, 3-hourly rain probability, UV index,
              visibility, and astronomy sunrise/sunset metadata.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Atmospheric Source: Open-Meteo Air Quality & Harmattan Dust
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Live key-free CAMS feed (<span className="font-mono break-all">https://air-quality-api.open-meteo.com/v1/air-quality</span>)
              tracking PM2.5, PM10, Sahara/Harmattan mineral dust concentration (μg/m³), and
              European Air Quality Index across Ghana.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Supplementary Source: 7Timer! NOAA/GFS Civil Forecast
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Live key-free NOAA GFS public API (<span className="font-mono break-all">https://www.7timer.info/bin/api.pl</span>)
              delivering 3-hourly temperature, wind, cloud cover, and precipitation projections out
              to 8 days without API keys.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">
              Climate Source: Open-Meteo CMIP6 Climate & Ensemble APIs
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Live key-free climate projection endpoints (<span className="font-mono break-all">https://climate-api.open-meteo.com/v1/climate</span>)
              supporting multi-decadal SSP warming and precipitation modeling across Ghana&apos;s 16 regions.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6 space-y-3">
        <h2 className="font-display text-lg font-semibold">
          02. Geospatial Positioning & Haversine Nearest-Station Algorithm
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Great-circle distance between a user&apos;s GPS position or selected map point and each of
          Ghana&apos;s GMet stations is computed via the Haversine formula and cross-checked with
          PostgreSQL PostGIS <span className="font-mono">ST_Distance</span> WGS84 spheroid queries:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-xs text-sky-300">
{`R = 6371 km
a = sin²(Δφ/2) + cos(φ1) × cos(φ2) × sin²(Δλ/2)
c = 2 × atan2(√a, √(1-a))
d = R × c`}
        </pre>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>Retrieve all 37 GMet WIGOS weather station coordinates and latest SYNOP reports.</li>
          <li>Calculate Haversine distance and compass bearing from the target coordinate.</li>
          <li>Sort candidates strictly by geographical distance.</li>
          <li>Evaluate operational status, observation freshness (&le; 12h), and field completeness (&ge; 50%).</li>
          <li>Select the nearest suitable station, or fall back transparently to coordinate-based Open-Meteo forecasts.</li>
        </ol>
      </Card>

      <Card className="p-6 space-y-3">
        <h2 className="font-display text-lg font-semibold">
          03. REST API Reference
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-4">Endpoint</th>
                <th className="py-2 pr-4">Method</th>
                <th className="py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono dark:divide-slate-800">
              <tr>
                <td className="py-2 pr-4">/api/weather/current</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">Combined nearest GMet station + forecast bundle for lat/lon</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/stations/nearest</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">Haversine + PostGIS ranked station candidates</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/stations</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">All 37 GMet stations with latest SYNOP & recent history</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/map-layers</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">Verified 16-region GeoJSON + station layers + alerts</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/forecast</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">48-hour hourly & 7-day daily forecasts</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/historical</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">ERA5 reanalysis archive & measured SYNOP DB records</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/alerts</td>
                <td className="py-2 pr-4">GET / POST</td>
                <td className="py-2 font-sans">Official GMet warnings & informational advisories</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/weather/stream</td>
                <td className="py-2 pr-4">GET (SSE)</td>
                <td className="py-2 font-sans">Server-Sent Events feed for real-time telemetry sync</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">/api/health</td>
                <td className="py-2 pr-4">GET</td>
                <td className="py-2 font-sans">Live database latency, PostGIS status, provider readiness, and security diagnostics</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <SystemHealthPanel />
    </div>
  );
}
