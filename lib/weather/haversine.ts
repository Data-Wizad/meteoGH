import { neutralizeCsvFormula } from '../security/sanitize.ts';
import type {
  FreshnessStatus,
  NearestStationResult,
  RankedStationCandidate,
  StationWithObservation,
  UnitSystem,
  WeatherObservation,
} from './types.ts';

export const EARTH_RADIUS_KM = 6371;

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/**
 * Haversine great-circle distance algorithm
 * R = 6371 km
 * a = sin²(Δφ/2) + cos(φ1) × cos(φ2) × sin²(Δλ/2)
 * c = 2 × atan2(√a, √(1-a))
 * d = R × c
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    throw new RangeError('Coordinates must be finite numbers.');
  }
  if (lat1 < -90 || lat1 > 90 || lat2 < -90 || lat2 > 90) {
    throw new RangeError('Latitude must be between -90 and 90 degrees.');
  }
  if (lon1 < -180 || lon1 > 180 || lon2 < -180 || lon2 > 180) {
    throw new RangeError('Longitude must be between -180 and 180 degrees.');
  }

  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const deltaPhi = toRadians(lat2 - lat1);
  const deltaLambda = toRadians(lon2 - lon1);

  const sinHalfPhi = Math.sin(deltaPhi / 2);
  const sinHalfLambda = Math.sin(deltaLambda / 2);

  const a =
    sinHalfPhi * sinHalfPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfLambda * sinHalfLambda;

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return EARTH_RADIUS_KM * c;
}

export function calculateBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const deltaLambda = toRadians(lon2 - lon1);
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  const theta = Math.atan2(y, x);
  return (toDegrees(theta) + 360) % 360;
}

export function degreesToCompass(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return 'N/A';
  const directions = [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ];
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return directions[idx];
}

export function computeObservationFreshness(
  reportTimeIso: string | null | undefined,
  now: Date = new Date()
): { status: FreshnessStatus; ageMinutes: number | null; label: string } {
  if (!reportTimeIso) {
    return { status: 'unavailable', ageMinutes: null, label: 'No observation reported' };
  }
  const reportDate = new Date(reportTimeIso);
  if (Number.isNaN(reportDate.getTime())) {
    return { status: 'unavailable', ageMinutes: null, label: 'Invalid observation timestamp' };
  }

  const diffMs = Math.max(0, now.getTime() - reportDate.getTime());
  const ageMinutes = Math.round(diffMs / 60000);

  if (ageMinutes <= 180) {
    const label =
      ageMinutes < 60
        ? `${ageMinutes}m ago`
        : `${Math.floor(ageMinutes / 60)}h ${ageMinutes % 60}m ago`;
    return { status: 'fresh', ageMinutes, label };
  }
  if (ageMinutes <= 720) {
    const hours = Math.floor(ageMinutes / 60);
    return { status: 'recent', ageMinutes, label: `${hours}h ago` };
  }
  const hours = Math.floor(ageMinutes / 60);
  const days = Math.floor(hours / 24);
  const label = days >= 1 ? `${days}d ${hours % 24}h ago` : `${hours}h ago`;
  return { status: 'stale', ageMinutes, label };
}

export function computeCompletenessScore(
  obs: Pick<
    WeatherObservation,
    | 'temperatureC'
    | 'relativeHumidityPct'
    | 'pressureHpa'
    | 'windSpeedMs'
    | 'windDirectionDeg'
    | 'precipitationMm'
  > | null
): number {
  if (!obs) return 0;
  const fields = [
    obs.temperatureC,
    obs.relativeHumidityPct,
    obs.pressureHpa,
    obs.windSpeedMs,
    obs.windDirectionDeg,
    obs.precipitationMm,
  ];
  const present = fields.filter((v) => v !== null && v !== undefined && Number.isFinite(v)).length;
  return Number((present / fields.length).toFixed(2));
}

export interface NearestStationOptions {
  maxDistanceKm?: number;
  maxAgeMinutes?: number;
  minCompleteness?: number;
  now?: Date;
  algorithmLabel?: 'Haversine (R = 6371 km)' | 'PostGIS + Haversine (R = 6371 km)';
}

/**
 * Nearest Suitable Weather Station Algorithm:
 * 1. Retrieves all available weather station coordinates
 * 2. Calculates Haversine distance between target and each station
 * 3. Sorts stations by geographical distance
 * 4. Checks observation freshness and data completeness
 * 5. Selects nearest suitable station
 * 6. Recommends fallback to coordinate-based forecast if none is suitable
 */
