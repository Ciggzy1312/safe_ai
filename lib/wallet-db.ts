import { createClient } from "@libsql/client/web";
import { DatabaseSync } from "node:sqlite";

type Statement = string | { sql: string; args: (string | number)[] };

export type WalletConnection = {
  execute: (statement: Statement) => Promise<{ rows: Record<string, unknown>[] }>;
};

type WalletDatabase = WalletConnection & {
  write: <T>(update: (connection: WalletConnection) => Promise<T>) => Promise<T>;
  close: () => void;
};

const schema = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT NOT NULL UNIQUE,
    balance_paise INTEGER NOT NULL DEFAULT 0
      CHECK (balance_paise BETWEEN 0 AND 9007199254740991)
  ) STRICT`,
  `CREATE TABLE IF NOT EXISTS wallet_requests (
    key TEXT PRIMARY KEY NOT NULL,
    payload TEXT NOT NULL,
    response TEXT NOT NULL,
    status INTEGER NOT NULL
  ) STRICT`,
];

export async function openWalletDatabase(path: string): Promise<WalletDatabase> {
  const db = new DatabaseSync(path);
  let pending = Promise.resolve();

  function schedule<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  const connection: WalletConnection = {
    async execute(statement) {
      const { sql, args } = typeof statement === "string" ? { sql: statement, args: [] } : statement;
      const query = db.prepare(sql);
      if (query.columns().length) return { rows: query.all(...args) };
      query.run(...args);
      return { rows: [] };
    },
  };

  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(schema.join(";"));
    return {
      execute: (statement) => schedule(() => connection.execute(statement)),
      write: (update) => schedule(async () => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const result = await update(connection);
          db.exec("COMMIT");
          return result;
        } catch (error) {
          if (db.isTransaction) db.exec("ROLLBACK");
          throw error;
        }
      }),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

export async function openProductionWalletDatabase(): Promise<WalletDatabase> {
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!authToken) throw new Error("TURSO_AUTH_TOKEN is required for the hosted wallet database.");

  const configuredUrl = process.env.TURSO_DATABASE_URL?.trim();
  if (!configuredUrl) throw new Error("TURSO_DATABASE_URL is required for the hosted wallet database.");
  const url = new URL(configuredUrl.replace(/^libsql:/, "https:"));
  if (url.protocol !== "https:") throw new Error("The hosted wallet database requires HTTPS.");

  const client = createClient({ url: url.href, authToken });
  try {
    await client.batch(schema, "write");
    return {
      execute: (statement) => client.execute(statement),
      async write(update) {
        const transaction = await client.transaction("write");
        try {
          const result = await update(transaction);
          await transaction.commit();
          return result;
        } finally {
          transaction.close();
        }
      },
      close: () => client.close(),
    };
  } catch (error) {
    client.close();
    throw error;
  }
}

export function withTransaction<T>(
  db: WalletConnection | WalletDatabase,
  update: (connection: WalletConnection) => Promise<T>,
): Promise<T> {
  return "write" in db ? db.write(update) : update(db);
}
