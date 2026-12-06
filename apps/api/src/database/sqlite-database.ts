import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, Statement } from './sql-tracking-store';

export function openSqlite(path: string): SqlDatabase {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const database = new DatabaseSync(path);
  database.exec(
    'PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON',
  );

  function bindings(parameters: Statement['parameters'] = []) {
    return Object.fromEntries(
      parameters.map((value, index) => [
        `$${index + 1}`,
        typeof value === 'boolean' ? Number(value) : value,
      ]),
    );
  }

  return {
    query<Row>(sql: string, parameters?: Statement['parameters']) {
      return Promise.resolve(
        database.prepare(sql).all(bindings(parameters)) as Row[],
      );
    },
    transaction(statements) {
      database.exec('BEGIN IMMEDIATE');
      try {
        for (const { sql, parameters } of statements) {
          database.prepare(sql).run(bindings(parameters));
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
      return Promise.resolve();
    },
    close() {
      database.close();
    },
  };
}
