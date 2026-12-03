import assert from "node:assert/strict";
import { test } from "node:test";
import { createWalletService } from "./wallet.ts";

test("transfers paise and updates both balances", () => {
  const wallet = createWalletService();
  const sender = wallet.createAccount();
  const recipient = wallet.createAccount();
  wallet.deposit(sender, 1_000);

  wallet.transfer(sender, recipient, 400);

  assert.equal(wallet.getBalance(sender), 600);
  assert.equal(wallet.getBalance(recipient), 400);
});

test("refuses a transfer that would overdraw the sender", () => {
  const wallet = createWalletService();
  const sender = wallet.createAccount();
  const recipient = wallet.createAccount();
  wallet.deposit(sender, 100);
  wallet.deposit(recipient, 50);

  assert.throws(() => wallet.transfer(sender, recipient, 101), {
    message: "Insufficient funds",
  });
  assert.equal(wallet.getBalance(sender), 100);
  assert.equal(wallet.getBalance(recipient), 50);
});
