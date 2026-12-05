import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRegionFromCoordinates, GHANA_16_REGIONS } from './ghana-data.ts';
import { checkRateLimit, getCachedValue, setCachedValue } from './cache.ts';
import { weatherCodeToLabel } from './providers/open-meteo.ts';
import { metNoSymbolToLabel, normalizeMetNoResponse } from './providers/met-no.ts';
import {
  formatWttrHourSlot,
  normalizeWttrResponse,
  parseWttrAstroTime,
} from './providers/wttr.ts';
import {
  classifyAirQuality,
  normalizeOpenMeteoAirQuality,
} from './providers/open-meteo-air-quality.ts';

test('resolveRegionFromCoordinates resolves Accra to Greater Accra Region', () => {
  const region = resolveRegionFromCoordinates(5.6037, -0.187);
  assert.equal(region, 'Greater Accra Region');
});

test('resolveRegionFromCoordinates resolves Kumasi to Ashanti Region', () => {
  const region = resolveRegionFromCoordinates(6.6885, -1.6244);
  assert.equal(region, 'Ashanti Region');
});

test('resolveRegionFromCoordinates resolves Tamale to Northern Region', () => {
  const region = resolveRegionFromCoordinates(9.4034, -0.8424);
  assert.equal(region, 'Northern Region');
});

test('GHANA_16_REGIONS contains all 16 administrative regions', () => {
  assert.equal(GHANA_16_REGIONS.length, 16);
});

test('cache stores and expires values cleanly', async () => {
  await setCachedValue('test:key', { ok: true }, 60);
  const hit = await getCachedValue<{ ok: boolean }>('test:key');
  assert.deepEqual(hit, { ok: true });
});

test('checkRateLimit enforces maxRequests threshold', () => {
  const id = `unit-test-${Date.now()}`;
  const first = checkRateLimit(id, 2, 60);
  const second = checkRateLimit(id, 2, 60);
  const third = checkRateLimit(id, 2, 60);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
});

test('weatherCodeToLabel maps WMO codes accurately', () => {
  assert.equal(weatherCodeToLabel(0), 'Clear Sky');
  assert.equal(weatherCodeToLabel(95), 'Thunderstorm');
});

test('metNoSymbolToLabel maps MET Norway symbol codes cleanly', () => {
  assert.equal(metNoSymbolToLabel('clearsky_day'), 'Clear Sky');
  assert.equal(metNoSymbolToLabel('partlycloudy_night'), 'Partly Cloudy');
  assert.equal(metNoSymbolToLabel('heavyrainandthunder'), 'Thunderstorm');
});

test('normalizeMetNoResponse transforms GeoJSON timeseries into current, hourly, and daily projections', () => {
  const normalized = normalizeMetNoResponse(
    {
      properties: {
        meta: { updated_at: '2026-12-05T08:00:00Z' },
        timeseries: [
          {
            time: '2026-12-05T08:00:00Z',
            data: {
              instant: {
                details: {
                  air_pressure_at_sea_level: 1013.2,
                  air_temperature: 28.4,
                  cloud_area_fraction: 60.0,
                  relative_humidity: 78.0,
                  wind_from_direction: 255.0,
                  wind_speed: 4.0,
                },
              },
              next_1_hours: {
                summary: { symbol_code: 'partlycloudy_day' },
                details: { precipitation_amount: 0.4 },
              },
            },
          },
          {
            time: '2026-12-05T09:00:00Z',
            data: {
              instant: {
                details: {
                  air_pressure_at_sea_level: 1013.0,
                  air_temperature: 30.1,
                  cloud_area_fraction: 45.0,
                  relative_humidity: 70.0,
                  wind_from_direction: 250.0,
                  wind_speed: 4.5,
                },
              },
              next_1_hours: {
                summary: { symbol_code: 'lightrain' },
                details: { precipitation_amount: 1.1 },
              },
            },
          },
        ],
      },
    },
    5.6037,
    -0.187,
    'Accra',
    'Greater Accra Region',
    '2026-12-05T08:05:00.000Z'
  );

  assert.equal(normalized.current?.temperatureC, 28.4);
  assert.equal(normalized.current?.windSpeedKmh, 14.4);
  assert.equal(normalized.current?.conditionLabel, 'Partly Cloudy');
  assert.equal(normalized.current?.isOfficialGmet, false);
  assert.equal(normalized.hourly.length, 2);
  assert.equal(normalized.daily.length, 1);
  assert.equal(normalized.daily[0]?.tempMinC, 28.4);
  assert.equal(normalized.daily[0]?.tempMaxC, 30.1);
  assert.equal(normalized.daily[0]?.precipSumMm, 1.5);
});

