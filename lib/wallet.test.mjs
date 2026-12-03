import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createAccount, deposit, getBalance, transfer } from "./wallet.ts";
import { openWalletDatabase } from "./wallet-db.ts";

test("transfers paise and persists both balances after reopening", () => {
  const directory = mkdtempSync(join(tmpdir(), "wallet-test-"));
  const path = join(directory, "wallet.sqlite");
  try {
    let sender;
    let recipient;
    const db = openWalletDatabase(path);
    try {
      sender = createAccount(db);
      recipient = createAccount(db);
      deposit(db, sender, 1_000);
      transfer(db, sender, recipient, 400);
    } finally {
      db.close();
    }

    const reopened = openWalletDatabase(path);
    try {
      assert.equal(getBalance(reopened, sender), 600);
      assert.equal(getBalance(reopened, recipient), 400);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(join(directory, "wallet.sqlite"), { force: true });
    rmdirSync(directory);
  }
});

test("refuses a transfer that would overdraw the sender", (context) => {
  const db = openWalletDatabase(":memory:");
  context.after(() => db.close());
  const sender = createAccount(db);
  const recipient = createAccount(db);
  deposit(db, sender, 100);
  deposit(db, recipient, 50);

  assert.throws(() => transfer(db, sender, recipient, 101), {
    message: "Insufficient funds",
  });
  assert.equal(getBalance(db, sender), 100);
  assert.equal(getBalance(db, recipient), 50);
});
