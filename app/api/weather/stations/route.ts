import { NextRequest, NextResponse } from 'next/server';
import { calculateHaversineDistanceKm } from '@/lib/weather/haversine.ts';
import { getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const region = searchParams.get('region') || '';
  const query = (searchParams.get('q') || '').trim().toLowerCase();
  const latRaw = searchParams.get('lat');
  const lonRaw = searchParams.get('lon');
  const hasOrigin = latRaw !== null && lonRaw !== null && Number.isFinite(Number(latRaw)) && Number.isFinite(Number(lonRaw));
  const originLat = hasOrigin ? Number(latRaw) : 5.6037;
  const originLon = hasOrigin ? Number(lonRaw) : -0.187;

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
