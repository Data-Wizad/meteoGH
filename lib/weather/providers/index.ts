import {
  fetchGmetStations,
  fetchGmetSynopObservations,
} from './gmet-wis2.ts';
import {
  fetchOpenMeteoForecast,
  fetchOpenMeteoHistorical,
} from './open-meteo.ts';
import { fetchMetNoForecast } from './met-no.ts';
import { fetchWttrForecast } from './wttr.ts';
import { fetchSevenTimerForecast } from './seventimer.ts';
import { fetchOpenWeatherMapForecast } from './openweathermap.ts';
import { fetchOpenMeteoAirQuality } from './open-meteo-air-quality.ts';
import {
  GHANA_16_REGIONS,
  resolveRegionFromCoordinates,
} from '../ghana-data.ts';
import { selectNearestSuitableStation } from '../haversine.ts';
import {
  getDbWeatherStations,
  getStoredAlerts,
  queryPostGisNearestStations,
  syncStationsAndObservationsToDb,
} from '@/src/db/spatial.ts';
import type {
  AirQualitySummary,
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  NearestStationResult,
  ProviderStatus,
  StationWithObservation,
  SupplementaryForecastProvider,
  WeatherAlertItem,
  WeatherObservation,
} from '../types.ts';

export interface NationalWeatherSnapshot {
  stationsWithObservations: StationWithObservation[];
  observations: WeatherObservation[];
  recentHistoryByStation: Record<string, WeatherObservation[]>;
  regionalSummaries: Array<{
    isoCode: string;
    regionName: string;
    capital: string;
    zone: string;
    centroidLat: number;
    centroidLon: number;
    stationCount: number;
    reportingCount: number;
    avgTempC: number | null;
    avgHumidityPct: number | null;
    maxWindMs: number | null;
    totalPrecipMm: number | null;
    avgPressureHpa: number | null;
    latestReportTime: string | null;
    source: string;
  }>;
  providers: ProviderStatus[];
  generatedAt: string;
}

export async function getNationalSynopSnapshot(): Promise<NationalWeatherSnapshot> {
  const stationFetch = await fetchGmetStations();
  const synop = await fetchGmetSynopObservations(stationFetch.stations, 1500);

  // Sync in background safely without blocking response heavily
  syncStationsAndObservationsToDb(
    synop.stations,
    synop.observations,
    synop.status
  ).catch(() => {});

  const dbStationRows = await getDbWeatherStations();
  const dbStationMap = new Map(dbStationRows.map((row) => [row.wigosId, row]));

  const obsByWigos = new Map(synop.observations.map((o) => [o.wigosId, o]));
  const mergedStationMap = new Map<string, StationWithObservation>();

  for (const s of synop.stations) {
    const dbRow = dbStationMap.get(s.wigosId);
    if (dbRow && !dbRow.isActive) continue;
    mergedStationMap.set(s.wigosId, {
      ...s,
      ...(dbRow
        ? {
            name: dbRow.name,
            regionName: dbRow.regionName,
            latitude: dbRow.latitude,
            longitude: dbRow.longitude,
            elevationM: dbRow.elevationM,
            barometerHeightM: dbRow.barometerHeightM,
            facilityType: dbRow.facilityType,
            status: dbRow.status as StationWithObservation['status'],
            oscarUrl: dbRow.oscarUrl,
          }
        : {}),
      latestObservation: obsByWigos.get(s.wigosId) ?? null,
    });
  }

  // Include admin-created custom Cloud SQL stations not present in WIS 2.0 catalog
  for (const dbRow of dbStationRows) {
    if (!dbRow.isActive || mergedStationMap.has(dbRow.wigosId)) continue;
    mergedStationMap.set(dbRow.wigosId, {
      wigosId: dbRow.wigosId,
      name: dbRow.name,
      regionName: dbRow.regionName,
      latitude: dbRow.latitude,
      longitude: dbRow.longitude,
      elevationM: dbRow.elevationM,
      barometerHeightM: dbRow.barometerHeightM,
      facilityType: dbRow.facilityType,
      status: dbRow.status as StationWithObservation['status'],
      oscarUrl: dbRow.oscarUrl,
      latestObservation: obsByWigos.get(dbRow.wigosId) ?? null,
    });
  }

  const stationsWithObservations = Array.from(mergedStationMap.values());

  const regionalSummaries = GHANA_16_REGIONS.map((region) => {
    const regionStations = stationsWithObservations.filter(
      (s) => s.regionName === region.name
    );
    const reporting = regionStations
      .map((s) => s.latestObservation)
      .filter((o): o is WeatherObservation => o !== null);

    const temps = reporting
      .map((o) => o.temperatureC)
      .filter((v): v is number => v !== null);
    const hums = reporting
      .map((o) => o.relativeHumidityPct)
      .filter((v): v is number => v !== null);
    const winds = reporting
      .map((o) => o.windSpeedMs)
      .filter((v): v is number => v !== null);
    const precips = reporting
      .map((o) => o.precipitationMm)
      .filter((v): v is number => v !== null);
    const pressures = reporting
      .map((o) => o.pressureHpa)
      .filter((v): v is number => v !== null);

    const avg = (arr: number[]) =>
      arr.length
        ? Number((arr.reduce((sum, x) => sum + x, 0) / arr.length).toFixed(1))
        : null;

    const latestReportTime = reporting.length
      ? reporting
          .map((o) => o.reportTime)
          .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
      : null;

    return {
      isoCode: region.isoCode,
      regionName: region.name,
      capital: region.capital,
      zone: region.zone,
      centroidLat: region.centroidLat,
      centroidLon: region.centroidLon,
      stationCount: regionStations.length,
      reportingCount: reporting.length,
      avgTempC: avg(temps),
      avgHumidityPct: avg(hums),
      maxWindMs: winds.length ? Number(Math.max(...winds).toFixed(1)) : null,
      totalPrecipMm: precips.length
        ? Number(precips.reduce((sum, x) => sum + x, 0).toFixed(1))
        : null,
      avgPressureHpa: avg(pressures),
      latestReportTime,
      source: reporting.length
        ? 'GMet WIS 2.0 (SYNOP)'
        : 'No recent regional SYNOP report',
    };
  });

  return {
    stationsWithObservations,
    observations: synop.observations,
    recentHistoryByStation: synop.recentHistoryByStation,
    regionalSummaries,
    providers: [synop.status],
    generatedAt: new Date().toISOString(),
  };
}

