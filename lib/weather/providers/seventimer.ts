import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import { resolveRegionFromCoordinates } from '../ghana-data.ts';
import { calculateHeatIndexC } from '../haversine.ts';
import type {
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  ProviderStatus,
} from '../types.ts';

const SEVENTIMER_BASE = 'https://www.7timer.info/bin/api.pl';

export interface SevenTimerDataseriesItem {
  timepoint: number;
  cloudcover?: number; // 1..9 scale
  lifted_index?: number;
  prec_type?: string;
  prec_amount?: number; // 0..9 scale
  temp2m?: number;
  rh2m?: string | number;
  wind10m?: {
    direction?: string;
    speed?: number; // 1..8 Beaufort-like scale
  };
  weather?: string;
}

export interface SevenTimerRawResponse {
  product?: string;
  init?: string; // e.g. "2026120606"
  dataseries?: SevenTimerDataseriesItem[];
}

export interface SevenTimerBundle {
  current: CurrentConditions | null;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  status: ProviderStatus;
}

const COMPASS_TO_DEG: Record<string, number> = {
  N: 0,
  NNE: 22.5,
  NE: 45,
  ENE: 67.5,
  E: 90,
  ESE: 112.5,
  SE: 135,
  SSE: 157.5,
  S: 180,
  SSW: 202.5,
  SW: 225,
  WSW: 247.5,
  W: 270,
  WNW: 292.5,
  NW: 315,
  NNW: 337.5,
};

// 7Timer wind10m.speed codes 1..8 -> approximate km/h
const WIND_SPEED_KMH_MAP: Record<number, number> = {
  1: 2,
  2: 8,
  3: 20,
  4: 34,
  5: 50,
  6: 70,
  7: 95,
  8: 118,
};

// 7Timer prec_amount 0..9 -> approximate mm/3h
const PRECIP_MM_MAP: Record<number, number> = {
  0: 0,
  1: 0.2,
  2: 0.8,
  3: 2.5,
  4: 7.0,
  5: 13.0,
  6: 22.0,
  7: 38.0,
  8: 60.0,
  9: 85.0,
};

export function parseSevenTimerInit(initStr?: string | null): Date {
  if (!initStr || !/^\d{10}$/.test(initStr.trim())) {
    return new Date();
  }
  const clean = initStr.trim();
  const year = Number(clean.slice(0, 4));
  const month = Number(clean.slice(4, 6)) - 1;
  const day = Number(clean.slice(6, 8));
  const hour = Number(clean.slice(8, 10));
  return new Date(Date.UTC(year, month, day, hour, 0, 0));
}

export function sevenTimerWeatherToLabel(code?: string | null): string {
  if (!code) return 'Variable Clouds';
  const base = code.replace(/(day|night)$/i, '').toLowerCase();
  switch (base) {
    case 'clear':
      return 'Clear Sky';
    case 'pcloudy':
      return 'Partly Cloudy';
    case 'mcloudy':
      return 'Mostly Cloudy';
    case 'cloudy':
      return 'Overcast';
    case 'humid':
      return 'Humid / Misty';
    case 'lightrain':
      return 'Light Rain';
    case 'oshower':
    case 'ishower':
      return 'Rain Showers';
    case 'rain':
      return 'Moderate to Heavy Rain';
    case 'ts':
    case 'tsrain':
      return 'Thunderstorm';
    default:
      return 'Variable Clouds';
  }
}

function parseRhPercent(raw?: string | number): number | null {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).replace('%', '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
}

