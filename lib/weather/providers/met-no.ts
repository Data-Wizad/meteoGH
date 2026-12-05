import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import { resolveRegionFromCoordinates } from '../ghana-data.ts';
import { calculateHeatIndexC } from '../haversine.ts';
import type {
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  ProviderStatus,
} from '../types.ts';

const MET_NO_BASE =
  process.env.MET_NO_BASE_URL || 'https://api.met.no/weatherapi/locationforecast/2.0';
const MET_NO_USER_AGENT =
  process.env.MET_NO_USER_AGENT || 'meteoGH/1.0 (https://meteo.gov.gh)';

export function metNoSymbolToLabel(symbolCode?: string | null): string {
  if (!symbolCode) return 'Variable Clouds';
  const base = symbolCode.replace(/_(day|night|polartwilight)$/, '');
  switch (base) {
    case 'clearsky':
      return 'Clear Sky';
    case 'fair':
      return 'Mostly Clear';
    case 'partlycloudy':
      return 'Partly Cloudy';
    case 'cloudy':
      return 'Overcast';
    case 'fog':
      return 'Mist / Harmattan Haze';
    case 'lightrain':
      return 'Light Rain';
    case 'rain':
      return 'Moderate Rain';
    case 'heavyrain':
      return 'Heavy Rain';
    case 'lightrainshowers':
    case 'rainshowers':
      return 'Rain Showers';
    case 'heavyrainshowers':
      return 'Heavy Rain Showers';
    case 'lightrainandthunder':
    case 'rainandthunder':
    case 'heavyrainandthunder':
    case 'lightrainshowersandthunder':
    case 'rainshowersandthunder':
    case 'heavyrainshowersandthunder':
      return 'Thunderstorm';
    default:
      return base
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^./, (c) => c.toUpperCase());
  }
}

export interface MetNoTimeseriesEntry {
  time: string;
  data: {
    instant?: {
      details?: {
        air_pressure_at_sea_level?: number;
        air_temperature?: number;
        cloud_area_fraction?: number;
        relative_humidity?: number;
        wind_from_direction?: number;
        wind_speed?: number;
      };
    };
    next_1_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
    next_6_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
    next_12_hours?: {
      summary?: { symbol_code?: string };
    };
  };
}

export interface MetNoLocationForecastRaw {
  properties?: {
    meta?: {
      updated_at?: string;
    };
    timeseries?: MetNoTimeseriesEntry[];
  };
}

export interface MetNoForecastBundle {
  current: CurrentConditions | null;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  status: ProviderStatus;
}

