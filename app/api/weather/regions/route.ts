import { NextResponse } from 'next/server';
import { getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';

export async function GET() {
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
