import { DatabaseSync } from "node:sqlite";

export function openWalletDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);

  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT NOT NULL UNIQUE,
        balance_paise INTEGER NOT NULL DEFAULT 0
          CHECK (balance_paise BETWEEN 0 AND 9007199254740991)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS wallet_requests (
        key TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL,
        response TEXT NOT NULL,
        status INTEGER NOT NULL
      ) STRICT;
    `);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function withTransaction<T>(db: DatabaseSync, update: () => T): T {
  if (db.isTransaction) return update();

  db.exec("BEGIN IMMEDIATE");
  try {
    const result = update();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}