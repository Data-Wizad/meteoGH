export type ProfileTierId =
  | 'public_explorer'
  | 'climate_researcher'
  | 'agri_planner'
  | 'aviation_marine'
  | 'emergency_response';

export interface ProfileTierDefinition {
  id: ProfileTierId;
  label: string;
  description: string;
  dailyQueryQuota: number;
  recommendedFocus: string;
}

export const PROFILE_TIERS: ProfileTierDefinition[] = [
  {
    id: 'public_explorer',
    label: 'Public Explorer',
    description: 'Standard national weather access across all 16 regions and 37 GMet stations.',
    dailyQueryQuota: 500,
    recommendedFocus: 'City forecasts, GPS nearest station & alerts',
  },
  {
    id: 'climate_researcher',
    label: 'Climate & Academic Researcher',
    description: 'High-volume ERA5 historical reanalysis exports, multi-station telemetry & CSV analytics.',
    dailyQueryQuota: 2500,
    recommendedFocus: 'ERA5 climate trends, regional anomalies & CSV datasets',
  },
  {
    id: 'agri_planner',
    label: 'Agro-Meteorology & Extension',
    description: 'Seasonal rainfall distribution, evapotranspiration proxies & savannah/forest onset monitoring.',
    dailyQueryQuota: 1500,
    recommendedFocus: 'Rainfall accumulation, soil moisture proxy & Harmattan dust',
  },
  {
    id: 'aviation_marine',
    label: 'Aviation & Maritime Brief',
    description: 'High-frequency surface wind, visibility, pressure, and coastal/Volta squall awareness.',
    dailyQueryQuota: 2000,
    recommendedFocus: 'Airport SYNOP feeds, wind vectors & atmospheric pressure',
  },
  {
    id: 'emergency_response',
    label: 'NADMO / Emergency Operations',
    description: 'Priority hazard monitoring, flood/thunderstorm threshold triggers & rapid advisory publishing.',
    dailyQueryQuota: 5000,
    recommendedFocus: 'Severe weather warnings, threshold alerts & multi-region watch',
  },
];

const TIER_MAP = new Map(PROFILE_TIERS.map((t) => [t.id, t]));

export function resolveProfileTier(rawTier?: string | null): ProfileTierDefinition {
  if (rawTier && TIER_MAP.has(rawTier as ProfileTierId)) {
    return TIER_MAP.get(rawTier as ProfileTierId)!;
  }
  return PROFILE_TIERS[0];
}

export function parseDeviceLabel(userAgent?: string | null): string {
  if (!userAgent) return 'Web Session';
  const ua = userAgent.toLowerCase();
  const browser = ua.includes('edg/')
    ? 'Edge'
    : ua.includes('chrome/') && !ua.includes('edg/')
    ? 'Chrome'
    : ua.includes('firefox/')
    ? 'Firefox'
    : ua.includes('safari/') && !ua.includes('chrome/')
    ? 'Safari'
    : 'Browser';

  const os = ua.includes('android')
    ? 'Android'
    : ua.includes('iphone') || ua.includes('ipad')
    ? 'iOS'
    : ua.includes('windows')
    ? 'Windows'
    : ua.includes('mac os') || ua.includes('macintosh')
    ? 'macOS'
    : ua.includes('linux')
    ? 'Linux'
    : 'Desktop';

  return `${browser} on ${os}`;
}

export function maskClientIp(rawIp?: string | null): string | null {
  if (!rawIp) return null;
  const first = rawIp.split(',')[0].trim();
  if (!first) return null;
  if (first.includes('.')) {
    const parts = first.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.xxx.${parts[3]}`;
    }
  }
  return first.slice(0, 24);
}
