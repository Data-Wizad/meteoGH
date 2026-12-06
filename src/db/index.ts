import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { isTransientSqlDisconnect, withSqlRetry } from './retry.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export { isTransientSqlDisconnect, withSqlRetry };

export const isSqlConfigured = () =>
  Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_PASSWORD &&
      process.env.SQL_DB_NAME
  );

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      // Cloud SQL Developer edition scales to zero and closes idle sockets;
      // pg.Pool automatically evicts the dead client and opens a fresh one on next query.
      if (isTransientSqlDisconnect(err)) {
        return;
      }
      console.error('SQL pool error:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
