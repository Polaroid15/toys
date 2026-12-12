<script lang="ts">
  import { onMount } from "svelte";
  import { navigate, onRouteChange, parseHash, tabOf, type Route } from "./lib/router.js";
  import { hapticLight } from "./lib/telegram.js";
  import { ensureAuth, fetchTheme, fetchFeaturesActive, claimGift } from "./lib/api.js";
  import { applyTheme } from "./lib/themeClient.js";
  import type { Theme } from "@toys/shared";
  import TabBar from "./lib/components/TabBar.svelte";
  import Lobby from "./lib/pages/Lobby.svelte";
  import GameScreen from "./lib/pages/GameScreen.svelte";
  import Leaderboard from "./lib/pages/Leaderboard.svelte";
  import Shop from "./lib/pages/Shop.svelte";
  import Profile from "./lib/pages/Profile.svelte";
  import Referrals from "./lib/pages/Referrals.svelte";

  let route: Route = $state(parseHash());
  let authState: "loading" | "ok" | "error" = $state("loading");
  let authError = $state("");
  let activeEventCode: string | null = $state(null);
  let gift = $state<{ active: boolean; amount: number } | null>(null);
  let giftBusy = $state(false);
  let giftMessage = $state("");

  onMount(async () => {
    try {
      await ensureAuth();
      authState = "ok";
      try {
        const t = await fetchTheme();
        activeEventCode = t.activeEvent;
        applyTheme(t.theme);
      } catch {
        /* тема не критична */
      }
      try {
        const f = await fetchFeaturesActive();
        gift = { active: f.gift.active, amount: f.gift.amount };
      } catch {
        gift = null;
      }
    } catch (err) {
      authError = err instanceof Error ? err.message : "auth failed";
      authState = "error";
    }
  });

  async function claim() {
    if (giftBusy) {
      return;
    }
    giftBusy = true;
    try {
      const res = await claimGift();
      giftMessage = `+${res.amount} кэпсов!`;
      gift = gift ? { ...gift, active: false } : null;
      hapticLight();
    } catch (err) {
      giftMessage = err instanceof Error ? err.message : "ошибка";
      gift = null;
    } finally {
      giftBusy = false;
      setTimeout(() => (giftMessage = ""), 3000);
    }
  }

  onRouteChange((r) => {
    route = r;
  });
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
  {#if authState === "loading"}
    <div class="flex flex-1 items-center justify-center">
      <div class="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
    </div>
  {:else if authState === "error"}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <p class="text-sm text-text-dim">{authError}</p>
      <button
        type="button"
        class="rounded-full bg-brand px-4 py-2 text-sm font-medium text-bg"
        onclick={() => window.location.reload()}
      >
        Повторить
      </button>
    </div>
  {:else}
    <div class="flex-1 px-4 pt-4 pb-24">
      {#if activeEventCode}
        <div class="mb-3 rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-center text-xs text-brand">
          Сезонный ивент активен: {activeEventCode} — оформление обновлено
        </div>
      {/if}
      {#if gift?.active}
        <div class="mb-3 flex items-center justify-between rounded-2xl border border-brand/40 bg-brand/10 p-3">
          <div class="text-sm">
            <div class="font-semibold text-brand">Подарок дня</div>
            <div class="text-xs text-text-dim">+{gift.amount} кэпсов — забирай бесплатно</div>
          </div>
          <button
            type="button"
            class="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg active:bg-brand-strong"
            disabled={giftBusy}
            onclick={claim}
          >
            {giftBusy ? "…" : "Забрать"}
          </button>
        </div>
      {/if}
      {#if giftMessage}
        <div class="mb-3 rounded-xl bg-brand/15 px-3 py-2 text-center text-xs text-brand">{giftMessage}</div>
      {/if}
      {#if route.page === "game"}
        <Lobby />
      {:else if route.page === "game-detail"}
        <!-- key по slug: при переходе между играми экран пересоздаётся
             (свежий board-запрос и подпись на комнату), иначе колонны застывают -->
        {#key route.slug}
          <GameScreen slug={route.slug} />
        {/key}
      {:else if route.page === "leaderboard"}
        <Leaderboard />
      {:else if route.page === "shop"}
        <Shop />
      {:else if route.page === "referrals"}
        <Referrals />
      {:else}
        <Profile />
      {/if}
    </div>

    <TabBar
      active={tabOf(route)}
      onSelect={(tab) => navigate(`/${tab}`)}
    />
  {/if}
</main>
