import type { Server as HttpServer } from "node:http";
import {
  Cheer,
  FinishInput,
  GameEventSchema,
  Party,
  PartyPick,
  PartyReaction,
  PartyRoster,
  PartySelf,
  REDIS_EVENTS_CHANNEL,
} from "@toys/shared";
import type { Db } from "@toys/store";
import Redis from "ioredis";
import { Server } from "socket.io";
import { verifyToken } from "./auth.js";
import { joinGame, leaveAll, leaveGame } from "./ccu.js";
import { identity, pick, stats, type Viewer, watched } from "./tribune.js";

/**
 * socket.io + Redis event bus (docs/02):
 * worker публикует GameEvent в Redis → api подписан и раздаёт в комнаты:
 *   game:<slug> — события борды, user:<customerId> — личные (баланс).
 */
export async function setupSockets(
  server: HttpServer,
  db?: Db,
): Promise<{ close(): Promise<void> }> {
  const io = new Server(server, {
    cors: { origin: true, credentials: true },
  });

  // Redis-adapter: broadcast между инстансами api (Этап 5).
  // Пакет может отсутствовать в dev-контейнере — деградируем без adapter.
  let adapterPub: Redis | null = null;
  let adapterSub: Redis | null = null;
  const adapterModule = (await import("@socket.io/redis-adapter").catch(() => null)) as unknown as {
    createAdapter: (p: Redis, s: Redis) => never;
  } | null;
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

  // Coalesce bursts while a database snapshot is in flight.
  const dirty = new Set<string>();
  const pending = new Set<string>();
  async function refresh(room: string, v: Viewer) {
    if (pending.has(room)) {
      dirty.add(room);
      return;
    }
    pending.add(room);
    try {
      do {
        dirty.delete(room);
        const peers = await io.in(room).fetchSockets();
        const members = [...new Set(peers.map((p) => p.data.alias))];
        if (!members.length) continue;
        const scores = db
          ? await stats(db, v.room, v.slug)
          : { standings: [], picks: [], finishes: 0 };
        const roster = PartyRoster.parse({ slug: v.slug, code: v.code, members, ...scores });
        io.to(room).emit("party:roster", roster);
        io.to(room).emit("party:size", members.length);
      } while (dirty.has(room));
    } catch {
      io.to(room).emit("party:notice", "Трибуна временно недоступна");
    } finally {
      pending.delete(room);
      dirty.delete(room);
    }
  }
  io.on("connection", (socket) => {
    const customerId = socket.data.customerId as string;
    void socket.join(`user:${customerId}`);
    let viewer: Viewer | undefined;
    let party = "";
    let track = "";
    let lastReaction = 0;
    let lastJoin = 0;
    let lastPick = 0;
    let lastWatch = 0;
    function exitParty() {
      if (!party || !viewer) return;
      const previous = party,
        old = viewer;
      party = "";
      viewer = undefined;
      void Promise.resolve(socket.leave(previous))
        .then(() => refresh(previous, old))
        .catch(() => undefined);
    }
    socket.on("party:leave", exitParty);
    socket.on("party:join", (raw: unknown) => {
      const parsed = Party.safeParse(raw);
      if (!parsed.success || parsed.data.slug !== track) return;
      if (Date.now() - lastJoin < 500) {
        socket.emit("party:notice", "Трибуна временно недоступна");
        return;
      }
      lastJoin = Date.now();
      exitParty();
      const v = { ...parsed.data, ...identity(parsed.data.code, customerId), joined: Date.now() };
      viewer = v;
      socket.data.alias = v.alias;
      party = `party:${track}:${v.room}`;
      const room = party;
      void Promise.resolve(socket.join(room))
        .then(() => {
          if (viewer !== v) return;
          socket.emit("party:self", PartySelf.parse({ ...parsed.data, alias: v.alias }));
          return refresh(room, v);
        })
        .catch(() => socket.emit("party:notice", "Трибуна временно недоступна"));
    });
    socket.on("party:pick", async (raw: unknown) => {
      const input = PartyPick.safeParse(raw),
        v = viewer;
      if (!input.success || !db || !v || Date.now() - lastPick < 300) return;
      lastPick = Date.now();
      try {
        const ok = await pick(db, v, input.data.roundId, input.data.toyId);
        if (viewer !== v) return;
        if (!ok) socket.emit("party:notice", "Выбор уже закрыт или сделан");
        await refresh(party, v);
      } catch {
        socket.emit("party:notice", "Трибуна временно недоступна");
      }
    });
    socket.on("party:watched", async (raw: unknown) => {
      const input = FinishInput.safeParse(raw),
        v = viewer;
      if (!input.success || !db || !v || Date.now() - lastWatch < 500) return;
      lastWatch = Date.now();
      try {
        const ok = await watched(db, v, customerId, input.data.roundId);
        if (viewer !== v) return;
        if (ok) await refresh(party, v);
        else socket.emit("party:notice", "Финиш не засчитан");
      } catch {
        socket.emit("party:notice", "Трибуна временно недоступна");
      }
    });
    socket.on("party:cheer", (raw: unknown) => {
      const reaction = Cheer.safeParse(raw);
      if (!party || !viewer || !reaction.success || Date.now() - lastReaction < 1500) return;
      lastReaction = Date.now();
      io.to(party).emit("party:cheer", reaction.data);
      const { alias, code, slug } = viewer;
      io.to(party).emit(
        "party:reaction",
        PartyReaction.parse({ slug, code, alias, text: reaction.data }),
      );
    });
    socket.on("joinGame", (slug: unknown) => {
      if (typeof slug !== "string" || !/^[a-z0-9-]{2,50}$/.test(slug)) {
        return;
      }
      if (track && track !== slug) {
        exitParty();
        void socket.leave(`game:${track}`);
        leaveGame(track, socket.id);
      }
      track = slug;
      void socket.join(`game:${slug}`);
      joinGame(slug, socket.id);
    });

    socket.on("leaveGame", (slug: unknown) => {
      if (typeof slug !== "string" || slug !== track) {
        return;
      }
      track = "";
      exitParty();
      void socket.leave(`game:${slug}`);
      leaveGame(slug, socket.id);
    });

    socket.on("disconnect", () => {
      exitParty();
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
      io.local.to(`user:${event.customerId}`).emit("game:event", event);
    } else if (event.type === "theme" && event.gameId === "*") {
      io.local.emit("game:event", event); // смена темы ивента — всем
    } else {
      io.local
        .to(`game:${"round" in event ? event.round.gameSlug : event.gameId}`)
        .emit("game:event", event);
    }
  });

  return {
    close: async () => {
      await io.close();
      await Promise.allSettled([eventsSub.quit(), adapterPub?.quit(), adapterSub?.quit()]);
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
