"use client";

import { useEffect, useState, type FormEvent } from "react";

type Account = { id: string; balancePaise: number };
type Action =
  | { action: "create" }
  | { action: "deposit"; accountId: string; amountPaise: number }
  | { action: "transfer"; accountId: string; toAccountId: string; amountPaise: number };

async function requestAccounts(action?: Action): Promise<Account[]> {
  const response = await fetch("/api/wallet", action && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "The request failed.");
  return body.accounts;
}

const formatPaise = new Intl.NumberFormat("en-IN");

export default function WalletPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    requestAccounts()
      .then(setAccounts)
      .catch(() => setError("Could not load accounts."))
      .finally(() => setPending(false));
  }, []);

  async function updateWallet(action: Action, success: string): Promise<boolean> {
    setPending(true);
    setError("");
    setStatus("");
    try {
      setAccounts(await requestAccounts(action));
      setStatus(success);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "The request failed.");
      return false;
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, action: "deposit" | "transfer") {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const accountId = String(fields.get("accountId"));
    const amountPaise = Number(fields.get("amountPaise"));
    const saved = await updateWallet(
      action === "deposit"
        ? { action, accountId, amountPaise }
        : { action, accountId, amountPaise, toAccountId: String(fields.get("toAccountId")) },
      action === "deposit" ? "Deposit complete." : "Transfer complete.",
    );
    if (saved) form.reset();
  }

  return (
    <main>
      <header>
        <h1>Wallet</h1>
        <button disabled={pending} onClick={() => void updateWallet({ action: "create" }, "Account created.")}>
          Add account
        </button>
      </header>

      {error && <p role="alert" className="error">{error}</p>}
      {status && <p role="status">{status}</p>}

      <section aria-labelledby="accounts">
        <h2 id="accounts">Accounts</h2>
        {accounts.length ? (
          <ul>
            {accounts.map((account, index) => (
              <li key={account.id}>
                <div><strong>Account {index + 1}</strong><small>{account.id}</small></div>
                <span>{formatPaise.format(account.balancePaise)} paise</span>
              </li>
            ))}
          </ul>
        ) : <p>{pending ? "Loading accounts…" : "No accounts yet."}</p>}
      </section>

      <div className="forms">
        <form onSubmit={(event) => void submit(event, "deposit")}>
          <h2>Deposit</h2>
          <fieldset disabled={pending || !accounts.length}>
            <AccountSelect label="Account" name="accountId" accounts={accounts} />
            <AmountInput />
            <button type="submit">Deposit</button>
          </fieldset>
        </form>

        <form onSubmit={(event) => void submit(event, "transfer")}>
          <h2>Transfer</h2>
          <fieldset disabled={pending || accounts.length < 2}>
            <AccountSelect label="From" name="accountId" accounts={accounts} />
            <AccountSelect label="To" name="toAccountId" accounts={accounts} />
            <AmountInput />
            <button type="submit">Transfer</button>
          </fieldset>
          {accounts.length < 2 && <p>Add two accounts to make a transfer.</p>}
        </form>
      </div>
    </main>
  );
}

function AccountSelect({ label, name, accounts }: { label: string; name: string; accounts: Account[] }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue="" required>
        <option value="" disabled>Select an account</option>
        {accounts.map((account, index) => (
          <option key={account.id} value={account.id}>Account {index + 1}</option>
        ))}
      </select>
    </label>
  );
}

function AmountInput() {
  return (
    <label>
      Amount (paise)
      <input name="amountPaise" type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required />
    </label>
  );
}