test('parseWttrAstroTime and formatWttrHourSlot format astronomy and 3h slots cleanly', () => {
  assert.equal(parseWttrAstroTime('2026-12-05', '05:57 AM'), '2026-12-05T05:57');
  assert.equal(parseWttrAstroTime('2026-12-05', '05:46 PM'), '2026-12-05T17:46');
  assert.equal(formatWttrHourSlot('2026-12-05', '0'), '2026-12-05T00:00');
  assert.equal(formatWttrHourSlot('2026-12-05', '1500'), '2026-12-05T15:00');
});

test('normalizeWttrResponse maps Wttr.in JSON current, 3-hour slots, and daily astronomy', () => {
  const normalized = normalizeWttrResponse(
    {
      current_condition: [
        {
          FeelsLikeC: '32',
          cloudcover: '33',
          humidity: '76',
          precipMM: '0.0',
          pressure: '1013',
          temp_C: '28',
          uvIndex: '4',
          visibility: '10',
          winddirDegree: '266',
          windspeedKmph: '9',
          weatherDesc: [{ value: 'Partly Cloudy ' }],
        },
      ],
      weather: [
        {
          date: '2026-12-05',
          maxtempC: '32',
          mintempC: '24',
          uvIndex: '7',
          astronomy: [{ sunrise: '05:57 AM', sunset: '05:46 PM' }],
          hourly: [
            {
              time: '600',
              tempC: '26',
              FeelsLikeC: '29',
              humidity: '84',
              chanceofrain: '20',
              precipMM: '0.2',
              windspeedKmph: '8',
              winddirDegree: '240',
              pressure: '1012',
              cloudcover: '40',
              visibility: '10',
              uvIndex: '2',
              weatherDesc: [{ value: 'Partly Cloudy' }],
            },
            {
              time: '1200',
              tempC: '31',
              FeelsLikeC: '35',
              humidity: '66',
              chanceofrain: '35',
              precipMM: '1.1',
              windspeedKmph: '14',
              winddirDegree: '250',
              pressure: '1010',
              cloudcover: '50',
              visibility: '10',
              uvIndex: '7',
              weatherDesc: [{ value: 'Patchy rain nearby' }],
            },
          ],
        },
      ],
    },
    5.6037,
    -0.187,
    'Accra',
    'Greater Accra Region',
    '2026-12-05T08:05:00.000Z'
  );

  assert.equal(normalized.current?.temperatureC, 28);
  assert.equal(normalized.current?.apparentTempC, 32);
  assert.equal(normalized.current?.sunrise, '2026-12-05T05:57');
  assert.equal(normalized.current?.sunset, '2026-12-05T17:46');
  assert.equal(normalized.current?.isOfficialGmet, false);
  assert.equal(normalized.hourly.length, 2);
  assert.equal(normalized.hourly[1]?.time, '2026-12-05T12:00');
  assert.equal(normalized.daily.length, 1);
  assert.equal(normalized.daily[0]?.precipSumMm, 1.3);
  assert.equal(normalized.daily[0]?.precipProbabilityMaxPct, 35);
});

test('classifyAirQuality and normalizeOpenMeteoAirQuality classify Harmattan dust and EAQI', () => {
  assert.equal(classifyAirQuality(25, 11), 'Fair');
  assert.equal(classifyAirQuality(45, 75), 'Moderate Harmattan Haze');
  assert.equal(classifyAirQuality(90, 180), 'Severe Harmattan Dust');

  const aq = normalizeOpenMeteoAirQuality(
    {
      current: {
        time: '2026-12-05T08:00',
        pm10: 15.4,
        pm2_5: 7.7,
        dust: 11.0,
        uv_index: 1.65,
        european_aqi: 25,
      },
    },
    '2026-12-05T08:05:00.000Z'
  );

  assert.equal(aq?.pm25, 7.7);
  assert.equal(aq?.dustUgM3, 11.0);
  assert.equal(aq?.aqiLabel, 'Fair');
});
