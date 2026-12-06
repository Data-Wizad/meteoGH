import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHaversineDistanceKm,
  calculateBearingDeg,
  degreesToCompass,
  computeObservationFreshness,
  computeCompletenessScore,
  selectNearestSuitableStation,
  convertRecordsToCsv,
  EARTH_RADIUS_KM,
} from './haversine.ts';
import type { StationWithObservation } from './types.ts';

test('calculateHaversineDistanceKm returns 0 for identical coordinates', () => {
  const d = calculateHaversineDistanceKm(5.6037, -0.187, 5.6037, -0.187);
  assert.equal(d, 0);
});

test('calculateHaversineDistanceKm accurately computes Accra to Kumasi distance (~200 km)', () => {
  // Accra (5.6037, -0.1870) to Kumasi (6.6885, -1.6244)
  const d = calculateHaversineDistanceKm(5.6037, -0.187, 6.6885, -1.6244);
  assert.ok(d > 195 && d < 205, `Expected ~199 km, got ${d}`);
});

test('calculateHaversineDistanceKm computes Accra to Tamale distance (~430-445 km)', () => {
  // Accra (5.6037, -0.1870) to Tamale (9.4034, -0.8424)
  const d = calculateHaversineDistanceKm(5.6037, -0.187, 9.4034, -0.8424);
  assert.ok(d > 420 && d < 440, `Expected ~429 km, got ${d}`);
});

test('calculateHaversineDistanceKm matches antipodal half-circumference pi * R', () => {
  const d = calculateHaversineDistanceKm(0, 0, 0, 180);
  assert.ok(Math.abs(d - Math.PI * EARTH_RADIUS_KM) < 0.001);
});

test('calculateHaversineDistanceKm throws on out-of-range latitude/longitude', () => {
  assert.throws(() => calculateHaversineDistanceKm(95, 0, 5, 0), RangeError);
  assert.throws(() => calculateHaversineDistanceKm(5, 190, 5, 0), RangeError);
});

test('degreesToCompass maps cardinal and intercardinal bearings', () => {
  assert.equal(degreesToCompass(0), 'N');
  assert.equal(degreesToCompass(90), 'E');
  assert.equal(degreesToCompass(180), 'S');
  assert.equal(degreesToCompass(270), 'W');
  assert.equal(degreesToCompass(225), 'SW');
  assert.equal(degreesToCompass(null), 'N/A');
});

test('calculateBearingDeg computes due north from Accra to Tamale roughly N/NNW', () => {
  const bearing = calculateBearingDeg(5.6037, -0.187, 9.4034, -0.8424);
  assert.ok(bearing > 340 || bearing < 20, `Expected northward bearing, got ${bearing}`);
});

test('computeObservationFreshness classifies fresh, recent, stale, and unavailable', () => {
  const now = new Date('2026-12-05T08:00:00Z');
  assert.equal(computeObservationFreshness('2026-12-05T07:00:00Z', now).status, 'fresh');
  assert.equal(computeObservationFreshness('2026-12-05T02:00:00Z', now).status, 'recent');
  assert.equal(computeObservationFreshness('2026-12-03T02:00:00Z', now).status, 'stale');
  assert.equal(computeObservationFreshness(null, now).status, 'unavailable');
});

