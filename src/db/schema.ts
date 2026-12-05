import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('user'),
  unitSystem: text('unit_system').notNull().default('metric'),
  theme: text('theme').notNull().default('light'),
  organization: text('organization'),
  jobTitle: text('job_title'),
  profileTier: text('profile_tier').notNull().default('public_explorer'),
  primaryRegion: text('primary_region').notNull().default('Greater Accra Region'),
  primaryStationId: text('primary_station_id'),
  preferredProvider: text('preferred_provider').notNull().default('auto'),
  heatAlertThresholdC: doublePrecision('heat_alert_threshold_c').notNull().default(35),
  rainAlertThresholdMm: doublePrecision('rain_alert_threshold_mm').notNull().default(15),
  dustAlertThresholdUgM3: doublePrecision('dust_alert_threshold_ug_m3').notNull().default(100),
  dailyQueryQuota: integer('daily_query_quota').notNull().default(500),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  mfaMethod: text('mfa_method').notNull().default('none'),
  mfaSecretEnc: text('mfa_secret_enc'),
  mfaPendingSecretEnc: text('mfa_pending_secret_enc'),
  mfaEnrolledAt: timestamp('mfa_enrolled_at'),
  mfaLastVerifiedAt: timestamp('mfa_last_verified_at'),
  mfaLastUsedStep: integer('mfa_last_used_step'),
  mfaFailedAttempts: integer('mfa_failed_attempts').notNull().default(0),
  mfaLockedUntil: timestamp('mfa_locked_until'),
  updatedAt: timestamp('updated_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const regions = pgTable('regions', {
  id: serial('id').primaryKey(),
  isoCode: text('iso_code').notNull().unique(),
  name: text('name').notNull().unique(),
  capital: text('capital').notNull(),
  zone: text('zone').notNull(),
  centroidLat: doublePrecision('centroid_lat').notNull(),
  centroidLon: doublePrecision('centroid_lon').notNull(),
  areaSqKm: doublePrecision('area_sq_km'),
});

