import type { GameEvent } from "@toys/shared";
import { io, type Socket } from "socket.io-client";
import { getToken } from "./api.js";

const BASE = import.meta.env.DEV ? "/" : "";

let socket: Socket | null = null;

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
  socket.on("game:event", onEvent);
  return socket;
}

/** Отписать колбек экрана (соединение остаётся — оно общее). */
export function offGameEvents(onEvent: (event: GameEvent) => void): void {
  socket?.off("game:event", onEvent);
}

export function joinGameRoom(socket: Socket, slug: string): void {
  socket.emit("joinGame", slug);
}

export function leaveGameRoom(socket: Socket, slug: string): void {
  socket.emit("leaveGame", slug);
}
