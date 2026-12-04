<script lang="ts">
  import { Trophy } from "lucide-svelte";

  // Этап 0: пустое состояние. Реальный топ из API — Этап 1 (порог 200 очков).
  const MIN_POINTS = 200;
</script>

<h1 class="mb-4 text-xl font-semibold">Лидерборд</h1>

<div class="flex flex-col items-center gap-3 rounded-2xl border border-surface-raised bg-surface p-8 text-center">
  <Trophy size={40} strokeWidth={1.25} class="text-brand" />
  <p class="text-sm text-text-dim">
    Пока никто не набрал {MIN_POINTS} очков.
    Сделай первую ставку — и стань первым в таблице!
  </p>
</div>
