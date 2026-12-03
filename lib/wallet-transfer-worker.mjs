import { workerData } from "node:worker_threads";
import { transfer } from "./wallet.ts";
import { openWalletDatabase } from "./wallet-db.ts";

const { path, sender, recipient, amount, count, barrier } = workerData;
const db = await openWalletDatabase(path);

try {
  const ready = new Int32Array(barrier);
  if (Atomics.add(ready, 0, 1) === 0) {
    if (Atomics.wait(ready, 0, 1, 5_000) === "timed-out") {
      throw new Error("The other transfer worker did not reach the barrier");
    }
  } else {
    Atomics.notify(ready, 0);
  }

  for (let index = 0; index < count; index++) {
    await transfer(db, sender, recipient, amount);
  }
} finally {
  db.close();
}
