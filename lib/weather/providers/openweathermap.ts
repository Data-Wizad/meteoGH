import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import { resolveRegionFromCoordinates } from '../ghana-data.ts';
import type {
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  ProviderStatus,
} from '../types.ts';

const OWM_BASE = 'https://api.openweathermap.org/data/2.5';

export interface OwmCurrentResponse {
  coord?: { lon: number; lat: number };
  weather?: Array<{ id: number; main: string; description: string; icon: string }>;
  main?: {
    temp?: number;
    feels_like?: number;
    temp_min?: number;
    temp_max?: number;
    pressure?: number;
    humidity?: number;
  };
  visibility?: number;
  wind?: { speed?: number; deg?: number };
  clouds?: { all?: number };
  rain?: { '1h'?: number; '3h'?: number };
  sys?: { sunrise?: number; sunset?: number; country?: string };
  dt?: number;
  name?: string;
}

export interface OwmForecastItem {
  dt: number;
  main?: {
    temp?: number;
    feels_like?: number;
    temp_min?: number;
    temp_max?: number;
    pressure?: number;
    humidity?: number;
  };
  weather?: Array<{ id: number; main: string; description: string; icon: string }>;
  clouds?: { all?: number };
  wind?: { speed?: number; deg?: number };
  visibility?: number;
  pop?: number; // Probability of precipitation (0 to 1)
  rain?: { '3h'?: number };
  dt_txt?: string;
}

export interface OwmForecastResponse {
  cod?: string | number;
  message?: string | number;
  cnt?: number;
  list?: OwmForecastItem[];
  city?: { name?: string; sunrise?: number; sunset?: number; country?: string };
}

export interface OpenWeatherMapBundle {
  current: CurrentConditions | null;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  status: ProviderStatus;
}

export function normalizeOpenWeatherMapResponse(
  currentRaw: OwmCurrentResponse | null,
  forecastRaw: OwmForecastResponse | null,
  lat: number,
  lon: number,
  locationName: string,
  regionName: string,
  nowIso = new Date().toISOString()
): { current: CurrentConditions | null; hourly: HourlyForecastPoint[]; daily: DailyForecastPoint[] } {
  const curMain = currentRaw?.main;
  const curWeather = currentRaw?.weather?.[0];
  const curWind = currentRaw?.wind;
  const curSys = currentRaw?.sys;

  const current: CurrentConditions | null = currentRaw && curMain
    ? {
        latitude: lat,
        longitude: lon,
        locationName,
        regionName,
        temperatureC: curMain.temp ?? null,
        apparentTempC: curMain.feels_like ?? null,
        relativeHumidityPct: curMain.humidity ?? null,
        precipitationMm: currentRaw.rain?.['1h'] ?? currentRaw.rain?.['3h'] ?? 0,
        precipitationProbabilityPct: null,
        windSpeedKmh: curWind?.speed !== undefined ? Number((curWind.speed * 3.6).toFixed(1)) : null,
        windDirectionDeg: curWind?.deg ?? null,
        pressureHpa: curMain.pressure ?? null,
        cloudCoverPct: currentRaw.clouds?.all ?? null,
        visibilityKm: currentRaw.visibility !== undefined ? Number((currentRaw.visibility / 1000).toFixed(1)) : null,
        uvIndex: null,
        sunrise: curSys?.sunrise ? new Date(curSys.sunrise * 1000).toISOString().slice(0, 16) : null,
        sunset: curSys?.sunset ? new Date(curSys.sunset * 1000).toISOString().slice(0, 16) : null,
        conditionLabel: curWeather?.description ? curWeather.description.charAt(0).toUpperCase() + curWeather.description.slice(1) : 'Current Conditions',
        observationTime: currentRaw.dt ? new Date(currentRaw.dt * 1000).toISOString() : nowIso,
        fetchedAt: nowIso,
        source: 'OpenWeatherMap Current & Forecast API',
        isOfficialGmet: false,
        isDemonstrationMode: false,
      }
    : null;

  const list = forecastRaw?.list ?? [];
  const hourly: HourlyForecastPoint[] = list.map((item) => {
    const itemMain = item.main;
    const itemWeather = item.weather?.[0];
    const itemWind = item.wind;
    const timeIso = item.dt_txt ? item.dt_txt.replace(' ', 'T').slice(0, 16) : new Date(item.dt * 1000).toISOString().slice(0, 16);

    return {
      time: timeIso,
      temperatureC: itemMain?.temp ?? 0,
      apparentTempC: itemMain?.feels_like ?? null,
      relativeHumidityPct: itemMain?.humidity ?? null,
      precipProbabilityPct: item.pop !== undefined ? Math.round(item.pop * 100) : null,
      precipitationMm: item.rain?.['3h'] ?? 0,
      windSpeedKmh: itemWind?.speed !== undefined ? Number((itemWind.speed * 3.6).toFixed(1)) : 0,
      windDirectionDeg: itemWind?.deg ?? null,
      pressureHpa: itemMain?.pressure ?? null,
      cloudCoverPct: item.clouds?.all ?? null,
      visibilityKm: item.visibility !== undefined ? Number((item.visibility / 1000).toFixed(1)) : null,
      uvIndex: null,
      source: 'OpenWeatherMap 3-Hour Forecast',
    };
  });

  // Group 3-hour list items by date to build daily summary points
  const dailyMap = new Map<string, Array<OwmForecastItem>>();
  for (const item of list) {
    const dateStr = item.dt_txt ? item.dt_txt.slice(0, 10) : new Date(item.dt * 1000).toISOString().slice(0, 10);
    const existing = dailyMap.get(dateStr) || [];
    existing.push(item);
    dailyMap.set(dateStr, existing);
  }

  const daily: DailyForecastPoint[] = Array.from(dailyMap.entries()).map(([date, items]) => {
    const temps = items.map((i) => i.main?.temp ?? 0).filter((v) => Number.isFinite(v));
    const rains = items.map((i) => i.rain?.['3h'] ?? 0);
    const pops = items.map((i) => (i.pop !== undefined ? i.pop * 100 : 0));
    const winds = items.map((i) => (i.wind?.speed !== undefined ? i.wind.speed * 3.6 : 0));
    const midday = items[Math.floor(items.length / 2)] ?? items[0];

    return {
      date,
      tempMinC: temps.length ? Math.min(...temps) : 24,
      tempMaxC: temps.length ? Math.max(...temps) : 32,
      precipSumMm: Number(rains.reduce((a, b) => a + b, 0).toFixed(1)),
      precipProbabilityMaxPct: pops.length ? Math.round(Math.max(...pops)) : null,
      windSpeedMaxKmh: winds.length ? Number(Math.max(...winds).toFixed(1)) : 10,
      windDirectionDominantDeg: midday?.wind?.deg ?? null,
      uvIndexMax: null,
      sunrise: forecastRaw?.city?.sunrise ? new Date(forecastRaw.city.sunrise * 1000).toISOString().slice(0, 16) : null,
      sunset: forecastRaw?.city?.sunset ? new Date(forecastRaw.city.sunset * 1000).toISOString().slice(0, 16) : null,
      conditionLabel: midday?.weather?.[0]?.description ? midday.weather[0].description.charAt(0).toUpperCase() + midday.weather[0].description.slice(1) : 'Forecast',
      source: 'OpenWeatherMap 5-Day Forecast',
    };
  });

  return { current, hourly, daily };
}

