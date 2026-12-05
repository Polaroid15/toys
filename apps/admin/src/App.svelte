<script lang="ts">
  import { onMount } from "svelte";
  import type { RoundConfig } from "@toys/shared";

  const BASE = import.meta.env.DEV ? "/api" : "";
  const TOKEN_KEY = "toys_admin_token";

  type Game = {
    id: string;
    slug: string;
    title: string;
    isActive: boolean;
    config: RoundConfig | null;
    previewImage: string | null;
  };
  type Mascot = { id: number; gameId: string; title: string; imageUrl: string; isAvailable: boolean };
  type AuditEntry = { id: number; adminTelegramId: string; action: string; payload: unknown; createdAt: string };

  let token = $state(localStorage.getItem(TOKEN_KEY) ?? "");
  let loginName = $state("Admin");
  let loginError = $state("");

  let games: Game[] | null = $state(null);
  let mascots: Mascot[] = $state([]);
  let selectedSlug = $state("");
  let audit: AuditEntry[] = $state([]);

  type BotSettings = {
    gameId: string;
    enabled: boolean;
    botsCount: number;
    amountMin: number;
    amountMax: number;
  };

  type RoundCfg = {
    minChoice: number; maxChoice: number; rtpBps: number;
    choiceWindowSec: number; gapBetweenRoundsSec: number;
    iterationsCount: number; iterationMs: number; maxStepPerIteration: number;
  };
  let cfg: RoundCfg | null = $state(null);
  let cfgSaved = $state("");

  let botSettings: BotSettings | null = $state(null);
  let newGameSlug = $state("");
  let newGameTitle = $state("");
  let newMascotTitle = $state("");
  let adjustCustomerId = $state("");
  let adjustAmount = $state(100);
  let adjustReason = $state("");

  type SeasonalEvent = {
    code: string; title: string; startsAt: string; endsAt: string;
    theme: unknown; isEnabled: boolean;
  };
  type Flag = { code: string; isEnabled: boolean; payload: unknown; requiredEventCode: string | null };
  type RoundRow = { id: number; gameId: string; state: string; currentIteration: number; workflowId: string | null };

  type StatRow = { day: string; dau: number; newPlayers: number; choicesCount: number; starsIn: number; starsOut: number };
  let stats: StatRow[] | null = $state(null);

  let events: SeasonalEvent[] | null = $state(null);
  let flags: Flag[] | null = $state(null);
  let rounds: RoundRow[] | null = $state(null);
  let newEvCode = $state(""); let newEvTitle = $state("");
  let newEvStarts = $state(""); let newEvEnds = $state("");
  let giftAmount = $state(100);

  async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "content-type": "application/json" } : {}),
        authorization: `Bearer ${token}`,
      },
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      token = "";
      throw new Error("unauthorized");
    }
    if (!res.ok) {
      throw new Error(String(body.message ?? res.statusText));
    }
    return body as T;
  }

  async function devLogin() {
    loginError = "";
    try {
      const res = await fetch(`${BASE}/auth/dev`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ telegramUserId: 1, username: loginName, admin: true }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(String(body.message ?? "login failed"));
      }
      token = body.token;
      localStorage.setItem(TOKEN_KEY, token);
    } catch (err) {
      loginError = err instanceof Error ? err.message : "login failed";
    }
  }

  async function loadAll() {
    games = (await api<{ games: Game[] }>("/admin/games")).games;
    if (selectedSlug === "" && games[0]) {
      selectedSlug = games[0].slug;
    }
    if (selectedSlug) {
      await loadMascots();
      botSettings = await api<{ bots: BotSettings }>(`/admin/games/${selectedSlug}/bots`).then((r) => r.bots);
      const g = games.find((x) => x.slug === selectedSlug);
      cfg = g?.config ? { ...g.config } : null;
    }
    audit = (await api<{ entries: AuditEntry[] }>("/admin/audit?limit=30")).entries;
    events = (await api<{ events: SeasonalEvent[] }>("/admin/events")).events;
    flags = (await api<{ flags: Flag[] }>("/admin/flags")).flags;
    rounds = (await api<{ rounds: RoundRow[] }>("/admin/rounds?limit=15")).rounds;
    stats = (await api<{ days: StatRow[] }>("/admin/stats?days=14")).days;
    const gift = flags.find((f) => f.code === "gift");
    if (gift) {
      const payload = (gift.payload ?? {}) as { amount?: number };
      giftAmount = payload.amount ?? 100;
    }
  }

  async function loadMascots() {
    if (!selectedSlug) {
      return;
    }
    mascots = (await api<{ mascots: Mascot[] }>(`/admin/games/${selectedSlug}/mascots`)).mascots;
  }

  async function toggleGame(game: Game) {
    await api(`/admin/games/${game.slug}`, { method: "PATCH", body: JSON.stringify({ isActive: !game.isActive }) });
    await loadAll();
  }

  async function createGame() {
    if (newGameSlug.length < 2 || newGameTitle.length < 2) {
      return;
    }
    await api("/admin/games", {
      method: "POST",
      body: JSON.stringify({ slug: newGameSlug, title: newGameTitle }),
    });
    newGameSlug = "";
    newGameTitle = "";
    await loadAll();
  }

  async function addMascot() {
    if (!selectedSlug || newMascotTitle.length < 1) {
      return;
    }
    const n = mascots.length + 1;
    await api(`/admin/games/${selectedSlug}/mascots`, {
      method: "POST",
      body: JSON.stringify({ title: newMascotTitle, imageUrl: `/content/variants/${selectedSlug}/${n}.svg` }),
    });
    newMascotTitle = "";
    await loadMascots();
  }

  async function toggleMascot(m: Mascot) {
    await api(`/admin/mascots/${m.id}`, { method: "PATCH", body: JSON.stringify({ isAvailable: !m.isAvailable }) });
    await loadMascots();
  }

  async function saveBots() {
    if (!selectedSlug || !botSettings) return;
    await api(`/admin/games/${selectedSlug}/bots`, {
      method: "PUT",
      body: JSON.stringify({
        enabled: botSettings.enabled,
        botsCount: botSettings.botsCount,
        amountMin: botSettings.amountMin,
        amountMax: botSettings.amountMax,
      }),
    });
    await loadAll();
  }

  function downloadCsv() {
    if (!stats) return;
    const header = "day,dau,new_players,choices_count,stars_in,stars_out";
    const body = stats.map((r) => `${r.day},${r.dau},${r.newPlayers},${r.choicesCount},${r.starsIn},${r.starsOut}`).join("\n");
    const blob = new Blob([`${header}\n${body}`], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "toys-stats.csv";
    a.click();
  }

  async function saveConfig() {
    if (!selectedSlug || !cfg) return;
    await api(`/admin/games/${selectedSlug}`, {
      method: "PATCH",
      body: JSON.stringify({ config: { ...cfg } }),
    });
    cfgSaved = "Сохранено — применится со следующего раунда";
    setTimeout(() => (cfgSaved = ""), 2500);
    await loadAll();
  }

  async function adjustBalance() {
    if (!adjustCustomerId || adjustAmount === 0 || adjustReason.length < 3) {
      return;
    }
    await api("/admin/balance-adjust", {
      method: "POST",
      body: JSON.stringify({ customerId: adjustCustomerId, amount: adjustAmount, reason: adjustReason }),
    });
    adjustCustomerId = "";
    adjustAmount = 100;
    adjustReason = "";
    await loadAll();
  }

  async function createEvent() {
    if (newEvCode.length < 2 || newEvTitle.length < 2 || !newEvStarts || !newEvEnds) return;
    await api("/admin/events", {
      method: "POST",
      body: JSON.stringify({
        code: newEvCode, title: newEvTitle,
        startsAt: new Date(newEvStarts).toISOString(),
        endsAt: new Date(newEvEnds).toISOString(),
        theme: {
          palette: { brand: "#7BC8F0", background: "#0B1220", surface: "#12203A", text: "#EAF4FF" },
          texts: { greeting: "С наступающим!" },
        },
      }),
    });
    newEvCode = ""; newEvTitle = "";
    await loadAll();
  }

  async function toggleEvent(ev: SeasonalEvent) {
    await api(`/admin/events/${ev.code}`, { method: "PATCH", body: JSON.stringify({ isEnabled: !ev.isEnabled }) });
    await loadAll();
  }

  async function deleteEvent(ev: SeasonalEvent) {
    await api(`/admin/events/${ev.code}`, { method: "DELETE" });
    await loadAll();
  }

  async function toggleFlag(flag: Flag) {
    await api(`/admin/flags/${flag.code}`, {
      method: "PUT",
      body: JSON.stringify({ isEnabled: !flag.isEnabled, payload: flag.payload, requiredEventCode: flag.requiredEventCode }),
    });
    await loadAll();
  }

  async function saveGiftAmount() {
    const gift = flags?.find((f) => f.code === "gift");
    if (!gift) return;
    await api("/admin/flags/gift", {
      method: "PUT",
      body: JSON.stringify({ isEnabled: gift.isEnabled, payload: { amount: giftAmount }, requiredEventCode: gift.requiredEventCode }),
    });
    await loadAll();
  }

  async function forceFinish(roundId: number) {
    await api(`/admin/rounds/${roundId}/force-finish`, { method: "POST" });
    await loadAll();
  }

  onMount(async () => {
    if (token) {
      try {
        await loadAll();
      } catch {
        /* token протух — разлогинило в api() */
      }
    }
  });
</script>

<main class="mx-auto max-w-4xl p-6">
  <h1 class="mb-6 text-2xl font-semibold">Toys Admin</h1>

  {#if !token}
    <div class="mx-auto max-w-sm rounded-2xl border border-surface bg-surface p-6">
      <p class="mb-4 text-sm text-text-dim">
        Dev-вход (только при ALLOW_DEV_AUTH=true). Прод-вход через Telegram — Этап 2.
      </p>
      <input
        class="mb-3 w-full rounded-xl border border-surface bg-transparent p-2.5 outline-none"
        placeholder="имя"
        bind:value={loginName}
      />
      <button type="button" class="w-full rounded-full bg-brand py-2.5 font-semibold text-bg" onclick={devLogin}>
        Войти как админ
      </button>
      {#if loginError}
        <p class="mt-2 text-sm text-red-400">{loginError}</p>
      {/if}
    </div>
  {:else}
    <div class="flex flex-col gap-8">
      <section>
        <h2 class="mb-3 text-lg font-medium">Варианты игры</h2>
        <div class="mb-4 flex flex-col gap-2">
          {#if games}
            {#each games as game (game.id)}
              <div class="flex items-center justify-between rounded-xl border border-surface bg-surface px-4 py-3">
                <button
                  type="button"
                  class="text-left {selectedSlug === game.slug ? 'text-brand' : ''}"
                  onclick={() => {
                    selectedSlug = game.slug;
                    void loadMascots();
                  }}
                >
                  <div class="font-medium">{game.title}</div>
                  <div class="text-xs text-text-dim">/{game.slug} · RTP {game.config?.rtpBps ?? 9500}bps</div>
                </button>
                <button
                  type="button"
                  class="rounded-full px-3 py-1 text-xs font-semibold {game.isActive ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
                  onclick={() => toggleGame(game)}
                >
                  {game.isActive ? "активен" : "выключен"}
                </button>
              </div>
            {/each}
          {/if}
        </div>
        <div class="flex gap-2">
          <input class="w-32 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="slug" bind:value={newGameSlug} />
          <input class="flex-1 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="название" bind:value={newGameTitle} />
          <button type="button" class="rounded-xl bg-brand px-4 text-sm font-semibold text-bg" onclick={createGame}>
            + Вариант
          </button>
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Маскоты «{selectedSlug || "—"}»</h2>
        <div class="mb-4 flex flex-col gap-1.5">
          {#each mascots as m (m.id)}
            <div class="flex items-center gap-3 rounded-xl border border-surface bg-surface px-3 py-2">
              <img src={m.imageUrl} alt="" class="h-8 w-8 object-contain" />
              <span class="flex-1 text-sm">{m.title}</span>
              <button
                type="button"
                class="rounded-full px-3 py-1 text-xs {m.isAvailable ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
                onclick={() => toggleMascot(m)}
              >
                {m.isAvailable ? "доступен" : "скрыт"}
              </button>
            </div>
          {/each}
        </div>
        <div class="flex gap-2">
          <input class="flex-1 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="имя маскота" bind:value={newMascotTitle} />
          <button type="button" class="rounded-xl bg-brand px-4 text-sm font-semibold text-bg" onclick={addMascot}>
            + Маскот
          </button>
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Параметры раунда «{selectedSlug || "—"}»</h2>
        {#if cfg}
          <div class="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Окно выбора, сек
              <input type="number" min="5" max="300" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.choiceWindowSec} />
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Итераций гонки
              <input type="number" min="3" max="60" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.iterationsCount} />
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Такт гонки, мс
              <input type="number" min="500" max="10000" step="500" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.iterationMs} />
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Пауза, сек
              <input type="number" min="0" max="60" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.gapBetweenRoundsSec} />
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Мин. поддержка
              <input type="number" min="1" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.minChoice} />
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Макс. поддержка
              <input type="number" min="1" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.maxChoice} />
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Доля платформы, bps
              <input type="number" min="0" max="10000" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.rtpBps} />
            </label>
          </div>
          <div class="flex items-center gap-3">
            <button type="button" class="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-bg" onclick={saveConfig}>
              Сохранить
            </button>
            {#if cfgSaved}<span class="text-xs text-brand">{cfgSaved}</span>{/if}
          </div>
          <p class="mt-2 text-xs text-text-dim">Применяется со следующего раунда; идущий — не прерывается.</p>
        {:else}
          <p class="text-xs text-text-dim">Выбери вариант выше.</p>
        {/if}
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Боты-наполнители «{selectedSlug || "—"}»</h2>
        {#if botSettings}
          <div class="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              class="rounded-full px-3 py-1 text-xs {botSettings.enabled ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
              onclick={() => (botSettings = { ...botSettings!, enabled: !botSettings!.enabled })}
            >
              {botSettings.enabled ? "включены" : "выключены"}
            </button>
            <label class="flex items-center gap-1">
              <span class="text-text-dim">кол-во</span>
              <input type="number" class="w-16 rounded-xl border border-surface bg-transparent p-1.5 outline-none" bind:value={botSettings.botsCount} min="0" max="50" />
            </label>
            <label class="flex items-center gap-1">
              <span class="text-text-dim">от</span>
              <input type="number" class="w-16 rounded-xl border border-surface bg-transparent p-1.5 outline-none" bind:value={botSettings.amountMin} min="1" />
            </label>
            <label class="flex items-center gap-1">
              <span class="text-text-dim">до</span>
              <input type="number" class="w-16 rounded-xl border border-surface bg-transparent p-1.5 outline-none" bind:value={botSettings.amountMax} min="1" />
            </label>
            <button type="button" class="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-bg" onclick={saveBots}>
              Сохранить
            </button>
          </div>
          <p class="text-xs text-text-dim">
            Боты поддерживают маскотов в окне выбора (4 волны), входят в призовой фонд,
            но призов не получают. Идеально для оживления раундов на старте.
          </p>
        {:else}
          <p class="text-xs text-text-dim">Выбери вариант выше.</p>
        {/if}
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Корректировка баланса</h2>
        <div class="flex flex-wrap gap-2">
          <input class="min-w-56 flex-1 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="customerId (uuid)" bind:value={adjustCustomerId} />
          <input type="number" class="w-24 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" bind:value={adjustAmount} />
          <input class="min-w-40 flex-1 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="причина (обязательно)" bind:value={adjustReason} />
          <button type="button" class="rounded-xl bg-brand px-4 text-sm font-semibold text-bg" onclick={adjustBalance}>
            Применить
          </button>
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Сезонные ивенты</h2>
        <div class="mb-4 flex flex-col gap-1.5">
          {#if events}
            {#each events as ev (ev.code)}
              <div class="flex items-center gap-2 rounded-xl border border-surface bg-surface px-3 py-2">
                <button
                  type="button"
                  class="flex-1 text-left"
                  title={new Date(ev.startsAt).toLocaleString("ru-RU") + " → " + new Date(ev.endsAt).toLocaleString("ru-RU")}
                >
                  <div class="text-sm font-medium">{ev.title} <span class="text-xs text-text-dim">/{ev.code}</span></div>
                  <div class="text-xs text-text-dim">
                    {new Date(ev.startsAt).toLocaleDateString("ru-RU")} — {new Date(ev.endsAt).toLocaleDateString("ru-RU")}
                  </div>
                </button>
                <button
                  type="button"
                  class="rounded-full px-3 py-1 text-xs {ev.isEnabled ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
                  onclick={() => toggleEvent(ev)}
                >
                  {ev.isEnabled ? "включён" : "выключен"}
                </button>
                <button type="button" class="text-xs text-red-400" onclick={() => deleteEvent(ev)}>удалить</button>
              </div>
            {/each}
          {/if}
        </div>
        <div class="flex flex-wrap gap-2">
          <input class="w-28 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="code" bind:value={newEvCode} />
          <input class="w-40 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="название" bind:value={newEvTitle} />
          <input type="datetime-local" class="rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" bind:value={newEvStarts} />
          <input type="datetime-local" class="rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" bind:value={newEvEnds} />
          <button type="button" class="rounded-xl bg-brand px-4 text-sm font-semibold text-bg" onclick={createEvent}>
            + Ивент (тема «Новый год»)
          </button>
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">
          Статистика (14 дней)
          <button type="button" class="ml-2 rounded-full bg-surface-raised px-3 py-1 text-xs text-text-dim" onclick={downloadCsv}>
            CSV
          </button>
        </h2>
        {#if stats && stats.length > 0}
          <div class="mb-2 flex text-xs text-text-dim">
            <span class="w-24">день</span>
            <span class="w-16">DAU</span>
            <span class="w-20">новые</span>
            <span class="w-24">выборы</span>
            <span class="w-24">звёзды в</span>
            <span class="w-24">звёзды из</span>
          </div>
          {#each stats as row (row.day)}
            <div class="mb-1 flex items-center text-xs">
              <span class="w-24 font-mono">{row.day.slice(5)}</span>
              <span class="w-16">{row.dau}</span>
              <span class="w-20">{row.newPlayers}</span>
              <span class="w-24">{row.choicesCount}</span>
              <div class="w-24">
                <div class="h-1.5 rounded-full bg-brand" style="width: {Math.min(100, (row.starsIn / Math.max(...stats.map((x) => x.starsIn), 1)) * 100)}%" />
              </div>
              <span class="w-24">{row.starsIn} / {row.starsOut}</span>
            </div>
          {/each}
        {:else}
          <p class="text-xs text-text-dim">Данные появятся после первых суток работы (rollup в 00:10 UTC).</p>
        {/if}
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Флаги (kill switches)</h2>
        <div class="mb-3 flex flex-col gap-1.5">
          {#if flags}
            {#each flags as flag (flag.code)}
              <div class="flex items-center gap-3 rounded-xl border border-surface bg-surface px-3 py-2">
                <span class="flex-1 text-sm">{flag.code}
                  {#if flag.requiredEventCode}<span class="text-xs text-text-dim">→ {flag.requiredEventCode}</span>{/if}
                </span>
                <button
                  type="button"
                  class="rounded-full px-3 py-1 text-xs {flag.isEnabled ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
                  onclick={() => toggleFlag(flag)}
                >
                  {flag.isEnabled ? "on" : "off"}
                </button>
              </div>
            {/each}
          {/if}
        </div>
        <div class="flex items-center gap-2 text-sm">
          <span class="text-text-dim">Сумма подарка:</span>
          <input type="number" class="w-24 rounded-xl border border-surface bg-transparent p-2 outline-none" bind:value={giftAmount} />
          <button type="button" class="rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-bg" onclick={saveGiftAmount}>
            Сохранить
          </button>
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Раунды (последние)</h2>
        <div class="flex flex-col gap-1">
          {#if rounds}
            {#each rounds as r (r.id)}
              <div class="flex items-center gap-3 rounded-lg border border-surface bg-surface px-3 py-1.5 text-xs">
                <span class="w-10 font-mono">#{r.id}</span>
                <span class="w-20">{r.gameId}</span>
                <span class="w-24 {r.state === 'finished' ? 'text-text-dim' : 'text-brand'}">{r.state} {r.currentIteration}/…</span>
                {#if r.state !== 'finished'}
                  <button type="button" class="rounded-full bg-red-500/15 px-3 py-1 text-red-400" onclick={() => forceFinish(r.id)}>
                    force-finish (возврат выборов)
                  </button>
                {/if}
              </div>
            {/each}
          {/if}
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-lg font-medium">Audit log</h2>
        <div class="flex flex-col gap-1">
          {#each audit as entry (entry.id)}
            <div class="rounded-lg border border-surface bg-surface px-3 py-1.5 text-xs text-text-dim">
              <span class="text-text">{entry.action}</span>
              · {new Date(entry.createdAt).toLocaleString("ru-RU")} · {JSON.stringify(entry.payload).slice(0, 120)}
            </div>
          {/each}
          {#if audit.length === 0}
            <p class="text-xs text-text-dim">Пока пусто.</p>
          {/if}
        </div>
      </section>
    </div>
  {/if}
</main>
