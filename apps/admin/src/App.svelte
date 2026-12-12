<script lang="ts">
  import { onMount } from "svelte";
  import type { RoundConfig } from "@toys/shared";
  import { canvasToJpegBase64, loadImage, smartCrop, type FocusPoint } from "./lib/smartCrop.js";

  const BASE = import.meta.env.DEV ? "/api" : "";
  const TOKEN_KEY = "toys_admin_token";

  type Game = {
    id: string;
    slug: string;
    title: string;
    isActive: boolean;
    config: RoundConfig | null;
    previewImage: string | null;
    theme: { assets?: Record<string, string> } | null;
  };
  type Toy = { id: number; gameId: string; title: string; imageUrl: string; isAvailable: boolean };
  type AuditEntry = { id: number; adminTelegramId: string; action: string; payload: unknown; createdAt: string };

  let token = $state(localStorage.getItem(TOKEN_KEY) ?? "");
  let loginName = $state("Admin");
  let loginError = $state("");

  let games: Game[] | null = $state(null);
  let toys: Toy[] = $state([]);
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
    toysPerRound: number; winnerMode: "single" | "podium3";
    goldenChanceBps: number; golden: boolean;
  };
  let cfg: RoundCfg | null = $state(null);
  let cfgSaved = $state("");

  let botSettings: BotSettings | null = $state(null);
  let newGameSlug = $state("");
  let newGameTitle = $state("");
  let newToyTitle = $state("");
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

  async function loadGameContext() {
    if (!selectedSlug) {
      return;
    }
    await loadToys();
    botSettings = await api<{ bots: BotSettings }>(`/admin/games/${selectedSlug}/bots`).then((r) => r.bots);
    const g = games?.find((x) => x.slug === selectedSlug);
    cfg = g?.config ? { ...g.config } : null;
    currentBackground = g?.theme?.assets?.background ?? null;
    cfgSaved = "";
  }

  async function selectGame(slug: string) {
    if (selectedSlug === slug) return;
    selectedSlug = slug;
    await loadGameContext();
  }

  async function loadAll() {
    games = (await api<{ games: Game[] }>("/admin/games")).games;
    if (selectedSlug === "" && games[0]) {
      selectedSlug = games[0].slug;
    }
    if (selectedSlug) {
      await loadGameContext();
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

  async function loadToys() {
    if (!selectedSlug) {
      return;
    }
    toys = (await api<{ toys: Toy[] }>(`/admin/games/${selectedSlug}/toys`)).toys;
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

  async function addToy() {
    if (!selectedSlug || newToyTitle.length < 1) {
      return;
    }
    const n = toys.length + 1;
    await api(`/admin/games/${selectedSlug}/toys`, {
      method: "POST",
      body: JSON.stringify({ title: newToyTitle, imageUrl: `/content/variants/${selectedSlug}/${n}.svg` }),
    });
    newToyTitle = "";
    await loadToys();
  }

  async function toggleToy(m: Toy) {
    await api(`/admin/toys/${m.id}`, { method: "PATCH", body: JSON.stringify({ isAvailable: !m.isAvailable }) });
    await loadToys();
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

  // ── Фон варианта: умный кроп (smartCrop) → POST base64 ──
  let bgImg: HTMLImageElement | null = null;
  let bgAutoFocus: FocusPoint | null = null;
  let bgFocusManual: FocusPoint | null = null;
  let bgCanvas: HTMLCanvasElement | undefined = $state(undefined);
  let bgBusy = $state(false);
  let bgNote = $state("");
  let currentBackground = $state<string | null>(null);

  async function onBackgroundFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    bgFocusManual = null;
    bgNote = "";
    bgImg = await loadImage(file);
    const { canvas, autoFocus } = smartCrop(bgImg, 780, 1400);
    bgAutoFocus = autoFocus;
    drawPreview(195, 350);
    input.value = "";
  }

  function drawPreview(w: number, h: number): void {
    const canvas = bgCanvas;
    if (!canvas || !bgImg) return;
    canvas.width = w;
    canvas.height = h;
    const { canvas: cropped } = smartCrop(bgImg, 780, 1400, bgFocusManual ?? bgAutoFocus ?? undefined);
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(cropped, 0, 0, w, h);
  }

  function onPreviewClick(event: MouseEvent): void {
    if (!bgImg) return;
    const canvas = event.currentTarget as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    bgFocusManual = {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
    drawPreview(195, 350);
  }

  async function uploadBackground() {
    if (!selectedSlug || !bgImg || bgBusy) return;
    bgBusy = true;
    try {
      const { canvas } = smartCrop(bgImg, 780, 1400, bgFocusManual ?? bgAutoFocus ?? undefined);
      await api(`/admin/games/${selectedSlug}/background`, {
        method: "POST",
        body: JSON.stringify({ dataBase64: canvasToJpegBase64(canvas) }),
      });
      bgNote = "Фон загружен";
      await loadGameContext();
    } catch (err) {
      bgNote = err instanceof Error ? err.message : "ошибка загрузки";
    } finally {
      bgBusy = false;
    }
  }

  async function removeBackground() {
    if (!selectedSlug || bgBusy) return;
    bgBusy = true;
    try {
      await api(`/admin/games/${selectedSlug}/background`, { method: "DELETE" });
      bgImg = null;
      bgFocusManual = null;
      bgNote = "Фон убран";
      await loadGameContext();
    } finally {
      bgBusy = false;
    }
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
        <div class="mb-1 flex items-baseline justify-between">
          <h2 class="text-lg font-medium">Варианты игры</h2>
          <span class="text-xs text-text-dim">выбери вариант — его настройки ниже</span>
        </div>
        <p class="mb-3 text-xs text-text-dim">
          Вариант — отдельная игра со своими игрушками, окном выбора, гонкой и ботами. Все варианты идут параллельно.
        </p>
        <div class="mb-4 flex flex-col gap-2">
          {#if games}
            {#each games as game (game.id)}
              <div class="flex items-center justify-between rounded-xl border px-4 py-3 transition-colors {selectedSlug === game.slug ? 'border-brand bg-brand/5' : 'border-surface bg-surface'}">
                <button type="button" class="flex items-center gap-2.5 text-left" onclick={() => selectGame(game.slug)}>
                  <span class="h-2.5 w-2.5 shrink-0 rounded-full {selectedSlug === game.slug ? 'bg-brand' : 'bg-surface-raised'}"></span>
                  <span>
                    <span class="block font-medium {selectedSlug === game.slug ? 'text-brand' : ''}">{game.title}</span>
                    <span class="block text-xs text-text-dim">
                      /{game.slug} · окно {game.config?.choiceWindowSec ?? 20} сек · платформа {(((10000 - (game.config?.rtpBps ?? 9500)) / 100)).toFixed(1)}%
                    </span>
                  </span>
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
        <p class="mt-1.5 text-xs text-text-dim">Новый вариант стартует сразу; картинки игрушек положи в content/variants/&lt;slug&gt;/ — пересборка образа не нужна.</p>
      </section>

      <section class="rounded-2xl border border-surface bg-surface/50 p-4">
        <h2 class="mb-1 text-lg font-medium">Выбранный вариант: {selectedSlug || "—"}</h2>
        <p class="mb-4 text-xs text-text-dim">Маскоты, параметры раунда и боты — всё по этому варианту в одном месте.</p>

        <h3 class="mb-1 text-sm font-semibold">Маскоты</h3>
        <p class="mb-2 text-xs text-text-dim">Участники гонки. «Скрыт» — игрушка не попадёт в новые раунды; идущий раунд не трогается.</p>
        <div class="mb-3 flex flex-col gap-1.5">
          {#each toys as m (m.id)}
            <div class="flex items-center gap-3 rounded-xl border border-surface bg-surface px-3 py-2">
              <img src={m.imageUrl} alt="" class="h-8 w-8 object-contain" />
              <span class="flex-1 text-sm">{m.title}</span>
              <button
                type="button"
                class="rounded-full px-3 py-1 text-xs {m.isAvailable ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
                onclick={() => toggleToy(m)}
              >
                {m.isAvailable ? "доступен" : "скрыт"}
              </button>
            </div>
          {/each}
        </div>
        <div class="flex gap-2">
          <input class="flex-1 rounded-xl border border-surface bg-transparent p-2 text-sm outline-none" placeholder="имя игрушки" bind:value={newToyTitle} />
          <button type="button" class="rounded-xl bg-brand px-4 text-sm font-semibold text-bg" onclick={addToy}>
            + Маскот
          </button>
        </div>
        <p class="mt-1.5 text-xs text-text-dim">Картинка новой игрушки: /content/variants/{selectedSlug || "&lt;slug&gt;"}/{toys.length + 1}.svg — положи файл в content/ по этому пути.</p>

        <h3 class="mt-6 mb-1 text-sm font-semibold">Параметры раунда</h3>
        <p class="mb-2 text-xs text-text-dim">Применяются со следующего раунда; идущий не прерывается.</p>
        {#if cfg}
          <div class="mb-3 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Окно выбора, сек
              <input type="number" min="5" max="300" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.choiceWindowSec} />
              <span class="text-[10px] leading-tight">5–300 · сколько секунд открыт приём прогнозов</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Итераций гонки
              <input type="number" min="3" max="60" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.iterationsCount} />
              <span class="text-[10px] leading-tight">3–60 · шагов, за которые растут очки</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Такт гонки, мс
              <input type="number" min="500" max="10000" step="500" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.iterationMs} />
              <span class="text-[10px] leading-tight">500–10000 · длительность одного шага</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Пауза между раундами, сек
              <input type="number" min="0" max="60" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.gapBetweenRoundsSec} />
              <span class="text-[10px] leading-tight">0–60 · тишина после гонки</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Мин. поддержка, кэпсов
              <input type="number" min="1" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.minChoice} />
              <span class="text-[10px] leading-tight">минимум 1</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Макс. поддержка, кэпсов
              <input type="number" min="1" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.maxChoice} />
              <span class="text-[10px] leading-tight">потолок одного прогноза</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Игрушек в раунде
              <input type="number" min="3" max="8" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.toysPerRound} />
              <span class="text-[10px] leading-tight">3–8 · меньше — проще угадать (ротация)</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Шанс золотого раунда
              <input type="number" min="0" max="5000" step="100" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.goldenChanceBps} />
              <span class="text-[10px] leading-tight">0–5000 bps · 1500 = 15% раундов «×2», платформа берёт 0%</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Победители
              <select class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.winnerMode}>
                <option value="single">один</option>
                <option value="podium3">тройка лидеров</option>
              </select>
              <span class="text-[10px] leading-tight">подиум: приз делится между тройкой</span>
            </label>
            <label class="flex flex-col gap-1 text-xs text-text-dim">
              Возврат игрокам (RTP), bps
              <input type="number" min="0" max="10000" class="rounded-xl border border-surface bg-transparent p-2 text-sm text-text outline-none" bind:value={cfg.rtpBps} />
              <span class="text-[10px] leading-tight">0–10000 · платформе уходит {(100 - cfg.rtpBps / 100).toFixed(1)}% фонда</span>
            </label>
          </div>
          <div class="flex items-center gap-3">
            <button type="button" class="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-bg" onclick={saveConfig}>
              Сохранить
            </button>
            {#if cfgSaved}<span class="text-xs text-brand">{cfgSaved}</span>{/if}
          </div>
        {:else}
          <p class="text-xs text-text-dim">Выбери вариант выше.</p>
        {/if}

        <h3 class="mt-6 mb-1 text-sm font-semibold">Боты-наполнители</h3>
        <p class="mb-2 text-xs text-text-dim">
          Оживляют окно выбора: до 4 волн поддержки за раунд. Входят в призовой фонд, но призов не получают.
          Настройка подхватывается со следующего раунда.
        </p>
        {#if botSettings}
          <div class="mb-2 flex flex-wrap items-end gap-3 text-sm">
            <button
              type="button"
              class="rounded-full px-3 py-1 text-xs {botSettings.enabled ? 'bg-brand/15 text-brand' : 'bg-surface-raised text-text-dim'}"
              onclick={() => (botSettings = { ...botSettings!, enabled: !botSettings!.enabled })}
            >
              {botSettings.enabled ? "включены" : "выключены"}
            </button>
            <label class="flex flex-col gap-0.5 text-xs text-text-dim">
              ботов (0–50)
              <input type="number" class="w-20 rounded-xl border border-surface bg-transparent p-1.5 text-sm text-text outline-none" bind:value={botSettings.botsCount} min="0" max="50" />
            </label>
            <label class="flex flex-col gap-0.5 text-xs text-text-dim">
              поддержка от, кэпсов
              <input type="number" class="w-20 rounded-xl border border-surface bg-transparent p-1.5 text-sm text-text outline-none" bind:value={botSettings.amountMin} min="1" />
            </label>
            <label class="flex flex-col gap-0.5 text-xs text-text-dim">
              до, кэпсов
              <input type="number" class="w-20 rounded-xl border border-surface bg-transparent p-1.5 text-sm text-text outline-none" bind:value={botSettings.amountMax} min="1" />
            </label>
            <button type="button" class="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-bg" onclick={saveBots}>
              Сохранить
            </button>
          </div>
          <p class="text-xs text-text-dim">Рекомендация на старте: 10 ботов × 10–100 кэпсов.</p>
        {:else}
          <p class="text-xs text-text-dim">Выбери вариант выше.</p>
        {/if}

        <h3 class="mt-6 mb-1 text-sm font-semibold">Фон игрового экрана</h3>
        <p class="mb-2 text-xs text-text-dim">
          Любая картинка → умный кроп под вертикальный экран (780×1400): кадр берётся вокруг самой
          «детальной» части. Клик по превью задаёт фокус вручную; до загрузки показывается сгенерированный фон варианта.
          {#if currentBackground}<span class="text-brand">Сейчас: {currentBackground}</span>{/if}
        </p>
        <div class="flex items-start gap-4">
          <canvas
            bind:this={bgCanvas}
            class="h-[350px] w-[195px] cursor-pointer rounded-xl border border-surface-raised bg-surface-raised object-cover"
            class:hidden={!bgImg}
            onclick={onPreviewClick}
          ></canvas>
          <div class="flex flex-col gap-2">
            <input type="file" accept="image/jpeg,image/png" class="text-xs" onchange={onBackgroundFile} />
            <div class="flex gap-2">
              <button
                type="button"
                class="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-bg disabled:opacity-40 {bgBusy ? '' : 'hover:opacity-90'}"
                disabled={!bgImg || bgBusy}
                onclick={uploadBackground}
              >
                {bgBusy ? "Секунду…" : "Загрузить фон"}
              </button>
              {#if currentBackground}
                <button
                  type="button"
                  class="rounded-xl bg-surface-raised px-3 py-1.5 text-xs text-text-dim"
                  disabled={bgBusy}
                  onclick={removeBackground}
                >
                  Убрать
                </button>
              {/if}
            </div>
            {#if bgImg}
              <span class="text-[10px] text-text-dim">
                фокус: {bgFocusManual ? "ручной" : "авто"} · клик по превью меняет
              </span>
            {/if}
            {#if bgNote}<span class="text-xs text-brand">{bgNote}</span>{/if}
          </div>
        </div>
      </section>

      <section>
        <h2 class="mb-1 text-lg font-medium">Корректировка баланса</h2>
        <p class="mb-2 text-xs text-text-dim">
          Ручное начисление (+) или списание (−) кэпсов игроку. Причина обязательна — действие сразу попадёт в audit log.
        </p>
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
        <h2 class="mb-1 text-lg font-medium">Сезонные ивенты</h2>
        <p class="mb-2 text-xs text-text-dim">
          Календарь тем: когда наступает окно ивента (Новый год, 8 Марта), игра сама меняет оформление и включает подарок дня. Включается и выключается на лету, без деплоя.
        </p>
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
        <h2 class="mb-1 text-lg font-medium">
          Статистика (14 дней)
          <button type="button" class="ml-2 rounded-full bg-surface-raised px-3 py-1 text-xs text-text-dim" onclick={downloadCsv}>
            CSV
          </button>
        </h2>
        <p class="mb-2 text-xs text-text-dim">Сводка по суткам: игроки, выборы, кэпсы. Итоги за день подводятся в 00:10 UTC.</p>
        {#if stats && stats.length > 0}
          <div class="mb-2 flex text-xs text-text-dim">
            <span class="w-24">день</span>
            <span class="w-16">DAU</span>
            <span class="w-20">новые</span>
            <span class="w-24">выборы</span>
            <span class="w-24">кэпсы в</span>
            <span class="w-24">кэпсы из</span>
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
        <h2 class="mb-1 text-lg font-medium">Флаги (kill switches)</h2>
        <p class="mb-2 text-xs text-text-dim">
          Аварийные выключатели: мгновенно отключают механику — подарки, призы лидерборда, «Второй шанс», рефералов, награды за вход. Для инцидентов, без деплоя.
        </p>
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
        <h2 class="mb-1 text-lg font-medium">Раунды (последние)</h2>
        <p class="mb-2 text-xs text-text-dim">
          Активные и недавние раунды. «force-finish» завершает зависший раунд сейчас и возвращает кэпсы за незавершённые выборы игроков.
        </p>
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
        <h2 class="mb-1 text-lg font-medium">Audit log</h2>
        <p class="mb-2 text-xs text-text-dim">Все админ-действия пишутся сюда автоматически — кто, что и когда изменил.</p>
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
