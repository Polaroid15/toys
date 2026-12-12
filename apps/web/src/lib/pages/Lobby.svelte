<script lang="ts">
  import { onMount } from "svelte";
  import { Users } from "lucide-svelte";
  import { fetchGames } from "../api.js";
  import { navigate } from "../router.js";
  import type { GameDto } from "@toys/shared";

  const TINTS = ["#2fa8b5", "#ff8a5c", "#ffc24b", "#b8a7e2"];
  // бейдж режима варианта: easy — ротация, norm — подиум, rich — классика (приз крупнее)
  const MODE_BADGE: Record<GameDto["mode"], { label: string; hint: string; cls: string }> = {
    easy: { label: "EASY", hint: "угадать проще", cls: "bg-leaf text-white" },
    norm: { label: "NORM", hint: "приз у тройки лидеров", cls: "bg-sunny text-text" },
    rich: { label: "RICH", hint: "приз крупнее", cls: "bg-accent text-white" },
  };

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

{#if error}
  <p class="text-sm text-red-400">{error}</p>
{:else if !games}
  <div class="flex flex-col gap-3">
    {#each [0, 1, 2] as i (i)}
      <div class="h-20 animate-pulse rounded-2xl bg-surface" />
    {/each}
  </div>
{:else}
  {@const sorted = [...games].sort((a, b) => b.ccu - a.ccu)}
  {@const popular = sorted.slice(0, 5)}
  {@const rest = sorted.slice(5)}
  {#if popular.length > 0}
    <div class="mt-1 mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-text-dim">
      Популярные сейчас
    </div>
  {/if}
  <div class="flex flex-col gap-3">
    {#each popular as game, gi (game.id)}
      <button
        type="button"
        class="w-full overflow-hidden rounded-[28px] border border-white bg-surface text-left shadow-card transition-transform active:scale-[0.98]"
        onclick={() => navigate(`/game/${game.slug}`)}
      >
        <div class="flex justify-center -space-x-2.5 px-4 pt-4">
          {#each game.previewToys.slice(0, 5) as url, mi (url)}
            <img
              src={url}
              alt=""
              class="h-12 w-12 rounded-full border-[3px] border-white object-contain shadow-sm"
              style="background: {TINTS[(gi + mi) % TINTS.length]}26"
            />
          {/each}
        </div>
        <div class="flex items-center gap-3 px-5 pb-4 pt-2">
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <span class="text-lg font-extrabold leading-tight">{game.title}</span>
              <span class="pop-in rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide {MODE_BADGE[game.mode].cls}">
                {MODE_BADGE[game.mode].label}
              </span>
            </div>
            <div class="mt-0.5 text-xs text-text-dim">{MODE_BADGE[game.mode].hint}</div>
            <div class="mt-0.5 flex items-center gap-1 text-xs text-text-dim">
              <Users size={12} strokeWidth={1.5} />
              {game.ccu} играют сейчас
            </div>
          </div>
          <span class="rounded-full bg-accent px-4 py-1.5 text-sm font-bold text-white shadow-cta">Погнали</span>
        </div>
      </button>
    {/each}
  </div>

  {#if rest.length > 0}
    <div class="mt-2 mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-text-dim">
      Другие варианты
    </div>
    <div class="flex flex-col gap-3">
      {#each rest as game (game.id)}
        <button
          type="button"
          class="w-full overflow-hidden rounded-[28px] border border-white bg-surface text-left shadow-card transition-transform active:scale-[0.98]"
          onclick={() => navigate(`/game/${game.slug}`)}
        >
          <div class="flex justify-center -space-x-2.5 px-4 pt-4">
            {#each game.previewToys.slice(0, 5) as url, mi (url)}
              <img
                src={url}
                alt=""
                class="h-12 w-12 rounded-full border-[3px] border-white object-contain shadow-sm"
                style="background: {TINTS[mi % TINTS.length]}26"
              />
            {/each}
          </div>
          <div class="flex items-center gap-3 px-5 pb-4 pt-2">
            <div class="flex-1">
              <div class="text-lg font-extrabold leading-tight">{game.title}</div>
              <div class="mt-0.5 flex items-center gap-1 text-xs text-text-dim">
                <Users size={12} strokeWidth={1.5} />
                {game.ccu} играют сейчас
              </div>
            </div>
            <span class="rounded-full bg-accent px-4 py-1.5 text-sm font-bold text-white shadow-cta">Погнали</span>
          </div>
        </button>
      {/each}
    </div>
  {/if}

  {#if games.length === 0}
    <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
      Пока нет активных вариантов — загляни позже.
    </div>
  {/if}
{/if}
