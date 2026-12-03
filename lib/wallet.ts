import { randomUUID } from "node:crypto";

export function createWalletService() {
  const balances = new Map<string, number>();

  function createAccount(): string {
    const accountId = randomUUID();
    balances.set(accountId, 0);
    return accountId;
  }

  function getBalance(accountId: string): number {
    const balance = balances.get(accountId);
    if (balance === undefined) {
      throw new Error("Account not found");
    }
    return balance;
  }

  function deposit(accountId: string, amountPaise: number): void {
    validateAmount(amountPaise);
    const balance = getBalance(accountId);
    balances.set(accountId, creditBalance(balance, amountPaise));
  }

  function transfer(fromAccountId: string, toAccountId: string, amountPaise: number): void {
    validateAmount(amountPaise);
    if (fromAccountId === toAccountId) {
      throw new Error("Transfer requires two different accounts");
    }

    const fromBalance = getBalance(fromAccountId);
    const toBalance = getBalance(toAccountId);
    if (amountPaise > fromBalance) {
      throw new Error("Insufficient funds");
    }

    const creditedBalance = creditBalance(toBalance, amountPaise);
    balances.set(fromAccountId, fromBalance - amountPaise);
    balances.set(toAccountId, creditedBalance);
  }

  function listAccounts() {
    return Array.from(balances, ([id, balancePaise]) => ({ id, balancePaise }));
  }

  return { createAccount, getBalance, deposit, transfer, listAccounts };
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
