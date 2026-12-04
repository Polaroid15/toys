<script lang="ts">
  import { onMount } from "svelte";
  import { navigate, onRouteChange, parseHash, tabOf, type Route } from "./lib/router.js";
  import { ensureAuth } from "./lib/api.js";
  import TabBar from "./lib/components/TabBar.svelte";
  import Lobby from "./lib/pages/Lobby.svelte";
  import GameScreen from "./lib/pages/GameScreen.svelte";
  import Leaderboard from "./lib/pages/Leaderboard.svelte";
  import Shop from "./lib/pages/Shop.svelte";
  import Profile from "./lib/pages/Profile.svelte";

  let route: Route = $state(parseHash());
  let authState: "loading" | "ok" | "error" = $state("loading");
  let authError = $state("");

  onMount(async () => {
    try {
      await ensureAuth();
      authState = "ok";
    } catch (err) {
      authError = err instanceof Error ? err.message : "auth failed";
      authState = "error";
    }
  });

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
      {#if route.page === "game"}
        <Lobby />
      {:else if route.page === "game-detail"}
        <GameScreen slug={route.slug} />
      {:else if route.page === "leaderboard"}
        <Leaderboard />
      {:else if route.page === "shop"}
        <Shop />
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