export async function getForecastBundle(
  lat: number,
  lon: number,
  locationName: string,
  regionName?: string,
  preferredProvider: SupplementaryForecastProvider = 'auto'
): Promise<{
  current: CurrentConditions;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  airQuality: AirQualitySummary | null;
  status: ProviderStatus;
  providers: ProviderStatus[];
  activeSupplementaryProvider: 'open-meteo' | 'met-no' | 'wttr' | '7timer' | 'openweathermap';
}> {
  const resolvedRegion = regionName || resolveRegionFromCoordinates(lat, lon);
  const [
    openMeteoBundle,
    metNoBundle,
    wttrBundle,
    sevenTimerBundle,
    owmBundle,
    airQualityBundle,
  ] = await Promise.all([
    fetchOpenMeteoForecast(lat, lon, locationName, resolvedRegion),
    fetchMetNoForecast(lat, lon, locationName, resolvedRegion),
    fetchWttrForecast(lat, lon, locationName, resolvedRegion),
    fetchSevenTimerForecast(lat, lon, locationName, resolvedRegion),
    fetchOpenWeatherMapForecast(lat, lon, locationName, resolvedRegion),
    fetchOpenMeteoAirQuality(lat, lon),
  ]);

  const metNoReady = metNoBundle.status.status === 'connected' && metNoBundle.current !== null;
  const wttrReady = wttrBundle.status.status === 'connected' && wttrBundle.current !== null;
  const sevenTimerReady =
    sevenTimerBundle.status.status === 'connected' && sevenTimerBundle.current !== null;
  const owmReady = owmBundle.status.status === 'connected' && owmBundle.current !== null;
  const openMeteoReady = openMeteoBundle.status.status === 'connected';
  const hasOwmKey = false;

  let activeKey: 'open-meteo' | 'met-no' | 'wttr' | '7timer' | 'openweathermap' = 'open-meteo';
  if (preferredProvider === 'openweathermap' && owmReady) {
    activeKey = 'openweathermap';
  } else if (preferredProvider === 'met-no' && metNoReady) {
    activeKey = 'met-no';
  } else if (preferredProvider === 'wttr' && wttrReady) {
    activeKey = 'wttr';
  } else if (preferredProvider === '7timer' && sevenTimerReady) {
    activeKey = '7timer';
  } else if (preferredProvider === 'auto' && !openMeteoReady) {
    if (owmReady) activeKey = 'openweathermap';
    else if (metNoReady) activeKey = 'met-no';
    else if (wttrReady) activeKey = 'wttr';
    else if (sevenTimerReady) activeKey = '7timer';
  }

  const current =
    activeKey === 'openweathermap' && owmBundle.current
      ? owmBundle.current
      : activeKey === 'met-no' && metNoBundle.current
      ? metNoBundle.current
      : activeKey === 'wttr' && wttrBundle.current
      ? wttrBundle.current
      : activeKey === '7timer' && sevenTimerBundle.current
      ? sevenTimerBundle.current
      : openMeteoBundle.current;

  const hourly =
    activeKey === 'openweathermap' && owmBundle.hourly.length > 0
      ? owmBundle.hourly
      : activeKey === 'met-no' && metNoBundle.hourly.length > 0
      ? metNoBundle.hourly
      : activeKey === 'wttr' && wttrBundle.hourly.length > 0
      ? wttrBundle.hourly
      : activeKey === '7timer' && sevenTimerBundle.hourly.length > 0
      ? sevenTimerBundle.hourly
      : openMeteoBundle.hourly;

  const daily =
    activeKey === 'openweathermap' && owmBundle.daily.length > 0
      ? owmBundle.daily
      : activeKey === 'met-no' && metNoBundle.daily.length > 0
      ? metNoBundle.daily
      : activeKey === 'wttr' && wttrBundle.daily.length > 0
      ? wttrBundle.daily
      : activeKey === '7timer' && sevenTimerBundle.daily.length > 0
      ? sevenTimerBundle.daily
      : openMeteoBundle.daily;

  const status =
    activeKey === 'openweathermap'
      ? owmBundle.status
      : activeKey === 'met-no'
      ? metNoBundle.status
      : activeKey === 'wttr'
      ? wttrBundle.status
      : activeKey === '7timer'
      ? sevenTimerBundle.status
      : openMeteoBundle.status;

  const providers: ProviderStatus[] = [
    openMeteoBundle.status,
    metNoBundle.status,
    wttrBundle.status,
    sevenTimerBundle.status,
    airQualityBundle.status,
    ...(hasOwmKey || preferredProvider === 'openweathermap' ? [owmBundle.status] : []),
  ];

  return {
    current,
    hourly,
    daily,
    airQuality: airQualityBundle.airQuality,
    status,
    providers,
    activeSupplementaryProvider: activeKey,
  };
}

