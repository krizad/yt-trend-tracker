import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { openPostgres } from './postgres-database';
import { SqlTrackingStore } from './sql-tracking-store';
import { openSqlite } from './sqlite-database';
import { SupabaseTrackingStore } from './supabase-tracking-store';
import { TrackingStore } from './tracking-store';

export const trackingStoreProvider = {
  provide: TrackingStore,
  inject: [ConfigService],
  async useFactory(config: ConfigService): Promise<TrackingStore> {
    const url = config.get<string>('SUPABASE_URL')?.trim();
    const key = config.get<string>('SUPABASE_SERVICE_ROLE_KEY')?.trim();
    const provider =
      config.get<string>('DATABASE_PROVIDER')?.trim() ||
      (url || key ? 'supabase' : 'sqlite');

    const logger = new Logger('TrackingStore');
    if (provider === 'supabase') {
      if (!url || !key) {
        throw new Error(
          'Supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY',
        );
      }
      logger.log('Using Supabase');
      return new SupabaseTrackingStore(url, key);
    }
    if (provider !== 'sqlite' && provider !== 'postgres') {
      throw new Error(
        'DATABASE_PROVIDER must be sqlite, postgres, or supabase',
      );
    }

    if (
      provider === 'postgres' &&
      !config.get<string>('DATABASE_URL')?.trim() &&
      (!config.get<string>('PGHOST')?.trim() ||
        !config.get<string>('PGPASSWORD'))
    ) {
      throw new Error(
        'PostgreSQL requires DATABASE_URL or PGHOST and PGPASSWORD',
      );
    }

    const database =
      provider === 'postgres'
        ? openPostgres(config)
        : openSqlite(
            config.get<string>('SQLITE_PATH')?.trim() || 'data/tracker.sqlite',
          );
    const store = new SqlTrackingStore(database);
    await store.initialize();
    logger.log(`Using ${provider}`);
    return store;
  },
};
