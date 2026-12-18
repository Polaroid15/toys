import type { Db } from "@toys/store";
import { inTransaction, ledgerEntries } from "@toys/store";
import { and, eq, gte, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";

/**
 * Сериализация «проверь-и-начисли» (конкурентность двух устройств):
 * advisory-блокировка на ключ (customerId+механика) внутри транзакции.
 * Все проверки выполняются ВНУТРИ fn уже под блокировкой — гонка невозможна.
 */
type ClaimTx = Parameters<Parameters<typeof inTransaction>[1]>[0];

export async function withClaimLock<T>(
  db: Db,
  lockKey: string,
  fn: (tx: ClaimTx) => Promise<T>,
): Promise<T> {
  return inTransaction(db, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    return fn(tx);
  });
}

/**
 * Антифрод (docs/legal/terms-ru.md п. 6.1): мультиаккаунты и автоматизация.
 * Валюта не выводится и не переводится — фарм-схемы бессмысленны экономически,
 * поэтому защита — рациональные лимиты и дедуп, а не жёсткие баны.
 *
 * IP: за туннелем req.ip — loopback, реальный адрес только в cf-connecting-ip
 * (Cloudflared его всегда передаёт).
 */
export function clientIpOf(req: FastifyRequest): string {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf.length > 0) {
    return cf;
  }
  const xf = req.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.length > 0) {
    return xf.split(",")[0]?.trim() ?? "unknown";
  }
  return req.ip ?? "unknown";
}

/** Сколько раз за текущие UTC-сутки уже выдавали эту раздачу с этого IP. */
export async function perIpClaimsToday(
  db: Db,
  ip: string,
  sourceType: string,
  limit: number,
): Promise<{ ok: boolean; used: number }> {
  if (limit <= 0) {
    return { ok: true, used: 0 };
  }
  const startOfDay = utcStartOfDay();
  const rows = await db
    .select({ used: sql<number>`count(*)::int` })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.sourceType, sourceType),
        gte(ledgerEntries.createdAt, startOfDay),
        sql`(${ledgerEntries.sourceId} ->> 'ip') = ${ip}`,
      ),
    );
  const used = rows[0]?.used ?? 0;
  return { ok: used < limit, used };
}

export function utcStartOfDay(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
