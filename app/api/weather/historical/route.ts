import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp, validateCoordinates, validateDateRange } from '@/lib/security/sanitize.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { resolveRegionFromCoordinates } from '@/lib/weather/ghana-data.ts';
import { fetchOpenMeteoHistorical } from '@/lib/weather/providers/index.ts';
import { getStoredObservationsHistory } from '@/src/db/spatial.ts';
import type { HistoricalWeatherRecord } from '@/lib/weather/types.ts';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`historical:${ip}`, 300, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Retry shortly.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat') ?? 5.6037);
  const lon = Number(searchParams.get('lon') ?? -0.187);
  const locationName = (searchParams.get('name') || 'Accra').slice(0, 100);
  const wigosId = searchParams.get('wigosId')?.slice(0, 64) || undefined;

  const today = new Date();
  const defaultEnd = new Date(today.getTime() - 2 * 86400000).toISOString().slice(0, 10);
  const defaultStart = new Date(today.getTime() - 92 * 86400000).toISOString().slice(0, 10);

  const startDate = searchParams.get('startDate') || defaultStart;
  const endDate = searchParams.get('endDate') || defaultEnd;

  const coordCheck = validateCoordinates(lat, lon);
  if (!coordCheck.valid) {
    return NextResponse.json({ error: coordCheck.error }, { status: 400 });
  }

  const dateCheck = validateDateRange(startDate, endDate, 730);
  if (!dateCheck.valid) {
    return NextResponse.json({ error: dateCheck.error }, { status: 400 });
  }

  try {
    const regionName = resolveRegionFromCoordinates(lat, lon);
    const [reanalysis, storedObs] = await Promise.all([
      fetchOpenMeteoHistorical(lat, lon, locationName, regionName, startDate, endDate),
      getStoredObservationsHistory(wigosId, 120),
    ]);

    const measuredRecords: HistoricalWeatherRecord[] = storedObs.map((row) => ({
      date: row.reportTime.toISOString(),
      regionName,
      locationName: row.wigosId,
      tempMaxC: row.temperatureC,
      tempMinC: row.temperatureC,
      tempMeanC: row.temperatureC,
      precipitationMm: row.precipitationMm,
      windSpeedMaxKmh: row.windSpeedMs !== null ? Number((row.windSpeedMs * 3.6).toFixed(1)) : null,
      humidityMeanPct: row.relativeHumidityPct,
      pressureMeanHpa: row.pressureHpa,
      dataType: 'measured_observation',
      source: row.source,
    }));

    return NextResponse.json({
      locationName,
      regionName,
      startDate,
      endDate,
      reanalysisRecords: reanalysis.records,
      measuredArchiveRecords: measuredRecords,
      providerStatus: reanalysis.status,
    });
  } catch (error) {
    console.error('Error in /api/weather/historical:', error);
    return NextResponse.json({ error: 'Failed to retrieve historical weather data.' }, { status: 500 });
  }
}
