<script lang="ts">
  // Этап 0: заглушка лобби. Реальные варианты из API — Этап 1.
  const variants = [
    { slug: "fruits", title: "Фрукты", comingSoon: false },
    { slug: "animals", title: "Зверушки", comingSoon: false },
    { slug: "shapes", title: "Фигуры", comingSoon: false },
    { slug: "neuralogo", title: "Нейронки", comingSoon: true },
  ];
</script>

<h1 class="mb-4 text-xl font-semibold">Игра</h1>

<div class="flex flex-col gap-3">
  {#each variants as v (v.slug)}
    <button
      type="button"
      disabled={v.comingSoon}
      class="rounded-2xl border border-surface-raised bg-surface p-4 text-left transition-colors
        {v.comingSoon ? 'opacity-50' : 'active:bg-surface-raised'}"
    >
      <div class="flex items-center justify-between">
        <span class="font-medium">{v.title}</span>
        {#if v.comingSoon}
          <span class="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] tracking-wide text-brand">SOON</span>
        {:else}
          <span class="text-xs text-text-dim">играть →</span>
        {/if}
      </div>
    </button>
  {/each}
</div>
