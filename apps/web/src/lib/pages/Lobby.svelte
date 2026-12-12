<script lang="ts">
  import { onMount } from "svelte";
  import { Users } from "lucide-svelte";
  import {
  claimQuest,
  claimSurprise,
  fetchGames,
  fetchDailyRewards,
  claimDailyReward,
  fetchQuestToday,
  fetchStreakReviveStatus,
  fetchSurpriseStatus,
  reviveStreak,
} from "../api.js";
  import { navigate } from "../router.js";
  import { hapticLight } from "../telegram.js";
  import type { GameDto } from "@toys/shared";
import type { QuestToday, ReviveStatus, SurpriseStatus } from "../api.js";

  const TINTS = ["#2fa8b5", "#ff8a5c", "#ffc24b", "#b8a7e2"];
  // бейдж режима варианта: easy — ротация, norm — подиум, rich — классика (приз крупнее)
  const MODE_BADGE: Record<GameDto["mode"], { label: string; hint: string; cls: string }> = {
    easy: { label: "EASY", hint: "угадать проще", cls: "bg-leaf text-white" },
    norm: { label: "NORM", hint: "приз у тройки лидеров", cls: "bg-sunny text-text" },
    rich: { label: "RICH", hint: "приз крупнее", cls: "bg-accent text-white" },
  };
  import type { DailyRewardsStatus } from "../api.js";

  let games: GameDto[] | null = $state(null);
  let error = $state("");
  let daily = $state<DailyRewardsStatus | null>(null);
  let claiming = $state(false);
  // Сюрприз дня: сочная кнопка в лобби, случайный бонус раз в сутки
  let surprise = $state<SurpriseStatus | null>(null);
  let surpriseBusy = $state(false);
  let surpriseWon = $state<number | null>(null);
  // Квест дня + воскресение стрика
  let quest = $state<QuestToday | null>(null);
  let questBusy = $state(false);
  let questNote = $state("");
  let revive = $state<ReviveStatus | null>(null);
  let reviveBusy = $state(false);
  let reviveNote = $state("");
  let reviveDone = $state(false);

  onMount(async () => {
    try {
      games = await fetchGames();
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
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
    try {
      const d = await fetchDailyRewards();
      daily = d.active ? d : null;
    } catch {
      daily = null;
    }
  });

  async function claimQuestNow() {
    if (questBusy || !quest) return;
    questBusy = true;
    try {
      const res = await claimQuest();
      questNote = `+${res.amount} кэпсов!`;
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
      reviveDone = true;
      reviveNote = `Стрик восстановлен: ${res.streak} 🔥`;
      hapticLight();
    } catch (err) {
      reviveNote = err instanceof Error ? err.message : "не вышло";
    } finally {
      reviveBusy = false;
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

  async function claim() {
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
</script>

<h1 class="mb-4 text-xl font-semibold">Игра</h1>

{#if revive?.needRevive && !reviveDone}
  <!-- Мега-CTA: воскресение стрика — единственный CTA с полным эффектом -->
  <div class="juicy-cta mb-4 flex items-center gap-3 rounded-2xl p-4">
    <div class="text-4xl">🔥</div>
    <div class="flex-1">
      <div class="text-base font-extrabold text-white drop-shadow">Верни стрик — {revive.streak}🔥</div>
      <div class="text-xs text-white/90">
        {#if reviveNote}{reviveNote}{:else}Пропустил вчера — восстанови за {revive.cost} кэпсов{/if}
      </div>
    </div>
    <button
      type="button"
      class="rounded-full bg-white px-4 py-2.5 text-sm font-extrabold text-accent-strong shadow-lg
        {reviveBusy || revive.affordable === false ? 'opacity-70' : ''}"
      disabled={reviveBusy}
      onclick={reviveNow}
    >
      {reviveBusy ? "…" : revive.affordable === false ? "Мало кэпсов" : "Вернуть!"}
    </button>
  </div>
{/if}

{#if quest?.flagOn}
  <div class="mb-4 flex items-center gap-3 rounded-2xl border border-white bg-surface p-3 shadow-card">
    <div class="text-3xl">🎯</div>
    <div class="flex-1">
      <div class="text-sm font-bold">Квест дня</div>
      <div class="text-xs text-text-dim">
        {#if quest.claimed}
          Забрано — приходи завтра
        {:else if questNote}
          {questNote}
        {:else}
          Сделай {quest.goal} прогноза → +{quest.reward} кэпсов ({quest.made}/{quest.goal})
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

{#if surprise?.surpriseOn}
  <div class="mb-4 flex items-center gap-3 rounded-2xl border border-white bg-surface p-3 shadow-card">
    <div class="text-3xl">🎁</div>
    <div class="flex-1">
      <div class="text-sm font-bold">Сюрприз дня</div>
      <div class="text-xs text-text-dim">
        {#if surpriseWon !== null}
          <span class="pop-reward inline-block font-bold text-accent">+{surpriseWon} кэпсов!</span>
        {:else if surprise.claimedToday}
          Уже получен — приходи завтра
        {:else}
          Случайный бонус 25–150 кэпсов, раз в сутки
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

{#if daily}
  <div class="mb-4 flex items-center justify-between rounded-2xl border border-brand/40 bg-brand/10 p-3">
    <div>
      <div class="text-sm font-semibold text-brand">Награда за вход · день {(daily.streak ?? 0) + 1}</div>
      <div class="text-xs text-text-dim">
        {daily.claimedToday ? `Завтра: +${daily.nextAmount} кэпсов` : `Сегодня: +${daily.nextAmount} кэпсов`}
      </div>
    </div>
    <button
      type="button"
      class="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg active:bg-brand-strong {daily.claimedToday ? 'opacity-40' : ''}"
      disabled={daily.claimedToday || claiming}
      onclick={claim}
    >
      {claiming ? "…" : daily.claimedToday ? "Забрано" : `+${daily.nextAmount}`}
    </button>
  </div>
{/if}

{#if error}
  <p class="text-sm text-red-400">{error}</p>
{:else if !games}
  <div class="flex flex-col gap-3">
    {#each [0, 1, 2] as i (i)}
      <div class="h-20 animate-pulse rounded-2xl bg-surface" />
    {/each}
  </div>
{:else}
  <div class="flex flex-col gap-3">
    {#each games as game, gi (game.id)}
      <button
        type="button"
        class="w-full overflow-hidden rounded-[28px] border border-white bg-surface text-left shadow-card transition-transform active:scale-[0.98]"
        onclick={() => navigate(`/game/${game.slug}`)}
      >
        <div class="flex justify-center -space-x-2.5 px-4 pt-4">
          {#each game.previewToys.slice(0, 5) as url, mi (url)}
            <img
              src={url}
              alt=""
              class="h-12 w-12 rounded-full border-[3px] border-white object-contain shadow-sm"
              style="background: {TINTS[(gi + mi) % TINTS.length]}26"
            />
          {/each}
        </div>
        <div class="flex items-center gap-3 px-5 pb-4 pt-2">
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <span class="text-lg font-extrabold leading-tight">{game.title}</span>
              <span class="pop-in rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide {MODE_BADGE[game.mode].cls}">
                {MODE_BADGE[game.mode].label}
              </span>
            </div>
            <div class="mt-0.5 text-xs text-text-dim">{MODE_BADGE[game.mode].hint}</div>
            <div class="mt-0.5 flex items-center gap-1 text-xs text-text-dim">
              <Users size={12} strokeWidth={1.5} />
              {game.ccu} играют сейчас
            </div>
          </div>
          <span class="rounded-full bg-accent px-4 py-1.5 text-sm font-bold text-white shadow-cta">Погнали</span>
        </div>
      </button>
    {/each}
    {#if games.length === 0}
      <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
        Пока нет активных вариантов — загляни позже.
      </div>
    {/if}
  </div>
{/if}
