<script lang="ts">
  import { onMount } from "svelte";
  import { navigate, onRouteChange, parseHash, type Route } from "./lib/router.js";
  import TabBar from "./lib/components/TabBar.svelte";
  import Lobby from "./lib/pages/Lobby.svelte";
  import Leaderboard from "./lib/pages/Leaderboard.svelte";
  import Shop from "./lib/pages/Shop.svelte";
  import Profile from "./lib/pages/Profile.svelte";

  let route: Route = $state(parseHash());

  onMount(() =>
    onRouteChange((r) => {
      route = r;
    }),
  );
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
  <div class="flex-1 px-4 pt-4 pb-24">
    {#if route === "game"}
      <Lobby />
    {:else if route === "leaderboard"}
      <Leaderboard />
    {:else if route === "shop"}
      <Shop />
    {:else}
      <Profile />
    {/if}
  </div>

  <TabBar
    active={route}
    onSelect={(r) => {
      navigate(r);
    }}
  />
</main>
