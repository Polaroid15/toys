<script lang="ts">
  import { Joystick, ShoppingBag, Trophy, UserRound } from "lucide-svelte";
  import type { Route } from "../router.js";
  import { hapticLight } from "../telegram.js";

  let {
    active,
    onSelect,
  }: {
    active: Route;
    onSelect: (route: Route) => void;
  } = $props();

  const AIRY = { strokeWidth: 1.5 } as const;

  const tabs: { route: Route; label: string; icon: typeof Joystick }[] = [
    { route: "game", label: "Игра", icon: Joystick },
    { route: "leaderboard", label: "Топ", icon: Trophy },
    { route: "shop", label: "Магазин", icon: ShoppingBag },
    { route: "profile", label: "Профиль", icon: UserRound },
  ];

  function select(route: Route) {
    hapticLight();
    onSelect(route);
  }
</script>

<nav
  class="fixed inset-x-0 bottom-0 border-t border-surface-raised bg-surface/90 backdrop-blur"
  style="padding-bottom: env(safe-area-inset-bottom)"
  aria-label="Основная навигация"
>
  <div class="mx-auto flex max-w-md">
    {#each tabs as tab (tab.route)}
      <button
        type="button"
        class="flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] transition-colors
          {active === tab.route ? 'text-brand' : 'text-text-dim'}"
        onclick={() => select(tab.route)}
        aria-current={active === tab.route ? "page" : undefined}
      >
        <tab.icon size={22} {...AIRY} />
        {tab.label}
      </button>
    {/each}
  </div>
</nav>
