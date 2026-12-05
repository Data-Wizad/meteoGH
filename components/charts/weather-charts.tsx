'use client';

import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { convertTempNumber } from '@/lib/weather/haversine.ts';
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
          />
          <Line
            type="monotone"
            dataKey="feelsLike"
            name={`Feels Like (${unitLabel})`}
            stroke="#f59e0b"
            strokeWidth={1.8}
            strokeDasharray="4 4"
            dot={false}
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
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="probPct"
            name="Precip Probability (%)"
            stroke="#06b6d4"
            strokeWidth={2}
            dot={false}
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
          <Bar yAxisId="rain" dataKey="rain" name="Daily Rainfall (mm)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
          <Line yAxisId="temp" type="monotone" dataKey="max" name={`Max (${unitLabel})`} stroke="#ef4444" strokeWidth={2} />
          <Line yAxisId="temp" type="monotone" dataKey="min" name={`Min (${unitLabel})`} stroke="#0284c7" strokeWidth={2} />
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
          />
          <Line
            yAxisId="press"
            type="monotone"
            dataKey="pressureHpa"
            name="Pressure (hPa)"
            stroke="#10b981"
            strokeWidth={2}
            dot={false}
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
          />
          <Line
            type="monotone"
            dataKey="cloudCover"
            name="Cloud Cover (%)"
            stroke="#64748b"
            strokeWidth={1.8}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RegionalComparisonBarChart({
  regions,
  metric,
  unitSystem,
}: {
  regions: Array<{
    regionName: string;
    avgTempC: number | null;
    avgHumidityPct: number | null;
    totalPrecipMm: number | null;
    maxWindMs: number | null;
  }>;
  metric: 'temperature' | 'humidity' | 'rainfall' | 'wind';
  unitSystem: UnitSystem;
}) {
  const chartData = regions
    .filter((r) => {
      if (metric === 'temperature') return r.avgTempC !== null;
      if (metric === 'humidity') return r.avgHumidityPct !== null;
      if (metric === 'rainfall') return r.totalPrecipMm !== null;
      return r.maxWindMs !== null;
    })
    .map((r) => ({
      region: r.regionName.replace(' Region', ''),
      value:
        metric === 'temperature'
          ? convertTempNumber(r.avgTempC!, unitSystem)
          : metric === 'humidity'
          ? r.avgHumidityPct
          : metric === 'rainfall'
          ? r.totalPrecipMm
          : Number((r.maxWindMs! * 3.6).toFixed(1)),
    }));

  const label =
    metric === 'temperature'
      ? `Avg Temperature (${unitSystem === 'imperial' ? '°F' : '°C'})`
      : metric === 'humidity'
      ? 'Avg Relative Humidity (%)'
      : metric === 'rainfall'
      ? 'Recorded Precipitation (mm)'
      : 'Peak Wind Speed (km/h)';

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 24 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis
            dataKey="region"
            tick={{ fontSize: 10 }}
            angle={-25}
            textAnchor="end"
            interval={0}
            stroke="#64748b"
          />
          <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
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
          <Bar dataKey="value" name={label} fill="#0B2545" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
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
          <Bar yAxisId="rain" dataKey="rain" name="Daily Rainfall (mm)" fill="#0284c7" />
          <Line yAxisId="temp" type="monotone" dataKey="max" name={`Max (${unitLabel})`} stroke="#dc2626" dot={false} />
          <Line yAxisId="temp" type="monotone" dataKey="min" name={`Min (${unitLabel})`} stroke="#2563eb" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
