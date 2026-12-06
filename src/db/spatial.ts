import { desc, eq } from 'drizzle-orm';
import { db, isSqlConfigured, isTransientSqlDisconnect, pool, withSqlRetry } from './index.ts';
import {
  dataProviders,
  regions,
  weatherAlerts,
  weatherObservations,
  weatherStations,
} from './schema.ts';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';
import type {
  ProviderStatus,
  WeatherAlertItem,
  WeatherObservation,
  WeatherStation,
} from '@/lib/weather/types.ts';

let _regionsSeeded = false;

export async function ensureRegionsSeeded() {
  if (!isSqlConfigured() || _regionsSeeded) return;
  try {
    for (const r of GHANA_16_REGIONS) {
      await db
        .insert(regions)
        .values({
          isoCode: r.isoCode,
          name: r.name,
          capital: r.capital,
          zone: r.zone,
          centroidLat: r.centroidLat,
          centroidLon: r.centroidLon,
          areaSqKm: r.areaSqKm,
        })
        .onConflictDoUpdate({
          target: regions.isoCode,
          set: {
            name: r.name,
            capital: r.capital,
            zone: r.zone,
            centroidLat: r.centroidLat,
            centroidLon: r.centroidLon,
            areaSqKm: r.areaSqKm,
          },
        });
    }
    _regionsSeeded = true;
  } catch (error) {
    if (!isTransientSqlDisconnect(error)) {
      console.warn('Database warning seeding regions:', error);
    }
  }
}

export async function syncStationsAndObservationsToDb(
  stations: WeatherStation[],
  observations: WeatherObservation[],
  providerStatus: ProviderStatus
) {
  if (!isSqlConfigured()) return;
  try {
    await ensureRegionsSeeded();
    const regionRows = await db.select().from(regions);
    const regionIdByName = new Map(regionRows.map((r) => [r.name, r.id]));

    const existingStations = await db
      .select({ id: weatherStations.id, wigosId: weatherStations.wigosId })
      .from(weatherStations);
    const stationIdByWigos = new Map<string, number>(
      existingStations.map((r) => [r.wigosId, r.id])
    );

    for (const s of stations) {
      if (stationIdByWigos.has(s.wigosId)) continue;
      const inserted = await db
        .insert(weatherStations)
        .values({
          wigosId: s.wigosId,
          name: s.name,
          regionId: regionIdByName.get(s.regionName) ?? null,
          regionName: s.regionName,
          latitude: s.latitude,
          longitude: s.longitude,
          elevationM: s.elevationM,
          barometerHeightM: s.barometerHeightM,
          facilityType: s.facilityType,
          status: s.status,
          oscarUrl: s.oscarUrl,
          isActive: true,
          updatedAt: new Date(),
        })
        .onConflictDoNothing({ target: weatherStations.wigosId })
        .returning({ id: weatherStations.id, wigosId: weatherStations.wigosId });

      if (inserted[0]) {
        stationIdByWigos.set(inserted[0].wigosId, inserted[0].id);
      }
    }

    for (const obs of observations.slice(0, 60)) {
      const reportDate = new Date(obs.reportTime);
      if (Number.isNaN(reportDate.getTime())) continue;
      const existing = await db
        .select({ id: weatherObservations.id })
        .from(weatherObservations)
        .where(eq(weatherObservations.wigosId, obs.wigosId))
        .orderBy(desc(weatherObservations.reportTime))
        .limit(1);

      const latestSavedTime = existing[0]
        ? await db
            .select({ reportTime: weatherObservations.reportTime })
            .from(weatherObservations)
            .where(eq(weatherObservations.id, existing[0].id))
            .limit(1)
        : [];

      if (
        !latestSavedTime[0] ||
        latestSavedTime[0].reportTime.getTime() !== reportDate.getTime()
      ) {
        await db.insert(weatherObservations).values({
          stationId: stationIdByWigos.get(obs.wigosId) ?? null,
          wigosId: obs.wigosId,
          reportTime: reportDate,
          phenomenonTime: obs.phenomenonTime,
          temperatureC: obs.temperatureC,
          apparentTempC: obs.apparentTempC,
          relativeHumidityPct: obs.relativeHumidityPct,
          pressureHpa: obs.pressureHpa,
          windSpeedMs: obs.windSpeedMs,
          windDirectionDeg: obs.windDirectionDeg,
          precipitationMm: obs.precipitationMm,
          cloudCoverPct: obs.cloudCoverPct,
          visibilityKm: obs.visibilityKm,
          source: obs.source,
          isOfficialGmet: obs.isOfficialGmet,
          completenessScore: obs.completenessScore,
        });
      }
    }

    await db
      .insert(dataProviders)
      .values({
        providerKey: providerStatus.providerKey,
        name: providerStatus.name,
        providerType: providerStatus.providerType,
        baseUrl: 'https://wis2.meteo.gov.gh/oapi',
        updateFrequencyMinutes: providerStatus.updateFrequencyMinutes,
        lastSyncAt: new Date(),
        lastStatus: providerStatus.status,
        isOfficial: providerStatus.isOfficial,
        description: 'Official Ghana Meteorological Agency WIS 2.0 OGC API SYNOP telemetry',
      })
      .onConflictDoUpdate({
        target: dataProviders.providerKey,
        set: {
          lastSyncAt: new Date(),
          lastStatus: providerStatus.status,
        },
      });
  } catch (error) {
    if (!isTransientSqlDisconnect(error)) {
      console.warn('Database sync warning:', error);
    }
  }
}

