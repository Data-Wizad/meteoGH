import ghanaRegionsGeoJson from '@/lib/data/ghana-regions.json';
import { calculateHaversineDistanceKm } from './haversine.ts';
import type { GhanaLocationItem, GhanaRegionInfo, WeatherStation } from './types.ts';

export const GHANA_16_REGIONS: GhanaRegionInfo[] = [
  { isoCode: 'GH-AA', name: 'Greater Accra Region', capital: 'Accra', zone: 'Coastal', centroidLat: 5.65, centroidLon: -0.05, areaSqKm: 3245 },
  { isoCode: 'GH-AH', name: 'Ashanti Region', capital: 'Kumasi', zone: 'Forest', centroidLat: 6.74, centroidLon: -1.52, areaSqKm: 24389 },
  { isoCode: 'GH-WP', name: 'Western Region', capital: 'Sekondi-Takoradi', zone: 'Coastal', centroidLat: 5.38, centroidLon: -2.1, areaSqKm: 13842 },
  { isoCode: 'GH-WN', name: 'Western North Region', capital: 'Sefwi Wiawso', zone: 'Forest', centroidLat: 6.22, centroidLon: -2.65, areaSqKm: 10074 },
  { isoCode: 'GH-CP', name: 'Central Region', capital: 'Cape Coast', zone: 'Coastal', centroidLat: 5.55, centroidLon: -1.35, areaSqKm: 9826 },
  { isoCode: 'GH-EP', name: 'Eastern Region', capital: 'Koforidua', zone: 'Forest', centroidLat: 6.38, centroidLon: -0.5, areaSqKm: 19323 },
  { isoCode: 'GH-TV', name: 'Volta Region', capital: 'Ho', zone: 'Coastal', centroidLat: 6.58, centroidLon: 0.52, areaSqKm: 9504 },
  { isoCode: 'GH-OT', name: 'Oti Region', capital: 'Dambai', zone: 'Transitional', centroidLat: 8.05, centroidLon: 0.35, areaSqKm: 11066 },
  { isoCode: 'GH-BO', name: 'Bono Region', capital: 'Sunyani', zone: 'Transitional', centroidLat: 7.45, centroidLon: -2.45, areaSqKm: 11481 },
  { isoCode: 'GH-BE', name: 'Bono East Region', capital: 'Techiman', zone: 'Transitional', centroidLat: 7.85, centroidLon: -1.45, areaSqKm: 22952 },
  { isoCode: 'GH-AF', name: 'Ahafo Region', capital: 'Goaso', zone: 'Forest', centroidLat: 6.95, centroidLon: -2.55, areaSqKm: 5193 },
  { isoCode: 'GH-NP', name: 'Northern Region', capital: 'Tamale', zone: 'Savannah', centroidLat: 9.48, centroidLon: -0.55, areaSqKm: 25448 },
  { isoCode: 'GH-SV', name: 'Savannah Region', capital: 'Damongo', zone: 'Savannah', centroidLat: 9.05, centroidLon: -1.85, areaSqKm: 35862 },
  { isoCode: 'GH-NE', name: 'North East Region', capital: 'Nalerigu', zone: 'Savannah', centroidLat: 10.45, centroidLon: -0.35, areaSqKm: 9074 },
  { isoCode: 'GH-UE', name: 'Upper East Region', capital: 'Bolgatanga', zone: 'Savannah', centroidLat: 10.78, centroidLon: -0.85, areaSqKm: 8842 },
  { isoCode: 'GH-UW', name: 'Upper West Region', capital: 'Wa', zone: 'Savannah', centroidLat: 10.32, centroidLon: -2.25, areaSqKm: 18476 },
];