export function normalizeMetNoResponse(
  raw: MetNoLocationForecastRaw,
  lat: number,
  lon: number,
  locationName: string,
  regionName: string,
  nowIso = new Date().toISOString()
): Omit<MetNoForecastBundle, 'status'> {
  const series = raw.properties?.timeseries ?? [];
  const updatedAt = raw.properties?.meta?.updated_at ?? nowIso;

  const hourly: HourlyForecastPoint[] = series.slice(0, 48).map((entry) => {
    const det = entry.data.instant?.details;
    const temp = det?.air_temperature ?? 0;
    const rh = det?.relative_humidity ?? null;
    const apparent =
      det?.air_temperature !== undefined && rh !== null
        ? calculateHeatIndexC(det.air_temperature, rh)
        : null;
    const precip1h = entry.data.next_1_hours?.details?.precipitation_amount;
    const precip6h = entry.data.next_6_hours?.details?.precipitation_amount;
    const precipMm =
      precip1h !== undefined
        ? precip1h
        : precip6h !== undefined
        ? Number((precip6h / 6).toFixed(2))
        : 0;
    const windMs = det?.wind_speed ?? 0;

    return {
      time: entry.time.slice(0, 16),
      temperatureC: temp,
      apparentTempC: apparent,
      relativeHumidityPct: rh !== null ? Math.round(rh) : null,
      precipProbabilityPct: null,
      precipitationMm: precipMm,
      windSpeedKmh: Number((windMs * 3.6).toFixed(1)),
      windDirectionDeg: det?.wind_from_direction ?? null,
      pressureHpa: det?.air_pressure_at_sea_level ?? null,
      cloudCoverPct: det?.cloud_area_fraction ?? null,
      visibilityKm: null,
      uvIndex: null,
      source: 'MET Norway Locationforecast 2.0',
    };
  });

  // Aggregate daily summaries (first 7 days)
  const dayMap = new Map<
    string,
    {
      temps: number[];
      precip1h: number[];
      precip6hHours: Array<{ hour: number; amount: number }>;
      winds: number[];
      dirs: number[];
      symbols: string[];
    }
  >();

  for (const entry of series) {
    const dateKey = entry.time.slice(0, 10);
    let bucket = dayMap.get(dateKey);
    if (!bucket) {
      bucket = {
        temps: [],
        precip1h: [],
        precip6hHours: [],
        winds: [],
        dirs: [],
        symbols: [],
      };
      dayMap.set(dateKey, bucket);
    }
    const det = entry.data.instant?.details;
    if (det?.air_temperature !== undefined) bucket.temps.push(det.air_temperature);
    if (det?.wind_speed !== undefined) bucket.winds.push(det.wind_speed * 3.6);
    if (det?.wind_from_direction !== undefined) bucket.dirs.push(det.wind_from_direction);

    if (entry.data.next_1_hours?.details?.precipitation_amount !== undefined) {
      bucket.precip1h.push(entry.data.next_1_hours.details.precipitation_amount);
    } else if (entry.data.next_6_hours?.details?.precipitation_amount !== undefined) {
      const hr = Number(entry.time.slice(11, 13));
      if (hr % 6 === 0) {
        bucket.precip6hHours.push({
          hour: hr,
          amount: entry.data.next_6_hours.details.precipitation_amount,
        });
      }
    }

    const sym =
      entry.data.next_12_hours?.summary?.symbol_code ||
      entry.data.next_6_hours?.summary?.symbol_code ||
      entry.data.next_1_hours?.summary?.symbol_code;
    if (sym) bucket.symbols.push(sym);
  }

  const daily: DailyForecastPoint[] = Array.from(dayMap.entries())
    .slice(0, 7)
    .map(([date, b]) => {
      const precipSum =
        b.precip1h.length > 0
          ? b.precip1h.reduce((s, x) => s + x, 0)
          : b.precip6hHours.reduce((s, x) => s + x.amount, 0);

      const symCounts = new Map<string, number>();
      for (const s of b.symbols) symCounts.set(s, (symCounts.get(s) ?? 0) + 1);
      const topSym = Array.from(symCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];

      return {
        date,
        tempMinC: b.temps.length ? Number(Math.min(...b.temps).toFixed(1)) : 0,
        tempMaxC: b.temps.length ? Number(Math.max(...b.temps).toFixed(1)) : 0,
        precipSumMm: Number(precipSum.toFixed(1)),
        precipProbabilityMaxPct: null,
        windSpeedMaxKmh: b.winds.length ? Number(Math.max(...b.winds).toFixed(1)) : 0,
        windDirectionDominantDeg: b.dirs.length ? b.dirs[0] : null,
        uvIndexMax: null,
        sunrise: null,
        sunset: null,
        conditionLabel: metNoSymbolToLabel(topSym),
        source: 'MET Norway Locationforecast 2.0',
      };
    });

  const first = series[0];
  const firstDet = first?.data.instant?.details;
  const firstTemp = firstDet?.air_temperature ?? null;
  const firstRh = firstDet?.relative_humidity ?? null;
  const firstApparent =
    firstTemp !== null && firstRh !== null ? calculateHeatIndexC(firstTemp, firstRh) : null;
  const firstWindMs = firstDet?.wind_speed;
  const firstSymbol =
    first?.data.next_1_hours?.summary?.symbol_code ||
    first?.data.next_6_hours?.summary?.symbol_code ||
    first?.data.next_12_hours?.summary?.symbol_code;

  const current: CurrentConditions | null = first
    ? {
        latitude: lat,
        longitude: lon,
        locationName,
        regionName,
        temperatureC: firstTemp,
        apparentTempC: firstApparent,
        relativeHumidityPct: firstRh !== null ? Math.round(firstRh) : null,
        precipitationMm: first.data.next_1_hours?.details?.precipitation_amount ?? 0,
        precipitationProbabilityPct: null,
        windSpeedKmh:
          firstWindMs !== undefined && firstWindMs !== null
            ? Number((firstWindMs * 3.6).toFixed(1))
            : null,
        windDirectionDeg: firstDet?.wind_from_direction ?? null,
        pressureHpa: firstDet?.air_pressure_at_sea_level ?? null,
        cloudCoverPct: firstDet?.cloud_area_fraction ?? null,
        visibilityKm: null,
        uvIndex: null,
        sunrise: null,
        sunset: null,
        conditionLabel: metNoSymbolToLabel(firstSymbol),
        observationTime: first.time || updatedAt,
        fetchedAt: nowIso,
        source: 'MET Norway Locationforecast 2.0 (ECMWF)',
        isOfficialGmet: false,
        isDemonstrationMode: false,
      }
    : null;

  return { current, hourly, daily };
}

export async function fetchMetNoForecast(
  lat: number,
  lon: number,
  locationName: string,
  regionName?: string
): Promise<MetNoForecastBundle> {
  const resolvedRegion = regionName || resolveRegionFromCoordinates(lat, lon);
  // MET Norway requires coordinates truncated to at most 4 decimal places
  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  const cacheKey = `metno:forecast:v1:${latStr}:${lonStr}`;

  const cached = await getCachedValue<MetNoForecastBundle>(cacheKey);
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
    const url = `${MET_NO_BASE}/compact?lat=${latStr}&lon=${lonStr}`;
    const res = await fetchWithRetry(url, {
      timeoutMs: 8000,
      retries: 2,
      headers: {
        'User-Agent': MET_NO_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      throw new Error(`MET Norway returned HTTP ${res.status}`);
    }

    const raw = (await res.json()) as MetNoLocationForecastRaw;
    const normalized = normalizeMetNoResponse(raw, lat, lon, locationName, resolvedRegion, nowIso);

    const bundle: MetNoForecastBundle = {
      ...normalized,
      status: {
        providerKey: 'met_no_locationforecast',
        name: 'MET Norway Locationforecast 2.0',
        providerType: 'numerical_forecast',
        isOfficial: false,
        updateFrequencyMinutes: 60,
        status: normalized.current ? 'connected' : 'degraded',
        lastSyncAt: nowIso,
        lastError: null,
        recordsAvailable: normalized.hourly.length + normalized.daily.length,
      },
    };

    await setCachedValue(cacheKey, bundle, 900);
    return bundle;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'MET Norway API unreachable';
    return {
      current: null,
      hourly: [],
      daily: [],
      status: {
        providerKey: 'met_no_locationforecast',
        name: 'MET Norway Locationforecast 2.0',
        providerType: 'numerical_forecast',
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
