import { createWalletService } from "@/lib/wallet";

const wallet = createWalletService();

export function GET() {
  return accountResponse();
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("action" in body)) {
    return errorResponse("A wallet action is required.");
  }

  if (body.action === "create") {
    wallet.createAccount();
    return accountResponse(201);
  }

  if (body.action !== "deposit" && body.action !== "transfer") {
    return errorResponse("Unknown wallet action.");
  }

  if (!("accountId" in body) || typeof body.accountId !== "string" ||
      !("amountPaise" in body) || typeof body.amountPaise !== "number") {
    return errorResponse("An account and an amount in paise are required.");
  }

  try {
    if (body.action === "deposit") {
      wallet.deposit(body.accountId, body.amountPaise);
    } else {
      if (!("toAccountId" in body) || typeof body.toAccountId !== "string") {
        return errorResponse("A recipient account is required.");
      }
      wallet.transfer(body.accountId, body.toAccountId, body.amountPaise);
    }
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return errorResponse(error.message, error.message === "Account not found" ? 404 : 400);
  }

  return accountResponse();
}

function accountResponse(status = 200) {
  return Response.json({ accounts: wallet.listAccounts() }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function errorResponse(error: string, status = 400) {
  return Response.json({ error }, { status });
}
