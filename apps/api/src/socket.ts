import type { Server as HttpServer } from "node:http";
import { GameEventSchema, REDIS_EVENTS_CHANNEL } from "@toys/shared";
import Redis from "ioredis";
import { Server } from "socket.io";
import { verifyToken } from "./auth.js";
import { joinGame, leaveAll, leaveGame } from "./ccu.js";

/**
 * socket.io + Redis event bus (docs/02):
 * worker публикует GameEvent в Redis → api подписан и раздаёт в комнаты:
 *   game:<slug> — события борды, user:<customerId> — личные (баланс).
 */
export async function setupSockets(server: HttpServer): Promise<{ close(): Promise<void> }> {
  const io = new Server(server, {
    cors: { origin: true, credentials: true },
  });

  // Redis-adapter: broadcast между инстансами api (Этап 5).
  // Пакет может отсутствовать в dev-контейнере — деградируем без adapter.
  let adapterPub: Redis | null = null;
  let adapterSub: Redis | null = null;
  const adapterModule = (await import("@socket.io/redis-adapter").catch(() => null)) as unknown as
    | { createAdapter: (p: Redis, s: Redis) => never }
    | null;
  if (adapterModule) {
    const { createAdapter } = adapterModule;
    adapterPub = pubConnection();
    adapterSub = adapterPub.duplicate();
    await Promise.all([adapterPub.connect(), adapterSub.connect()]).catch(() => undefined);
    io.adapter(createAdapter(adapterPub, adapterSub));
  }

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string") {
      next(new Error("unauthorized"));
      return;
    }
    const claims = await verifyToken(token);
    if (!claims) {
      next(new Error("unauthorized"));
      return;
    }
    socket.data.customerId = claims.customerId;
    next();
  });

  io.on("connection", (socket) => {
    const customerId = socket.data.customerId as string;
    void socket.join(`user:${customerId}`);

    socket.on("joinGame", (slug: unknown) => {
      if (typeof slug !== "string" || !/^[a-z0-9-]{2,50}$/.test(slug)) {
        return;
      }
      void socket.join(`game:${slug}`);
      joinGame(slug, socket.id);
    });

    socket.on("leaveGame", (slug: unknown) => {
      if (typeof slug !== "string") {
        return;
      }
      void socket.leave(`game:${slug}`);
      leaveGame(slug, socket.id);
    });

    socket.on("disconnect", () => {
      leaveAll(socket.id);
    });
  });

  const eventsSub = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
  void eventsSub.subscribe(REDIS_EVENTS_CHANNEL);
  eventsSub.on("message", (_channel, raw) => {
    const parsed = GameEventSchema.safeParse(safeJson(raw));
    if (!parsed.success) {
      return;
    }
    const event = parsed.data;
    if (event.type === "balance") {
      io.to(`user:${event.customerId}`).emit("game:event", event);
    } else if (event.type === "theme" && event.gameId === "*") {
      io.emit("game:event", event); // смена темы ивента — всем
    } else {
      io.to(`game:${event.gameId}`).emit("game:event", event);
    }
  });

  return {
    close: async () => {
      eventsSub.disconnect();
      adapterPub?.disconnect();
      adapterSub?.disconnect();
      await io.close();
    },
  };
}

function pubConnection(): Redis {
  return new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
