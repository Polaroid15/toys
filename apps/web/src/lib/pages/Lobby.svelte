<script lang="ts">
  import { onMount } from "svelte";
  import { Users } from "lucide-svelte";
  import { fetchGames, fetchDailyRewards, claimDailyReward } from "../api.js";
  import { navigate } from "../router.js";
  import { hapticLight } from "../telegram.js";
  import type { GameDto } from "@toys/shared";
  import type { DailyRewardsStatus } from "../api.js";

  let games: GameDto[] | null = $state(null);
  let error = $state("");
  let daily = $state<DailyRewardsStatus | null>(null);
  let claiming = $state(false);

  onMount(async () => {
    try {
      games = await fetchGames();
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
    }
    try {
      const d = await fetchDailyRewards();
      daily = d.active ? d : null;
    } catch {
      daily = null;
    }
  });

  async function claim() {
    if (claiming || daily?.claimedToday) return;
    claiming = true;
    try {
      await claimDailyReward();
      hapticLight();
      const d = await fetchDailyRewards();
      daily = d.active ? d : null;
    } catch {
      daily = null;
    } finally {
      claiming = false;
    }
  }
</script>

<h1 class="mb-4 text-xl font-semibold">Игра</h1>

{#if daily}
  <div class="mb-4 flex items-center justify-between rounded-2xl border border-brand/40 bg-brand/10 p-3">
    <div>
      <div class="text-sm font-semibold text-brand">Награда за вход · день {(daily.streak ?? 0) + 1}</div>
      <div class="text-xs text-text-dim">
        {daily.claimedToday ? `Завтра: +${daily.nextAmount} звёзд` : `Сегодня: +${daily.nextAmount} звёзд`}
      </div>
    </div>
    <button
      type="button"
      class="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg active:bg-brand-strong {daily.claimedToday ? 'opacity-40' : ''}"
      disabled={daily.claimedToday || claiming}
      onclick={claim}
    >
      {claiming ? "…" : daily.claimedToday ? "Забрано" : `+${daily.nextAmount}`}
    </button>
  </div>
{/if}

{#if error}
  <p class="text-sm text-red-400">{error}</p>
{:else if !games}
  <div class="flex flex-col gap-3">
    {#each [0, 1, 2] as i (i)}
      <div class="h-20 animate-pulse rounded-2xl bg-surface" />
    {/each}
  </div>
{:else}
  <div class="flex flex-col gap-3">
    {#each games as game (game.id)}
      <button
        type="button"
        class="overflow-hidden rounded-3xl border border-surface-raised bg-surface text-left shadow-card transition-transform active:scale-[0.98]"
        onclick={() => navigate(`/game/${game.slug}`)}
      >
        <div class="h-16 w-full bg-brand-soft/60" style="background: linear-gradient(90deg, rgba(47,168,181,0.25), rgba(255,194,75,0.2))">
          {#if game.previewImage}
            <img src={game.previewImage} alt="" class="h-16 w-full object-cover" />
          {/if}
        </div>
        <div class="flex items-center gap-3 p-4">
          <div class="flex-1">
            <div class="text-base font-bold">{game.title}</div>
            <div class="mt-0.5 flex items-center gap-1 text-xs text-text-dim">
              <Users size={12} strokeWidth={1.5} />
              {game.ccu} играют сейчас
            </div>
          </div>
          <span class="rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand">играть</span>
        </div>
      </button>
    {/each}
    {#if games.length === 0}
      <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
        Пока нет активных вариантов — загляни позже.
      </div>
    {/if}
  </div>
{/if}