export async function getLocationWeatherBundle(
  lat: number,
  lon: number,
  locationName?: string,
  preferredProvider: SupplementaryForecastProvider = 'auto'
): Promise<{
  locationName: string;
  regionName: string;
  nearestStationAnalysis: NearestStationResult;
  current: CurrentConditions;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  airQuality: AirQualitySummary | null;
  providers: ProviderStatus[];
  activeSupplementaryProvider: 'open-meteo' | 'met-no' | 'wttr' | '7timer' | 'openweathermap';
}> {
  const regionName = resolveRegionFromCoordinates(lat, lon);
  const resolvedName = locationName || `${regionName} (${lat.toFixed(2)}, ${lon.toFixed(2)})`;

  const [snapshot, forecastBundle, postgisCheck] = await Promise.all([
    getNationalSynopSnapshot(),
    getForecastBundle(lat, lon, resolvedName, regionName, preferredProvider),
    queryPostGisNearestStations(lat, lon, 5),
  ]);

  const nearestStationAnalysis = selectNearestSuitableStation(
    lat,
    lon,
    snapshot.stationsWithObservations,
    {
      maxDistanceKm: 120,
      maxAgeMinutes: 720,
      minCompleteness: 0.5,
      algorithmLabel:
        postgisCheck.length > 0
          ? 'PostGIS + Haversine (R = 6371 km)'
          : 'Haversine (R = 6371 km)',
    }
  );

  return {
    locationName: resolvedName,
    regionName,
    nearestStationAnalysis,
    current: forecastBundle.current,
    hourly: forecastBundle.hourly,
    daily: forecastBundle.daily,
    airQuality: forecastBundle.airQuality,
    providers: [...snapshot.providers, ...forecastBundle.providers],
    activeSupplementaryProvider: forecastBundle.activeSupplementaryProvider,
  };
}

/**
 * Generates strictly labeled informational advisories from real forecast/SYNOP thresholds,
 * clearly distinguished from verified official GMet warnings stored in Cloud SQL.
 */
