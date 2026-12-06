import { sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from '@/lib/security/sanitize.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { getForecastBundle, getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';
import { db, isSqlConfigured, withSqlRetry } from '@/src/db/index.ts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`health:${ip}`, 120, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const startedAt = Date.now();
  let sqlStatus: 'connected' | 'unconfigured' | 'degraded' = isSqlConfigured() ? 'degraded' : 'unconfigured';
  let sqlLatencyMs: number | null = null;
  let postgisAvailable = false;

  if (isSqlConfigured()) {
    const dbStart = Date.now();
    try {
      await withSqlRetry(() => db.execute(sql`SELECT 1`));
      sqlLatencyMs = Date.now() - dbStart;
      sqlStatus = 'connected';
      try {
        const ext = await db.execute(
          sql`SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'postgis') AS installed`
        );
        const rows = ext.rows as Array<{ installed?: boolean }> | undefined;
        postgisAvailable = Boolean(rows?.[0]?.installed);
      } catch {
        postgisAvailable = false;
      }
    } catch {
      sqlStatus = 'degraded';
    }
  }

  const [synopResult, forecastResult] = await Promise.allSettled([
    getNationalSynopSnapshot(),
    getForecastBundle(5.6037, -0.187, 'Accra', 'Greater Accra Region', 'auto'),
  ]);

  const rawProviders = [
    ...(synopResult.status === 'fulfilled' ? synopResult.value.providers : []),
    ...(forecastResult.status === 'fulfilled' ? forecastResult.value.providers : []),
  ];
  const providers = Array.from(new Map(rawProviders.map((p) => [p.providerKey, p])).values());

  const connectedCount = providers.filter((p) => p.status === 'connected').length;

  return NextResponse.json(
    {
      status: sqlStatus === 'degraded' && connectedCount === 0 ? 'degraded' : 'healthy',
      checkedAt: new Date().toISOString(),
      responseTimeMs: Date.now() - startedAt,
      database: {
        status: sqlStatus,
        latencyMs: sqlLatencyMs,
        postgisAvailable,
      },
      providers,
      securityPosture: {
        totpAesGcmEnabled: true,
        rbacVerifiedEmailRequired: true,
        csvFormulaSanitization: true,
        securityHeadersEnabled: true,
      },
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
