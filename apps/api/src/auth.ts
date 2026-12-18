import { createHmac } from "node:crypto";
import type { Db } from "@toys/store";
import { customers } from "@toys/store";
import { eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { jwtVerify, SignJWT } from "jose";
import { env, isAdminTelegramId } from "./env.js";

const JWT_ISSUER = "toys-api";
const JWT_TTL_SEC = 60 * 60 * 24;
const jwtKey = new TextEncoder().encode(env.JWT_SECRET);

export type CustomerClaims = {
  customerId: string;
  telegramUserId: bigint;
  username: string | null;
  isAdmin: boolean;
};

/** Всё, что Telegram отдаёт в initData.user — пишем целиком (docs/02). */
export type TelegramUser = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
  added_to_attachment_menu?: boolean;
};

export type AuthLocation = {
  lat: number;
  lon: number;
  accuracyM?: number;
  source: "telegram" | "browser";
};

export type UpsertTelegramData = {
  telegramUserId: bigint;
  tgUser: TelegramUser | null;
  authDate: Date | null;
  location: AuthLocation | null;
  /** Код приглашения из start_param (ref_...); учитывается только при первом входе. */
  referralCode?: string | null;
};

declare module "fastify" {
  interface FastifyRequest {
    customer?: CustomerClaims;
  }
}

/**
 * Валидация Telegram initData (docs/02, «Авторизация»):
 * HMAC-SHA256(botToken, "WebAppData") → HMAC по data_check_string.
 */
export function validateInitData(
  initData: string,
  botToken: string,
  maxAgeSec: number,
): { user: TelegramUser; authDate: Date; referralCode?: string } {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) {
    throw new AuthError("initData: no hash");
  }
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculated = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  if (calculated !== hash) {
    throw new AuthError("initData: bad signature");
  }

  const authDateSec = Number(params.get("auth_date"));
  if (!Number.isFinite(authDateSec) || Date.now() / 1000 - authDateSec > maxAgeSec) {
    throw new AuthError("initData: expired");
  }
  const authDate = new Date(authDateSec * 1000);

  let user: TelegramUser | null = null;
  try {
    user = JSON.parse(params.get("user") ?? "null") as TelegramUser | null;
  } catch {
    throw new AuthError("initData: bad user");
  }
  if (!user?.id) {
    throw new AuthError("initData: no user.id");
  }
  const startParam = params.get("start_param");
  const referralCode = startParam?.startsWith("ref_") ? startParam.slice(4) : undefined;
  return { user, authDate, referralCode };
}

export class AuthError extends Error {}

export async function upsertTelegramCustomer(
  db: Db,
  data: UpsertTelegramData,
): Promise<{ id: string; username: string | null }> {
  const { telegramUserId, tgUser, authDate, location } = data;
  const existing = await db
    .select({ id: customers.id, username: customers.username })
    .from(customers)
    .where(eq(customers.telegramUserId, telegramUserId))
    .limit(1);

  const tgFields = {
    tgFirstName: tgUser?.first_name ?? null,
    tgLastName: tgUser?.last_name ?? null,
    tgUsername: tgUser?.username ?? null,
    tgLanguageCode: tgUser?.language_code ?? null,
    tgPhotoUrl: tgUser?.photo_url ?? null,
    tgIsPremium: tgUser?.is_premium ?? null,
    tgRaw: (tgUser as unknown as object) ?? null,
    tgAuthDate: authDate,
  };
  const locationFields = location
    ? {
        locationLat: location.lat,
        locationLon: location.lon,
        locationAccuracyM: location.accuracyM ?? null,
        locationSource: location.source,
        locationAt: new Date(),
      }
    : {};

  if (existing[0]) {
    // Обновляем telegram-контекст при каждом входе; username игрока не трогаем.
    await db
      .update(customers)
      .set({ lastSeenAt: new Date(), ...tgFields, ...locationFields })
      .where(eq(customers.id, existing[0].id));
    return existing[0];
  }

  let referredBy: string | null = null;
  if (data.referralCode) {
    const referrer = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.referralCode, data.referralCode))
      .limit(1);
    referredBy = referrer[0]?.id ?? null;
  }

  const inserted = await db
    .insert(customers)
    .values({
      telegramUserId,
      username: tgUser?.username ?? null,
      isBot: tgUser?.is_bot ?? false,
      referredBy,
      lastSeenAt: new Date(),
      ...tgFields,
      ...locationFields,
    })
    .returning({ id: customers.id, username: customers.username });
  return inserted[0] as { id: string; username: string | null };
}

export async function upsertDevCustomer(
  db: Db,
  telegramUserId: bigint,
  username: string | null,
): Promise<{ id: string; username: string | null }> {
  const existing = await db
    .select({ id: customers.id, username: customers.username })
    .from(customers)
    .where(eq(customers.telegramUserId, telegramUserId))
    .limit(1);
  if (existing[0]) {
    await db
      .update(customers)
      .set({ lastSeenAt: new Date() })
      .where(eq(customers.id, existing[0].id));
    return existing[0];
  }
  const inserted = await db
    .insert(customers)
    .values({ telegramUserId, username })
    .returning({ id: customers.id, username: customers.username });
  return inserted[0] as { id: string; username: string | null };
}

export async function issueToken(claims: CustomerClaims): Promise<string> {
  return new SignJWT({
    tg: claims.telegramUserId.toString(),
    name: claims.username,
    adm: claims.isAdmin,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(JWT_ISSUER)
    .setSubject(claims.customerId)
    .setIssuedAt()
    .setExpirationTime(`${JWT_TTL_SEC}s`)
    .sign(jwtKey);
}

export async function verifyToken(token: string): Promise<CustomerClaims | null> {
  try {
    const { payload } = await jwtVerify(token, jwtKey, {
      issuer: JWT_ISSUER,
      algorithms: ["HS256"],
      requiredClaims: ["exp", "iat", "sub"],
    });
    if (!payload.sub || typeof payload.tg !== "string") {
      return null;
    }
    const telegramUserId = BigInt(payload.tg);
    return {
      customerId: payload.sub,
      telegramUserId,
      username: typeof payload.name === "string" ? payload.name : null,
      isAdmin: payload.adm === true || isAdminTelegramId(telegramUserId),
    };
  } catch {
    return null;
  }
}

/** preHandler: требует валидный JWT, кладёт req.customer. */
export async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) {
    await reply.code(401).send({ code: "unauthorized", message: "Bearer token required" });
    return;
  }
  const claims = await verifyToken(token);
  if (!claims) {
    await reply.code(401).send({ code: "unauthorized", message: "invalid token" });
    return;
  }
  req.customer = claims;
}

/** preHandler: требует JWT админа. */
export async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(req, reply);
  if (!reply.sent && !req.customer?.isAdmin) {
    await reply.code(403).send({ code: "forbidden", message: "admin only" });
  }
}
