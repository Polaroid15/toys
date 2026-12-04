<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { Coins, Users, WifiOff } from "lucide-svelte";
  import type { GameEvent, RoundDto } from "@toys/shared";
  import { ApiError, fetchActiveRound, fetchMe, placeBet } from "../api.js";
  import { connectGameSocket, joinGameRoom, leaveGameRoom } from "../socket.js";
  import { navigate } from "../router.js";
  import { hapticLight } from "../telegram.js";

  let { slug }: { slug: string } = $props();

  const BET_PRESETS = [10, 25, 50, 100, 250];

  let round = $state<RoundDto | null>(null);
  let balance = $state(0);
  let selectedMascotId: number | null = $state(null);
  let betAmount = $state(50);
  let placing = $state(false);
  let offline = $state(false);
  let lastWinBanner: { title: string; subtitle: string } | null = $state(null);
  let now = $state(Date.now());

  let socket: ReturnType<typeof connectGameSocket> | null = null;
  let myBetsThisRound = new Set<number>();

  const secondsLeft = $derived(round ? Math.max(0, Math.ceil((new Date(round.choiceEndTime).getTime() - now) / 1000)) : 0);
  const bettingOpen = $derived(round?.state === "betting" && secondsLeft > 0);
  const progress = $derived(
    round && round.state === "running" ? Math.min(100, (round.currentIteration / round.iterationsCount) * 100) : 0,
  );
  const maxPoints = $derived(round ? Math.max(...round.mascots.map((m) => m.points), 1) : 1);

  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 250);

    void (async () => {
      try {
        const me = await fetchMe();
        balance = me.balance;
      } catch {
        /* не критично для экрана */
      }
      try {
        const active = await fetchActiveRound(slug);
        if (active) {
          round = active; // в паузе между раундами держим итоги прошлого
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          navigate("/profile");
        }
      }
    })();

    socket = connectGameSocket((event: GameEvent) => {
      if (event.type === "board" && event.round.gameSlug === slug) {
        round = event.round;
        offline = false;
      } else if (event.type === "round-ended" && event.round.gameSlug === slug) {
        round = event.round;
        const winner = event.round.mascots.find((m) => m.id === event.winnerMascotId);
        if (winner) {
          lastWinBanner = { title: `Победил: ${winner.title}`, subtitle: "Новый раунд вот-вот начнётся" };
          setTimeout(() => (lastWinBanner = null), 4000);
        }
        myBetsThisRound = new Set();
        selectedMascotId = null;
      } else if (event.type === "balance") {
        balance = event.balance;
      }
    });
    joinGameRoom(socket, slug);
    socket.on("disconnect", () => (offline = true));
    socket.on("connect", () => {
      offline = false;
      joinGameRoom(socket as NonNullable<typeof socket>, slug);
    });

    return () => {
      clearInterval(timer);
      if (socket) {
        leaveGameRoom(socket, slug);
      }
    };
  });

  onDestroy(() => {
    socket?.disconnect();
    socket = null;
  });

  async function submitBet(mascotId: number) {
    if (!round || placing) {
      return;
    }
    hapticLight();
    placing = true;
    try {
      const res = await placeBet(slug, {
        roundId: round.roundId,
        mascotId,
        amount: betAmount,
        idempotencyKey: crypto.randomUUID(),
      });
      balance = res.balance;
      myBetsThisRound.add(mascotId);
      selectedMascotId = null;
    } catch (err) {
      if (err instanceof ApiError && err.code === "insufficient_funds") {
        lastWinBanner = { title: "Не хватает звёзд", subtitle: "Пополнение появится в магазине (soon)" };
        setTimeout(() => (lastWinBanner = null), 3000);
      }
    } finally {
      placing = false;
    }
  }
</script>

<div class="mb-3 flex items-center justify-between">
  <button type="button" class="text-sm text-text-dim" onclick={() => navigate("/game")}>← Варианты</button>
  <div class="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">
    <Coins size={16} strokeWidth={1.5} class="text-brand" />
    {balance}
  </div>
</div>

