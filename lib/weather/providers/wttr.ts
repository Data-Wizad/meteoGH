import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import { resolveRegionFromCoordinates } from '../ghana-data.ts';
import type {
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  ProviderStatus,
} from '../types.ts';

const WTTR_BASE = 'https://wttr.in';

export function parseWttrAstroTime(dateStr: string, rawTime?: string | null): string | null {
  if (!rawTime) return null;
  const trimmed = rawTime.trim();
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmed);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2];
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  return `${dateStr}T${String(hour).padStart(2, '0')}:${minute}`;
}

export function formatWttrHourSlot(dateStr: string, timeCode?: string | null): string {
  const num = Number(timeCode ?? 0);
  const hour = Number.isFinite(num) ? Math.floor(num / 100) : 0;
  return `${dateStr}T${String(Math.max(0, Math.min(23, hour))).padStart(2, '0')}:00`;
}

function toNum(value: string | number | undefined | null): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface WttrHourlyEntry {
  time?: string;
  tempC?: string;
  FeelsLikeC?: string;
  humidity?: string;
  chanceofrain?: string;
  precipMM?: string;
  windspeedKmph?: string;
  winddirDegree?: string;
  pressure?: string;
  cloudcover?: string;
  visibility?: string;
  uvIndex?: string;
  weatherDesc?: Array<{ value?: string }>;
}

export interface WttrDayEntry {
  date: string;
  maxtempC?: string;
  mintempC?: string;
  uvIndex?: string;
  astronomy?: Array<{
    sunrise?: string;
    sunset?: string;
  }>;
  hourly?: WttrHourlyEntry[];
}

export interface WttrRawResponse {
  current_condition?: Array<{
    FeelsLikeC?: string;
    cloudcover?: string;
    humidity?: string;
    observation_time?: string;
    precipMM?: string;
    pressure?: string;
    temp_C?: string;
    uvIndex?: string;
    visibility?: string;
    winddirDegree?: string;
    windspeedKmph?: string;
    weatherDesc?: Array<{ value?: string }>;
  }>;
  weather?: WttrDayEntry[];
}

export interface WttrForecastBundle {
  current: CurrentConditions | null;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  status: ProviderStatus;
}

