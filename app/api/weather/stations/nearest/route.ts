import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { selectNearestSuitableStation } from '@/lib/weather/haversine.ts';
import { getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';
import { queryPostGisNearestStations } from '@/src/db/spatial.ts';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`nearest:${ip}`, 600, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat') ?? 5.6037);
  const lon = Number(searchParams.get('lon') ?? -0.187);
  const maxDistanceKm = Number(searchParams.get('maxDistanceKm') ?? 120);
  const maxAgeMinutes = Number(searchParams.get('maxAgeMinutes') ?? 720);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return NextResponse.json({ error: 'Invalid coordinates.' }, { status: 400 });
  }

  try {
    const [snapshot, postgisNearest] = await Promise.all([
      getNationalSynopSnapshot(),
      queryPostGisNearestStations(lat, lon, 5),
    ]);

    const result = selectNearestSuitableStation(lat, lon, snapshot.stationsWithObservations, {
      maxDistanceKm: Number.isFinite(maxDistanceKm) ? maxDistanceKm : 120,
      maxAgeMinutes: Number.isFinite(maxAgeMinutes) ? maxAgeMinutes : 720,
      minCompleteness: 0.5,
      algorithmLabel:
        postgisNearest.length > 0
          ? 'PostGIS + Haversine (R = 6371 km)'
          : 'Haversine (R = 6371 km)',
    });

    return NextResponse.json({
      ...result,
      postgisSpatialVerification: postgisNearest,
    });
  } catch (error) {
    console.error('Error in /api/weather/stations/nearest:', error);
    return NextResponse.json({ error: 'Failed to compute nearest weather station.' }, { status: 500 });
  }
}
