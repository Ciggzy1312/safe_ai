import { withTransaction, type WalletConnection } from "./wallet-db.ts";

type WalletResponse = { response: string; status: number };

export function applyWalletRequest(
  db: WalletConnection,
  key: string,
  payload: string,
  update: (transaction: WalletConnection) => Promise<WalletResponse>,
): Promise<WalletResponse> {
  return withTransaction(db, async (transaction) => {
    const { rows } = await transaction.execute({
      sql: "SELECT payload, response, status FROM wallet_requests WHERE key = ?",
      args: [key],
    });
    const previous = rows[0];

    if (previous) {
      if (previous.payload !== payload) {
        return {
          response: JSON.stringify({ error: "Idempotency key already used for a different request." }),
          status: 409,
        };
      }
      return { response: previous.response as string, status: previous.status as number };
    }

    const result = await update(transaction);
    await transaction.execute({
      sql: "INSERT INTO wallet_requests (key, payload, response, status) VALUES (?, ?, ?, ?)",
      args: [key, payload, result.response, result.status],
    });
    return result;
  });
}
