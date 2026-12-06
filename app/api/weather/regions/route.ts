import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from '@/lib/security/sanitize.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`regions:${ip}`, 300, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Please try again shortly.' }, { status: 429 });
  }

  try {
    const snapshot = await getNationalSynopSnapshot();
    return NextResponse.json({
      regions: snapshot.regionalSummaries,
      providers: snapshot.providers,
      generatedAt: snapshot.generatedAt,
    });
  } catch (error) {
    console.error('Error in /api/weather/regions:', error);
    return NextResponse.json({ error: 'Failed to load regional weather summaries.' }, { status: 500 });
  }
}
