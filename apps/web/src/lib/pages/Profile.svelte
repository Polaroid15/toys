<script lang="ts">
  import { onMount } from "svelte";
  import { Gift, UserRound } from "lucide-svelte";
  import { fetchMe, setReminders, updateUsername, ApiError } from "../api.js";
  import { DARK_THEME_UNLOCK_ROUNDS, isDarkThemeEnabled, setDarkThemeEnabled } from "../themeClient.js";
  import { navigate } from "../router.js";
  import { hapticLight } from "../telegram.js";
  import type { MeResponse } from "@toys/shared";

  let me = $state<MeResponse | null>(null);
  let remindersOn = $state(false);
  // Тёмная тема — разблокируемая награда: 10 раундов
  let darkUnlocked = $state(false);
  let darkOn = $state(false);
  let roundsPlayed = $state(0);
  let name = $state("");
  let saving = $state(false);
  let message = $state("");
  let error = $state("");

  onMount(async () => {
    try {
      me = await fetchMe();
      remindersOn = me.remindersEnabled;
      roundsPlayed = me.roundsPlayed;
      darkUnlocked = me.roundsPlayed >= DARK_THEME_UNLOCK_ROUNDS;
      darkOn = isDarkThemeEnabled();
      name = me.username ?? "";
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
    }
  });

  function toggleDark(on: boolean): void {
    if (!darkUnlocked) return;
    darkOn = on;
    setDarkThemeEnabled(on);
    hapticLight();
  }

  async function toggleReminders() {
    const next = !remindersOn;
    try {
      await setReminders(next);
      remindersOn = next;
    } catch {
      remindersOn = !next;
    }
  }

  async function save() {
    if (!me || saving || name.trim().length < 2) {
      return;
    }
    saving = true;
    message = "";
    try {
      await updateUsername(name.trim());
      me = { ...me, username: name.trim() };
      message = "Сохранено";
      setTimeout(() => (message = ""), 2000);
    } catch (err) {
      message = err instanceof Error ? err.message : "ошибка";
    } finally {
      saving = false;
    }
  }
</script>

{#if error}
  <p class="text-sm text-red-400">{error}</p>
{:else if !me}
  <div class="h-40 animate-pulse rounded-2xl bg-surface"></div>
{:else}
  <div class="flex flex-col gap-3">
    <div class="flex items-center gap-3 rounded-2xl border border-surface-raised bg-surface p-4">
      <div class="flex h-12 w-12 items-center justify-center rounded-full bg-brand/15 text-brand">
        <UserRound size={24} strokeWidth={1.5} />
      </div>
      <div>
        <div class="font-medium">{me.username ?? "Игрок"}</div>
        <div class="text-xs text-text-dim">
          {me.totalPoints} очков · {me.roundsPlayed} раундов · лучший приз {me.bestPrize}
        </div>
      </div>
    </div>

    <div class="rounded-2xl border border-surface-raised bg-surface p-4">
      <label class="flex flex-col gap-1.5">
        <span class="text-xs text-text-dim">Имя — любое, меняй когда хочешь</span>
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
        disabled={saving || name.trim().length < 2}
        class="mt-3 w-full rounded-full bg-brand py-2.5 text-sm font-semibold text-bg
          {saving || name.trim().length < 2 ? 'opacity-40' : 'active:bg-brand-strong'}"
      >
        {message || "Сохранить"}
      </button>
    </div>

    <div class="flex flex-col gap-3">
      <button
        type="button"
        class="flex w-full items-center justify-between rounded-2xl border border-surface-raised bg-surface p-4"
        onclick={() => navigate("/profile/referrals")}
      >
        <span class="text-sm">Рефералы</span>
        <Gift size={16} strokeWidth={1.5} class="text-brand" />
      </button>

      <div class="flex w-full items-center justify-between rounded-2xl border border-surface-raised bg-surface p-4 {darkUnlocked ? '' : 'opacity-60'}">
      <div>
        <div class="text-sm">🌙 Тёмная тема {darkUnlocked ? "" : `· откроется после 10 раундов (${Math.min(roundsPlayed, 10)}/10)`}</div>
        <div class="text-xs text-text-dim">{darkUnlocked ? "Награда за упорство — стиль ночной гонки" : "Продолжай играть — и ночной стиль твой"}</div>
      </div>
      {#if darkUnlocked}
        <button
          type="button"
          class="relative h-6 w-11 shrink-0 rounded-full transition-colors {darkOn ? 'bg-brand' : 'bg-surface-raised'}"
          onclick={() => toggleDark(!darkOn)}
          aria-label="Тёмная тема"
        >
          <span class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all {darkOn ? 'left-[22px]' : 'left-0.5'}"></span>
        </button>
      {:else}
        <span class="text-sm text-text-dim">🔒</span>
      {/if}
    </div>

    <div class="flex w-full items-center justify-between rounded-2xl border border-surface-raised bg-surface p-4">
        <div>
          <div class="text-sm">Напоминания</div>
          <div class="text-xs text-text-dim">Стрик под угрозой, квесты, сюрпризы</div>
        </div>
        <button
          type="button"
          class="relative h-6 w-11 shrink-0 rounded-full transition-colors {remindersOn ? 'bg-brand' : 'bg-surface-raised'}"
          onclick={toggleReminders}
          aria-label="Напоминания"
        >
          <span class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all {remindersOn ? 'left-[22px]' : 'left-0.5'}"></span>
        </button>
      </div>
    </div>

    <div class="rounded-xl border border-surface-raised bg-surface p-3 text-[11px] leading-snug text-text-dim">
      Кэпсы — игровая валюта Toys. Выдаются бесплатно, не являются Telegram Stars,
      не покупаются и не выводятся. Игра для лиц 18+.
      <a class="text-brand underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">Соглашение</a>
    </div>
  </div>
{/if}
