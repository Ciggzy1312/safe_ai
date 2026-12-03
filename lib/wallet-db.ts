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
    `);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