export async function fetchOpenWeatherMapForecast(
  lat: number,
  lon: number,
  locationName: string,
  regionName?: string
): Promise<OpenWeatherMapBundle> {
  const resolvedRegion = regionName || resolveRegionFromCoordinates(lat, lon);
  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  const cacheKey = `owm:forecast:v1:${latStr}:${lonStr}`;

  const cached = await getCachedValue<OpenWeatherMapBundle>(cacheKey);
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

  const apiKey = '';
  const nowIso = new Date().toISOString();

  if (!apiKey) {
    // Graceful fallback when API key is not configured
    return {
      current: null,
      hourly: [],
      daily: [],
      status: {
        providerKey: 'openweathermap',
        name: 'OpenWeatherMap API',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 30,
        status: 'unavailable',
        lastSyncAt: nowIso,
        lastError: 'OPENWEATHERMAP_API_KEY not configured in environment variables.',
        recordsAvailable: 0,
      },
    };
  }

  try {
    const currentUrl = `${OWM_BASE}/weather?lat=${latStr}&lon=${lonStr}&units=metric&appid=${apiKey}`;
    const forecastUrl = `${OWM_BASE}/forecast?lat=${latStr}&lon=${lonStr}&units=metric&appid=${apiKey}`;

    const [currentRes, forecastRes] = await Promise.all([
      fetchWithRetry(currentUrl, { timeoutMs: 7000, retries: 1 }),
      fetchWithRetry(forecastUrl, { timeoutMs: 7000, retries: 1 }),
    ]);

    const currentRaw = currentRes.ok ? ((await currentRes.json()) as OwmCurrentResponse) : null;
    const forecastRaw = forecastRes.ok ? ((await forecastRes.json()) as OwmForecastResponse) : null;

    const normalized = normalizeOpenWeatherMapResponse(
      currentRaw,
      forecastRaw,
      lat,
      lon,
      locationName,
      resolvedRegion,
      nowIso
    );

    const bundle: OpenWeatherMapBundle = {
      ...normalized,
      status: {
        providerKey: 'openweathermap',
        name: 'OpenWeatherMap API',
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
    const message = err instanceof Error ? err.message : 'OpenWeatherMap API error';
    return {
      current: null,
      hourly: [],
      daily: [],
      status: {
        providerKey: 'openweathermap',
        name: 'OpenWeatherMap API',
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
