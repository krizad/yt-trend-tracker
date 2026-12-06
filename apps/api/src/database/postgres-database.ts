import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import type { SqlDatabase, Statement } from './sql-tracking-store';

export function openPostgres(config: ConfigService): SqlDatabase {
  const connectionString = config.get<string>('DATABASE_URL')?.trim();
  const pool = new Pool({
    ...(connectionString
      ? { connectionString }
      : {
          host: config.get<string>('PGHOST'),
          user: config.get<string>('PGUSER'),
          database: config.get<string>('PGDATABASE'),
          password: config.get<string>('PGPASSWORD'),
        }),
    connectionTimeoutMillis: 5000,
  });
  const logger = new Logger('PostgreSQL');
  pool.on('error', (error) => logger.error(error.message));

  return {
    async query<Row>(sql: string, parameters?: Statement['parameters']) {
      const result = await pool.query(sql, parameters);
      return result.rows as Row[];
    },
    async transaction(statements) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const { sql, parameters } of statements) {
          await client.query(sql, parameters);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
