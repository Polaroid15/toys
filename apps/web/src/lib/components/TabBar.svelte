<script lang="ts">
  import { Joystick, ShoppingBag, Trophy, UserRound } from "lucide-svelte";
  import { hapticLight } from "../telegram.js";

  export type TabPage = "game" | "leaderboard" | "shop" | "profile";

  let {
    active,
    onSelect,
  }: {
    active: TabPage;
    onSelect: (page: TabPage) => void;
  } = $props();

  const AIRY = { strokeWidth: 1.5 } as const;

  const tabs: { page: TabPage; label: string; icon: typeof Joystick }[] = [
    { page: "game", label: "Игра", icon: Joystick },
    { page: "leaderboard", label: "Топ", icon: Trophy },
    { page: "shop", label: "Магазин", icon: ShoppingBag },
    { page: "profile", label: "Профиль", icon: UserRound },
  ];

  function select(page: TabPage) {
    hapticLight();
    onSelect(page);
  }
</script>

<nav
  class="fixed inset-x-0 bottom-0 border-t border-surface-raised bg-surface/90 backdrop-blur"
  style="padding-bottom: env(safe-area-inset-bottom)"
  aria-label="Основная навигация"
>
  <div class="mx-auto flex max-w-md">
    {#each tabs as tab (tab.page)}
      <button
        type="button"
        class="flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] transition-colors
          {active === tab.page ? 'text-brand' : 'text-text-dim'}"
        onclick={() => select(tab.page)}
        aria-current={active === tab.page ? "page" : undefined}
      >
        <tab.icon size={22} {...AIRY} />
        {tab.label}
      </button>
    {/each}
  </div>
</nav>