export const GHANA_CITIES_AND_TOWNS: GhanaLocationItem[] = [
  { id: 'accra', name: 'Accra', type: 'city', regionName: 'Greater Accra Region', latitude: 5.6037, longitude: -0.187 },
  { id: 'tema', name: 'Tema', type: 'city', regionName: 'Greater Accra Region', latitude: 5.6698, longitude: -0.0166 },
  { id: 'madina', name: 'Madina', type: 'town', regionName: 'Greater Accra Region', latitude: 5.6836, longitude: -0.1682 },
  { id: 'ada-foah', name: 'Ada Foah', type: 'district', regionName: 'Greater Accra Region', latitude: 5.7833, longitude: 0.6333 },
  { id: 'kumasi', name: 'Kumasi', type: 'city', regionName: 'Ashanti Region', latitude: 6.6885, longitude: -1.6244 },
  { id: 'obuasi', name: 'Obuasi', type: 'town', regionName: 'Ashanti Region', latitude: 6.2024, longitude: -1.6681 },
  { id: 'mampong', name: 'Mampong', type: 'district', regionName: 'Ashanti Region', latitude: 7.0627, longitude: -1.4001 },
  { id: 'konongo', name: 'Konongo', type: 'town', regionName: 'Ashanti Region', latitude: 6.6167, longitude: -1.2167 },
  { id: 'tamale', name: 'Tamale', type: 'city', regionName: 'Northern Region', latitude: 9.4034, longitude: -0.8424 },
  { id: 'yendi', name: 'Yendi', type: 'district', regionName: 'Northern Region', latitude: 9.4427, longitude: -0.0099 },
  { id: 'takoradi', name: 'Sekondi-Takoradi', type: 'city', regionName: 'Western Region', latitude: 4.934, longitude: -1.7137 },
  { id: 'tarkwa', name: 'Tarkwa', type: 'town', regionName: 'Western Region', latitude: 5.3139, longitude: -1.9926 },
  { id: 'axim', name: 'Axim', type: 'district', regionName: 'Western Region', latitude: 4.8699, longitude: -2.2405 },
  { id: 'sefwi-wiawso', name: 'Sefwi Wiawso', type: 'city', regionName: 'Western North Region', latitude: 6.2059, longitude: -2.4898 },
  { id: 'bibiani', name: 'Bibiani', type: 'town', regionName: 'Western North Region', latitude: 6.4635, longitude: -2.3194 },
  { id: 'cape-coast', name: 'Cape Coast', type: 'city', regionName: 'Central Region', latitude: 5.1315, longitude: -1.2795 },
  { id: 'winneba', name: 'Winneba', type: 'town', regionName: 'Central Region', latitude: 5.3511, longitude: -0.6231 },
  { id: 'kasoa', name: 'Kasoa', type: 'town', regionName: 'Central Region', latitude: 5.5345, longitude: -0.4168 },
  { id: 'koforidua', name: 'Koforidua', type: 'city', regionName: 'Eastern Region', latitude: 6.0941, longitude: -0.2591 },
  { id: 'nkawkaw', name: 'Nkawkaw', type: 'town', regionName: 'Eastern Region', latitude: 6.5512, longitude: -0.7662 },
  { id: 'akosombo', name: 'Akosombo', type: 'town', regionName: 'Eastern Region', latitude: 6.2914, longitude: 0.0566 },
  { id: 'ho', name: 'Ho', type: 'city', regionName: 'Volta Region', latitude: 6.6008, longitude: 0.4713 },
  { id: 'hohoe', name: 'Hohoe', type: 'town', regionName: 'Volta Region', latitude: 7.1518, longitude: 0.4736 },
  { id: 'keta', name: 'Keta', type: 'district', regionName: 'Volta Region', latitude: 5.9179, longitude: 0.9879 },
  { id: 'dambai', name: 'Dambai', type: 'city', regionName: 'Oti Region', latitude: 8.0667, longitude: 0.1833 },
  { id: 'nkwanta', name: 'Nkwanta', type: 'district', regionName: 'Oti Region', latitude: 8.2594, longitude: 0.5218 },
  { id: 'sunyani', name: 'Sunyani', type: 'city', regionName: 'Bono Region', latitude: 7.3349, longitude: -2.3123 },
  { id: 'berekum', name: 'Berekum', type: 'town', regionName: 'Bono Region', latitude: 7.4534, longitude: -2.584 },
  { id: 'techiman', name: 'Techiman', type: 'city', regionName: 'Bono East Region', latitude: 7.5909, longitude: -1.9344 },
  { id: 'kintampo', name: 'Kintampo', type: 'town', regionName: 'Bono East Region', latitude: 8.0563, longitude: -1.7306 },
  { id: 'goaso', name: 'Goaso', type: 'city', regionName: 'Ahafo Region', latitude: 6.8036, longitude: -2.5172 },
  { id: 'damongo', name: 'Damongo', type: 'city', regionName: 'Savannah Region', latitude: 9.0842, longitude: -1.8188 },
  { id: 'salaga', name: 'Salaga', type: 'district', regionName: 'Savannah Region', latitude: 8.5508, longitude: -0.5188 },
  { id: 'nalerigu', name: 'Nalerigu', type: 'city', regionName: 'North East Region', latitude: 10.5269, longitude: -0.3694 },
  { id: 'walewale', name: 'Walewale', type: 'town', regionName: 'North East Region', latitude: 10.3519, longitude: -0.7995 },
  { id: 'bolgatanga', name: 'Bolgatanga', type: 'city', regionName: 'Upper East Region', latitude: 10.7856, longitude: -0.8514 },
  { id: 'navrongo', name: 'Navrongo', type: 'town', regionName: 'Upper East Region', latitude: 10.8956, longitude: -1.0921 },
  { id: 'bawku', name: 'Bawku', type: 'town', regionName: 'Upper East Region', latitude: 11.0616, longitude: -0.2417 },
  { id: 'wa', name: 'Wa', type: 'city', regionName: 'Upper West Region', latitude: 10.0601, longitude: -2.5099 },
  { id: 'lawra', name: 'Lawra', type: 'district', regionName: 'Upper West Region', latitude: 10.642, longitude: -2.8935 },
];

