import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { ledgerEntries, userBalances } from "./schema.js";

export type WalletDb = NodePgDatabase<Record<string, never>>;

export class InsufficientFundsError extends Error {
  constructor() {
    super("insufficient_funds");
  }
}

export type LedgerSource = { sourceType?: string; sourceId?: unknown };

type Executor = WalletDb | Parameters<Parameters<WalletDb["transaction"]>[0]>[0];

async function ensureBalanceRow(db: Executor, customerId: string): Promise<void> {
  await db.insert(userBalances).values({ customerId }).onConflictDoNothing();
}

async function move(
  db: Executor,
  customerId: string,
  amount: bigint,
  kind: string,
  source: LedgerSource,
): Promise<bigint> {
  await ensureBalanceRow(db, customerId);
  // Row lock: параллельные списания к одному балансу выстраиваются в очередь,
  // отрицательный баланс невозможен по определению (docs/02, правила денег).
  const rows = await db
    .select({ balance: userBalances.balance })
    .from(userBalances)
    .where(eq(userBalances.customerId, customerId))
    .for("update");
  const current = rows[0]?.balance ?? 0n;
  const next = current + amount;
  if (next < 0n) {
    throw new InsufficientFundsError();
  }
  await db
    .update(userBalances)
    .set({ balance: next })
    .where(eq(userBalances.customerId, customerId));
  await db.insert(ledgerEntries).values({
    customerId,
    amount,
    balanceAfter: next,
    kind,
    sourceType: source.sourceType,
    sourceId: source.sourceId ?? null,
  });
  return next;
}

/** Зачисление (Win, Purchase, Gift, Admin). amount > 0. */
export function credit(
  db: Executor,
  customerId: string,
  amount: number,
  kind: string,
  source: LedgerSource = {},
): Promise<bigint> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("credit amount must be positive integer");
  }
  return move(db, customerId, BigInt(amount), kind, source);
}

/** Списание (Bet). amount > 0. Бросает InsufficientFundsError. */
export function debit(
  db: Executor,
  customerId: string,
  amount: number,
  kind: string,
  source: LedgerSource = {},
): Promise<bigint> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("debit amount must be positive integer");
  }
  return move(db, customerId, -BigInt(amount), kind, source);
}

/** Транзакция с движением денег: retry не нужен — row lock сериализует. */
export async function inTransaction<T>(db: WalletDb, fn: (tx: Executor) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => fn(tx));
}

export async function getBalance(db: WalletDb, customerId: string): Promise<bigint> {
  const rows = await db
    .select({ balance: userBalances.balance })
    .from(userBalances)
    .where(and(eq(userBalances.customerId, customerId), eq(userBalances.currencyId, 1)));
  return rows[0]?.balance ?? 0n;
}
