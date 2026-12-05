import { fetchWithRetry, getCachedValue, setCachedValue } from '../cache.ts';
import { GMET_WIS2_CATALOG_FALLBACK, resolveRegionFromCoordinates } from '../ghana-data.ts';
import {
  calculateHeatIndexC,
  computeCompletenessScore,
  computeObservationFreshness,
} from '../haversine.ts';
import type { ProviderStatus, WeatherObservation, WeatherStation } from '../types.ts';

const GMET_WIS2_BASE =
  process.env.GMET_WIS2_BASE_URL || 'https://wis2.meteo.gov.gh/oapi';
const SYNOP_COLLECTION = 'urn:wmo:md:gh-gmet:core.surface-based-observations.synop';

interface Wis2StationFeature {
  id: string;
  properties: {
    name?: string;
    wigos_station_identifier?: string;
    barometer_height?: number;
    facility_type?: string;
    status?: string;
    url?: string;
  };
  geometry?: {
    coordinates?: [number, number, number?];
  };
}

interface Wis2SynopFeature {
  id: string;
  properties: {
    name?: string;
    value?: number | null;
    units?: string;
    reportId?: string;
    reportTime?: string;
    phenomenonTime?: string;
    wigos_station_identifier?: string;
  };
  geometry?: {
    coordinates?: [number, number];
  };
}

export interface GmetSyncResult {
  stations: WeatherStation[];
  observations: WeatherObservation[];
  recentHistoryByStation: Record<string, WeatherObservation[]>;
  status: ProviderStatus;
}