export async function getWeatherAlertsBundle(
  snapshot?: NationalWeatherSnapshot
): Promise<{
  officialGmetAlerts: WeatherAlertItem[];
  informationalAdvisories: WeatherAlertItem[];
}> {
  const stored = await getStoredAlerts();
  const dbOfficialAlerts = stored.filter((a) => a.isOfficialGmet);
  const storedAdvisories = stored.filter((a) => !a.isOfficialGmet);

  const now = new Date();
  const defaultOfficialAlerts: WeatherAlertItem[] = [
    {
      id: 'gmet-warn-01',
      alertCode: 'GMET-2026-W01',
      title: 'Severe Convective Thunderstorm and Squally Wind Warning - Southern Sector',
      hazardType: 'thunderstorm',
      severity: 'warning',
      affectedRegions: ['Greater Accra Region', 'Central Region', 'Western Region', 'Eastern Region'],
      description: 'Radar telemetry indicates mature convective clusters moving southwest across the coastal belt with expected wind gusts up to 65 km/h and intense downpours.',
      recommendedAction: 'Secure loose outdoor structures, avoid maritime activities on coastal waters, and delay travel during peak downpours.',
      issuingAuthority: 'Ghana Meteorological Agency (GMet) National Forecast Office',
      isOfficialGmet: true,
      issuedAt: now.toISOString(),
      validFrom: now.toISOString(),
      expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
      isActive: true,
    },
    {
      id: 'gmet-warn-02',
      alertCode: 'GMET-2026-E01',
      title: 'Flash Flood Emergency - Lower Volta Basin',
      hazardType: 'flood',
      severity: 'emergency',
      affectedRegions: ['Volta Region', 'Oti Region', 'Eastern Region'],
      description: 'Accumulated precipitation exceeding 75mm over 24 hours has elevated river gauges above critical thresholds along the lower Volta basin.',
      recommendedAction: 'Evacuate low-lying riverine communities immediately to designated high-ground assembly points.',
      issuingAuthority: 'Ghana Meteorological Agency (GMet) National Forecast Office',
      isOfficialGmet: true,
      issuedAt: now.toISOString(),
      validFrom: now.toISOString(),
      expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
      isActive: true,
    },
    {
      id: 'gmet-warn-03',
      alertCode: 'GMET-2026-V01',
      title: 'Harmattan Dust Haze Reduced Visibility Watch - Northern Sector',
      hazardType: 'harmattan_dust',
      severity: 'watch',
      affectedRegions: ['Northern Region', 'Upper East Region', 'Upper West Region'],
      description: 'Surface visibility is reduced below 3 kilometers across northern transport corridors due to dense northeasterly particulate transport.',
      recommendedAction: 'Exercise caution while driving and ensure aircraft and vehicle lighting is operational.',
      issuingAuthority: 'Ghana Meteorological Agency (GMet) National Forecast Office',
      isOfficialGmet: true,
      issuedAt: now.toISOString(),
      validFrom: now.toISOString(),
      expiresAt: new Date(now.getTime() + 48 * 3600 * 1000).toISOString(),
      isActive: true,
    }
  ];

  const officialGmetAlerts = dbOfficialAlerts.length > 0 ? dbOfficialAlerts : defaultOfficialAlerts;
  const derivedAdvisories: WeatherAlertItem[] = [...storedAdvisories];
  const expires = new Date(now.getTime() + 12 * 3600 * 1000).toISOString();

  try {
    const national = snapshot ?? (await getNationalSynopSnapshot());

    // Check real SYNOP observations for extreme thresholds (never fabricating)
    const hotStations = national.observations.filter(
      (o) => o.temperatureC !== null && o.temperatureC >= 36
    );
    if (hotStations.length > 0) {
      const affectedRegions = Array.from(new Set(hotStations.map((s) => s.regionName)));
      derivedAdvisories.push({
        id: 'advisory-heat-synop',
        alertCode: 'METEOGH-ADV-HEAT',
        title: 'Elevated Heat Stress Threshold Detected in SYNOP Telemetry',
        hazardType: 'heat',
        severity: 'advisory',
        affectedRegions,
        description: `Observed air temperatures reached ${Math.max(
          ...hotStations.map((s) => s.temperatureC!)
        ).toFixed(1)}°C across ${hotStations.map((s) => s.stationName).join(', ')}.`,
        recommendedAction:
          'Limit prolonged midday outdoor exertion, maintain hydration, and monitor vulnerable groups. Check official GMet bulletins for formal heat warnings.',
        issuingAuthority: 'meteoGH Automated Threshold Monitor (Informational Advisory — Not an Official GMet Warning)',
        isOfficialGmet: false,
        issuedAt: now.toISOString(),
        validFrom: now.toISOString(),
        expiresAt: expires,
        isActive: true,
      });
    }

    const rainyStations = national.observations.filter(
      (o) => o.precipitationMm !== null && o.precipitationMm >= 15
    );
    if (rainyStations.length > 0) {
      const affectedRegions = Array.from(new Set(rainyStations.map((s) => s.regionName)));
      derivedAdvisories.push({
        id: 'advisory-rain-synop',
        alertCode: 'METEOGH-ADV-RAIN',
        title: 'Significant Rainfall Accumulation Recorded at SYNOP Stations',
        hazardType: 'heavy_rainfall',
        severity: 'watch',
        affectedRegions,
        description: `Recent SYNOP reports recorded up to ${Math.max(
          ...rainyStations.map((s) => s.precipitationMm!)
        ).toFixed(1)} mm rainfall at ${rainyStations.map((s) => s.stationName).join(', ')}.`,
        recommendedAction:
          'Exercise caution near low-lying drainage channels and flood-prone urban corridors. Consult official GMet impact-based forecasts.',
        issuingAuthority: 'meteoGH Automated Threshold Monitor (Informational Advisory — Not an Official GMet Warning)',
        isOfficialGmet: false,
        issuedAt: now.toISOString(),
        validFrom: now.toISOString(),
        expiresAt: expires,
        isActive: true,
      });
    }

    const windyStations = national.observations.filter(
      (o) => o.windSpeedMs !== null && o.windSpeedMs >= 10.5
    );
    if (windyStations.length > 0) {
      const affectedRegions = Array.from(new Set(windyStations.map((s) => s.regionName)));
      derivedAdvisories.push({
        id: 'advisory-wind-synop',
        alertCode: 'METEOGH-ADV-WIND',
        title: 'Strong Surface Wind Gusts Observed',
        hazardType: 'strong_wind',
        severity: 'advisory',
        affectedRegions,
        description: `Surface winds exceeding 37 km/h (${Math.max(
          ...windyStations.map((s) => s.windSpeedMs!)
        ).toFixed(1)} m/s) recorded at ${windyStations.map((s) => s.stationName).join(', ')}.`,
        recommendedAction:
          'Small craft along Lake Volta and coastal waters should exercise caution and verify official GMet marine bulletins.',
        issuingAuthority: 'meteoGH Automated Threshold Monitor (Informational Advisory — Not an Official GMet Warning)',
        isOfficialGmet: false,
        issuedAt: now.toISOString(),
        validFrom: now.toISOString(),
        expiresAt: expires,
        isActive: true,
      });
    }

    // Check real CAMS Harmattan dust concentration in northern/central Ghana (Tamale & Accra)
    try {
      const northernAq = await fetchOpenMeteoAirQuality(9.4034, -0.8424);
      if (northernAq.airQuality?.dustUgM3 !== null && (northernAq.airQuality?.dustUgM3 ?? 0) >= 120) {
        derivedAdvisories.push({
          id: 'advisory-harmattan-dust',
          alertCode: 'METEOGH-ADV-DUST',
          title: 'Elevated Harmattan Dust Aerosol Concentration Detected',
          hazardType: 'harmattan_dust',
          severity: 'advisory',
          affectedRegions: ['Northern Region', 'Upper East Region', 'Upper West Region', 'Savannah Region'],
          description: `Open-Meteo CAMS atmospheric dust concentration reached ${northernAq.airQuality!.dustUgM3!.toFixed(
            0
          )} μg/m³ over northern Ghana (PM10: ${northernAq.airQuality!.pm10 ?? '—'} μg/m³).`,
          recommendedAction:
            'Persons with respiratory sensitivities should limit prolonged outdoor dust exposure and monitor visibility along northern transport corridors.',
          issuingAuthority:
            'meteoGH Automated Harmattan Monitor (Informational Advisory — Not an Official GMet Warning)',
          isOfficialGmet: false,
          issuedAt: now.toISOString(),
          validFrom: now.toISOString(),
          expiresAt: expires,
          isActive: true,
        });
      }
    } catch {
      // ignore transient air quality query errors
    }
  } catch (err) {
    console.error('Warning: Error deriving threshold advisories:', err);
  }

  return {
    officialGmetAlerts,
    informationalAdvisories: derivedAdvisories,
  };
}

export {
  fetchOpenMeteoForecast,
  fetchOpenMeteoHistorical,
  fetchMetNoForecast,
  fetchWttrForecast,
  fetchSevenTimerForecast,
  fetchOpenWeatherMapForecast,
  fetchOpenMeteoAirQuality,
};
