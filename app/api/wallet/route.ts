import { join } from "node:path";
import { createAccount, deposit, listAccounts, resetWallet, transfer } from "@/lib/wallet";
import { openProductionWalletDatabase, openWalletDatabase, withTransaction, type WalletConnection } from "@/lib/wallet-db";
import { applyWalletRequest } from "@/lib/wallet-request";

type WalletAction =
  | { action: "create" | "reset" }
  | { action: "deposit"; accountId: string; amountPaise: number }
  | { action: "transfer"; accountId: string; amountPaise: number; toAccountId: string };

let database: ReturnType<typeof openWalletDatabase> | undefined;

function getDatabase() {
  return database ??= (
    process.env.VERCEL === "1" || process.env.TURSO_DATABASE_URL || process.env.TURSO_AUTH_TOKEN
      ? openProductionWalletDatabase()
      : openWalletDatabase(join(process.cwd(), "wallet.sqlite"))
  ).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
}

export async function GET() {
  try {
    return Response.json({ accounts: await listAccounts(await getDatabase()) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return walletServerError(error);
  }
}

export async function POST(request: Request) {
  const key = request.headers.get("Idempotency-Key");
  if (key !== null && (!key.trim() || key.length > 255)) {
    return Response.json({ error: "Idempotency-Key must be 1 to 255 characters." }, { status: 400 });
  }

  const body: unknown = await request.json().catch(() => null);
  const action = parseWalletAction(body);
  if (!action) {
    return Response.json({ error: "Invalid wallet action or missing fields." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    const update = async (connection: WalletConnection) => {
      switch (action.action) {
        case "create":
          await createAccount(connection);
          break;
        case "reset":
          await resetWallet(connection);
          break;
        case "deposit":
          await deposit(connection, action.accountId, action.amountPaise);
          break;
        case "transfer":
          await transfer(connection, action.accountId, action.toAccountId, action.amountPaise);
          break;
      }
      return {
        response: JSON.stringify({ accounts: await listAccounts(connection) }),
        status: action.action === "create" ? 201 : 200,
      };
    };

    const result = await (key === null
      ? withTransaction(db, update)
      : applyWalletRequest(db, key, JSON.stringify(action), update));
    return new Response(result.response, {
      status: result.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (!(error instanceof RangeError) &&
        (!(error instanceof Error) || !["Account not found", "Insufficient funds",
          "Transfer requires two different accounts"].includes(error.message))) {
      return walletServerError(error);
    }
    return Response.json({ error: error.message }, {
      status: error.message === "Account not found" ? 404 : 400,
    });
  }
}

function parseWalletAction(body: unknown): WalletAction | undefined {
  if (!body || typeof body !== "object" || !("action" in body)) return;
  if (body.action === "create" || body.action === "reset") return { action: body.action };
  if (!("accountId" in body) || typeof body.accountId !== "string" ||
      !("amountPaise" in body) || typeof body.amountPaise !== "number" ||
      !Number.isSafeInteger(body.amountPaise) || body.amountPaise <= 0) return;

  const { accountId, amountPaise } = body;
  if (body.action === "deposit") return { action: "deposit", accountId, amountPaise };
  if (body.action === "transfer" && "toAccountId" in body && typeof body.toAccountId === "string") {
    return { action: "transfer", accountId, amountPaise, toAccountId: body.toAccountId };
  }
}

function walletServerError(error: unknown) {
  console.error("Wallet API failed", error);
  return Response.json({ error: "The wallet is temporarily unavailable." }, {
    status: 500,
    headers: { "Cache-Control": "no-store" },
  });
}