/**
 * PostGIS spatial nearest stations query using ST_Distance on WGS84 geography spheroid.
 */
export async function queryPostGisNearestStations(
  targetLat: number,
  targetLon: number,
  limit = 10
): Promise<Array<{ wigosId: string; distanceMeters: number }>> {
  if (!isSqlConfigured()) return [];
  try {
    const res = await withSqlRetry(() =>
      pool.query<{ wigos_id: string; distance_meters: number }>(
        `
        SELECT
          wigos_id,
          ST_Distance(
            ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography,
            ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
          ) AS distance_meters
        FROM weather_stations
        WHERE is_active = true
        ORDER BY distance_meters ASC
        LIMIT $3
        `,
        [targetLon, targetLat, limit]
      )
    );
    return res.rows.map((row) => ({
      wigosId: row.wigos_id,
      distanceMeters: Number(row.distance_meters),
    }));
  } catch (error) {
    if (!isTransientSqlDisconnect(error)) {
      console.warn('PostGIS spatial query warning:', error);
    }
    return [];
  }
}

export async function getStoredAlerts(): Promise<WeatherAlertItem[]> {
  if (!isSqlConfigured()) return [];
  try {
    const rows = await withSqlRetry(() =>
      db
        .select()
        .from(weatherAlerts)
        .orderBy(desc(weatherAlerts.issuedAt))
        .limit(50)
    );

    return rows.map((r) => ({
      id: String(r.id),
      alertCode: r.alertCode,
      title: r.title,
      hazardType: r.hazardType as WeatherAlertItem['hazardType'],
      severity: r.severity as WeatherAlertItem['severity'],
      affectedRegions: Array.isArray(r.affectedRegions) ? r.affectedRegions : [],
      description: r.description,
      recommendedAction: r.recommendedAction,
      issuingAuthority: r.issuingAuthority,
      isOfficialGmet: r.isOfficialGmet,
      issuedAt: r.issuedAt.toISOString(),
      validFrom: r.validFrom.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      isActive: r.isActive && r.expiresAt.getTime() > Date.now(),
    }));
  } catch (error) {
    if (!isTransientSqlDisconnect(error)) {
      console.warn('Database warning fetching alerts:', error);
    }
    return [];
  }
}

export async function getStoredObservationsHistory(wigosId?: string, limit = 100) {
  if (!isSqlConfigured()) return [];
  try {
    const rows = await withSqlRetry(() =>
      wigosId
        ? db
            .select()
            .from(weatherObservations)
            .where(eq(weatherObservations.wigosId, wigosId))
            .orderBy(desc(weatherObservations.reportTime))
            .limit(limit)
        : db
            .select()
            .from(weatherObservations)
            .orderBy(desc(weatherObservations.reportTime))
            .limit(limit)
    );

    return rows;
  } catch (error) {
    if (!isTransientSqlDisconnect(error)) {
      console.warn('Database warning fetching observations history:', error);
    }
    return [];
  }
}

export async function getDbWeatherStations() {
  if (!isSqlConfigured()) return [];
  try {
    return await withSqlRetry(() =>
      db.select().from(weatherStations).orderBy(weatherStations.name)
    );
  } catch (error) {
    if (!isTransientSqlDisconnect(error)) {
      console.warn('Database warning fetching weather_stations:', error);
    }
    return [];
  }
}