type Ring = number[][];

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, rings: Ring[]): boolean {
  if (!rings.length || !pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

export function resolveRegionFromCoordinates(lat: number, lon: number): string {
  const fc = ghanaRegionsGeoJson as {
    features: Array<{
      properties: { shapeName: string };
      geometry: { type: string; coordinates: number[][][] | number[][][][] };
    }>;
  };

  for (const feature of fc.features) {
    const { type, coordinates } = feature.geometry;
    if (type === 'Polygon') {
      if (pointInPolygon(lon, lat, coordinates as Ring[])) {
        return feature.properties.shapeName;
      }
    } else if (type === 'MultiPolygon') {
      for (const poly of coordinates as Ring[][]) {
        if (pointInPolygon(lon, lat, poly)) {
          return feature.properties.shapeName;
        }
      }
    }
  }

  // Fallback to closest regional centroid if near coastal border
  let closest = GHANA_16_REGIONS[0];
  let bestDist = Infinity;
  for (const reg of GHANA_16_REGIONS) {
    const d = calculateHaversineDistanceKm(lat, lon, reg.centroidLat, reg.centroidLon);
    if (d < bestDist) {
      bestDist = d;
      closest = reg;
    }
  }
  return closest.name;
}

export function getGhanaRegionsGeoJson() {
  return ghanaRegionsGeoJson;
}

export const GMET_WIS2_CATALOG_FALLBACK: WeatherStation[] = [
  { wigosId: '0-288-0-65487', name: 'Fumbisi Baasa', regionName: resolveRegionFromCoordinates(10.4195, -1.2927), latitude: 10.4195, longitude: -1.2927, elevationM: 164, barometerHeightM: 165.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65487' },
  { wigosId: '0-288-0-65455', name: 'Asante Bekwai', regionName: resolveRegionFromCoordinates(6.4616364, -1.5805557), latitude: 6.4616364, longitude: -1.5805557, elevationM: 125, barometerHeightM: 126.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65455' },
  { wigosId: '0-288-0-65492', name: 'Dormaa-Aboabo', regionName: resolveRegionFromCoordinates(7.2153, -2.8054), latitude: 7.2153, longitude: -2.8054, elevationM: 75, barometerHeightM: 76.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65492' },
  { wigosId: '0-288-0-65470', name: 'DONKORKROM', regionName: resolveRegionFromCoordinates(7.0432084, -0.0981404), latitude: 7.0432084, longitude: -0.0981404, elevationM: 170, barometerHeightM: 171.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65470' },
  { wigosId: '0-288-0-65491', name: 'Enchi', regionName: resolveRegionFromCoordinates(5.8237, -2.8237), latitude: 5.8237, longitude: -2.8237, elevationM: 131, barometerHeightM: 132.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65491' },
  { wigosId: '0-288-0-65468', name: 'DROBO', regionName: resolveRegionFromCoordinates(7.5883323, -2.7762858), latitude: 7.5883323, longitude: -2.7762858, elevationM: 290, barometerHeightM: 291.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65468' },
  { wigosId: '0-288-0-65467', name: 'BONGO', regionName: resolveRegionFromCoordinates(10.9133246, -0.8091464), latitude: 10.9133246, longitude: -0.8091464, elevationM: 210, barometerHeightM: 211.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65467' },
  { wigosId: '0-288-0-65466', name: 'BUI', regionName: resolveRegionFromCoordinates(8.2471355, -2.2526489), latitude: 8.2471355, longitude: -2.2526489, elevationM: 190, barometerHeightM: 191.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65466' },
  { wigosId: '0-288-0-65464', name: 'HALF ASSINI', regionName: resolveRegionFromCoordinates(5.0535443, -2.8771996), latitude: 5.0535443, longitude: -2.8771996, elevationM: 20, barometerHeightM: 21.5, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65464' },
  { wigosId: '0-288-0-65462', name: 'KWAME DANSO', regionName: resolveRegionFromCoordinates(7.7296587, -0.6862854), latitude: 7.7296587, longitude: -0.6862854, elevationM: 170, barometerHeightM: 171.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65462' },
  { wigosId: '0-288-0-65458', name: 'KADJEBI', regionName: resolveRegionFromCoordinates(7.538138, 0.4627297), latitude: 7.538138, longitude: 0.4627297, elevationM: 130, barometerHeightM: 131.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65458' },
  { wigosId: '0-288-0-65488', name: 'Gulumpe', regionName: resolveRegionFromCoordinates(8.4799, -1.5615), latitude: 8.4799, longitude: -1.5615, elevationM: 135, barometerHeightM: 136.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65488' },
  { wigosId: '0-288-0-65478', name: 'Jirapa', regionName: resolveRegionFromCoordinates(10.5346, -2.7194), latitude: 10.5346, longitude: -2.7194, elevationM: 303, barometerHeightM: 304.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65478' },
  { wigosId: '0-288-0-65459', name: 'KPASSA', regionName: resolveRegionFromCoordinates(8.49941419, 0.2975046), latitude: 8.49941419, longitude: 0.2975046, elevationM: 160, barometerHeightM: 161.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65459' },
  { wigosId: '0-288-0-65498', name: 'Issa', regionName: resolveRegionFromCoordinates(10.4000664, -2.3466761), latitude: 10.4000664, longitude: -2.3466761, elevationM: 310, barometerHeightM: 311.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65498' },
  { wigosId: '0-288-0-65483', name: 'Kpandai Mulpido', regionName: resolveRegionFromCoordinates(8.412, -0.0364), latitude: 8.412, longitude: -0.0364, elevationM: 167, barometerHeightM: 168.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65483' },
  { wigosId: '0-288-0-65499', name: 'AKOMADAN', regionName: resolveRegionFromCoordinates(7.4024923, -1.9553134), latitude: 7.4024923, longitude: -1.9553134, elevationM: 400, barometerHeightM: 401.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65499' },
  { wigosId: '0-288-0-65456', name: 'ADIDOME', regionName: resolveRegionFromCoordinates(6.094095, 0.506009), latitude: 6.094095, longitude: 0.506009, elevationM: 40, barometerHeightM: 41.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65456' },
  { wigosId: '0-288-0-65469', name: 'ADUKROM', regionName: resolveRegionFromCoordinates(6.0155254, -0.0740417), latitude: 6.0155254, longitude: -0.0740417, elevationM: 420, barometerHeightM: 421.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65469' },
  { wigosId: '0-288-0-65490', name: 'Akosombo', regionName: resolveRegionFromCoordinates(6.2914, 0.0566), latitude: 6.2914, longitude: 0.0566, elevationM: 113, barometerHeightM: 114.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65490' },
  { wigosId: '0-288-0-65495', name: 'Anloga', regionName: resolveRegionFromCoordinates(5.7947, 0.8973), latitude: 5.7947, longitude: 0.8973, elevationM: 57, barometerHeightM: 58.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65495' },
  { wigosId: '0-288-0-65482', name: 'Nakpaboni', regionName: resolveRegionFromCoordinates(9.6942, -0.0775), latitude: 9.6942, longitude: -0.0775, elevationM: 224, barometerHeightM: 225.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65482' },
  { wigosId: '0-288-0-65461', name: 'NKORANZA', regionName: resolveRegionFromCoordinates(7.5564764, -1.6993972), latitude: 7.5564764, longitude: -1.6993972, elevationM: 340, barometerHeightM: 341.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65461' },
  { wigosId: '0-288-0-65481', name: 'Sawla', regionName: resolveRegionFromCoordinates(9.2833, -2.4167), latitude: 9.2833, longitude: -2.4167, elevationM: 122, barometerHeightM: 123.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65481' },
  { wigosId: '0-288-0-65471', name: 'SUHUM', regionName: resolveRegionFromCoordinates(6.0355832, -0.4531895), latitude: 6.0355832, longitude: -0.4531895, elevationM: 190, barometerHeightM: 191.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65471' },
  { wigosId: '0-288-0-65479', name: 'Yendi Kushegu', regionName: resolveRegionFromCoordinates(9.4718, -0.8279), latitude: 9.4718, longitude: -0.8279, elevationM: 189, barometerHeightM: 190.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65479' },
  { wigosId: '0-288-0-65480', name: 'Varenpare', regionName: resolveRegionFromCoordinates(10.0412, -2.5345), latitude: 10.0412, longitude: -2.5345, elevationM: 316, barometerHeightM: 317.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65480' },
  { wigosId: '0-288-0-65497', name: 'WINNEBA', regionName: resolveRegionFromCoordinates(5.3563749, -0.6382916), latitude: 5.3563749, longitude: -0.6382916, elevationM: 10, barometerHeightM: 11.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65497' },
  { wigosId: '0-288-0-65489', name: 'Tarkwa', regionName: resolveRegionFromCoordinates(5.3139, -1.9926), latitude: 5.3139, longitude: -1.9926, elevationM: 84, barometerHeightM: 85.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65489' },
  { wigosId: '0-288-0-65477', name: 'Tolon', regionName: resolveRegionFromCoordinates(9.4309, -1.0646), latitude: 9.4309, longitude: -1.0646, elevationM: 99, barometerHeightM: 100.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65477' },
  { wigosId: '0-288-0-65450', name: 'ABETIFI', regionName: resolveRegionFromCoordinates(6.66667, -0.75), latitude: 6.66667, longitude: -0.75, elevationM: 594.7, barometerHeightM: 595.9, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65450' },
  { wigosId: '0-288-0-65473', name: 'TEMA', regionName: resolveRegionFromCoordinates(5.62, 0), latitude: 5.62, longitude: 0, elevationM: 12.2, barometerHeightM: 13.4, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65473' },
  { wigosId: '0-288-0-65445', name: 'SEFWI BEKWAI', regionName: resolveRegionFromCoordinates(6.2, -2.33333), latitude: 6.2, longitude: -2.33333, elevationM: 170, barometerHeightM: 171.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65445' },
  { wigosId: '0-288-0-65475', name: 'ADA', regionName: resolveRegionFromCoordinates(5.78333, 0.6333), latitude: 5.78333, longitude: 0.6333, elevationM: 5.2, barometerHeightM: 6.4, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65475' },
  { wigosId: '0-288-0-65460', name: 'AKUSE', regionName: resolveRegionFromCoordinates(6.1, 0.1166667), latitude: 6.1, longitude: 0.1166667, elevationM: 17.4, barometerHeightM: 18.6, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65460' },
  { wigosId: '0-288-0-65401', name: 'ASANKRAGUA', regionName: resolveRegionFromCoordinates(5.7970364, -2.7762858), latitude: 5.7970364, longitude: -2.7762858, elevationM: 120, barometerHeightM: 121.2, facilityType: 'landFixed', status: 'standBy', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65401' },
  { wigosId: '0-288-0-65403', name: 'DAMBAI', regionName: resolveRegionFromCoordinates(8.0495952, 0.1915335), latitude: 8.0495952, longitude: 0.1915335, elevationM: 130, barometerHeightM: 131.2, facilityType: 'landFixed', status: 'operational', oscarUrl: 'https://oscar.wmo.int/surface/#/search/station/stationReportDetails/0-288-0-65403' },
];