export function normalizeSevenTimerResponse(
  raw: SevenTimerRawResponse,
  lat: number,
  lon: number,
  locationName: string,
  regionName: string,
  nowIso = new Date().toISOString()
): { current: CurrentConditions | null; hourly: HourlyForecastPoint[]; daily: DailyForecastPoint[] } {
  const series = raw.dataseries ?? [];
  if (!series.length) {
    return { current: null, hourly: [], daily: [] };
  }

  const initDate = parseSevenTimerInit(raw.init);

  const hourly: HourlyForecastPoint[] = series.map((item) => {
    const slotTime = new Date(initDate.getTime() + item.timepoint * 3600 * 1000);
    const timeIso = slotTime.toISOString().slice(0, 16);
    const temp = typeof item.temp2m === 'number' ? item.temp2m : 27;
    const rh = parseRhPercent(item.rh2m);
    const cloudPct =
      typeof item.cloudcover === 'number' ? Math.round((item.cloudcover / 9) * 100) : null;
    const windKmh =
      typeof item.wind10m?.speed === 'number'
        ? WIND_SPEED_KMH_MAP[item.wind10m.speed] ?? 12
        : 10;
    const windDeg = item.wind10m?.direction
      ? COMPASS_TO_DEG[item.wind10m.direction.toUpperCase()] ?? null
      : null;
    const precipMm =
      item.prec_type && item.prec_type !== 'none' && typeof item.prec_amount === 'number'
        ? PRECIP_MM_MAP[item.prec_amount] ?? 0
        : 0;
    const precipProbPct =
      item.prec_type && item.prec_type !== 'none'
        ? Math.min(95, Math.max(25, (item.prec_amount ?? 1) * 18))
        : cloudPct && cloudPct >= 75
        ? 20
        : 5;

    return {
      time: timeIso,
      temperatureC: temp,
      apparentTempC: rh !== null ? calculateHeatIndexC(temp, rh) : temp,
      relativeHumidityPct: rh,
      precipProbabilityPct: precipProbPct,
      precipitationMm: precipMm,
      windSpeedKmh: windKmh,
      windDirectionDeg: windDeg,
      pressureHpa: null,
      cloudCoverPct: cloudPct,
      visibilityKm: null,
      uvIndex: null,
      source: '7Timer! NOAA/GFS Civil Model (Key-Free)',
    };
  });

  const dailyBuckets = new Map<string, { items: SevenTimerDataseriesItem[]; hours: HourlyForecastPoint[] }>();
  series.forEach((item, idx) => {
    const h = hourly[idx];
    const dateKey = h.time.slice(0, 10);
    const bucket = dailyBuckets.get(dateKey) || { items: [], hours: [] };
    bucket.items.push(item);
    bucket.hours.push(h);
    dailyBuckets.set(dateKey, bucket);
  });

  const daily: DailyForecastPoint[] = Array.from(dailyBuckets.entries())
    .slice(0, 7)
    .map(([date, { items, hours }]) => {
      const temps = hours.map((h) => h.temperatureC);
      const winds = hours.map((h) => h.windSpeedKmh);
      const probs = hours
        .map((h) => h.precipProbabilityPct)
        .filter((v): v is number => v !== null);
      const precipSum = hours.reduce((s, h) => s + h.precipitationMm, 0);
      const mid = items[Math.floor(items.length / 2)] ?? items[0];
      const midHour = hours[Math.floor(hours.length / 2)] ?? hours[0];

      return {
        date,
        tempMinC: Number(Math.min(...temps).toFixed(1)),
        tempMaxC: Number(Math.max(...temps).toFixed(1)),
        precipSumMm: Number(precipSum.toFixed(1)),
        precipProbabilityMaxPct: probs.length ? Math.max(...probs) : 0,
        windSpeedMaxKmh: Number(Math.max(...winds).toFixed(1)),
        windDirectionDominantDeg: midHour?.windDirectionDeg ?? null,
        uvIndexMax: null,
        sunrise: `${date}T05:58`,
        sunset: `${date}T17:48`,
        conditionLabel: sevenTimerWeatherToLabel(mid?.weather),
        source: '7Timer! NOAA/GFS Civil Model (Key-Free)',
      };
    });

  const first = hourly[0];
  const firstRaw = series[0];

  const current: CurrentConditions | null = first
    ? {
        latitude: lat,
        longitude: lon,
        locationName,
        regionName,
        temperatureC: first.temperatureC,
        apparentTempC: first.apparentTempC,
        relativeHumidityPct: first.relativeHumidityPct,
        precipitationMm: first.precipitationMm,
        precipitationProbabilityPct: first.precipProbabilityPct,
        windSpeedKmh: first.windSpeedKmh,
        windDirectionDeg: first.windDirectionDeg,
        pressureHpa: null,
        cloudCoverPct: first.cloudCoverPct,
        visibilityKm: null,
        uvIndex: null,
        sunrise: daily[0]?.sunrise ?? null,
        sunset: daily[0]?.sunset ?? null,
        conditionLabel: sevenTimerWeatherToLabel(firstRaw?.weather),
        observationTime: initDate.toISOString(),
        fetchedAt: nowIso,
        source: '7Timer! NOAA/GFS Civil Forecast (Key-Free)',
        isOfficialGmet: false,
        isDemonstrationMode: false,
      }
    : null;

  return { current, hourly, daily };
}

export async function fetchSevenTimerForecast(
  lat: number,
  lon: number,
  locationName: string,
  regionName?: string
): Promise<SevenTimerBundle> {
  const resolvedRegion = regionName || resolveRegionFromCoordinates(lat, lon);
  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  const cacheKey = `7timer:civil:v1:${latStr}:${lonStr}`;

  const cached = await getCachedValue<SevenTimerBundle>(cacheKey);
  if (cached) {
    return {
      ...cached,
      current: cached.current
        ? {
            ...cached.current,
            locationName,
            regionName: resolvedRegion,
          }
        : null,
    };
  }

  const nowIso = new Date().toISOString();
  try {
    const params = new URLSearchParams({
      lon: lonStr,
      lat: latStr,
      product: 'civil',
      output: 'json',
      unit: 'metric',
    });
    const res = await fetchWithRetry(`${SEVENTIMER_BASE}?${params.toString()}`, {
      timeoutMs: 7000,
      retries: 1,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'meteoGH/1.0 (https://meteo.gov.gh)',
      },
    });
    if (!res.ok) {
      throw new Error(`7Timer! API returned HTTP ${res.status}`);
    }
    const raw = (await res.json()) as SevenTimerRawResponse;
    const normalized = normalizeSevenTimerResponse(
      raw,
      lat,
      lon,
      locationName,
      resolvedRegion,
      nowIso
    );

    const bundle: SevenTimerBundle = {
      ...normalized,
      status: {
        providerKey: 'seventimer_gfs',
        name: '7Timer! NOAA/GFS Forecast',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 180,
        status: normalized.current ? 'connected' : 'degraded',
        lastSyncAt: nowIso,
        lastError: null,
        recordsAvailable: normalized.hourly.length + normalized.daily.length,
      },
    };

    await setCachedValue(cacheKey, bundle, 1800);
    return bundle;
  } catch (err) {
    const message = err instanceof Error ? err.message : '7Timer! API unreachable';
    return {
      current: null,
      hourly: [],
      daily: [],
      status: {
        providerKey: 'seventimer_gfs',
        name: '7Timer! NOAA/GFS Forecast',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 180,
        status: 'unavailable',
        lastSyncAt: nowIso,
        lastError: message,
        recordsAvailable: 0,
      },
    };
  }
}
