import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRegionalComparisonView } from './regional-comparison.ts';
import type { CurrentConditions } from './types.ts';

const SAMPLE_REGIONS = [
  {
    regionName: 'Greater Accra Region',
    avgTempC: null,
    avgHumidityPct: null,
    totalPrecipMm: 0,
    maxWindMs: null,
    reportingCount: 1,
    stationCount: 2,
  },
  {
    regionName: 'Ashanti Region',
    avgTempC: 24.5,
    avgHumidityPct: 92,
    totalPrecipMm: 1.2,
    maxWindMs: 5.0,
    reportingCount: 2,
    stationCount: 2,
  },
  {
    regionName: 'Ahafo Region',
    avgTempC: null,
    avgHumidityPct: null,
    totalPrecipMm: null,
    maxWindMs: null,
    reportingCount: 0,
    stationCount: 0,
  },
];

const SAMPLE_CURRENT: CurrentConditions = {
  latitude: 5.6037,
  longitude: -0.187,
  locationName: 'Accra',
  regionName: 'Greater Accra Region',
  temperatureC: 29.1,
  apparentTempC: 33.8,
  relativeHumidityPct: 76,
  precipitationMm: 0.4,
  precipitationProbabilityPct: 20,
  windSpeedKmh: 14.4,
  windDirectionDeg: 210,
  pressureHpa: 1011,
  cloudCoverPct: 45,
  visibilityKm: 10,
  uvIndex: 6,
  sunrise: null,
  sunset: null,
  conditionLabel: 'Partly Cloudy',
  observationTime: '2026-12-06T12:00:00Z',
  fetchedAt: '2026-12-06T12:05:00Z',
  source: 'Open-Meteo ECMWF/GFS Forecast Model',
  isOfficialGmet: false,
  isDemonstrationMode: false,
};

test('buildRegionalComparisonView returns reporting SYNOP bars when all regions selected', () => {
  const result = buildRegionalComparisonView({
    regionalSummaries: SAMPLE_REGIONS,
    selectedRegion: 'all',
    metric: 'temperature',
    unitSystem: 'metric',
    currentConditions: SAMPLE_CURRENT,
  });

  assert.equal(result.bars.length, 1);
  assert.equal(result.bars[0].region, 'Ashanti');
  assert.equal(result.bars[0].value, 24.5);
  assert.equal(result.bars[0].sourceKind, 'synop');
  assert.equal(result.isShowingModelFallback, false);
});

test('buildRegionalComparisonView never returns empty output when filtering to a region missing SYNOP telemetry', () => {
  const result = buildRegionalComparisonView({
    regionalSummaries: SAMPLE_REGIONS,
    selectedRegion: 'Greater Accra Region',
    metric: 'temperature',
    unitSystem: 'metric',
    currentConditions: SAMPLE_CURRENT,
  });

  assert.equal(result.isShowingModelFallback, true);
  assert.equal(result.bars.length, 2);
  assert.equal(result.bars[0].region, 'Greater Accra (Model)');
  assert.equal(result.bars[0].value, 29.1);
  assert.equal(result.bars[0].sourceKind, 'model');
  assert.equal(result.bars[1].region, 'National SYNOP Avg');
  assert.equal(result.bars[1].value, 24.5);
  assert.equal(result.bars[1].sourceKind, 'benchmark');

  const tempSnapshot = result.metricSnapshots.find((m) => m.key === 'temperature');
  const rainSnapshot = result.metricSnapshots.find((m) => m.key === 'rainfall');
  assert.equal(tempSnapshot?.isSynop, false);
  assert.equal(tempSnapshot?.formattedValue, '29.1 °C');
  assert.equal(rainSnapshot?.isSynop, true);
  assert.equal(rainSnapshot?.formattedValue, '0.0 mm');
});

test('buildRegionalComparisonView supports imperial unit conversion and SYNOP-present region comparison', () => {
  const result = buildRegionalComparisonView({
    regionalSummaries: SAMPLE_REGIONS,
    selectedRegion: 'Ashanti Region',
    metric: 'wind',
    unitSystem: 'imperial',
    currentConditions: SAMPLE_CURRENT,
  });

  assert.equal(result.isShowingModelFallback, false);
  assert.equal(result.bars.length, 2);
  assert.equal(result.bars[0].region, 'Ashanti');
  assert.equal(result.bars[0].sourceKind, 'synop');
  assert.ok(Math.abs(result.bars[0].value - 11.2) < 0.2);
});

test('buildRegionalComparisonView ignores mismatched region currentConditions while fetching and detects zero-value windows', () => {
  const result = buildRegionalComparisonView({
    regionalSummaries: SAMPLE_REGIONS,
    selectedRegion: 'Ahafo Region',
    metric: 'wind',
    unitSystem: 'metric',
    currentConditions: SAMPLE_CURRENT, // regionName is Greater Accra Region, not Ahafo Region
  });

  assert.equal(result.isShowingModelFallback, false);
  assert.equal(result.bars.length, 1);
  assert.equal(result.bars[0].region, 'National SYNOP Avg');

  const dryRain = buildRegionalComparisonView({
    regionalSummaries: [
      {
        regionName: 'Greater Accra Region',
        avgTempC: null,
        avgHumidityPct: null,
        totalPrecipMm: 0,
        maxWindMs: null,
      },
    ],
    selectedRegion: 'Greater Accra Region',
    metric: 'rainfall',
    unitSystem: 'metric',
  });
  assert.equal(dryRain.allZeroValues, true);
  assert.equal(dryRain.bars[0].formattedValue, '0.0mm');
});

