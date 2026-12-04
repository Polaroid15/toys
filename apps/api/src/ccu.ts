/** CCU по вариантам: in-memory в процессе api (один инстанс, Этап 1). */
const connections = new Map<string, Set<string>>();

export function joinGame(gameSlug: string, connectionId: string): void {
  let set = connections.get(gameSlug);
  if (!set) {
    set = new Set();
    connections.set(gameSlug, set);
  }
  set.add(connectionId);
}

export function leaveGame(gameSlug: string, connectionId: string): void {
  connections.get(gameSlug)?.delete(connectionId);
}

export function leaveAll(connectionId: string): void {
  for (const set of connections.values()) {
    set.delete(connectionId);
  }
}

export function getCcu(gameSlug: string): number {
  return connections.get(gameSlug)?.size ?? 0;
}
