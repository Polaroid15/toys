<script lang="ts">
  import { onMount } from "svelte";
  import { hapticLight } from "../telegram.js";
  import {
    claimDailyReward,
    claimQuest,
    claimSurprise,
    fetchDailyRewards,
    fetchQuestToday,
    fetchStreakReviveStatus,
    fetchSurpriseStatus,
    reviveStreak,
    type DailyRewardsStatus,
    type QuestToday,
    type ReviveStatus,
    type SurpriseStatus,
  } from "../api.js";

  let daily = $state<DailyRewardsStatus | null>(null);
  let claiming = $state(false);
  let surprise = $state<SurpriseStatus | null>(null);
  let surpriseBusy = $state(false);
  let surpriseWon = $state<number | null>(null);
  let quest = $state<QuestToday | null>(null);
  let questBusy = $state(false);
  let questNote = $state("");
  let revive = $state<ReviveStatus | null>(null);
  let reviveBusy = $state(false);
  let reviveNote = $state("");
  let reviveDone = $state(false);
  let loading = $state(true);

  onMount(async () => {
    try {
      daily = await fetchDailyRewards();
      daily = daily.active ? daily : null;
    } catch {
      daily = null;
    }
    try {
      surprise = await fetchSurpriseStatus();
    } catch {
      surprise = null;
    }
    try {
      quest = await fetchQuestToday();
    } catch {
      quest = null;
    }
    try {
      revive = await fetchStreakReviveStatus();
    } catch {
      revive = null;
    }
    loading = false;
  });

  async function claimDaily() {
    if (claiming || daily?.claimedToday) return;
    claiming = true;
    try {
      await claimDailyReward();
      hapticLight();
      const d = await fetchDailyRewards();
      daily = d.active ? d : null;
    } catch {
      daily = null;
    } finally {
      claiming = false;
    }
  }

  async function claimSurpriseNow() {
    if (surpriseBusy || surprise?.claimedToday) return;
    surpriseBusy = true;
    try {
      const res = await claimSurprise();
      surpriseWon = res.amount;
      surprise = surprise ? { ...surprise, claimedToday: true } : surprise;
      hapticLight();
    } catch {
      surpriseWon = null;
    } finally {
      surpriseBusy = false;
    }
  }

  async function claimQuestNow() {
    if (questBusy || !quest) return;
    questBusy = true;
    try {
      const res = await claimQuest();
      questNote = `Награда +${res.amount}`;
      quest = quest ? { ...quest, claimed: true } : quest;
      hapticLight();
    } catch (err) {
      questNote = err instanceof Error ? err.message : "не вышло";
    } finally {
      questBusy = false;
    }
  }

  async function reviveNow() {
    if (reviveBusy || !revive) return;
    reviveBusy = true;
    try {
      const res = await reviveStreak();
      daily=await fetchDailyRewards().catch(()=>daily);
      reviveDone = true;
      reviveNote = `Серия восстановлена · ${res.streak} 🔥`;
      hapticLight();
    } catch (err) {
      reviveNote = err instanceof Error ? err.message : "не вышло";
    } finally {
      reviveBusy = false;
    }
  }
</script>

<h1 class="mb-4 text-xl font-semibold">Награды</h1>

