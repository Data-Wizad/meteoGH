import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from '@/lib/security/sanitize.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { getGhanaRegionsGeoJson } from '@/lib/weather/ghana-data.ts';
import {
  getNationalSynopSnapshot,
  getWeatherAlertsBundle,
} from '@/lib/weather/providers/index.ts';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`map-layers:${ip}`, 300, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Please try again shortly.' }, { status: 429 });
  }

  try {
    const snapshot = await getNationalSynopSnapshot();
    const alertsBundle = await getWeatherAlertsBundle(snapshot);
    const allAlerts = [
      ...alertsBundle.officialGmetAlerts,
      ...alertsBundle.informationalAdvisories,
    ].filter((a) => a.isActive);

    const summaryByRegion = new Map(
      snapshot.regionalSummaries.map((r) => [r.regionName, r])
    );

    const baseGeoJson = getGhanaRegionsGeoJson() as {
      type: string;
      features: Array<{
        type: string;
        properties: Record<string, unknown>;
        geometry: unknown;
      }>;
    };

    const enrichedFeatures = baseGeoJson.features.map((feat) => {
      const name = String(feat.properties.shapeName || '');
      const summary = summaryByRegion.get(name);
      const regionAlerts = allAlerts.filter((a) => a.affectedRegions.includes(name));
      return {
        ...feat,
        properties: {
          ...feat.properties,
          summary: summary ?? null,
          activeAlertsCount: regionAlerts.length,
          highestSeverity: regionAlerts[0]?.severity ?? null,
        },
      };
    });

    return NextResponse.json(
      {
        regionsGeoJson: {
          ...baseGeoJson,
          features: enrichedFeatures,
        },
        stations: snapshot.stationsWithObservations,
        regionalSummaries: snapshot.regionalSummaries,
        alerts: allAlerts,
        providers: snapshot.providers,
        generatedAt: snapshot.generatedAt,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
        },
      }
    );
  } catch (error) {
    console.error('Error in /api/weather/map-layers:', error);
    return NextResponse.json({ error: 'Failed to load Ghana map layers.' }, { status: 500 });
  }
}
