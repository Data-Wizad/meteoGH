import { and, desc, eq, gte, isNull } from 'drizzle-orm';
import { isAdminEmail } from '@/lib/security/rbac.ts';
import { db, withSqlRetry } from './index.ts';
import {
  favoriteStations,
  mfaRecoveryCodes,
  savedLocations,
  usageEvents,
  userMfaSessions,
  users,
} from './schema.ts';

export type UserRow = typeof users.$inferSelect;

export interface SafeUserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
  unitSystem: string;
  theme: string;
  organization: string | null;
  jobTitle: string | null;
  profileTier: string;
  primaryRegion: string;
  primaryStationId: string | null;
  preferredProvider: string;
  heatAlertThresholdC: number;
  rainAlertThresholdMm: number;
  dustAlertThresholdUgM3: number;
  dailyQueryQuota: number;
  mfaEnabled: boolean;
  mfaMethod: string;
  mfaEnrolledAt: string | null;
  mfaLastVerifiedAt: string | null;
  mfaLockedUntil: string | null;
  createdAt: string | null;
}

export function sanitizeUserProfile(row: UserRow): SafeUserProfile {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    unitSystem: row.unitSystem,
    theme: row.theme,
    organization: row.organization,
    jobTitle: row.jobTitle,
    profileTier: row.profileTier,
    primaryRegion: row.primaryRegion,
    primaryStationId: row.primaryStationId,
    preferredProvider: row.preferredProvider,
    heatAlertThresholdC: row.heatAlertThresholdC,
    rainAlertThresholdMm: row.rainAlertThresholdMm,
    dustAlertThresholdUgM3: row.dustAlertThresholdUgM3,
    dailyQueryQuota: row.dailyQueryQuota,
    mfaEnabled: row.mfaEnabled,
    mfaMethod: row.mfaMethod,
    mfaEnrolledAt: row.mfaEnrolledAt ? row.mfaEnrolledAt.toISOString() : null,
    mfaLastVerifiedAt: row.mfaLastVerifiedAt ? row.mfaLastVerifiedAt.toISOString() : null,
    mfaLockedUntil: row.mfaLockedUntil ? row.mfaLockedUntil.toISOString() : null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  emailVerified = false
) {
  try {
    const adminByEmail = emailVerified && isAdminEmail(email);
    const result = await withSqlRetry(() =>
      db
        .insert(users)
        .values({
          uid,
          email,
          displayName: displayName ?? null,
          role: adminByEmail ? 'admin' : 'user',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
            ...(displayName ? { displayName } : {}),
            ...(adminByEmail ? { role: 'admin' } : {}),
          },
        })
        .returning()
    );

    return result[0];
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function listSanitizedUsersForAdmin(): Promise<SafeUserProfile[]> {
  const rows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(100);
  return rows.map(sanitizeUserProfile);
}

export async function getUserPreferences(uid: string) {
  try {
    const userRows = await withSqlRetry(() =>
      db.select().from(users).where(eq(users.uid, uid)).limit(1)
    );
    if (!userRows.length) return null;
    const rawUser = userRows[0];

    const [locations, favorites] = await withSqlRetry(() =>
      Promise.all([
        db.select().from(savedLocations).where(eq(savedLocations.userId, rawUser.id)),
        db.select().from(favoriteStations).where(eq(favoriteStations.userId, rawUser.id)),
      ])
    );

    return {
      user: sanitizeUserProfile(rawUser),
      savedLocations: locations,
      favoriteStations: favorites,
    };
  } catch (error) {
    console.error('Database error in getUserPreferences:', error);
    throw new Error('Failed to load user preferences.', { cause: error });
  }
}

export async function recordUsageEvent(params: {
  userId: number;
  eventType: string;
  category: 'telemetry' | 'analytics' | 'security' | 'profile';
  detail: string;
  regionName?: string | null;
  mfaVerified?: boolean;
  ipAddress?: string | null;
}) {
  try {
    await db.insert(usageEvents).values({
      userId: params.userId,
      eventType: params.eventType,
      category: params.category,
      detail: params.detail.slice(0, 300),
      regionName: params.regionName ?? null,
      mfaVerified: Boolean(params.mfaVerified),
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error('Failed to log usage event:', err);
  }
}

export async function getUsageAnalyticsSummary(userId: number) {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const sevenDaysAgo = new Date(Date.now() - 7 * 86400 * 1000);

  const [recentEvents, last7DaysEvents, remainingRecoveryRows, activeSessionRows] = await Promise.all([
    db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.userId, userId))
      .orderBy(desc(usageEvents.createdAt))
      .limit(30),
    db
      .select()
      .from(usageEvents)
      .where(and(eq(usageEvents.userId, userId), gte(usageEvents.createdAt, sevenDaysAgo))),
    db
      .select({ id: mfaRecoveryCodes.id, codeHint: mfaRecoveryCodes.codeHint })
      .from(mfaRecoveryCodes)
      .where(and(eq(mfaRecoveryCodes.userId, userId), isNull(mfaRecoveryCodes.usedAt))),
    db
      .select({
        sessionId: userMfaSessions.sessionId,
        deviceLabel: userMfaSessions.deviceLabel,
        ipAddress: userMfaSessions.ipAddress,
        mfaMethod: userMfaSessions.mfaMethod,
        expiresAt: userMfaSessions.expiresAt,
        lastActiveAt: userMfaSessions.lastActiveAt,
        createdAt: userMfaSessions.createdAt,
      })
      .from(userMfaSessions)
      .where(
        and(
          eq(userMfaSessions.userId, userId),
          isNull(userMfaSessions.revokedAt),
          gte(userMfaSessions.expiresAt, new Date())
        )
      )
      .orderBy(desc(userMfaSessions.lastActiveAt)),
  ]);

  const todayCount = last7DaysEvents.filter(
    (e) => e.createdAt && e.createdAt >= startOfDay
  ).length;

  const byCategory: Record<string, number> = {
    telemetry: 0,
    analytics: 0,
    security: 0,
    profile: 0,
  };
  const dailyMap = new Map<string, { date: string; telemetry: number; security: number; total: number }>();

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400 * 1000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, telemetry: 0, security: 0, total: 0 });
  }

  for (const ev of last7DaysEvents) {
    byCategory[ev.category] = (byCategory[ev.category] ?? 0) + 1;
    const dateKey = (ev.createdAt ?? new Date()).toISOString().slice(0, 10);
    const bucket = dailyMap.get(dateKey);
    if (bucket) {
      bucket.total += 1;
      if (ev.category === 'security') bucket.security += 1;
      else bucket.telemetry += 1;
    }
  }

  return {
    todayCount,
    total7Days: last7DaysEvents.length,
    byCategory,
    dailySeries: Array.from(dailyMap.values()),
    recentEvents: recentEvents.map((ev) => ({
      id: ev.id,
      eventType: ev.eventType,
      category: ev.category,
      regionName: ev.regionName,
      detail: ev.detail,
      mfaVerified: ev.mfaVerified,
      ipAddress: ev.ipAddress,
      createdAt: ev.createdAt ? ev.createdAt.toISOString() : null,
    })),
    remainingRecoveryCount: remainingRecoveryRows.length,
    remainingRecoveryHints: remainingRecoveryRows.map((r) => r.codeHint),
    activeSessions: activeSessionRows.map((s) => ({
      sessionId: s.sessionId,
      deviceLabel: s.deviceLabel,
      ipAddress: s.ipAddress,
      mfaMethod: s.mfaMethod,
      expiresAt: s.expiresAt.toISOString(),
      lastActiveAt: s.lastActiveAt ? s.lastActiveAt.toISOString() : null,
      createdAt: s.createdAt ? s.createdAt.toISOString() : null,
    })),
  };
}
