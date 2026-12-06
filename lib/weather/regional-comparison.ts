import { convertTempNumber } from './haversine.ts';
import type { CurrentConditions, UnitSystem, WeatherObservation } from './types.ts';

export type RegionalMetricKey = 'temperature' | 'humidity' | 'rainfall' | 'wind';

export interface RegionalSummaryEntry {
  regionName: string;
  avgTempC: number | null;
  avgHumidityPct: number | null;
  totalPrecipMm: number | null;
  maxWindMs: number | null;
  reportingCount?: number;
  stationCount?: number;
}

export interface RegionalBarPoint {
  region: string;
  value: number;
  formattedValue: string;
  sourceKind: 'synop' | 'model' | 'benchmark' | 'station';
  sourceLabel: string;
}

export interface RegionalMetricSnapshot {
  key: RegionalMetricKey;
  label: string;
  formattedValue: string;
  sourceLabel: string;
  isSynop: boolean;
}

export function getMetricUnitSuffix(
  metric: RegionalMetricKey,
  unitSystem: UnitSystem
): string {
  if (metric === 'temperature') return unitSystem === 'imperial' ? '°F' : '°C';
  if (metric === 'humidity') return '%';
  if (metric === 'rainfall') return unitSystem === 'imperial' ? 'in' : 'mm';
  return unitSystem === 'imperial' ? 'mph' : 'km/h';
}

function getMetricValueFromParts(
  parts: {
    tempC: number | null;
    humidityPct: number | null;
    precipMm: number | null;
    windMs: number | null;
  },
  metric: RegionalMetricKey,
  unitSystem: UnitSystem
): number | null {
  if (metric === 'temperature') {
    return parts.tempC !== null ? convertTempNumber(parts.tempC, unitSystem) : null;
  }
  if (metric === 'humidity') {
    return parts.humidityPct !== null ? Number(parts.humidityPct.toFixed(1)) : null;
  }
  if (metric === 'rainfall') {
    if (parts.precipMm === null) return null;
    const val = unitSystem === 'imperial' ? parts.precipMm / 25.4 : parts.precipMm;
    return Number(val.toFixed(2));
  }
  if (parts.windMs === null) return null;
  const kmh = parts.windMs * 3.6;
  const val = unitSystem === 'imperial' ? kmh * 0.621371 : kmh;
  return Number(val.toFixed(1));
}

function getMetricValueForUnit(
  summary: RegionalSummaryEntry,
  metric: RegionalMetricKey,
  unitSystem: UnitSystem
): number | null {
  return getMetricValueFromParts(
    {
      tempC: summary.avgTempC,
      humidityPct: summary.avgHumidityPct,
      precipMm: summary.totalPrecipMm,
      windMs: summary.maxWindMs,
    },
    metric,
    unitSystem
  );
}

function getModelFallbackValue(
  current: CurrentConditions | null | undefined,
  metric: RegionalMetricKey,
  unitSystem: UnitSystem
): number | null {
  if (!current) return null;
  if (metric === 'temperature' && current.temperatureC !== null) {
    return convertTempNumber(current.temperatureC, unitSystem);
  }
  if (metric === 'humidity' && current.relativeHumidityPct !== null) {
    return Number(current.relativeHumidityPct.toFixed(1));
  }
  if (metric === 'rainfall' && current.precipitationMm !== null) {
    const val =
      unitSystem === 'imperial' ? current.precipitationMm / 25.4 : current.precipitationMm;
    return Number(val.toFixed(2));
  }
  if (metric === 'wind' && current.windSpeedKmh !== null) {
    const val =
      unitSystem === 'imperial' ? current.windSpeedKmh * 0.621371 : current.windSpeedKmh;
    return Number(val.toFixed(1));
  }
  return null;
}

export function formatMetricValue(
  val: number | null,
  metric: RegionalMetricKey,
  unitSystem: UnitSystem
): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (metric === 'temperature') return `${val.toFixed(1)} ${unitSystem === 'imperial' ? '°F' : '°C'}`;
  if (metric === 'humidity') return `${val.toFixed(0)}%`;
  if (metric === 'rainfall') return `${val.toFixed(1)} ${unitSystem === 'imperial' ? 'in' : 'mm'}`;
  return `${val.toFixed(1)} ${unitSystem === 'imperial' ? 'mph' : 'km/h'}`;
}

function formatCompactBarValue(
  val: number,
  metric: RegionalMetricKey,
  unitSystem: UnitSystem
): string {
  if (metric === 'temperature') return `${val.toFixed(1)}°`;
  if (metric === 'humidity') return `${val.toFixed(0)}%`;
  if (metric === 'rainfall') return `${val.toFixed(1)}${unitSystem === 'imperial' ? 'in' : 'mm'}`;
  return `${val.toFixed(1)}`;
}

