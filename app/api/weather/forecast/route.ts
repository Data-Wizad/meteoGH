import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { resolveRegionFromCoordinates } from '@/lib/weather/ghana-data.ts';
import { getForecastBundle } from '@/lib/weather/providers/index.ts';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  const limit = checkRateLimit(`forecast:${ip}`, 600, 60);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat') ?? 5.6037);
  const lon = Number(searchParams.get('lon') ?? -0.187);
  const name = (searchParams.get('name') || 'Accra').slice(0, 100);
  const providerRaw = searchParams.get('provider');
  const provider =
    providerRaw === 'open-meteo' ||
    providerRaw === 'met-no' ||
    providerRaw === 'wttr' ||
    providerRaw === '7timer' ||
    providerRaw === 'openweathermap'
      ? providerRaw
      : 'auto';

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return NextResponse.json({ error: 'Invalid coordinates.' }, { status: 400 });
  }

  try {
    const region = resolveRegionFromCoordinates(lat, lon);
    const forecast = await getForecastBundle(lat, lon, name, region, provider);
    return NextResponse.json(forecast);
  } catch (error) {
    console.error('Error in /api/weather/forecast:', error);
    return NextResponse.json({ error: 'Failed to load weather forecast.' }, { status: 500 });
  }
}
