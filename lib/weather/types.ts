export type UnitSystem = 'metric' | 'imperial';

export type SupplementaryForecastProvider =
  | 'auto'
  | 'open-meteo'
  | 'met-no'
  | 'wttr'
  | '7timer'
  | 'openweathermap';

export type WeatherLayer =
  | 'temperature'
  | 'rainfall'
  | 'wind'
  | 'humidity'
  | 'pressure'
  | 'alerts';

export type FreshnessStatus = 'fresh' | 'recent' | 'stale' | 'unavailable';

export interface GhanaRegionInfo {
  isoCode: string;
  name: string;
  capital: string;
  zone: 'Coastal' | 'Forest' | 'Transitional' | 'Savannah';
  centroidLat: number;
  centroidLon: number;
  areaSqKm: number;
}

export interface GhanaLocationItem {
  id: string;
  name: string;
  type: 'city' | 'town' | 'district' | 'region' | 'station';
  regionName: string;
  latitude: number;
  longitude: number;
  wigosId?: string;
}

export interface WeatherStation {
  wigosId: string;
  name: string;
  regionName: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  barometerHeightM: number | null;
  facilityType: string;
  status: string;
  oscarUrl: string | null;
}

export interface WeatherObservation {
  wigosId: string;
  stationName: string;
  regionName: string;
  latitude: number;
  longitude: number;
  reportTime: string;
  phenomenonTime: string;
  temperatureC: number | null;
  apparentTempC: number | null;
  relativeHumidityPct: number | null;
  pressureHpa: number | null;
  windSpeedMs: number | null;
  windDirectionDeg: number | null;
  precipitationMm: number | null;
  cloudCoverPct: number | null;
  visibilityKm: number | null;
  source: string;
  isOfficialGmet: boolean;
  completenessScore: number;
  freshness: {
    status: FreshnessStatus;
    ageMinutes: number | null;
    label: string;
  };
}

export interface StationWithObservation extends WeatherStation {
  latestObservation: WeatherObservation | null;
}

export interface RankedStationCandidate {
  station: WeatherStation;
  observation: WeatherObservation | null;
  distanceKm: number;
  bearingDeg: number;
  compassDirection: string;
  suitabilityScore: number;
  isSuitable: boolean;
  reason: string;
}

export interface NearestStationResult {
  targetLatitude: number;
  targetLongitude: number;
  nearestStation: RankedStationCandidate | null;
  selectedStation: RankedStationCandidate | null;
  candidates: RankedStationCandidate[];
  shouldFallbackToForecast: boolean;
  fallbackReason: string | null;
  algorithm: 'Haversine (R = 6371 km)' | 'PostGIS + Haversine (R = 6371 km)';
}

export interface CurrentConditions {
  latitude: number;
  longitude: number;
  locationName: string;
  regionName: string;
  temperatureC: number | null;
  apparentTempC: number | null;
  relativeHumidityPct: number | null;
  precipitationMm: number | null;
  precipitationProbabilityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  pressureHpa: number | null;
  cloudCoverPct: number | null;
  visibilityKm: number | null;
  uvIndex: number | null;
  sunrise: string | null;
  sunset: string | null;
  conditionLabel: string;
  observationTime: string;
  fetchedAt: string;
  source: string;
  isOfficialGmet: boolean;
  isDemonstrationMode: boolean;
}

export interface HourlyForecastPoint {
  time: string;
  temperatureC: number;
  apparentTempC: number | null;
  relativeHumidityPct: number | null;
  precipProbabilityPct: number | null;
  precipitationMm: number;
  windSpeedKmh: number;
  windDirectionDeg: number | null;
  pressureHpa: number | null;
  cloudCoverPct: number | null;
  visibilityKm: number | null;
  uvIndex: number | null;
  source: string;
}

export interface DailyForecastPoint {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  precipSumMm: number;
  precipProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number;
  windDirectionDominantDeg: number | null;
  uvIndexMax: number | null;
  sunrise: string | null;
  sunset: string | null;
  conditionLabel: string;
  source: string;
}

export interface HistoricalWeatherRecord {
  date: string;
  regionName: string;
  locationName: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  tempMeanC: number | null;
  precipitationMm: number | null;
  windSpeedMaxKmh: number | null;
  humidityMeanPct: number | null;
  pressureMeanHpa: number | null;
  dataType: 'measured_observation' | 'reanalysis_model';
  source: string;
}

export interface WeatherAlertItem {
  id: string;
  alertCode: string;
  title: string;
  hazardType: 'heavy_rainfall' | 'thunderstorm' | 'flood' | 'strong_wind' | 'heat' | 'harmattan_dust';
  severity: 'advisory' | 'watch' | 'warning' | 'emergency';
  affectedRegions: string[];
  description: string;
  recommendedAction: string;
  issuingAuthority: string;
  isOfficialGmet: boolean;
  issuedAt: string;
  validFrom: string;
  expiresAt: string;
  isActive: boolean;
}

export interface AirQualitySummary {
  pm25: number | null;
  pm10: number | null;
  dustUgM3: number | null;
  europeanAqi: number | null;
  uvIndex: number | null;
  aqiLabel: string;
  observationTime: string;
  source: string;
}

export interface ProviderStatus {
  providerKey: string;
  name: string;
  providerType: 'official_synop' | 'numerical_forecast' | 'reanalysis_archive' | 'air_quality';
  isOfficial: boolean;
  updateFrequencyMinutes: number;
  status: 'connected' | 'degraded' | 'unavailable';
  lastSyncAt: string | null;
  lastError: string | null;
  recordsAvailable: number;
}
