import { randomUUID } from "node:crypto";
import { withTransaction, type WalletConnection } from "./wallet-db.ts";

export async function createAccount(db: WalletConnection): Promise<string> {
  const id = randomUUID();
  await db.execute({ sql: "INSERT INTO accounts (id) VALUES (?)", args: [id] });
  return id;
}

export async function getBalance(db: WalletConnection, accountId: string): Promise<number> {
  const { rows } = await db.execute({
    sql: "SELECT balance_paise FROM accounts WHERE id = ?",
    args: [accountId],
  });
  const account = rows[0];
  if (account === undefined) {
    throw new Error("Account not found");
  }
  return account.balance_paise as number;
}

export async function listAccounts(db: WalletConnection) {
  const { rows } = await db.execute(
    "SELECT id, balance_paise AS balancePaise FROM accounts ORDER BY rowid",
  );
  return rows.map(({ id, balancePaise }) => ({
    id: id as string,
    balancePaise: balancePaise as number,
  }));
}

export async function deposit(db: WalletConnection, accountId: string, amountPaise: number): Promise<void> {
  validateAmount(amountPaise);
  await withTransaction(db, async (transaction) => {
    const balance = await getBalance(transaction, accountId);
    await setBalance(transaction, accountId, creditBalance(balance, amountPaise));
  });
}

export async function transfer(
  db: WalletConnection,
  fromAccountId: string,
  toAccountId: string,
  amountPaise: number,
): Promise<void> {
  validateAmount(amountPaise);
  if (fromAccountId === toAccountId) {
    throw new Error("Transfer requires two different accounts");
  }

  await withTransaction(db, async (transaction) => {
    const fromBalance = await getBalance(transaction, fromAccountId);
    const toBalance = await getBalance(transaction, toAccountId);
    if (amountPaise > fromBalance) {
      throw new Error("Insufficient funds");
    }

    const creditedBalance = creditBalance(toBalance, amountPaise);
    await setBalance(transaction, fromAccountId, fromBalance - amountPaise);
    await setBalance(transaction, toAccountId, creditedBalance);
  });
}

async function setBalance(db: WalletConnection, accountId: string, balancePaise: number): Promise<void> {
  await db.execute({
    sql: "UPDATE accounts SET balance_paise = ? WHERE id = ?",
    args: [balancePaise, accountId],
  });
}

function validateAmount(amountPaise: number): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new RangeError("Amount must be a positive safe integer in paise");
  }
}

function creditBalance(balance: number, amountPaise: number): number {
  const creditedBalance = balance + amountPaise;
  if (!Number.isSafeInteger(creditedBalance)) {
    throw new RangeError("Balance exceeds the safe integer limit");
  }
  return creditedBalance;
}

export function resetWallet(db: WalletConnection): Promise<void> {
  return withTransaction(db, async (transaction) => {
    await transaction.execute("DELETE FROM accounts");
    // Keep reset receipts so retries cannot clear accounts created after the reset.
    await transaction.execute({
      sql: "DELETE FROM wallet_requests WHERE payload <> ?",
      args: [JSON.stringify({ action: "reset" })],
    });
  });
}
