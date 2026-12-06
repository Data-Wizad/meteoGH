'use client';

import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { convertTempNumber } from '@/lib/weather/haversine.ts';
import type { RegionalBarPoint } from '@/lib/weather/regional-comparison.ts';
import type {
  DailyForecastPoint,
  HistoricalWeatherRecord,
  HourlyForecastPoint,
  UnitSystem,
} from '@/lib/weather/types.ts';

export function HourlyTemperatureChart({
  data,
  unitSystem,
}: {
  data: HourlyForecastPoint[];
  unitSystem: UnitSystem;
}) {
  const chartData = data.slice(0, 24).map((p) => ({
    hour: p.time.slice(11, 16),
    temp: convertTempNumber(p.temperatureC, unitSystem),
    feelsLike:
      p.apparentTempC !== null ? convertTempNumber(p.apparentTempC, unitSystem) : null,
  }));

  const unitLabel = unitSystem === 'imperial' ? '°F' : '°C';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="tempGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0284c7" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#0284c7" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="hour" tick={{ fontSize: 11 }} stroke="#64748b" />
          <YAxis tick={{ fontSize: 11 }} stroke="#64748b" unit={unitLabel} />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--tooltip-bg, #0f172a)',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Area
            type="monotone"
            dataKey="temp"
            name={`Temperature (${unitLabel})`}
            stroke="#0284c7"
            strokeWidth={2}
            fill="url(#tempGrad)"
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="feelsLike"
            name={`Feels Like (${unitLabel})`}
            stroke="#f59e0b"
            strokeWidth={1.8}
            strokeDasharray="4 4"
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HourlyRainfallChart({ data }: { data: HourlyForecastPoint[] }) {
  const chartData = data.slice(0, 24).map((p) => ({
    hour: p.time.slice(11, 16),
    rainMm: Number(p.precipitationMm.toFixed(2)),
    probPct: p.precipProbabilityPct ?? 0,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="hour" tick={{ fontSize: 11 }} stroke="#64748b" />
          <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#64748b" unit="mm" />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fontSize: 11 }}
            stroke="#64748b"
            domain={[0, 100]}
            unit="%"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            yAxisId="left"
            dataKey="rainMm"
            name="Rainfall (mm)"
            fill="#1d4ed8"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="probPct"
            name="Precip Probability (%)"
            stroke="#06b6d4"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SevenDayComparisonChart({
  data,
  unitSystem,
}: {
  data: DailyForecastPoint[];
  unitSystem: UnitSystem;
}) {
  const chartData = data.map((d) => ({
    day: d.date.slice(5),
    max: convertTempNumber(d.tempMaxC, unitSystem),
    min: convertTempNumber(d.tempMinC, unitSystem),
    rain: Number(d.precipSumMm.toFixed(1)),
  }));
  const unitLabel = unitSystem === 'imperial' ? '°F' : '°C';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#64748b" />
          <YAxis yAxisId="temp" tick={{ fontSize: 11 }} stroke="#64748b" unit={unitLabel} />
          <YAxis
            yAxisId="rain"
            orientation="right"
            tick={{ fontSize: 11 }}
            stroke="#64748b"
            unit="mm"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            yAxisId="rain"
            dataKey="rain"
            name="Daily Rainfall (mm)"
            fill="#38bdf8"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="max"
            name={`Max (${unitLabel})`}
            stroke="#ef4444"
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="min"
            name={`Min (${unitLabel})`}
            stroke="#0284c7"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WindAndPressureChart({ data }: { data: HourlyForecastPoint[] }) {
  const chartData = data.slice(0, 24).map((p) => ({
    hour: p.time.slice(11, 16),
    windKmh: Number(p.windSpeedKmh.toFixed(1)),
    pressureHpa: p.pressureHpa !== null ? Number(p.pressureHpa.toFixed(1)) : null,
    humidity: p.relativeHumidityPct,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="hour" tick={{ fontSize: 11 }} stroke="#64748b" />
          <YAxis yAxisId="wind" tick={{ fontSize: 11 }} stroke="#64748b" unit=" km/h" />
          <YAxis
            yAxisId="press"
            orientation="right"
            domain={['auto', 'auto']}
            tick={{ fontSize: 11 }}
            stroke="#64748b"
            unit=" hPa"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line
            yAxisId="wind"
            type="monotone"
            dataKey="windKmh"
            name="Wind Speed (km/h)"
            stroke="#0ea5e9"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="press"
            type="monotone"
            dataKey="pressureHpa"
            name="Pressure (hPa)"
            stroke="#10b981"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HumidityTrendChart({ data }: { data: HourlyForecastPoint[] }) {
  const chartData = data.slice(0, 24).map((p) => ({
    hour: p.time.slice(11, 16),
    humidity: p.relativeHumidityPct ?? 0,
    cloudCover: p.cloudCoverPct ?? 0,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="hour" tick={{ fontSize: 11 }} stroke="#64748b" />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="#64748b" unit="%" />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Area
            type="monotone"
            dataKey="humidity"
            name="Relative Humidity (%)"
            stroke="#0284c7"
            fill="#0284c7"
            fillOpacity={0.2}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="cloudCover"
            name="Cloud Cover (%)"
            stroke="#64748b"
            strokeWidth={1.8}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RegionalComparisonBarChart({
  regions = [],
  bars,
  metric,
  unitSystem,
  onResetFilter,
}: {
  regions?: Array<{
    regionName: string;
    avgTempC: number | null;
    avgHumidityPct: number | null;
    totalPrecipMm: number | null;
    maxWindMs: number | null;
  }>;
  bars?: RegionalBarPoint[];
  metric: 'temperature' | 'humidity' | 'rainfall' | 'wind';
  unitSystem: UnitSystem;
  onResetFilter?: () => void;
}) {
  const chartData: RegionalBarPoint[] =
    bars !== undefined
      ? bars
      : regions
          .filter((r) => {
            if (metric === 'temperature') return r.avgTempC !== null;
            if (metric === 'humidity') return r.avgHumidityPct !== null;
            if (metric === 'rainfall') return r.totalPrecipMm !== null;
            return r.maxWindMs !== null;
          })
          .map((r) => {
            const val =
              metric === 'temperature'
                ? convertTempNumber(r.avgTempC!, unitSystem)
                : metric === 'humidity'
                ? (r.avgHumidityPct ?? 0)
                : metric === 'rainfall'
                ? Number(
                    (unitSystem === 'imperial'
                      ? (r.totalPrecipMm ?? 0) / 25.4
                      : (r.totalPrecipMm ?? 0)
                    ).toFixed(2)
                  )
                : Number(
                    (
                      r.maxWindMs! *
                      3.6 *
                      (unitSystem === 'imperial' ? 0.621371 : 1)
                    ).toFixed(1)
                  );
            return {
              region: r.regionName.replace(' Region', ''),
              value: val,
              formattedValue:
                metric === 'temperature'
                  ? `${val.toFixed(1)}°`
                  : metric === 'humidity'
                  ? `${val.toFixed(0)}%`
                  : metric === 'rainfall'
                  ? `${val.toFixed(1)}${unitSystem === 'imperial' ? 'in' : 'mm'}`
                  : `${val.toFixed(1)}`,
              sourceKind: 'synop' as const,
              sourceLabel: 'GMet WIS 2.0 SYNOP',
            };
          });

  const label =
    metric === 'temperature'
      ? `Avg Temperature (${unitSystem === 'imperial' ? '°F' : '°C'})`
      : metric === 'humidity'
      ? 'Avg Relative Humidity (%)'
      : metric === 'rainfall'
      ? `Recorded Precipitation (${unitSystem === 'imperial' ? 'in' : 'mm'})`
      : `Peak Wind Speed (${unitSystem === 'imperial' ? 'mph' : 'km/h'})`;

  if (chartData.length === 0) {
    return (
      <div className="flex h-72 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
        <p className="max-w-md text-xs text-slate-600 dark:text-slate-300">
          No active {label.toLowerCase()} measurements were transmitted by stations matching this
          filter.
        </p>
        {onResetFilter && (
          <button
            type="button"
            onClick={onResetFilter}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Show All 16 Regions
          </button>
        )}
      </div>
    );
  }

  const values = chartData.map((d) => d.value);
  const maxValue = Math.max(...values);
  const minValue = Math.min(...values);
  const allZero = values.every((v) => v === 0);

  const yDomain: [number, number] =
    metric === 'humidity'
      ? [0, 108]
      : metric === 'temperature'
      ? [minValue >= 0 ? 0 : Math.floor(minValue - 4), Math.max(10, Math.ceil(maxValue * 1.16))]
      : [0, maxValue > 0 ? Math.ceil(maxValue * 1.18) : 5];

  const hasSynop = chartData.some((d) => d.sourceKind === 'synop');
  const hasModel = chartData.some((d) => d.sourceKind === 'model');
  const hasBenchmark = chartData.some((d) => d.sourceKind === 'benchmark');
  const hasStation = chartData.some((d) => d.sourceKind === 'station');

  return (
    <div className="space-y-2.5">
      {allZero && (
        <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
          All plotted reporting stations recorded 0.0 {unitSystem === 'imperial' && metric === 'rainfall' ? 'in' : metric === 'rainfall' ? 'mm' : ''} during the current observation window.
        </div>
      )}

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 24, right: 16, left: -10, bottom: 24 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
            <XAxis
              dataKey="region"
              tick={{ fontSize: 10 }}
              angle={chartData.length > 4 ? -25 : 0}
              textAnchor={chartData.length > 4 ? 'end' : 'middle'}
              interval={0}
              stroke="#64748b"
            />
            <YAxis tick={{ fontSize: 11 }} stroke="#64748b" domain={yDomain} />
            <Tooltip
              formatter={(value: unknown, _name: unknown, entry: { payload?: RegionalBarPoint }) => [
                `${value ?? '—'}`,
                entry?.payload?.sourceLabel || label,
              ]}
              contentStyle={{
                backgroundColor: '#0f172a',
                borderColor: '#334155',
                color: '#f8fafc',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar
              dataKey="value"
              name={label}
              fill="#0B2545"
              radius={[4, 4, 0, 0]}
              maxBarSize={64}
              isAnimationActive={false}
            >
              {chartData.map((entry, idx) => (
                <Cell
                  key={`${entry.region}-${idx}`}
                  fill={
                    entry.sourceKind === 'model'
                      ? '#0284c7'
                      : entry.sourceKind === 'benchmark'
                      ? '#0d9488'
                      : entry.sourceKind === 'station'
                      ? '#7c3aed'
                      : '#0B2545'
                  }
                />
              ))}
              {chartData.length <= 16 && (
                <LabelList
                  dataKey="formattedValue"
                  position="top"
                  style={{ fontSize: '10px', fill: '#475569', fontWeight: 600 }}
                />
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {(hasModel || hasBenchmark || hasStation) && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
          {hasStation && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-violet-600" />
              Selected GMet Station SYNOP
            </span>
          )}
          {hasSynop && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#0B2545]" />
              Regional GMet SYNOP
            </span>
          )}
          {hasModel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-sky-600" />
              Open-Meteo Model (SYNOP N/A)
            </span>
          )}
          {hasBenchmark && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
              National SYNOP Average
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function HistoricalClimateChart({
  records,
  unitSystem,
}: {
  records: HistoricalWeatherRecord[];
  unitSystem: UnitSystem;
}) {
  const chartData = records.map((r) => ({
    date: r.date.slice(0, 10),
    max: r.tempMaxC !== null ? convertTempNumber(r.tempMaxC, unitSystem) : null,
    min: r.tempMinC !== null ? convertTempNumber(r.tempMinC, unitSystem) : null,
    rain: r.precipitationMm ?? 0,
  }));
  const unitLabel = unitSystem === 'imperial' ? '°F' : '°C';

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#64748b" />
          <YAxis yAxisId="temp" tick={{ fontSize: 11 }} stroke="#64748b" unit={unitLabel} />
          <YAxis yAxisId="rain" orientation="right" tick={{ fontSize: 11 }} stroke="#64748b" unit="mm" />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            yAxisId="rain"
            dataKey="rain"
            name="Daily Rainfall (mm)"
            fill="#0284c7"
            isAnimationActive={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="max"
            name={`Max (${unitLabel})`}
            stroke="#dc2626"
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="min"
            name={`Min (${unitLabel})`}
            stroke="#2563eb"
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
