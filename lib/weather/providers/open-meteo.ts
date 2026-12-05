import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import { resolveRegionFromCoordinates } from '../ghana-data.ts';
import type {
  CurrentConditions,
  DailyForecastPoint,
  HistoricalWeatherRecord,
  HourlyForecastPoint,
  ProviderStatus,
} from '../types.ts';

const OPEN_METEO_BASE =
  process.env.OPEN_METEO_BASE_URL || 'https://api.open-meteo.com/v1';
const OPEN_METEO_ARCHIVE =
  process.env.OPEN_METEO_ARCHIVE_URL || 'https://archive-api.open-meteo.com/v1';

export function weatherCodeToLabel(code: number | null | undefined): string {
  if (code === null || code === undefined) return 'Partly Cloudy';
  if (code === 0) return 'Clear Sky';
  if (code <= 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Mist / Harmattan Haze';
  if (code >= 51 && code <= 57) return 'Light Drizzle';
  if (code >= 61 && code <= 65) return 'Moderate to Heavy Rain';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Variable Clouds';
}

export interface OpenMeteoForecastBundle {
  current: CurrentConditions;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  status: ProviderStatus;
}

export async function fetchOpenMeteoForecast(
  lat: number,
  lon: number,
  locationName: string,
  regionName?: string
): Promise<OpenMeteoForecastBundle> {
  const keyLat = lat.toFixed(3);
  const keyLon = lon.toFixed(3);
  const cacheKey = `openmeteo:forecast:v1:${keyLat}:${keyLon}`;
  const cached = await getCachedValue<OpenMeteoForecastBundle>(cacheKey);
  if (cached) {
    return {
      ...cached,
      current: {
        ...cached.current,
        locationName,
        regionName: regionName || cached.current.regionName,
      },
    };
  }

  const resolvedRegion = regionName || resolveRegionFromCoordinates(lat, lon);
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,weather_code',
    hourly:
      'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,surface_pressure,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,uv_index',
    daily:
      'temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,weather_code',
    timezone: 'Africa/Accra',
    forecast_days: '7',
  });

  try {
    const res = await fetchWithRetry(`${OPEN_METEO_BASE}/forecast?${params.toString()}`, {
      timeoutMs: 8000,
      retries: 2,
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo forecast returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      current?: {
        time: string;
        temperature_2m: number;
        relative_humidity_2m: number;
        apparent_temperature: number;
        precipitation: number;
        cloud_cover: number;
        surface_pressure: number;
        wind_speed_10m: number;
        wind_direction_10m: number;
        weather_code: number;
      };
      hourly?: {
        time: string[];
        temperature_2m: number[];
        apparent_temperature: number[];
        relative_humidity_2m: number[];
        precipitation_probability: number[];
        precipitation: number[];
        surface_pressure: number[];
        cloud_cover: number[];
        visibility: number[];
        wind_speed_10m: number[];
        wind_direction_10m: number[];
        uv_index: number[];
      };
      daily?: {
        time: string[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
        sunrise: string[];
        sunset: string[];
        uv_index_max: number[];
        precipitation_sum: number[];
        precipitation_probability_max: number[];
        wind_speed_10m_max: number[];
        wind_direction_10m_dominant: number[];
        weather_code: number[];
      };
    };

    const nowIso = new Date().toISOString();
    const cur = data.current;
    const h = data.hourly;
    const d = data.daily;

    const hourly: HourlyForecastPoint[] = (h?.time ?? []).slice(0, 48).map((time, idx) => ({
      time,
      temperatureC: h!.temperature_2m[idx] ?? 0,
      apparentTempC: h!.apparent_temperature?.[idx] ?? null,
      relativeHumidityPct: h!.relative_humidity_2m?.[idx] ?? null,
      precipProbabilityPct: h!.precipitation_probability?.[idx] ?? null,
      precipitationMm: h!.precipitation?.[idx] ?? 0,
      windSpeedKmh: h!.wind_speed_10m?.[idx] ?? 0,
      windDirectionDeg: h!.wind_direction_10m?.[idx] ?? null,
      pressureHpa: h!.surface_pressure?.[idx] ?? null,
      cloudCoverPct: h!.cloud_cover?.[idx] ?? null,
      visibilityKm:
        h!.visibility?.[idx] !== undefined && h!.visibility?.[idx] !== null
          ? Number((h!.visibility[idx] / 1000).toFixed(1))
          : null,
      uvIndex: h!.uv_index?.[idx] ?? null,
      source: 'Open-Meteo Numerical Model',
    }));

    const daily: DailyForecastPoint[] = (d?.time ?? []).map((date, idx) => ({
      date,
      tempMinC: d!.temperature_2m_min[idx] ?? 0,
      tempMaxC: d!.temperature_2m_max[idx] ?? 0,
      precipSumMm: d!.precipitation_sum?.[idx] ?? 0,
      precipProbabilityMaxPct: d!.precipitation_probability_max?.[idx] ?? null,
      windSpeedMaxKmh: d!.wind_speed_10m_max?.[idx] ?? 0,
      windDirectionDominantDeg: d!.wind_direction_10m_dominant?.[idx] ?? null,
      uvIndexMax: d!.uv_index_max?.[idx] ?? null,
      sunrise: d!.sunrise?.[idx] ?? null,
      sunset: d!.sunset?.[idx] ?? null,
      conditionLabel: weatherCodeToLabel(d!.weather_code?.[idx]),
      source: 'Open-Meteo Numerical Model',
    }));

    const currentHourMatch = hourly.find((item) => item.time.slice(0, 13) === cur?.time?.slice(0, 13)) ?? hourly[0];

    const current: CurrentConditions = {
      latitude: lat,
      longitude: lon,
      locationName,
      regionName: resolvedRegion,
      temperatureC: cur?.temperature_2m ?? null,
      apparentTempC: cur?.apparent_temperature ?? null,
      relativeHumidityPct: cur?.relative_humidity_2m ?? null,
      precipitationMm: cur?.precipitation ?? null,
      precipitationProbabilityPct: currentHourMatch?.precipProbabilityPct ?? null,
      windSpeedKmh: cur?.wind_speed_10m ?? null,
      windDirectionDeg: cur?.wind_direction_10m ?? null,
      pressureHpa: cur?.surface_pressure ?? null,
      cloudCoverPct: cur?.cloud_cover ?? null,
      visibilityKm: currentHourMatch?.visibilityKm ?? null,
      uvIndex: currentHourMatch?.uvIndex ?? daily[0]?.uvIndexMax ?? null,
      sunrise: daily[0]?.sunrise ?? null,
      sunset: daily[0]?.sunset ?? null,
      conditionLabel: weatherCodeToLabel(cur?.weather_code),
      observationTime: cur?.time ? `${cur.time}:00Z` : nowIso,
      fetchedAt: nowIso,
      source: 'Open-Meteo ECMWF/GFS Forecast Model',
      isOfficialGmet: false,
      isDemonstrationMode: false,
    };

    const bundle: OpenMeteoForecastBundle = {
      current,
      hourly,
      daily,
      status: {
        providerKey: 'open_meteo_forecast',
        name: 'Open-Meteo Forecast Model',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 15,
        status: 'connected',
        lastSyncAt: nowIso,
        lastError: null,
        recordsAvailable: hourly.length + daily.length,
      },
    };

    await setCachedValue(cacheKey, bundle, 600);
    return bundle;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Open-Meteo forecast unreachable';
    const nowIso = new Date().toISOString();
    return {
      current: {
        latitude: lat,
        longitude: lon,
        locationName,
        regionName: resolvedRegion,
        temperatureC: null,
        apparentTempC: null,
        relativeHumidityPct: null,
        precipitationMm: null,
        precipitationProbabilityPct: null,
        windSpeedKmh: null,
        windDirectionDeg: null,
        pressureHpa: null,
        cloudCoverPct: null,
        visibilityKm: null,
        uvIndex: null,
        sunrise: null,
        sunset: null,
        conditionLabel: 'Model Forecast Unavailable',
        observationTime: nowIso,
        fetchedAt: nowIso,
        source: 'Open-Meteo (Unavailable)',
        isOfficialGmet: false,
        isDemonstrationMode: true,
      },
      hourly: [],
      daily: [],
      status: {
        providerKey: 'open_meteo_forecast',
        name: 'Open-Meteo Forecast Model',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 15,
        status: 'unavailable',
        lastSyncAt: nowIso,
        lastError: message,
        recordsAvailable: 0,
      },
    };
  }
}

export async function fetchOpenMeteoHistorical(
  lat: number,
  lon: number,
  locationName: string,
  regionName: string,
  startDate: string,
  endDate: string
): Promise<{
  records: HistoricalWeatherRecord[];
  status: ProviderStatus;
}> {
  const cacheKey = `openmeteo:hist:v1:${lat.toFixed(2)}:${lon.toFixed(2)}:${startDate}:${endDate}`;
  const cached = await getCachedValue<{
    records: HistoricalWeatherRecord[];
    status: ProviderStatus;
  }>(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    start_date: startDate,
    end_date: endDate,
    daily:
      'temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,wind_speed_10m_max,relative_humidity_2m_mean,surface_pressure_mean',
    timezone: 'Africa/Accra',
  });

  const nowIso = new Date().toISOString();
  try {
    const res = await fetchWithRetry(`${OPEN_METEO_ARCHIVE}/archive?${params.toString()}`, {
      timeoutMs: 9000,
      retries: 2,
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo archive returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      daily?: {
        time: string[];
        temperature_2m_max: Array<number | null>;
        temperature_2m_min: Array<number | null>;
        temperature_2m_mean: Array<number | null>;
        precipitation_sum: Array<number | null>;
        wind_speed_10m_max: Array<number | null>;
        relative_humidity_2m_mean: Array<number | null>;
        surface_pressure_mean: Array<number | null>;
      };
    };

    const daily = json.daily;
    const records: HistoricalWeatherRecord[] = (daily?.time ?? []).map((date, idx) => ({
      date,
      regionName,
      locationName,
      tempMaxC: daily!.temperature_2m_max?.[idx] ?? null,
      tempMinC: daily!.temperature_2m_min?.[idx] ?? null,
      tempMeanC: daily!.temperature_2m_mean?.[idx] ?? null,
      precipitationMm: daily!.precipitation_sum?.[idx] ?? null,
      windSpeedMaxKmh: daily!.wind_speed_10m_max?.[idx] ?? null,
      humidityMeanPct: daily!.relative_humidity_2m_mean?.[idx] ?? null,
      pressureMeanHpa: daily!.surface_pressure_mean?.[idx] ?? null,
      dataType: 'reanalysis_model',
      source: 'Open-Meteo ERA5 Reanalysis Archive',
    }));

    const out = {
      records,
      status: {
        providerKey: 'open_meteo_archive',
        name: 'Open-Meteo ERA5 Historical Reanalysis',
        providerType: 'reanalysis_archive' as const,
        isOfficial: false,
        updateFrequencyMinutes: 1440,
        status: 'connected' as const,
        lastSyncAt: nowIso,
        lastError: null,
        recordsAvailable: records.length,
      },
    };
    await setCachedValue(cacheKey, out, 3600);
    return out;
  } catch (err) {
    return {
      records: [],
      status: {
        providerKey: 'open_meteo_archive',
        name: 'Open-Meteo ERA5 Historical Reanalysis',
        providerType: 'reanalysis_archive',
        isOfficial: false,
        updateFrequencyMinutes: 1440,
        status: 'unavailable',
        lastSyncAt: nowIso,
        lastError: err instanceof Error ? err.message : 'Historical archive unreachable',
        recordsAvailable: 0,
      },
    };
  }
}
