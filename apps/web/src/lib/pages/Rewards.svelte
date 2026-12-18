<script lang="ts">
  import { caps } from "../counts.js";
  import { BadgeCheck, Check, Flame, Gift, Target } from "lucide-svelte";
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
  let failed = $state(false);
  let loading = $state(true);

  onMount(async () => {
    try {
      daily = await fetchDailyRewards();
      daily = daily.active ? daily : null;
    } catch {
      failed = true;
    }
    try {
      surprise = await fetchSurpriseStatus();
    } catch {
      failed = true;
    }
    try {
      quest = await fetchQuestToday();
    } catch {
      failed = true;
    }
    try {
      revive = await fetchStreakReviveStatus();
    } catch {
      failed = true;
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
      failed = true;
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
      failed = true;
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
      reviveNote = `Серия восстановлена · ${res.streak}`;
      hapticLight();
    } catch (err) {
      reviveNote = err instanceof Error ? err.message : "не вышло";
    } finally {
      reviveBusy = false;
    }
  }
</script>

<h1 class="club-title">Награды</h1>
{#if loading}
  <p role="status">Проверяем награды…</p>
{:else}
  {#if revive?.needRevive && !reviveDone}
    <div class="club-sheet club-row">
      <Flame/><span>Вернуть серию за {caps(revive.cost)}<small>Дней подряд · {revive.streak}</small></span>
      <button class="club-action" disabled={reviveBusy || revive.affordable === false} onclick={reviveNow}>
        {reviveBusy ? "…" : revive.affordable === false ? "Мало кэпсов" : "Вернуть"}
      </button>
    </div>
  {/if}
  {#if reviveNote}<p role="status">{reviveNote}</p>{/if}
  {#if daily}
    {@const ladder=daily.ladder ?? []}
    {@const day=Math.max(1,(daily.streak ?? 0)+(daily.claimedToday?0:1))}
    {@const offset=ladder.length ? (day-1)%ladder.length : 0}
    <section class="club-print">
      <h2 class="club-strip">Серия входов · день {day}</h2>
      <div class="stamps">
        {#each ladder as amount,i}
          {@const done=i<offset || (i===offset && daily.claimedToday)}
          <div class:done class:today={i===offset} aria-label="День {day-offset+i}, +{amount}{done?', получено':''}">
            {#if done}<Check size={20} strokeWidth={4}/>{:else}+{amount}{/if}
          </div>
        {/each}
      </div>
      <div class="club-row">
        {#if daily.claimedToday}
          <BadgeCheck/><span>Сегодня получено<small>Завтра +{daily.nextAmount}</small></span>
        {:else}
          <span>Забирай награду каждый день</span>
          <button class="club-action" disabled={claiming} onclick={claimDaily}>{claiming?"Получаем…":"Забрать +"+daily.nextAmount}</button>
        {/if}
      </div>
    </section>
  {/if}
  {#if quest?.flagOn || surprise?.surpriseOn}
    <section class="club-sheet">
      {#if quest?.flagOn}
        <div class="club-row">
          <Target/>
          <span>Задание дня · +{quest.reward}
            <small>{questNote || (quest.claimed ? "Награда получена" : "Выбери фишку в разных гонках · "+quest.made+" из "+quest.goal)}</small>
            <progress class="club-progress" aria-label="Прогресс задания" value={quest.made} max={quest.goal}></progress>
          </span>
          {#if quest.claimed}<BadgeCheck/>
          {:else if quest.made < quest.goal}<a class="club-action" href="#/game">К гонкам</a>
          {:else}<button class="club-action" disabled={questBusy} onclick={claimQuestNow}>{questBusy?"…":"Забрать +"+quest.reward}</button>{/if}
        </div>
      {/if}
      {#if surprise?.surpriseOn}
        <div class="club-row">
          <Gift/><span>Сюрприз дня
            <small>{surpriseWon!==null?"Получено +"+surpriseWon:surprise.claimedToday?"Следующий сюрприз завтра":"От 1 до 3 кэпсов раз в день"}</small>
          </span>
          {#if surprise.claimedToday}<BadgeCheck/>
          {:else}<button class="club-action" disabled={surpriseBusy} onclick={claimSurpriseNow}>{surpriseBusy?"…":"Открыть"}</button>{/if}
        </div>
      {/if}
    </section>
  {:else if !daily && !failed && !revive?.needRevive}
    <p>Пока нет доступных наград. Загляни позже.</p>
  {/if}
  {#if failed}<p role="alert">Не удалось обновить часть наград. Открой раздел ещё раз.</p>{/if}
{/if}
<p class="club-note mt-5">Кэпсы — бесплатная игровая валюта Toys. Это не Telegram Stars. Кэпсы нельзя купить или вывести. Игра для лиц 18+. <a class="underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">Соглашение</a></p>

<style>
  .stamps{display:grid;grid-template-columns:repeat(auto-fit,minmax(30px,1fr));gap:5px;padding:20px 10px;background:var(--color-primary);border-bottom:2px dashed}
  .stamps div{display:grid;place-items:center;min-height:44px;background:#fffdf6;border:1px dashed;border-radius:4px;font-weight:850;font-size:14px}
  .stamps .today{background:#ffcf56;border:2px solid;transform:rotate(-6deg);box-shadow:0 3px}
  .stamps .done{background:var(--ink);color:#fffdf6;box-shadow:none}
  progress{margin-top:6px}
</style>
