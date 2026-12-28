/**
 * Database Service
 * Thin wrapper around a pg connection pool.
 *
 * - query()    → all rows
 * - queryOne() → first row or null (for lookups, INSERT/UPDATE ... RETURNING)
 */

import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolConfig } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private pool: Pool;

  constructor() {
    const config: PoolConfig = {
      connectionString: process.env.DATABASE_URL,
      min: parseInt(process.env.DATABASE_POOL_MIN || '2', 10),
      max: parseInt(process.env.DATABASE_POOL_MAX || '10', 10),
    };
    if (process.env.DATABASE_SSL === 'true') {
      config.ssl = { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
    }
    this.pool = new Pool(config);
  }

  async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.pool.query(sql, params);
    return result.rows as T[];
  }

  async queryOne<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