export const weatherStations = pgTable(
  'weather_stations',
  {
    id: serial('id').primaryKey(),
    wigosId: text('wigos_id').notNull().unique(),
    name: text('name').notNull(),
    regionId: integer('region_id').references(() => regions.id),
    regionName: text('region_name').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    elevationM: doublePrecision('elevation_m'),
    barometerHeightM: doublePrecision('barometer_height_m'),
    facilityType: text('facility_type').notNull().default('landFixed'),
    status: text('status').notNull().default('operational'),
    oscarUrl: text('oscar_url'),
    isActive: boolean('is_active').notNull().default(true),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (table) => [
    index('idx_stations_coords').on(table.latitude, table.longitude),
    index('idx_stations_region').on(table.regionName),
  ]
);

export const weatherObservations = pgTable(
  'weather_observations',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id').references(() => weatherStations.id),
    wigosId: text('wigos_id').notNull(),
    reportTime: timestamp('report_time').notNull(),
    phenomenonTime: text('phenomenon_time').notNull(),
    temperatureC: doublePrecision('temperature_c'),
    apparentTempC: doublePrecision('apparent_temp_c'),
    relativeHumidityPct: doublePrecision('relative_humidity_pct'),
    pressureHpa: doublePrecision('pressure_hpa'),
    windSpeedMs: doublePrecision('wind_speed_ms'),
    windDirectionDeg: doublePrecision('wind_direction_deg'),
    precipitationMm: doublePrecision('precipitation_mm'),
    cloudCoverPct: doublePrecision('cloud_cover_pct'),
    visibilityKm: doublePrecision('visibility_km'),
    source: text('source').notNull(),
    isOfficialGmet: boolean('is_official_gmet').notNull().default(true),
    completenessScore: doublePrecision('completeness_score').notNull().default(0),
    rawPayload: jsonb('raw_payload'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('idx_obs_wigos_time').on(table.wigosId, table.reportTime),
    index('idx_obs_report_time').on(table.reportTime),
  ]
);

export const weatherForecasts = pgTable(
  'weather_forecasts',
  {
    id: serial('id').primaryKey(),
    locationKey: text('location_key').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    forecastType: text('forecast_type').notNull(),
    validTime: text('valid_time').notNull(),
    temperatureC: doublePrecision('temperature_c'),
    tempMinC: doublePrecision('temp_min_c'),
    tempMaxC: doublePrecision('temp_max_c'),
    apparentTempC: doublePrecision('apparent_temp_c'),
    humidityPct: doublePrecision('humidity_pct'),
    precipProbPct: doublePrecision('precip_prob_pct'),
    precipMm: doublePrecision('precip_mm'),
    windSpeedKmh: doublePrecision('wind_speed_kmh'),
    windDirDeg: doublePrecision('wind_dir_deg'),
    pressureHpa: doublePrecision('pressure_hpa'),
    cloudCoverPct: doublePrecision('cloud_cover_pct'),
    uvIndex: doublePrecision('uv_index'),
    sunrise: text('sunrise'),
    sunset: text('sunset'),
    source: text('source').notNull(),
    fetchedAt: timestamp('fetched_at').defaultNow(),
  },
  (table) => [index('idx_forecast_loc_type').on(table.locationKey, table.forecastType)]
);

export const historicalWeather = pgTable(
  'historical_weather',
  {
    id: serial('id').primaryKey(),
    locationKey: text('location_key').notNull(),
    regionName: text('region_name').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    recordDate: text('record_date').notNull(),
    tempMaxC: doublePrecision('temp_max_c'),
    tempMinC: doublePrecision('temp_min_c'),
    tempMeanC: doublePrecision('temp_mean_c'),
    precipitationMm: doublePrecision('precipitation_mm'),
    windSpeedMaxKmh: doublePrecision('wind_speed_max_kmh'),
    humidityMeanPct: doublePrecision('humidity_mean_pct'),
    pressureMeanHpa: doublePrecision('pressure_mean_hpa'),
    dataType: text('data_type').notNull(),
    source: text('source').notNull(),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('idx_hist_loc_date').on(table.locationKey, table.recordDate),
    index('idx_hist_region_date').on(table.regionName, table.recordDate),
  ]
);

export const weatherAlerts = pgTable(
  'weather_alerts',
  {
    id: serial('id').primaryKey(),
    alertCode: text('alert_code').notNull().unique(),
    title: text('title').notNull(),
    hazardType: text('hazard_type').notNull(),
    severity: text('severity').notNull(),
    affectedRegions: jsonb('affected_regions').$type<string[]>().notNull(),
    description: text('description').notNull(),
    recommendedAction: text('recommended_action').notNull(),
    issuingAuthority: text('issuing_authority').notNull(),
    isOfficialGmet: boolean('is_official_gmet').notNull().default(false),
    issuedAt: timestamp('issued_at').notNull(),
    validFrom: timestamp('valid_from').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [index('idx_alerts_active_expiry').on(table.isActive, table.expiresAt)]
);

export const dataProviders = pgTable('data_providers', {
  id: serial('id').primaryKey(),
  providerKey: text('provider_key').notNull().unique(),
  name: text('name').notNull(),
  providerType: text('provider_type').notNull(),
  baseUrl: text('base_url').notNull(),
  updateFrequencyMinutes: integer('update_frequency_minutes').notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  lastStatus: text('last_status').notNull().default('pending'),
  isOfficial: boolean('is_official').notNull().default(false),
  description: text('description').notNull(),
});

export const savedLocations = pgTable('saved_locations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  name: text('name').notNull(),
  regionName: text('region_name').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  nearestWigosId: text('nearest_wigos_id'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const favoriteStations = pgTable('favorite_stations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  wigosId: text('wigos_id').notNull(),
  stationName: text('station_name').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const mfaRecoveryCodes = pgTable(
  'mfa_recovery_codes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    codeHash: text('code_hash').notNull(),
    codeHint: text('code_hint').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [index('idx_mfa_recovery_user').on(table.userId)]
);

export const userMfaSessions = pgTable(
  'user_mfa_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: text('session_id').notNull().unique(),
    tokenHash: text('token_hash').notNull(),
    deviceLabel: text('device_label').notNull(),
    ipAddress: text('ip_address'),
    mfaMethod: text('mfa_method').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    lastActiveAt: timestamp('last_active_at').defaultNow(),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [index('idx_mfa_sessions_user').on(table.userId, table.expiresAt)]
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    eventType: text('event_type').notNull(),
    category: text('category').notNull(),
    regionName: text('region_name'),
    detail: text('detail').notNull(),
    mfaVerified: boolean('mfa_verified').notNull().default(false),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('idx_usage_events_user_time').on(table.userId, table.createdAt),
    index('idx_usage_events_category').on(table.userId, table.category),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  savedLocations: many(savedLocations),
  favoriteStations: many(favoriteStations),
  mfaRecoveryCodes: many(mfaRecoveryCodes),
  mfaSessions: many(userMfaSessions),
  usageEvents: many(usageEvents),
}));

export const mfaRecoveryCodesRelations = relations(mfaRecoveryCodes, ({ one }) => ({
  user: one(users, {
    fields: [mfaRecoveryCodes.userId],
    references: [users.id],
  }),
}));

export const userMfaSessionsRelations = relations(userMfaSessions, ({ one }) => ({
  user: one(users, {
    fields: [userMfaSessions.userId],
    references: [users.id],
  }),
}));

export const usageEventsRelations = relations(usageEvents, ({ one }) => ({
  user: one(users, {
    fields: [usageEvents.userId],
    references: [users.id],
  }),
}));

export const regionsRelations = relations(regions, ({ many }) => ({
  stations: many(weatherStations),
}));

export const weatherStationsRelations = relations(weatherStations, ({ one, many }) => ({
  region: one(regions, {
    fields: [weatherStations.regionId],
    references: [regions.id],
  }),
  observations: many(weatherObservations),
}));

export const weatherObservationsRelations = relations(weatherObservations, ({ one }) => ({
  station: one(weatherStations, {
    fields: [weatherObservations.stationId],
    references: [weatherStations.id],
  }),
}));

export const savedLocationsRelations = relations(savedLocations, ({ one }) => ({
  user: one(users, {
    fields: [savedLocations.userId],
    references: [users.id],
  }),
}));

export const favoriteStationsRelations = relations(favoriteStations, ({ one }) => ({
  user: one(users, {
    fields: [favoriteStations.userId],
    references: [users.id],
  }),
}));
