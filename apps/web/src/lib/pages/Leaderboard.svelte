<script lang="ts">
  import { onMount } from "svelte";
  import { Trophy } from "lucide-svelte";
  import { fetchLeaderboard } from "../api.js";
  import type { LeaderboardResponse } from "@toys/shared";

  let board = $state<LeaderboardResponse | null>(null);
  let error = $state("");
  let period: "day" | "all" = $state("all");
  let loading = $state(false);

  async function load(p: "day" | "all") {
    loading = true;
    error = "";
    try {
      board = await fetchLeaderboard(p);
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
    } finally {
      loading = false;
    }
  }

  onMount(() => load(period));

  const MEDALS: Record<number, string> = { 1: "I", 2: "II", 3: "III" };
</script>

<h1 class="mb-2 text-xl font-semibold">Лидерборд</h1>
<div class="mb-3 flex gap-2">
  {#each [["all", "Всё время"], ["day", "Сегодня"]] as [key, label] (key)}
    <button
      type="button"
      class="rounded-full px-3 py-1 text-xs {period === key ? 'bg-brand text-bg font-semibold' : 'bg-surface-raised text-text-dim'}"
      onclick={() => {
        period = key as "day" | "all";
        void load(period);
      }}
    >
      {label}
    </button>
  {/each}
  <span class="ml-auto self-center text-xs text-text-dim">порог {board?.minPoints ?? 200} очков</span>
</div>

{#if error}
  <p class="text-sm text-red-400">{error}</p>
{:else if !board}
  <div class="h-64 animate-pulse rounded-2xl bg-surface"></div>
{:else if board.entries.length === 0}
  <div class="flex flex-col items-center gap-3 rounded-2xl border border-surface-raised bg-surface p-8 text-center">
    <Trophy size={40} strokeWidth={1.25} class="text-brand" />
    <p class="text-sm text-text-dim">
      Никто ещё не набрал {board.minPoints} очков.<br />
      Сделай первый прогноз — и стань первым!
    </p>
  </div>
{:else}
  {#if !board.me.onBoard}
    <div class="mb-3 rounded-2xl border border-surface-raised bg-surface p-4">
      <div class="mb-2 flex items-center justify-between text-xs text-text-dim">
        <span>У тебя {board.me.totalPoints} очков</span>
        <span>{board.minPoints - board.me.totalPoints} до таблицы</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded-full bg-surface-raised">
        <div
          class="h-full rounded-full bg-brand"
          style="width: {Math.min(100, (board.me.totalPoints / board.minPoints) * 100)}%"
        ></div>
      </div>
    </div>
  {:else}
    <div class="mb-3 rounded-2xl border border-brand/30 bg-brand/10 p-3 text-center text-sm">
      Вы на <span class="font-bold text-brand">{board.me.rank}</span> месте · {board.me.totalPoints} очков
    </div>
  {/if}

  <div class="flex flex-col gap-1.5">
    {#each board.entries as entry (entry.customerId)}
      <div
        class="flex items-center gap-3 rounded-xl border border-surface-raised bg-surface px-3 py-2.5
          {entry.customerId === board.me.customerId ? '!border-brand/50' : ''}"
      >
        <span
          class="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold
            {entry.rank === 1 ? 'bg-sunny text-text' : entry.rank === 2 ? 'bg-brand-soft text-brand-strong' : entry.rank === 3 ? 'bg-accent/20 text-accent-strong' : 'bg-surface-raised text-text-dim'}"
        >
          {entry.rank <= 3 ? MEDALS[entry.rank] : entry.rank}
        </span>
        <span class="flex-1 truncate text-sm">{entry.username ?? "Игрок"}</span>
        <span class="text-sm font-semibold">{entry.totalPoints}</span>
      </div>
    {/each}
  </div>
{/if}
