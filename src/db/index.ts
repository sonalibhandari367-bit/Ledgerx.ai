import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { createMockDrizzleDb } from './mockDb.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const hasSqlConfig = Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME);

export const createPool = (): Pool | null => {
  if (!hasSqlConfig) {
    return null;
  }
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

let db: NodePgDatabase<typeof schema>;
if (pool) {
  db = drizzle(pool, { schema });
} else {
  console.warn(
    '[AI Studio] Cloud SQL (SQL_HOST) not configured — using in-memory Drizzle fallback'
  );
  db = createMockDrizzleDb();
}

export { db, pool };
