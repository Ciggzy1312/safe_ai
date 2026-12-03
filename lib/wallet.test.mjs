import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { createAccount, deposit, getBalance, listAccounts, transfer } from "./wallet.ts";
import { openWalletDatabase } from "./wallet-db.ts";
import { applyWalletRequest } from "./wallet-request.ts";

test("transfers paise and persists both balances after reopening", async () => {
  const directory = mkdtempSync(join(tmpdir(), "wallet-test-"));
  const path = join(directory, "wallet.sqlite");
  try {
    let sender;
    let recipient;
    const db = await openWalletDatabase(path);
    try {
      sender = await createAccount(db);
      recipient = await createAccount(db);
      await deposit(db, sender, 1_000);
      await transfer(db, sender, recipient, 400);
    } finally {
      db.close();
    }

    const reopened = await openWalletDatabase(path);
    try {
      assert.equal(await getBalance(reopened, sender), 600);
      assert.equal(await getBalance(reopened, recipient), 400);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(join(directory, "wallet.sqlite"), { force: true });
    rmdirSync(directory);
  }
});

test("refuses a transfer that would overdraw the sender", async (context) => {
  const db = await openWalletDatabase(":memory:");
  context.after(() => db.close());
  const sender = await createAccount(db);
  const recipient = await createAccount(db);
  await deposit(db, sender, 100);
  await deposit(db, recipient, 50);

  await assert.rejects(() => transfer(db, sender, recipient, 101), {
    message: "Insufficient funds",
  });
  assert.equal(await getBalance(db, sender), 100);
  assert.equal(await getBalance(db, recipient), 50);
});

test("replays a successful transfer and rejects a different payload with the same key", async (context) => {
  const db = await openWalletDatabase(":memory:");
  context.after(() => db.close());
  const sender = await createAccount(db);
  const recipient = await createAccount(db);
  await deposit(db, sender, 100);

  const payload = JSON.stringify({ sender, recipient, amount: 40 });
  const apply = async (transaction) => {
    await transfer(transaction, sender, recipient, 40);
    return { response: JSON.stringify(await listAccounts(transaction)), status: 200 };
  };
  const first = await applyWalletRequest(db, "transfer-1", payload, apply);
  const replay = await applyWalletRequest(db, "transfer-1", payload, apply);
  const conflict = await applyWalletRequest(db, "transfer-1", "different payload", apply);

  assert.deepEqual(replay, first);
  assert.equal(conflict.status, 409);
  assert.equal(await getBalance(db, sender), 60);
  assert.equal(await getBalance(db, recipient), 40);
});

test("concurrent transfers across SQLite connections conserve the total balance", async () => {
  const directory = mkdtempSync(join(tmpdir(), "wallet-concurrency-"));
  const path = join(directory, "wallet.sqlite");
  const db = await openWalletDatabase(path);

  try {
    const sender = await createAccount(db);
    const firstRecipient = await createAccount(db);
    const secondRecipient = await createAccount(db);
    await deposit(db, sender, 1_000);
    const barrier = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);

    const outcomes = await Promise.allSettled([
      runTransferWorker({ path, sender, recipient: firstRecipient, amount: 3, count: 50, barrier }),
      runTransferWorker({ path, sender, recipient: secondRecipient, amount: 7, count: 50, barrier }),
    ]);
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") throw outcome.reason;
    }

    const balances = (await listAccounts(db)).map((account) => account.balancePaise);
    assert.deepEqual(balances, [500, 150, 350]);
    assert.equal(balances.reduce((sum, balance) => sum + balance, 0), 1_000);
  } finally {
    db.close();
    rmSync(path, { force: true });
    rmdirSync(directory);
  }
});

function runTransferWorker(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./wallet-transfer-worker.mjs", import.meta.url), { workerData });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error("Transfer worker exited with code " + code));
    });
  });
}