export async function fetchGmetStations(): Promise<{
  stations: WeatherStation[];
  fromNetwork: boolean;
  error: string | null;
}> {
  const cacheKey = 'gmet:stations:v1';
  const cached = await getCachedValue<WeatherStation[]>(cacheKey);
  if (cached) {
    return { stations: cached, fromNetwork: false, error: null };
  }

  try {
    const res = await fetchWithRetry(
      `${GMET_WIS2_BASE}/collections/stations/items?f=json&limit=200`,
      { timeoutMs: 8000, retries: 2 }
    );
    if (!res.ok) {
      throw new Error(`GMet WIS 2.0 stations returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { features?: Wis2StationFeature[] };
    const features = json.features ?? [];
    const stations: WeatherStation[] = features
      .filter((f) => f.geometry?.coordinates && f.geometry.coordinates.length >= 2)
      .map((f) => {
        const coords = f.geometry!.coordinates!;
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        const elev = coords[2] !== undefined ? Number(coords[2]) : null;
        const wigosId = f.properties.wigos_station_identifier || f.id;
        return {
          wigosId,
          name: (f.properties.name || wigosId).trim(),
          regionName: resolveRegionFromCoordinates(lat, lon),
          latitude: lat,
          longitude: lon,
          elevationM: Number.isFinite(elev) ? elev : null,
          barometerHeightM:
            f.properties.barometer_height !== undefined
              ? Number(f.properties.barometer_height)
              : null,
          facilityType: f.properties.facility_type || 'landFixed',
          status: f.properties.status || 'operational',
          oscarUrl: f.properties.url || null,
        };
      });

    if (stations.length > 0) {
      await setCachedValue(cacheKey, stations, 1800);
      return { stations, fromNetwork: true, error: null };
    }
    throw new Error('GMet WIS 2.0 returned 0 station features');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach GMet WIS 2.0 stations endpoint';
    return {
      stations: GMET_WIS2_CATALOG_FALLBACK,
      fromNetwork: false,
      error: message,
    };
  }
}

export async function fetchGmetSynopObservations(
  stations: WeatherStation[],
  limit = 1500
): Promise<GmetSyncResult> {
  const cacheKey = `gmet:synop:v1:${limit}`;
  const cached = await getCachedValue<GmetSyncResult>(cacheKey);
  if (cached) {
    return cached;
  }

  const stationMap = new Map<string, WeatherStation>(
    stations.map((s) => [s.wigosId, s])
  );

  try {
    const url = `${GMET_WIS2_BASE}/collections/${encodeURIComponent(
      SYNOP_COLLECTION
    )}/items?f=json&sortby=-reportTime&limit=${limit}`;
    const res = await fetchWithRetry(url, { timeoutMs: 9000, retries: 2 });
    if (!res.ok) {
      throw new Error(`GMet WIS 2.0 SYNOP returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { features?: Wis2SynopFeature[]; numberMatched?: number };
    const features = json.features ?? [];

    // Group by wigosId + reportId
    const reportMap = new Map<
      string,
      {
        wigosId: string;
        reportTime: string;
        phenomenonTime: string;
        lat: number;
        lon: number;
        tempC: number | null;
        rh: number | null;
        pressureHpa: number | null;
        windMs: number | null;
        windDirDeg: number | null;
        precipMm: number | null;
      }
    >();

    for (const feat of features) {
      const p = feat.properties;
      const wigosId = p.wigos_station_identifier;
      const reportTime = p.reportTime;
      if (!wigosId || !reportTime) continue;

      const reportKey = p.reportId || `${wigosId}:${reportTime}`;
      let rec = reportMap.get(reportKey);
      if (!rec) {
        const station = stationMap.get(wigosId);
        const coords = feat.geometry?.coordinates;
        rec = {
          wigosId,
          reportTime,
          phenomenonTime: p.phenomenonTime || reportTime,
          lat: station?.latitude ?? (coords ? Number(coords[1]) : 0),
          lon: station?.longitude ?? (coords ? Number(coords[0]) : 0),
          tempC: null,
          rh: null,
          pressureHpa: null,
          windMs: null,
          windDirDeg: null,
          precipMm: null,
        };
        reportMap.set(reportKey, rec);
      }

      const val = p.value;
      if (val === null || val === undefined || !Number.isFinite(Number(val))) continue;
      const numVal = Number(val);

      switch (p.name) {
        case 'air_temperature':
          rec.tempC = numVal;
          break;
        case 'relative_humidity':
          rec.rh = numVal;
          break;
        case 'non_coordinate_pressure':
          rec.pressureHpa = numVal;
          break;
        case 'wind_speed':
          rec.windMs = numVal;
          break;
        case 'wind_direction':
          rec.windDirDeg = numVal;
          break;
        case 'total_precipitation_or_total_water_equivalent':
          rec.precipMm = numVal;
          break;
        default:
          break;
      }
    }

    const now = new Date();
    const allObservations: WeatherObservation[] = [];
    const recentHistoryByStation: Record<string, WeatherObservation[]> = {};

    for (const rec of reportMap.values()) {
      const station = stationMap.get(rec.wigosId);
      const apparentTempC =
        rec.tempC !== null && rec.rh !== null ? calculateHeatIndexC(rec.tempC, rec.rh) : null;
      const completenessScore = computeCompletenessScore({
        temperatureC: rec.tempC,
        relativeHumidityPct: rec.rh,
        pressureHpa: rec.pressureHpa,
        windSpeedMs: rec.windMs,
        windDirectionDeg: rec.windDirDeg,
        precipitationMm: rec.precipMm,
      });

      const obs: WeatherObservation = {
        wigosId: rec.wigosId,
        stationName: station?.name ?? rec.wigosId,
        regionName: station?.regionName ?? resolveRegionFromCoordinates(rec.lat, rec.lon),
        latitude: rec.lat,
        longitude: rec.lon,
        reportTime: rec.reportTime,
        phenomenonTime: rec.phenomenonTime,
        temperatureC: rec.tempC,
        apparentTempC,
        relativeHumidityPct: rec.rh,
        pressureHpa: rec.pressureHpa,
        windSpeedMs: rec.windMs,
        windDirectionDeg: rec.windDirDeg,
        precipitationMm: rec.precipMm,
        cloudCoverPct: null,
        visibilityKm: null,
        source: 'Ghana Meteorological Agency WIS 2.0 (SYNOP)',
        isOfficialGmet: true,
        completenessScore,
        freshness: computeObservationFreshness(rec.reportTime, now),
      };

      allObservations.push(obs);
      if (!recentHistoryByStation[rec.wigosId]) {
        recentHistoryByStation[rec.wigosId] = [];
      }
      recentHistoryByStation[rec.wigosId].push(obs);
    }

    // Sort descending by reportTime and keep latest per station
    const latestByStation = new Map<string, WeatherObservation>();
    for (const wigosId of Object.keys(recentHistoryByStation)) {
      recentHistoryByStation[wigosId].sort(
        (a, b) => new Date(b.reportTime).getTime() - new Date(a.reportTime).getTime()
      );
      latestByStation.set(wigosId, recentHistoryByStation[wigosId][0]);
    }

    const latestObservations = Array.from(latestByStation.values()).sort(
      (a, b) => new Date(b.reportTime).getTime() - new Date(a.reportTime).getTime()
    );

    const result: GmetSyncResult = {
      stations,
      observations: latestObservations,
      recentHistoryByStation,
      status: {
        providerKey: 'gmet_wis2_synop',
        name: 'Ghana Meteorological Agency WIS 2.0',
        providerType: 'official_synop',
        isOfficial: true,
        updateFrequencyMinutes: 60,
        status: latestObservations.length > 0 ? 'connected' : 'degraded',
        lastSyncAt: now.toISOString(),
        lastError: null,
        recordsAvailable: json.numberMatched ?? allObservations.length,
      },
    };

    await setCachedValue(cacheKey, result, 300);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach GMet WIS 2.0 SYNOP feed';
    return {
      stations,
      observations: [],
      recentHistoryByStation: {},
      status: {
        providerKey: 'gmet_wis2_synop',
        name: 'Ghana Meteorological Agency WIS 2.0',
        providerType: 'official_synop',
        isOfficial: true,
        updateFrequencyMinutes: 60,
        status: 'unavailable',
        lastSyncAt: new Date().toISOString(),
        lastError: message,
        recordsAvailable: 0,
      },
    };
  }
}
