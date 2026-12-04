import type { GameEvent } from "@toys/shared";
import { io, type Socket } from "socket.io-client";
import { getToken } from "./api.js";

const BASE = import.meta.env.DEV ? "/" : "";

let socket: Socket | null = null;

export function connectGameSocket(onEvent: (event: GameEvent) => void): Socket {
  if (!socket) {
    socket = io(BASE, {
      auth: { token: getToken() },
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
      transports: ["websocket", "polling"],
    });
    socket.on("game:event", (event: GameEvent) => onEvent(event));
  }
  return socket;
}

export function joinGameRoom(socket: Socket, slug: string): void {
  socket.emit("joinGame", slug);
}

export function leaveGameRoom(socket: Socket, slug: string): void {
  socket.emit("leaveGame", slug);
}