{#if loading}
  <!-- skeleton той же высоты: экран не прыгает при загрузке -->
  <div class="flex flex-col gap-3">
    {#each [0, 1, 2, 3] as i (i)}
      <div class="h-[76px] animate-pulse rounded-2xl bg-surface"></div>
    {/each}
  </div>
{:else}
  <div class="flex flex-col gap-3">
    {#if revive?.needRevive && !reviveDone}
      <!-- Мега-CTA: воскресение стрика — главный призыв этой страницы -->
      <div class="juicy-cta mb-1 flex items-center gap-3 rounded-2xl p-4">
        <div class="text-4xl">🔥</div>
        <div class="flex-1">
          <div class="text-base font-extrabold text-white drop-shadow">Верни серию — {revive.streak}🔥</div>
          <div class="text-xs text-white/90">
            {#if reviveNote}{reviveNote}{:else}Пропустил вчера — восстанови за {revive.cost} кэпса{/if}
          </div>
        </div>
        <button
          type="button"
          class="rounded-full bg-white px-4 py-2.5 text-sm font-extrabold text-accent-strong shadow-lg
            {reviveBusy || revive.affordable === false ? 'opacity-70' : ''}"
          disabled={reviveBusy || revive.affordable === false}
          onclick={reviveNow}
        >
          {reviveBusy ? "…" : revive.affordable === false ? "Мало кэпсов" : "Вернуть!"}
        </button>
      </div>
    {/if}

    {#if surprise?.surpriseOn}
      <div class="flex items-center gap-3 rounded-2xl border border-white bg-surface p-3 shadow-card">
        <div class="text-3xl">🎁</div>
        <div class="flex-1">
          <div class="text-sm font-bold">Сюрприз дня</div>
          <div class="text-xs text-text-dim">
            {#if surpriseWon !== null}
              <span class="pop-reward inline-block font-bold text-accent">+{surpriseWon}!</span>
            {:else if surprise.claimedToday}
              Уже получен — приходи завтра
            {:else}
              Случайный бонус 1–3 кэпса, раз в сутки
            {/if}
          </div>
        </div>
        <button
          type="button"
          class="juicy-cta rounded-full px-4 py-2.5 text-sm font-extrabold text-white shadow-cta
            {surprise.claimedToday || surpriseWon !== null || surpriseBusy ? 'opacity-50 saturate-50' : ''}"
          disabled={surpriseBusy || surprise.claimedToday || surpriseWon !== null}
          onclick={claimSurpriseNow}
        >
          {surpriseBusy ? "…" : surprise.claimedToday || surpriseWon !== null ? "Завтра" : "Открыть"}
        </button>
      </div>
    {/if}

    {#if quest?.flagOn}
      <div class="flex items-center gap-3 rounded-2xl border border-white bg-surface p-3 shadow-card">
        <div class="text-3xl">🎯</div>
        <div class="flex-1">
          <div class="text-sm font-bold">Квест дня</div>
          <div class="text-xs text-text-dim">
            {#if quest.claimed}
              Забрано — приходи завтра
            {:else if questNote}
              {questNote}
            {:else}
              Поддержи игрушку в {quest.goal} разных гонках → +{quest.reward} ({quest.made}/{quest.goal})
            {/if}
          </div>
        </div>
        <button
          type="button"
          class="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg
            {quest.claimed || quest.made < quest.goal || questBusy ? 'opacity-40' : 'active:bg-brand-strong'}"
          disabled={questBusy || quest.claimed || quest.made < quest.goal}
          onclick={claimQuestNow}
        >
          {questBusy ? "…" : quest.claimed ? "Готово" : `+${quest.reward}`}
        </button>
      </div>
    {/if}

    {#if daily}
      <div class="flex items-center justify-between rounded-2xl border border-brand/40 bg-brand/10 p-3">
        <div>
          <div class="text-sm font-semibold text-brand">Награда за вход · день {(daily.streak ?? 0) + 1}</div>
          <div class="text-xs text-text-dim">
            {daily.claimedToday ? `Завтра: +${daily.nextAmount}` : `Сегодня: +${daily.nextAmount}`}
          </div>
        </div>
        <button
          type="button"
          class="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg active:bg-brand-strong {daily.claimedToday ? 'opacity-40' : ''}"
          disabled={daily.claimedToday || claiming}
          onclick={claimDaily}
        >
          {claiming ? "…" : daily.claimedToday ? "Забрано" : `+${daily.nextAmount}`}
        </button>
      </div>
    {/if}

    {#if !surprise?.surpriseOn && !quest?.flagOn && !daily}
      <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
        Награды появятся — загляни позже
      </div>
    {/if}
  </div>
{/if}

<div class="mt-6 rounded-xl border border-surface-raised bg-surface p-3 text-[11px] leading-snug text-text-dim">
  Кэпсы — игровая валюта Toys. Выдаются бесплатно, не являются Telegram Stars,
  не покупаются и не выводятся. Игра для лиц 18+.
  <a class="text-brand underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">Соглашение</a>
</div>
