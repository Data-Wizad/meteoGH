import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { getLocationWeatherBundle } from '@/lib/weather/providers/index.ts';

function parseCoords(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const latRaw = searchParams.get('lat');
  const lonRaw = searchParams.get('lon');
  const name = searchParams.get('name')?.slice(0, 100) || undefined;
  const providerRaw = searchParams.get('provider');
  const provider =
    providerRaw === 'open-meteo' ||
    providerRaw === 'met-no' ||
    providerRaw === 'wttr' ||
    providerRaw === '7timer' ||
    providerRaw === 'openweathermap'
      ? providerRaw
      : 'auto';

  const lat = latRaw !== null ? Number(latRaw) : 5.6037; // Default: Accra
  const lon = lonRaw !== null ? Number(lonRaw) : -0.187;

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { error: 'Invalid latitude or longitude query parameters.' } as const;
  }
  return { lat, lon, name, provider } as const;
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  const limit = checkRateLimit(`current:${ip}`, 600, 60);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Please retry shortly.' }, { status: 429 });
  }

  const parsed = parseCoords(req);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const bundle = await getLocationWeatherBundle(
      parsed.lat,
      parsed.lon,
      parsed.name,
      parsed.provider
    );
    return NextResponse.json(bundle, {
      headers: {
        'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error in /api/weather/current:', error);
    return NextResponse.json(
      { error: 'Unable to retrieve current weather telemetry.' },
      { status: 500 }
    );
  }
}
