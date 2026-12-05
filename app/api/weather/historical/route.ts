import { NextRequest, NextResponse } from 'next/server';
import { resolveRegionFromCoordinates } from '@/lib/weather/ghana-data.ts';
import { fetchOpenMeteoHistorical } from '@/lib/weather/providers/index.ts';
import { getStoredObservationsHistory } from '@/src/db/spatial.ts';
import type { HistoricalWeatherRecord } from '@/lib/weather/types.ts';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat') ?? 5.6037);
  const lon = Number(searchParams.get('lon') ?? -0.187);
  const locationName = (searchParams.get('name') || 'Accra').slice(0, 100);
  const wigosId = searchParams.get('wigosId') || undefined;

  const today = new Date();
  const defaultEnd = new Date(today.getTime() - 2 * 86400000).toISOString().slice(0, 10);
  const defaultStart = new Date(today.getTime() - 92 * 86400000).toISOString().slice(0, 10);

  const startDate = searchParams.get('startDate') || defaultStart;
  const endDate = searchParams.get('endDate') || defaultEnd;

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return NextResponse.json({ error: 'Invalid historical query parameters.' }, { status: 400 });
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