export function normalizeWttrResponse(
  raw: WttrRawResponse,
  lat: number,
  lon: number,
  locationName: string,
  regionName: string,
  nowIso = new Date().toISOString()
): Omit<WttrForecastBundle, 'status'> {
  const cur = raw.current_condition?.[0];
  const days = raw.weather ?? [];
  const todayDate = days[0]?.date ?? nowIso.slice(0, 10);

  const hourly: HourlyForecastPoint[] = [];
  for (const day of days) {
    for (const h of day.hourly ?? []) {
      hourly.push({
        time: formatWttrHourSlot(day.date, h.time),
        temperatureC: toNum(h.tempC) ?? 0,
        apparentTempC: toNum(h.FeelsLikeC),
        relativeHumidityPct: toNum(h.humidity),
        precipProbabilityPct: toNum(h.chanceofrain),
        precipitationMm: toNum(h.precipMM) ?? 0,
        windSpeedKmh: toNum(h.windspeedKmph) ?? 0,
        windDirectionDeg: toNum(h.winddirDegree),
        pressureHpa: toNum(h.pressure),
        cloudCoverPct: toNum(h.cloudcover),
        visibilityKm: toNum(h.visibility),
        uvIndex: toNum(h.uvIndex),
        source: 'Wttr.in Global Weather JSON',
      });
    }
  }

  const daily: DailyForecastPoint[] = days.map((day) => {
    const slots = day.hourly ?? [];
    const precipSum = slots.reduce((sum, s) => sum + (toNum(s.precipMM) ?? 0), 0);
    const rainProbs = slots
      .map((s) => toNum(s.chanceofrain))
      .filter((v): v is number => v !== null);
    const winds = slots
      .map((s) => toNum(s.windspeedKmph))
      .filter((v): v is number => v !== null);
    const middaySlot = slots[Math.floor(slots.length / 2)] ?? slots[0];
    const conditionText =
      middaySlot?.weatherDesc?.[0]?.value?.trim() || 'Partly Cloudy';

    return {
      date: day.date,
      tempMinC: toNum(day.mintempC) ?? 0,
      tempMaxC: toNum(day.maxtempC) ?? 0,
      precipSumMm: Number(precipSum.toFixed(1)),
      precipProbabilityMaxPct: rainProbs.length ? Math.max(...rainProbs) : null,
      windSpeedMaxKmh: winds.length ? Math.max(...winds) : 0,
      windDirectionDominantDeg: toNum(middaySlot?.winddirDegree),
      uvIndexMax: toNum(day.uvIndex),
      sunrise: parseWttrAstroTime(day.date, day.astronomy?.[0]?.sunrise),
      sunset: parseWttrAstroTime(day.date, day.astronomy?.[0]?.sunset),
      conditionLabel: conditionText,
      source: 'Wttr.in Global Weather JSON',
    };
  });

  const currentHourRainProb = hourly[0]?.precipProbabilityPct ?? null;

  const current: CurrentConditions | null = cur
    ? {
        latitude: lat,
        longitude: lon,
        locationName,
        regionName,
        temperatureC: toNum(cur.temp_C),
        apparentTempC: toNum(cur.FeelsLikeC),
        relativeHumidityPct: toNum(cur.humidity),
        precipitationMm: toNum(cur.precipMM),
        precipitationProbabilityPct: currentHourRainProb,
        windSpeedKmh: toNum(cur.windspeedKmph),
        windDirectionDeg: toNum(cur.winddirDegree),
        pressureHpa: toNum(cur.pressure),
        cloudCoverPct: toNum(cur.cloudcover),
        visibilityKm: toNum(cur.visibility),
        uvIndex: toNum(cur.uvIndex),
        sunrise: parseWttrAstroTime(todayDate, days[0]?.astronomy?.[0]?.sunrise),
        sunset: parseWttrAstroTime(todayDate, days[0]?.astronomy?.[0]?.sunset),
        conditionLabel: cur.weatherDesc?.[0]?.value?.trim() || 'Variable Clouds',
        observationTime: nowIso,
        fetchedAt: nowIso,
        source: 'Wttr.in Global Weather Feed (Key-Free)',
        isOfficialGmet: false,
        isDemonstrationMode: false,
      }
    : null;

  return { current, hourly, daily };
}

export async function fetchWttrForecast(
  lat: number,
  lon: number,
  locationName: string,
  regionName?: string
): Promise<WttrForecastBundle> {
  const resolvedRegion = regionName || resolveRegionFromCoordinates(lat, lon);
  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  const cacheKey = `wttr:forecast:v1:${latStr}:${lonStr}`;

  const cached = await getCachedValue<WttrForecastBundle>(cacheKey);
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
    const url = `${WTTR_BASE}/${latStr},${lonStr}?format=j1`;
    const res = await fetchWithRetry(url, {
      timeoutMs: 7000,
      retries: 1,
      headers: {
        'User-Agent': 'meteoGH/1.0 (https://meteo.gov.gh)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Wttr.in returned HTTP ${res.status}`);
    }

    const raw = (await res.json()) as WttrRawResponse;
    const normalized = normalizeWttrResponse(raw, lat, lon, locationName, resolvedRegion, nowIso);

    const bundle: WttrForecastBundle = {
      ...normalized,
      status: {
        providerKey: 'wttr_in',
        name: 'Wttr.in Global Forecast',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 30,
        status: normalized.current ? 'connected' : 'degraded',
        lastSyncAt: nowIso,
        lastError: null,
        recordsAvailable: normalized.hourly.length + normalized.daily.length,
      },
    };

    await setCachedValue(cacheKey, bundle, 900);
    return bundle;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Wttr.in API unreachable';
    return {
      current: null,
      hourly: [],
      daily: [],
      status: {
        providerKey: 'wttr_in',
        name: 'Wttr.in Global Forecast',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 30,
        status: 'unavailable',
        lastSyncAt: nowIso,
        lastError: message,
        recordsAvailable: 0,
      },
    };
  }
}
