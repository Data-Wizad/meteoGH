import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp, validateCoordinates } from '@/lib/security/sanitize.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { calculateHaversineDistanceKm } from '@/lib/weather/haversine.ts';
import { getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`stations:${ip}`, 300, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Retry shortly.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const region = (searchParams.get('region') || '').slice(0, 80);
  const query = (searchParams.get('q') || '').trim().slice(0, 80).toLowerCase();
  const latRaw = searchParams.get('lat');
  const lonRaw = searchParams.get('lon');
  const originLat = latRaw !== null ? Number(latRaw) : 5.6037;
  const originLon = lonRaw !== null ? Number(lonRaw) : -0.187;

  if (latRaw !== null || lonRaw !== null) {
    const coordCheck = validateCoordinates(originLat, originLon);
    if (!coordCheck.valid) {
      return NextResponse.json({ error: coordCheck.error }, { status: 400 });
    }
  }

  try {
    const snapshot = await getNationalSynopSnapshot();
    let stations = snapshot.stationsWithObservations.map((s) => ({
      ...s,
      distanceKm: Number(
        calculateHaversineDistanceKm(originLat, originLon, s.latitude, s.longitude).toFixed(1)
      ),
      recentHistory: snapshot.recentHistoryByStation[s.wigosId] ?? [],
    }));

    if (region && region !== 'all') {
      stations = stations.filter((s) => s.regionName === region);
    }
    if (query) {
      stations = stations.filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.wigosId.toLowerCase().includes(query) ||
          s.regionName.toLowerCase().includes(query)
      );
    }

    stations.sort((a, b) => a.distanceKm - b.distanceKm);

    return NextResponse.json({
      stations,
      providers: snapshot.providers,
      generatedAt: snapshot.generatedAt,
    });
  } catch (error) {
    console.error('Error in /api/weather/stations:', error);
    return NextResponse.json({ error: 'Failed to retrieve GMet station directory.' }, { status: 500 });
  }
}
