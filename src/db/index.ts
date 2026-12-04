import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { createMockDrizzleDb } from './mockDb.ts';
import * as schema from './schema.ts';

const { Pool } = pg;
type PgPool = InstanceType<typeof Pool>;

declare global {
  var _postgresPool: PgPool | undefined;
}

const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const hasCloudSqlConfig = Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME);

export const createPool = (): PgPool | null => {
  if (!databaseUrl && !hasCloudSqlConfig) {
    return null;
  }

  if (!global._postgresPool) {
    if (databaseUrl) {
      const isLocal =
        databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        ssl: isLocal ? false : { rejectUnauthorized: false },
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    }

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
    '[LedgerX] No PostgreSQL connection configured — using in-memory Drizzle fallback'
  );
  db = createMockDrizzleDb();
}

export { db, pool };
