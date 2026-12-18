import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect, it, vi } from "vitest";
import { issueToken } from "./auth.js";
import { setupSockets } from "./socket.js";

it.runIf(process.env.TEST_REDIS_URL)(
  "two viewers reconnect and reactions stay in their room",
  async () => {
    vi.stubEnv("REDIS_URL", process.env.TEST_REDIS_URL);
    const server = createServer();
    const hub = await setupSockets(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No port");
    const url = "ws://127.0.0.1:" + address.port + "/socket.io/?EIO=4&transport=websocket";
    const clients: WebSocket[] = [];
    async function viewer(code: string, customerId = randomUUID()) {
      const token = await issueToken({
        customerId,
        telegramUserId: 1n,
        username: null,
        isAdmin: false,
      });
      const ws = new WebSocket(url);
      clients.push(ws);
      const packets: string[] = [];
      ws.onmessage = (e) => {
        const data = String(e.data);
        if (data.startsWith("0")) ws.send("40" + JSON.stringify({ token }));
        if (data.startsWith("40")) {
          ws.send('42["joinGame","test-track"]');
          ws.send("42" + JSON.stringify(["party:join", { slug: "test-track", code }]));
        }
        if (data.startsWith("42")) packets.push(data);
      };
      await vi.waitFor(() => expect(packets.some((p) => p.includes("party:size"))).toBe(true), {
        timeout: 3000,
      });
      return { ws, packets };
    }
    try {
      const code = randomUUID().slice(-12).toUpperCase();
      const id = randomUUID();
      const a = await viewer(code, id);
      const duplicate = await viewer(code, id);
      expect(duplicate.packets).toContain('42["party:size",1]');
      expect(duplicate.packets.join("")).not.toContain(id);
      duplicate.ws.close();
      const other = await viewer(randomUUID().slice(-12).toUpperCase());
      const b = await viewer(code);
      await vi.waitFor(() => expect(a.packets).toContain('42["party:size",2]'));
      a.ws.send('42["party:cheer","Браво!"]');
      await vi.waitFor(() => expect(b.packets).toContain('42["party:cheer","Браво!"]'));
      expect(b.packets.some((s) => s.includes("party:reaction"))).toBe(true);
      expect(other.packets.some((s) => s.includes("party:reaction"))).toBe(false);
      b.ws.close();
      await vi.waitFor(() => expect(a.packets.at(-1)).toBe('42["party:size",1]'));
      await viewer(code);
      await vi.waitFor(() => expect(a.packets.at(-1)).toBe('42["party:size",2]'));
      expect(other.packets.some((s) => s.includes("party:cheer"))).toBe(false);
    } finally {
      for (const ws of clients) ws.close();
      await hub.close();
      vi.unstubAllEnvs();
    }
  },
  15000,
);
