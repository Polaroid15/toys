import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./client.js";
import { ledgerEntries } from "./schema.js";
import { credit, debit, getBalance, InsufficientFundsError, inTransaction } from "./wallet.js";

// Тесты денег требуют Docker (Testcontainers).
const dockerAvailable = await Promise.resolve(import("node:child_process"))
  .then(async ({ execFile }) => {
    try {
      await new Promise<void>((resolve, reject) => {
        void execFile("docker", ["info"], (err) => (err ? reject(err) : resolve()));
      });
      return true;
    } catch {
      return false;
    }
  })
  .catch(() => false);

describe.skipIf(!dockerAvailable)("Wallet (ledger)", () => {
  let db: Db;
  let teardown: () => Promise<void>;

  beforeAll(async () => {
    const container = await new PostgreSqlContainer("postgres:18-alpine").start();
    const { createDb: create } = await import("./client.js");
    const handle = create(container.getConnectionUri());
    db = handle.db;
    // все миграции по порядку
    const migrationsDir = fileURLToPath(new URL("../drizzle/", import.meta.url));
    const journal = JSON.parse(readFileSync(`${migrationsDir}/meta/_journal.json`, "utf8")) as {
      entries: { tag: string }[];
    };
    for (const entry of journal.entries) {
      const sql = readFileSync(`${migrationsDir}${entry.tag}.sql`, "utf8");
      await db.execute(sql as never);
    }
    teardown = async () => {
      await handle.pool.end();
      await container.stop();
    };
  }, 120_000);

  afterAll(async () => {
    await teardown?.();
  });

  async function newCustomer(name: string): Promise<string> {
    const rows = await db
      .insert((await import("./schema.js")).customers)
      .values({ telegramUserId: BigInt(Date.now()) + BigInt(name.length) })
      .returning({ id: (await import("./schema.js")).customers.id });
    return (rows[0] as { id: string }).id;
  }

  it("credit → debit → баланс и журнал сходятся", async () => {
    const customerId = await newCustomer("a");
    await inTransaction(db, (tx) =>
      credit(tx, customerId, 1000, "Purchase", { sourceType: "stars" }),
    );
    const afterDebit = await inTransaction(db, (tx) => debit(tx, customerId, 300, "Bet"));
    expect(afterDebit).toBe(700n);
    expect(await getBalance(db, customerId)).toBe(700n);
    const ledger = await db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.customerId, customerId))
      .orderBy(ledgerEntries.id);
    expect(ledger).toHaveLength(2);
    expect(ledger.map((l) => l.balanceAfter)).toEqual([1000n, 700n]);
    expect(ledger.map((l) => l.amount)).toEqual([1000n, -300n]);
  });

  it("недостаточно средств → InsufficientFundsError, баланс не меняется, записи в journal нет", async () => {
    const customerId = await newCustomer("b");
    await expect(
      inTransaction(db, (tx) => debit(tx, customerId, 10, "Bet")),
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(await getBalance(db, customerId)).toBe(0n);
    const ledger = await db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.customerId, customerId))
      .orderBy(ledgerEntries.id);
    expect(ledger).toHaveLength(0);
  });

  it("параллельные списания не уводят баланс в минус (row lock)", async () => {
    const customerId = await newCustomer("c");
    await inTransaction(db, (tx) => credit(tx, customerId, 500, "Gift"));

    // 10 параллельных списаний по 100: ровно 5 должны пройти
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        inTransaction(db, (tx) => debit(tx, customerId, 100, "Bet")),
      ),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(5);
    expect(failed).toHaveLength(5);
    expect(await getBalance(db, customerId)).toBe(0n);
  });

  it("дробные и нулевые суммы отклоняются (только целые минорные единицы)", async () => {
    const customerId = await newCustomer("d");
    await expect(inTransaction(db, (tx) => credit(tx, customerId, 10.5, "Admin"))).rejects.toThrow(
      "positive integer",
    );
    await expect(inTransaction(db, (tx) => credit(tx, customerId, 0, "Admin"))).rejects.toThrow(
      "positive integer",
    );
    await expect(inTransaction(db, (tx) => debit(tx, customerId, -5, "Admin"))).rejects.toThrow(
      "positive integer",
    );
  });
});
