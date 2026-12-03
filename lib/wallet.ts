import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export function createAccount(db: DatabaseSync): string {
  const id = randomUUID();
  db.prepare("INSERT INTO accounts (id) VALUES (?)").run(id);
  return id;
}

export function getBalance(db: DatabaseSync, accountId: string): number {
  const account = db.prepare("SELECT balance_paise FROM accounts WHERE id = ?").get(accountId);
  if (account === undefined) {
    throw new Error("Account not found");
  }
  return account.balance_paise as number;
}

export function listAccounts(db: DatabaseSync) {
  const accounts = db.prepare(
    "SELECT id, balance_paise AS balancePaise FROM accounts ORDER BY rowid",
  ).all();
  return accounts.map(({ id, balancePaise }) => ({
    id: id as string,
    balancePaise: balancePaise as number,
  }));
}

export function deposit(db: DatabaseSync, accountId: string, amountPaise: number): void {
  validateAmount(amountPaise);
  withTransaction(db, () => {
    const balance = getBalance(db, accountId);
    setBalance(db, accountId, creditBalance(balance, amountPaise));
  });
}

export function transfer(
  db: DatabaseSync,
  fromAccountId: string,
  toAccountId: string,
  amountPaise: number,
): void {
  validateAmount(amountPaise);
  if (fromAccountId === toAccountId) {
    throw new Error("Transfer requires two different accounts");
  }

  withTransaction(db, () => {
    const fromBalance = getBalance(db, fromAccountId);
    const toBalance = getBalance(db, toAccountId);
    if (amountPaise > fromBalance) {
      throw new Error("Insufficient funds");
    }

    const creditedBalance = creditBalance(toBalance, amountPaise);
    setBalance(db, fromAccountId, fromBalance - amountPaise);
    setBalance(db, toAccountId, creditedBalance);
  });
}

function withTransaction(db: DatabaseSync, update: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    update();
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

function setBalance(db: DatabaseSync, accountId: string, balancePaise: number): void {
  db.prepare("UPDATE accounts SET balance_paise = ? WHERE id = ?").run(balancePaise, accountId);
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
