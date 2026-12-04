<script lang="ts">
  import { UserRound } from "lucide-svelte";

  let name = $state("");
  let saved = $state(false);

  function save() {
    // Этап 0: локально. Серверная валидация + rate-limit 1/24ч — Этап 1.
    saved = true;
    setTimeout(() => (saved = false), 2000);
  }
</script>

<h1 class="mb-4 text-xl font-semibold">Профиль</h1>

<div class="flex flex-col gap-4">
  <div class="flex items-center gap-3 rounded-2xl border border-surface-raised bg-surface p-4">
    <div class="flex h-12 w-12 items-center justify-center rounded-full bg-brand/15 text-brand">
      <UserRound size={24} strokeWidth={1.5} />
    </div>
    <div>
      <div class="font-medium">{name.trim() || "Игрок"}</div>
      <div class="text-xs text-text-dim">0 очков · 0 раундов</div>
    </div>
  </div>

  <label class="flex flex-col gap-1.5 rounded-2xl border border-surface-raised bg-surface p-4">
    <span class="text-xs text-text-dim">Имя</span>
    <input
      class="bg-transparent outline-none placeholder:text-text-dim"
      placeholder="Как тебя звать?"
      bind:value={name}
      maxlength={32}
    />
  </label>

  <button
    type="button"
    onclick={save}
    disabled={name.trim().length < 2}
    class="rounded-full bg-brand px-4 py-2.5 text-sm font-medium text-bg
      {name.trim().length < 2 ? 'opacity-40' : 'active:bg-brand-strong'}"
  >
    {saved ? "Сохранено ✓" : "Сохранить"}
  </button>

  <div class="flex items-center justify-between rounded-2xl border border-surface-raised bg-surface p-4 opacity-50">
    <span class="text-sm">Рефералы</span>
    <span class="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] tracking-wide text-brand">SOON</span>
  </div>
</div>