test('selectNearestSuitableStation skips stale/standby station and picks nearest suitable station', () => {
  const now = new Date('2026-12-05T08:00:00Z');
  const stations: StationWithObservation[] = [
    {
      wigosId: '0-288-0-00001',
      name: 'Standby Close Station',
      regionName: 'Greater Accra Region',
      latitude: 5.61,
      longitude: -0.19,
      elevationM: 50,
      barometerHeightM: 51,
      facilityType: 'landFixed',
      status: 'standBy',
      oscarUrl: null,
      latestObservation: {
        wigosId: '0-288-0-00001',
        stationName: 'Standby Close Station',
        regionName: 'Greater Accra Region',
        latitude: 5.61,
        longitude: -0.19,
        reportTime: '2026-12-05T07:00:00Z',
        phenomenonTime: '2026-12-05T07:00:00Z',
        temperatureC: 28,
        apparentTempC: 31,
        relativeHumidityPct: 80,
        pressureHpa: 1011,
        windSpeedMs: 4,
        windDirectionDeg: 210,
        precipitationMm: 0,
        cloudCoverPct: null,
        visibilityKm: null,
        source: 'GMet WIS 2.0',
        isOfficialGmet: true,
        completenessScore: 1,
        freshness: { status: 'fresh', ageMinutes: 60, label: '1h 0m ago' },
      },
    },
    {
      wigosId: '0-288-0-65473',
      name: 'TEMA',
      regionName: 'Greater Accra Region',
      latitude: 5.62,
      longitude: 0,
      elevationM: 12.2,
      barometerHeightM: 13.4,
      facilityType: 'landFixed',
      status: 'operational',
      oscarUrl: null,
      latestObservation: {
        wigosId: '0-288-0-65473',
        stationName: 'TEMA',
        regionName: 'Greater Accra Region',
        latitude: 5.62,
        longitude: 0,
        reportTime: '2026-12-05T06:00:00Z',
        phenomenonTime: '2026-12-05T06:00:00Z',
        temperatureC: 27.5,
        apparentTempC: 30.8,
        relativeHumidityPct: 84,
        pressureHpa: 1010.5,
        windSpeedMs: 5.2,
        windDirectionDeg: 220,
        precipitationMm: 0,
        cloudCoverPct: null,
        visibilityKm: null,
        source: 'GMet WIS 2.0',
        isOfficialGmet: true,
        completenessScore: 1,
        freshness: { status: 'fresh', ageMinutes: 120, label: '2h 0m ago' },
      },
    },
  ];

  const result = selectNearestSuitableStation(5.6037, -0.187, stations, { now });
  assert.equal(result.nearestStation?.station.wigosId, '0-288-0-00001');
  assert.equal(result.selectedStation?.station.wigosId, '0-288-0-65473');
  assert.equal(result.shouldFallbackToForecast, false);
  assert.ok((result.selectedStation?.distanceKm ?? 0) > 15);
});

test('selectNearestSuitableStation falls back to forecast when all stations are stale or far', () => {
  const now = new Date('2026-12-05T08:00:00Z');
  const stations: StationWithObservation[] = [
    {
      wigosId: '0-288-0-65467',
      name: 'BONGO',
      regionName: 'Upper East Region',
      latitude: 10.9133,
      longitude: -0.8091,
      elevationM: 210,
      barometerHeightM: 211.2,
      facilityType: 'landFixed',
      status: 'operational',
      oscarUrl: null,
      latestObservation: null,
    },
  ];
  const result = selectNearestSuitableStation(5.6037, -0.187, stations, { now });
  assert.equal(result.selectedStation, null);
  assert.equal(result.shouldFallbackToForecast, true);
  assert.ok(result.fallbackReason && result.fallbackReason.includes('BONGO'));
});

test('computeCompletenessScore calculates ratio of non-null fields', () => {
  const score = computeCompletenessScore({
    temperatureC: 28,
    relativeHumidityPct: 75,
    pressureHpa: 1010,
    windSpeedMs: null,
    windDirectionDeg: null,
    precipitationMm: null,
  });
  assert.equal(score, 0.5);
});

test('convertRecordsToCsv escapes commas and quotes properly', () => {
  const csv = convertRecordsToCsv([
    { station: 'Accra, Kotoka', tempC: 29.5 },
    { station: 'Kumasi "Main"', tempC: 27.1 },
  ]);
  assert.equal(
    csv,
    'station,tempC\n"Accra, Kotoka",29.5\n"Kumasi ""Main""",27.1'
  );
});

test('convertRecordsToCsv neutralizes spreadsheet formulas while preserving negative numeric coordinates', () => {
  const csv = convertRecordsToCsv([
    { station: '=HYPERLINK("http://evil")', lat: 5.6037, lon: -0.187, note: '+cmd' },
    { station: '@malicious', lat: 9.4, lon: -0.84, note: '\t=1+1' },
  ]);
  assert.equal(
    csv,
    'station,lat,lon,note\n"\'=HYPERLINK(""http://evil"")",5.6037,-0.187,\'+cmd\n\'@malicious,9.4,-0.84,\'\t=1+1'
  );
});
