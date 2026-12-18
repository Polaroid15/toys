import { type GameEvent, GameEventSchema } from "@toys/shared";
import { io, type Socket } from "socket.io-client";
import { getToken } from "./api.js";
import { dressRound } from "./winter.js";

const BASE = import.meta.env.DEV ? "/" : "";

let socket: Socket | null = null;
const handlers = new Map<(event: GameEvent) => void, (raw: unknown) => void>();

/**
 * Общий сокет приложения (не создаётся заново на каждый экран):
 * — если соединение было закрыто (после disconnect) — reconnect;
 * — каждый экран подписывает свой колбек и снимает его в onDestroy.
 * Иначе после ухода в лобби и возврата сокет остаётся мёртвым —
 * экран без событий выглядит «статичной картинкой».
 */
export function connectGameSocket(onEvent: (event: GameEvent) => void): Socket {
  if (!socket) {
    socket = io(BASE, {
      auth: { token: getToken() },
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
      transports: ["websocket", "polling"],
    });
  } else if (!socket.connected) {
    socket.connect();
  }
  const handler = (raw: unknown) => {
    const event = GameEventSchema.safeParse(raw);
    if (event.success) {
      const data = event.data;
      onEvent("round" in data ? { ...data, round: dressRound(data.round) } : data);
    }
  };
  handlers.set(onEvent, handler);
  socket.on("game:event", handler);
  return socket;
}

/** Отписать колбек экрана (соединение остаётся — оно общее). */
export function offGameEvents(onEvent: (event: GameEvent) => void): void {
  const handler = handlers.get(onEvent);
  if (handler) socket?.off("game:event", handler);
  handlers.delete(onEvent);
}

export function joinGameRoom(socket: Socket, slug: string): void {
  socket.emit("joinGame", slug);
}

export function leaveGameRoom(socket: Socket, slug: string): void {
  socket.emit("leaveGame", slug);
}