export function buildRegionalComparisonView({
  regionalSummaries,
  selectedRegion,
  metric,
  unitSystem,
  currentConditions,
  selectedStationObs,
}: {
  regionalSummaries: RegionalSummaryEntry[];
  selectedRegion: string;
  metric: RegionalMetricKey;
  unitSystem: UnitSystem;
  currentConditions?: CurrentConditions | null;
  selectedStationObs?: WeatherObservation | null;
}): {
  bars: RegionalBarPoint[];
  metricSnapshots: RegionalMetricSnapshot[];
  isShowingModelFallback: boolean;
  allZeroValues: boolean;
  unitSuffix: string;
} {
  const unitSuffix = getMetricUnitSuffix(metric, unitSystem);
  const matchedCurrentConditions =
    selectedRegion !== 'all' &&
    currentConditions &&
    (!currentConditions.regionName || currentConditions.regionName === selectedRegion)
      ? currentConditions
      : null;

  const allMetricValues = regionalSummaries
    .map((r) => getMetricValueForUnit(r, metric, unitSystem))
    .filter((v): v is number => v !== null);

  const nationalAvg =
    allMetricValues.length > 0
      ? Number((allMetricValues.reduce((s, x) => s + x, 0) / allMetricValues.length).toFixed(1))
      : null;

  let isShowingModelFallback = false;
  const bars: RegionalBarPoint[] = [];

  if (selectedRegion === 'all') {
    for (const r of regionalSummaries) {
      const value = getMetricValueForUnit(r, metric, unitSystem);
      if (value !== null) {
        bars.push({
          region: r.regionName.replace(' Region', ''),
          value,
          formattedValue: formatCompactBarValue(value, metric, unitSystem),
          sourceKind: 'synop',
          sourceLabel: 'GMet WIS 2.0 SYNOP',
        });
      }
    }
  } else {
    const target = regionalSummaries.find((r) => r.regionName === selectedRegion);
    const shortName = selectedRegion.replace(' Region', '');
    const synopVal = target ? getMetricValueForUnit(target, metric, unitSystem) : null;

    if (synopVal !== null) {
      bars.push({
        region: shortName,
        value: synopVal,
        formattedValue: formatCompactBarValue(synopVal, metric, unitSystem),
        sourceKind: 'synop',
        sourceLabel: 'GMet WIS 2.0 SYNOP',
      });
    } else {
      const modelVal = getModelFallbackValue(matchedCurrentConditions, metric, unitSystem);
      if (modelVal !== null) {
        isShowingModelFallback = true;
        bars.push({
          region: `${shortName} (Model)`,
          value: modelVal,
          formattedValue: formatCompactBarValue(modelVal, metric, unitSystem),
          sourceKind: 'model',
          sourceLabel: 'Open-Meteo Model (SYNOP N/A)',
        });
      }
    }

    if (nationalAvg !== null) {
      bars.push({
        region: 'National SYNOP Avg',
        value: nationalAvg,
        formattedValue: formatCompactBarValue(nationalAvg, metric, unitSystem),
        sourceKind: 'benchmark',
        sourceLabel: 'Ghana Reporting Benchmark',
      });
    }
  }

  if (selectedStationObs) {
    const stationVal = getMetricValueFromParts(
      {
        tempC: selectedStationObs.temperatureC,
        humidityPct: selectedStationObs.relativeHumidityPct,
        precipMm: selectedStationObs.precipitationMm,
        windMs: selectedStationObs.windSpeedMs,
      },
      metric,
      unitSystem
    );
    if (stationVal !== null) {
      const stationLabel = `Station: ${selectedStationObs.stationName.slice(0, 18)}`;
      if (!bars.some((b) => b.region === stationLabel)) {
        bars.unshift({
          region: stationLabel,
          value: stationVal,
          formattedValue: formatCompactBarValue(stationVal, metric, unitSystem),
          sourceKind: 'station',
          sourceLabel: `${selectedStationObs.stationName} SYNOP`,
        });
      }
    }
  }

  const targetRegionSummary =
    selectedRegion === 'all'
      ? null
      : regionalSummaries.find((r) => r.regionName === selectedRegion) ?? null;

  const metricDefs: Array<{ key: RegionalMetricKey; label: string }> = [
    { key: 'temperature', label: 'Temperature' },
    { key: 'humidity', label: 'Relative Humidity' },
    { key: 'rainfall', label: 'Precipitation' },
    { key: 'wind', label: 'Peak Wind Speed' },
  ];

  const metricSnapshots: RegionalMetricSnapshot[] = metricDefs.map((def) => {
    if (selectedRegion === 'all') {
      const vals = regionalSummaries
        .map((r) => getMetricValueForUnit(r, def.key, unitSystem))
        .filter((v): v is number => v !== null);
      const mean = vals.length
        ? Number((vals.reduce((s, x) => s + x, 0) / vals.length).toFixed(1))
        : null;
      return {
        key: def.key,
        label: def.label,
        formattedValue: formatMetricValue(mean, def.key, unitSystem),
        sourceLabel: vals.length
          ? `GMet SYNOP (${vals.length} regions)`
          : 'No active SYNOP reports',
        isSynop: vals.length > 0,
      };
    }

    const synopVal = targetRegionSummary
      ? getMetricValueForUnit(targetRegionSummary, def.key, unitSystem)
      : null;

    if (synopVal !== null) {
      return {
        key: def.key,
        label: def.label,
        formattedValue: formatMetricValue(synopVal, def.key, unitSystem),
        sourceLabel: 'GMet WIS 2.0 SYNOP',
        isSynop: true,
      };
    }

    const modelVal = getModelFallbackValue(matchedCurrentConditions, def.key, unitSystem);
    return {
      key: def.key,
      label: def.label,
      formattedValue: formatMetricValue(modelVal, def.key, unitSystem),
      sourceLabel: modelVal !== null ? 'Open-Meteo Model (SYNOP N/A)' : 'Syncing / Unavailable',
      isSynop: false,
    };
  });

  const allZeroValues = bars.length > 0 && bars.every((b) => b.value === 0);

  return {
    bars,
    metricSnapshots,
    isShowingModelFallback,
    allZeroValues,
    unitSuffix,
  };
}
