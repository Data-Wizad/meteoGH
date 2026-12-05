import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import type { AirQualitySummary, ProviderStatus } from '../types.ts';

const OPEN_METEO_AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

export function classifyAirQuality(
  europeanAqi: number | null,
  dustUgM3: number | null
): string {
  if (dustUgM3 !== null && dustUgM3 >= 150) return 'Severe Harmattan Dust';
  if (dustUgM3 !== null && dustUgM3 >= 60) return 'Moderate Harmattan Haze';
  if (europeanAqi === null) return 'Available';
  if (europeanAqi <= 20) return 'Good';
  if (europeanAqi <= 40) return 'Fair';
  if (europeanAqi <= 60) return 'Moderate';
  if (europeanAqi <= 80) return 'Poor';
  return 'Very Poor';
}

export interface OpenMeteoAirQualityRaw {
  current?: {
    time?: string;
    pm10?: number;
    pm2_5?: number;
    dust?: number;
    uv_index?: number;
    european_aqi?: number;
  };
}

export interface AirQualityBundle {
  airQuality: AirQualitySummary | null;
  status: ProviderStatus;
}

export function normalizeOpenMeteoAirQuality(
  raw: OpenMeteoAirQualityRaw,
  nowIso = new Date().toISOString()
): AirQualitySummary | null {
  const c = raw.current;
  if (!c) return null;
  const europeanAqi = c.european_aqi ?? null;
  const dustUgM3 = c.dust ?? null;
  return {
    pm25: c.pm2_5 ?? null,
    pm10: c.pm10 ?? null,
    dustUgM3,
    europeanAqi,
    uvIndex: c.uv_index ?? null,
    aqiLabel: classifyAirQuality(europeanAqi, dustUgM3),
    observationTime: c.time ? `${c.time}:00Z` : nowIso,
    source: 'Open-Meteo CAMS Air Quality & Dust API (Key-Free)',
  };
}

export async function fetchOpenMeteoAirQuality(
  lat: number,
  lon: number
): Promise<AirQualityBundle> {
  const keyLat = lat.toFixed(3);
  const keyLon = lon.toFixed(3);
  const cacheKey = `openmeteo:aq:v1:${keyLat}:${keyLon}`;
  const cached = await getCachedValue<AirQualityBundle>(cacheKey);
  if (cached) return cached;

  const nowIso = new Date().toISOString();
  const params = new URLSearchParams({
    latitude: keyLat,
    longitude: keyLon,
    current: 'pm10,pm2_5,dust,uv_index,european_aqi',
    timezone: 'Africa/Accra',
  });

  try {
    const res = await fetchWithRetry(`${OPEN_METEO_AIR_QUALITY_URL}?${params.toString()}`, {
      timeoutMs: 6000,
      retries: 1,
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo Air Quality returned HTTP ${res.status}`);
    }
    const raw = (await res.json()) as OpenMeteoAirQualityRaw;
    const airQuality = normalizeOpenMeteoAirQuality(raw, nowIso);
    const bundle: AirQualityBundle = {
      airQuality,
      status: {
        providerKey: 'open_meteo_air_quality',
        name: 'Open-Meteo Air Quality & Dust',
        providerType: 'air_quality',
        isOfficial: false,
        updateFrequencyMinutes: 60,
        status: airQuality ? 'connected' : 'degraded',
        lastSyncAt: nowIso,
        lastError: null,
        recordsAvailable: airQuality ? 1 : 0,
      },
    };
    await setCachedValue(cacheKey, bundle, 900);
    return bundle;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Air Quality API unreachable';
    return {
      airQuality: null,
      status: {
        providerKey: 'open_meteo_air_quality',
        name: 'Open-Meteo Air Quality & Dust',
        providerType: 'air_quality',
        isOfficial: false,
        updateFrequencyMinutes: 60,
        status: 'unavailable',
        lastSyncAt: nowIso,
        lastError: message,
        recordsAvailable: 0,
      },
    };
  }
}
