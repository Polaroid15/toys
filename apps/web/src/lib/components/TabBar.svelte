<script lang="ts">
  import { Gift, Joystick, ShoppingBag, Trophy, UserRound } from "lucide-svelte";
  import { hapticLight } from "../telegram.js";

  export type TabPage = "game" | "rewards" | "leaderboard" | "shop" | "profile";

  let {
    active,
    onSelect,
    hasRewardPoint = false,
  }: {
    active: TabPage;
    onSelect: (page: TabPage) => void;
    /** точка на «Наградах»: есть что забрать/сделать */
    hasRewardPoint?: boolean;
  } = $props();

  const AIRY = { strokeWidth: 1.5 } as const;

  const tabs: { page: TabPage; label: string; icon: typeof Joystick; point?: boolean }[] = [
    { page: "game", label: "Игра", icon: Joystick },
    { page: "rewards", label: "Награды", icon: Gift, point: true },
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
  class="fixed inset-x-0 bottom-0 border-t border-surface-raised bg-surface shadow-[0_-6px_24px_rgba(31,116,128,0.08)]"
  style="padding-bottom: env(safe-area-inset-bottom)"
  aria-label="Основная навигация"
>
  <div class="mx-auto flex max-w-md">
    {#each tabs as tab (tab.page)}
      <button
        type="button"
        class="relative flex flex-1 flex-col items-center py-2"
        onclick={() => select(tab.page)}
        aria-current={active === tab.page ? "page" : undefined}
      >
        <span
          class="absolute top-0 h-[3px] w-9 rounded-full bg-brand transition-opacity
            {active === tab.page ? 'opacity-100' : 'opacity-0'}"
        ></span>
        <span
          class="mt-1 flex flex-col items-center gap-0.5 rounded-2xl px-4 py-1 transition-colors
            {active === tab.page ? 'bg-brand/15 text-brand' : 'text-text-dim'}"
        >
          <span class="relative">
            <tab.icon size={22} {...AIRY} />
            {#if tab.point && hasRewardPoint}
              <span
                class="absolute -top-1 -right-2 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent"
              ></span>
            {/if}
          </span>
          <span class="text-[11px] {active === tab.page ? 'font-semibold' : ''}">{tab.label}</span>
        </span>
      </button>
    {/each}
  </div>
</nav>