{#if offline}
  <div class="mb-3 flex items-center justify-center gap-2 rounded-xl bg-surface py-2 text-xs text-text-dim">
    <WifiOff size={14} strokeWidth={1.5} />
    Переподключение… ставки заблокированы
  </div>
{/if}

{#if lastWinBanner}
  <div class="mb-3 rounded-2xl border border-brand/30 bg-brand/10 p-3 text-center">
    <div class="text-sm font-semibold text-brand">{lastWinBanner.title}</div>
    <div class="text-xs text-text-dim">{lastWinBanner.subtitle}</div>
  </div>
{/if}

{#if !round}
  <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
    Ожидание раунда…
  </div>
{:else}
  <div class="mb-4 rounded-2xl border border-surface-raised bg-surface p-4">
    <div class="mb-2 flex items-center justify-between text-sm">
      <span class="font-medium">
        {#if round.state === "betting"}
          Ставки открыты
        {:else if round.state === "running"}
          Раунд идёт · итерация {round.currentIteration}/{round.iterationsCount}
        {:else}
          Раунд завершён
        {/if}
      </span>
      {#if round.state === "betting"}
        <span class="font-mono text-brand">{secondsLeft}s</span>
      {/if}
    </div>
    <div class="h-1.5 overflow-hidden rounded-full bg-surface-raised">
      <div
        class="h-full rounded-full bg-brand transition-all duration-700"
        style="width: {round.state === 'betting' ? 100 - (secondsLeft / round.config.bettingWindowSec) * 100 : progress}%"
      />
    </div>
  </div>

  <div class="grid grid-cols-2 gap-3">
    {#each round.mascots as mascot (mascot.id)}
      {@const isMine = myBetsThisRound.has(mascot.id)}
      <button
        type="button"
        disabled={!bettingOpen}
        class="relative overflow-hidden rounded-2xl border p-3 text-left transition-all
          {bettingOpen ? 'border-surface-raised bg-surface active:bg-surface-raised' : 'border-surface-raised bg-surface opacity-80'}
          {mascot.isWin === true ? '!border-brand' : ''}"
        onclick={() => selectedMascotId = selectedMascotId === mascot.id ? null : mascot.id}
      >
        {#if mascot.isWin === true}
          <div class="absolute top-2 right-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-bg">WIN</div>
        {:else if isMine}
          <div class="absolute top-2 right-2 rounded-full bg-brand/15 px-2 py-0.5 text-[10px] text-brand">твоя ставка</div>
        {/if}
        <img src={mascot.imageUrl} alt={mascot.title} class="mx-auto h-16 w-16 object-contain" />
        <div class="mt-2 text-center text-sm font-medium">{mascot.title}</div>
        <div class="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-raised">
          <div class="h-full rounded-full bg-brand transition-all duration-500" style="width: {(mascot.points / maxPoints) * 100}%" />
        </div>
        <div class="mt-2 flex items-center justify-between text-[11px] text-text-dim">
          <span>{mascot.points} очков</span>
          <span class="flex items-center gap-0.5">
            <Users size={10} strokeWidth={1.5} />
            {mascot.usersCount} · {mascot.totalBet}
          </span>
        </div>
      </button>
    {/each}
  </div>

  {#if bettingOpen && selectedMascotId !== null}
    <div class="mt-4 rounded-2xl border border-brand/30 bg-surface p-4">
      <div class="mb-3 text-sm text-text-dim">
        Ставка на <span class="font-medium text-text">{round.mascots.find((m) => m.id === selectedMascotId)?.title}</span>
      </div>
      <div class="mb-3 flex flex-wrap gap-2">
        {#each BET_PRESETS as preset (preset)}
          <button
            type="button"
            class="rounded-full px-3 py-1.5 text-sm transition-colors
              {betAmount === preset ? 'bg-brand text-bg font-semibold' : 'bg-surface-raised text-text-dim'}"
            onclick={() => (betAmount = preset)}
          >
            {preset}
          </button>
        {/each}
      </div>
      <input
        type="number"
        class="mb-3 w-full rounded-xl border border-surface-raised bg-transparent p-2.5 text-center outline-none"
        bind:value={betAmount}
        min={round.config.minBet}
        max={round.config.maxBet}
      />
      <button
        type="button"
        disabled={placing || betAmount < round.config.minBet || betAmount > balance}
        class="w-full rounded-full bg-brand py-2.5 text-sm font-semibold text-bg transition-colors
          {placing || betAmount < round.config.minBet || betAmount > balance ? 'opacity-40' : 'active:bg-brand-strong'}"
        onclick={() => submitBet(selectedMascotId as number)}
      >
        {placing ? "Ставим…" : `Поставить ${betAmount}`}
      </button>
    </div>
  {/if}
{/if}
