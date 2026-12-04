<script lang="ts">
  import { onMount } from "svelte";
  import { Users } from "lucide-svelte";
  import { fetchGames } from "../api.js";
  import { navigate } from "../router.js";
  import type { GameDto } from "@toys/shared";

  let games: GameDto[] | null = $state(null);
  let error = $state("");

  onMount(async () => {
    try {
      games = await fetchGames();
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
    }
  });
</script>

<h1 class="mb-4 text-xl font-semibold">Игра</h1>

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
        class="overflow-hidden rounded-2xl border border-surface-raised bg-surface text-left transition-colors active:bg-surface-raised"
        onclick={() => navigate(`/game/${game.slug}`)}
      >
        <div class="flex items-center gap-4 p-4">
          {#if game.previewImage}
            <img src={game.previewImage} alt="" class="h-14 w-14 rounded-xl object-cover" />
          {/if}
          <div class="flex-1">
            <div class="font-medium">{game.title}</div>
            <div class="mt-0.5 flex items-center gap-1 text-xs text-text-dim">
              <Users size={12} strokeWidth={1.5} />
              {game.ccu} играют сейчас
            </div>
          </div>
          <span class="text-xs text-brand">играть →</span>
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
