import { join } from "node:path";
import { createAccount, deposit, listAccounts, transfer } from "@/lib/wallet";
import { openWalletDatabase } from "@/lib/wallet-db";
import { applyWalletRequest } from "@/lib/wallet-request";

type WalletAction =
  | { action: "create" }
  | { action: "deposit"; accountId: string; amountPaise: number }
  | { action: "transfer"; accountId: string; amountPaise: number; toAccountId: string };

let database: ReturnType<typeof openWalletDatabase> | undefined;

function getDatabase() {
  return database ??= openWalletDatabase(join(process.cwd(), "wallet.sqlite"));
}

export function GET() {
  return Response.json({ accounts: listAccounts(getDatabase()) }, {
    headers: { "Cache-Control": "no-store" },
  });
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
    const db = getDatabase();
    const update = () => {
      switch (action.action) {
        case "create":
          createAccount(db);
          break;
        case "deposit":
          deposit(db, action.accountId, action.amountPaise);
          break;
        case "transfer":
          transfer(db, action.accountId, action.toAccountId, action.amountPaise);
          break;
      }
      return {
        response: JSON.stringify({ accounts: listAccounts(db) }),
        status: action.action === "create" ? 201 : 200,
      };
    };

    const result = key === null ? update() : applyWalletRequest(db, key, JSON.stringify(action), update);
    return new Response(result.response, {
      status: result.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (!(error instanceof Error) || "code" in error) throw error;
    return Response.json({ error: error.message }, {
      status: error.message === "Account not found" ? 404 : 400,
    });
  }
}

function parseWalletAction(body: unknown): WalletAction | undefined {
  if (!body || typeof body !== "object" || !("action" in body)) return;
  if (body.action === "create") return { action: "create" };
  if (!("accountId" in body) || typeof body.accountId !== "string" ||
      !("amountPaise" in body) || typeof body.amountPaise !== "number" ||
      !Number.isSafeInteger(body.amountPaise) || body.amountPaise <= 0) return;

  const { accountId, amountPaise } = body;
  if (body.action === "deposit") return { action: "deposit", accountId, amountPaise };
  if (body.action === "transfer" && "toAccountId" in body && typeof body.toAccountId === "string") {
    return { action: "transfer", accountId, amountPaise, toAccountId: body.toAccountId };
  }
}
