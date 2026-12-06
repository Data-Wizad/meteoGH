import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp, validateCoordinates } from '@/lib/security/sanitize.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import {
  getLocationWeatherBundle,
  getNationalSynopSnapshot,
} from '@/lib/weather/providers/index.ts';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`analytics:${ip}`, 300, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Retry shortly.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat') ?? 5.6037);
  const lon = Number(searchParams.get('lon') ?? -0.187);
  const name = (searchParams.get('name') || 'Accra').slice(0, 100);
  const wigosId = (searchParams.get('wigosId') || '').slice(0, 64);

  const coordCheck = validateCoordinates(lat, lon);
  if (!coordCheck.valid) {
    return NextResponse.json({ error: coordCheck.error }, { status: 400 });
  }

  try {
    const [snapshot, locationBundle] = await Promise.all([
      getNationalSynopSnapshot(),
      getLocationWeatherBundle(lat, lon, name),
    ]);

    const targetWigos =
      wigosId || locationBundle.nearestStationAnalysis.selectedStation?.station.wigosId ||
      locationBundle.nearestStationAnalysis.nearestStation?.station.wigosId;

    const stationSynopSeries = targetWigos
      ? (snapshot.recentHistoryByStation[targetWigos] ?? []).slice().reverse()
      : [];

    return NextResponse.json({
      locationName: locationBundle.locationName,
      regionName: locationBundle.regionName,
      currentConditions: locationBundle.current,
      hourlyForecast: locationBundle.hourly,
      dailyForecast: locationBundle.daily,
      regionalSummaries: snapshot.regionalSummaries,
      stationObservations: snapshot.observations,
      selectedStationHistory: stationSynopSeries,
      selectedStationWigos: targetWigos || null,
      providers: locationBundle.providers,
      generatedAt: snapshot.generatedAt,
    });
  } catch (error) {
    console.error('Error in /api/weather/analytics:', error);
    return NextResponse.json({ error: 'Failed to compile weather analytics.' }, { status: 500 });
  }
}
