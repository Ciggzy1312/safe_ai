# safe_ai Wallet

A small Next.js wallet for creating accounts and moving whole paise between them.

## Features

- Create accounts with a zero balance, list balances, deposit paise, and transfer between accounts from the browser.
- Store accounts and idempotency records in SQLite across server restarts.
- Reject transfers that would overdraw the sender. SQLite commits the debit and credit together.
- Retry a wallet mutation with an idempotency key so the same request applies only once.
- Reset the shared wallet from the browser after confirming deletion of all accounts and balances.

## Run locally

Use Node.js 24.x and npm. From the project root, run:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Add two accounts, deposit into one, then transfer some of its balance to the other. Enter all amounts as whole paise.

The first wallet API request creates `wallet.sqlite` in the project root. The file is ignored by Git. Run the app from the same project directory to reuse that database.

To run the production build locally:

```sh
npm run build
npm start
```

## Test

```sh
npm test
npm run lint
```

The tests cover:

- A successful transfer whose balances persist after reopening the database.
- An overdraft refusal that leaves both balances intact.
- An idempotent replay and a conflict when the same key is used with a different payload.
- One hundred transfers from the same sender across two worker threads and two SQLite connections. The final balances are 500, 150, and 350 paise, totaling the original 1,000 paise.

Local tests use temporary SQLite database files or in-memory SQLite. They do not connect to the managed production database.

## API

| Method and path | Operation | JSON body |
| --- | --- | --- |
| `GET /api/wallet` | List accounts and balances | |
| `POST /api/wallet` | Create an account | `{"action":"create"}` |
| `POST /api/wallet` | Reset the shared wallet | `{"action":"reset"}` |
| `POST /api/wallet` | Deposit | `{"action":"deposit","accountId":"<id>","amountPaise":1000}` |
| `POST /api/wallet` | Transfer | `{"action":"transfer","accountId":"<sender-id>","toAccountId":"<recipient-id>","amountPaise":400}` |

Successful calls return an `accounts` array with `id` and `balancePaise` for each account. Creation returns HTTP 201. The other successful operations return HTTP 200.

For safe retries, send a unique `Idempotency-Key` header with each new mutation. Reuse the key and send the same action fields when retrying. After success, the API replays the original status and account snapshot. Reusing a recorded key with different action fields returns HTTP 409. Failed operations leave the key available for retry. The browser UI supplies keys for its mutations.

Reset deletes all accounts, balances, and prior account mutation records. Reset receipts are retained so retrying a completed reset cannot delete newly created accounts.

## Architecture

| File | Responsibility |
| --- | --- |
| [app/page.tsx](app/page.tsx) | React UI for account creation, balances, deposits, and transfers. Calls the wallet API. |
| [app/api/wallet/route.ts](app/api/wallet/route.ts) | Next.js route handler that validates request bodies, opens the database lazily, and formats responses. |
| [lib/wallet.ts](lib/wallet.ts) | Standalone wallet functions for account creation, balance reads, deposits, and transfers. Each takes a database connection. |
| [lib/wallet-db.ts](lib/wallet-db.ts) | Local connections through Node SQLite, hosted connections through the libSQL client, and shared schema initialization. |
| [lib/wallet-request.ts](lib/wallet-request.ts) | Looks up idempotency keys and commits a keyed mutation and its response record in one transaction. |
| [lib/wallet.test.mjs](lib/wallet.test.mjs) | Wallet and persistence tests, including the concurrent transfer test. |

SQLite stores integer paise and enforces nonnegative balances. The transaction helper starts a write transaction to acquire the write lock before reading a balance or checking an idempotency key. Concurrent writers therefore see the results of preceding committed updates before applying their own.

## Deploy on Vercel
Vercel production uses a managed Turso database. Set these server-side variables in the Vercel project's Production environment, then redeploy:

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | The database URL from Turso. |
| `TURSO_AUTH_TOKEN` | A Turso database token with write access. |

The wallet creates its tables on the first database request. Local development uses `wallet.sqlite` when neither Turso variable is set. Local balances and idempotency keys stay in that file.