export function selectNearestSuitableStation(
  targetLat: number,
  targetLon: number,
  stations: StationWithObservation[],
  options: NearestStationOptions = {}
): NearestStationResult {
  const {
    maxDistanceKm = 150,
    maxAgeMinutes = 720,
    minCompleteness = 0.5,
    now = new Date(),
    algorithmLabel = 'Haversine (R = 6371 km)',
  } = options;

  const candidates: RankedStationCandidate[] = stations
    .map((station) => {
      const distanceKm = calculateHaversineDistanceKm(
        targetLat,
        targetLon,
        station.latitude,
        station.longitude
      );
      const bearingDeg = calculateBearingDeg(
        targetLat,
        targetLon,
        station.latitude,
        station.longitude
      );
      const obs = station.latestObservation;
      const freshness = computeObservationFreshness(obs?.reportTime, now);
      const completeness = obs ? computeCompletenessScore(obs) : 0;
      const operational = station.status.toLowerCase() === 'operational';

      let isSuitable = true;
      const reasons: string[] = [];

      if (!operational) {
        isSuitable = false;
        reasons.push(`Station status: ${station.status}`);
      }
      if (!obs) {
        isSuitable = false;
        reasons.push('No recent SYNOP report');
      } else {
        if (freshness.ageMinutes === null || freshness.ageMinutes > maxAgeMinutes) {
          isSuitable = false;
          reasons.push(`Observation aged ${freshness.label}`);
        }
        if (completeness < minCompleteness) {
          isSuitable = false;
          reasons.push(`Incomplete payload (${Math.round(completeness * 100)}%)`);
        }
      }
      if (distanceKm > maxDistanceKm) {
        isSuitable = false;
        reasons.push(`Distance ${distanceKm.toFixed(1)} km exceeds ${maxDistanceKm} km threshold`);
      }

      const proximityFactor = Math.max(0, 1 - distanceKm / 400);
      const freshnessFactor =
        freshness.ageMinutes === null ? 0 : Math.max(0, 1 - freshness.ageMinutes / (maxAgeMinutes * 2));
      const suitabilityScore = Number(
        (
          (operational ? 0.2 : 0) +
          proximityFactor * 0.4 +
          completeness * 0.25 +
          freshnessFactor * 0.15
        ).toFixed(3)
      );

      return {
        station: {
          wigosId: station.wigosId,
          name: station.name,
          regionName: station.regionName,
          latitude: station.latitude,
          longitude: station.longitude,
          elevationM: station.elevationM,
          barometerHeightM: station.barometerHeightM,
          facilityType: station.facilityType,
          status: station.status,
          oscarUrl: station.oscarUrl,
        },
        observation: obs
          ? {
              ...obs,
              completenessScore: completeness,
              freshness,
            }
          : null,
        distanceKm: Number(distanceKm.toFixed(2)),
        bearingDeg: Math.round(bearingDeg),
        compassDirection: degreesToCompass(bearingDeg),
        suitabilityScore,
        isSuitable,
        reason: isSuitable
          ? `Operational GMet station · ${Math.round(completeness * 100)}% complete · ${freshness.label}`
          : reasons.join('; '),
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const nearestStation = candidates[0] ?? null;
  const selectedStation = candidates.find((c) => c.isSuitable) ?? null;
  const shouldFallbackToForecast = !selectedStation;

  let fallbackReason: string | null = null;
  if (shouldFallbackToForecast) {
    if (!nearestStation) {
      fallbackReason = 'No weather stations available in network.';
    } else {
      fallbackReason = `Nearest station ${nearestStation.station.name} (${nearestStation.distanceKm} km) not suitable (${nearestStation.reason}). Using coordinate-based numerical forecast.`;
    }
  }

  return {
    targetLatitude: targetLat,
    targetLongitude: targetLon,
    nearestStation,
    selectedStation,
    candidates,
    shouldFallbackToForecast,
    fallbackReason,
    algorithm: algorithmLabel,
  };
}

export function calculateHeatIndexC(tempC: number, relativeHumidityPct: number): number {
  if (tempC < 26.7 || relativeHumidityPct < 40) {
    return Number(tempC.toFixed(1));
  }
  const tF = (tempC * 9) / 5 + 32;
  const rh = relativeHumidityPct;
  const hiF =
    -42.379 +
    2.04901523 * tF +
    10.14333127 * rh -
    0.22475541 * tF * rh -
    0.00683783 * tF * tF -
    0.05481717 * rh * rh +
    0.00122874 * tF * tF * rh +
    0.00085282 * tF * rh * rh -
    0.00000199 * tF * tF * rh * rh;
  return Number((((hiF - 32) * 5) / 9).toFixed(1));
}

export function formatTempValue(tempC: number | null | undefined, unit: UnitSystem): string {
  if (tempC === null || tempC === undefined || !Number.isFinite(tempC)) return '—';
  const val = unit === 'imperial' ? (tempC * 9) / 5 + 32 : tempC;
  return `${val.toFixed(1)}°${unit === 'imperial' ? 'F' : 'C'}`;
}

export function convertTempNumber(tempC: number, unit: UnitSystem): number {
  return unit === 'imperial' ? Number(((tempC * 9) / 5 + 32).toFixed(1)) : Number(tempC.toFixed(1));
}

export function formatWindSpeedKmh(speedKmh: number | null | undefined, unit: UnitSystem): string {
  if (speedKmh === null || speedKmh === undefined || !Number.isFinite(speedKmh)) return '—';
  if (unit === 'imperial') {
    return `${(speedKmh * 0.621371).toFixed(1)} mph`;
  }
  return `${speedKmh.toFixed(1)} km/h`;
}

export function formatPrecipitationMm(mm: number | null | undefined, unit: UnitSystem): string {
  if (mm === null || mm === undefined || !Number.isFinite(mm)) return '—';
  if (unit === 'imperial') {
    return `${(mm * 0.0393701).toFixed(2)} in`;
  }
  return `${mm.toFixed(1)} mm`;
}

export function convertRecordsToCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown, isHeader = false): string => {
    if (val === null || val === undefined) return '';
    const rawStr = String(val);
    const safeStr =
      !isHeader && typeof val === 'string' ? neutralizeCsvFormula(rawStr) : rawStr;
    if (/[",\n\r]/.test(safeStr)) {
      return `"${safeStr.replace(/"/g, '""')}"`;
    }
    return safeStr;
  };
  const lines = [
    headers.map((h) => escapeCell(h, true)).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];
  return lines.join('\n');
}
