import type { DatabaseSync } from "node:sqlite";
import { withTransaction } from "./wallet-db.ts";

type WalletResponse = { response: string; status: number };

export function applyWalletRequest(
  db: DatabaseSync,
  key: string,
  payload: string,
  update: () => WalletResponse,
): WalletResponse {
  return withTransaction(db, () => {
    const previous = db.prepare(
      "SELECT payload, response, status FROM wallet_requests WHERE key = ?",
    ).get(key);

    if (previous) {
      if (previous.payload !== payload) {
        return {
          response: JSON.stringify({ error: "Idempotency key already used for a different request." }),
          status: 409,
        };
      }
      return { response: previous.response as string, status: previous.status as number };
    }

    const result = update();
    db.prepare(
      "INSERT INTO wallet_requests (key, payload, response, status) VALUES (?, ?, ?, ?)",
    ).run(key, payload, result.response, result.status);
    return result;
  });
}
