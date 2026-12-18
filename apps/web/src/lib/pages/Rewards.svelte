<script lang="ts">
  import ClubMedals from "../components/ClubMedals.svelte";
  import { caps } from "../counts.js";
  import { BadgeCheck, Check, Flame, Gift, Target, Info, X } from "lucide-svelte";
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

  let rules:HTMLDialogElement;
  let received=$state<number>();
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
      const result=await claimDailyReward();
      received=result.amount;
      if(daily)daily={...daily,claimedToday:true,streak:result.streak,nextAmount:daily.ladder?.[result.streak%(daily.ladder?.length || 1)]};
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
      questNote = `Награда +${caps(res.amount)}`;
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

<header>
  <h1 class="club-title">Награды</h1>
  <button aria-label="Как получать награды?" aria-haspopup="dialog" onclick={()=>rules.showModal()}><Info size={22}/></button>
</header>
<dialog bind:this={rules} aria-labelledby="rules-title">
  <header>
    <h2 id="rules-title">Как получать награды</h2>
    <button aria-label="Закрыть правила" onclick={()=>rules.close()}><X/></button>
  </header>
  <h3>Серия входов</h3>
  <p>Числа со знаком «+» показывают, сколько кэпсов ты получишь за каждый день. Например, +2 означает 2 кэпса. Их можно потратить на поддержку фишек до старта.</p>
  <p>Каждый день нажимай «Забрать» до 00:00 UTC. Галочка отмечает полученную награду. После последней ячейки суммы повторяются, а серия продолжается.</p>
  <p>Если пропустишь день, серия начнётся заново. Если доступно восстановление, воспользуйся им до получения новой награды.</p>
  <h3>Задание и сюрприз</h3>
  <p>В задании учитываются разные гонки, где ты поддержал фишку кэпсами. Личный прогноз и выбор на трибуне не засчитываются. Сюрприз можно открыть раз в день.</p>
  <h3>Значки гонщика</h3>
  <p>Считаются и прошлые финиши из альбома. В «Подиуме» засчитываются все три призёра. Нажми на значок, чтобы перейти к цели или увидеть его в профиле. За значки кэпсы не начисляются.</p>
  <button class="club-action w-full mt-4" onclick={()=>rules.close()}>Понятно</button>
</dialog>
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
      <p class="units">Кэпсы по дням</p>
      <div class="stamps">
        {#each ladder as amount,i}
          {@const done=i<offset || (i===offset && daily.claimedToday)}
          <div class:done class:today={i===offset} role="img" aria-label="День {day-offset+i}, +{caps(amount)}{done?', получено':''}">
            {#if done}<Check size={15} strokeWidth={4}/><small>+{amount}</small>{:else}+{amount}{/if}
          </div>
        {/each}
      </div>
      <div class="club-row">
        {#if daily.claimedToday}
          <BadgeCheck/><span>Сегодня получено{received!==undefined?" +"+caps(received):""}<small>{daily.nextAmount!==undefined?"Завтра +"+caps(daily.nextAmount):"Следующая награда завтра"}</small></span>
        {:else}
          <span>Сегодня +{caps(daily.nextAmount ?? 0)}<small>Забирай каждый день</small></span>
          <button class="club-action" disabled={claiming} onclick={claimDaily}>{claiming?"Получаем…":"Забрать"}</button>
        {/if}
      </div>
    </section>
  {/if}
  {#if quest?.flagOn || surprise?.surpriseOn}
    <section class="club-sheet">
      {#if quest?.flagOn}
        <div class="club-row">
          <Target/>
          <span>Задание дня <span class="whitespace-nowrap">+{caps(quest.reward)}</span>
            <small>{questNote || (quest.claimed ? "Награда получена" : "Поддержи фишку кэпсами в разных гонках · "+quest.made+" из "+quest.goal)}</small>
            <progress class="club-progress" aria-label="Прогресс задания" value={quest.made} max={quest.goal}></progress>
          </span>
          {#if quest.claimed}<BadgeCheck/>
          {:else if quest.made < quest.goal}<a class="club-action" href="#/game">К гонкам</a>
          {:else}<button class="club-action" disabled={questBusy} onclick={claimQuestNow}>{questBusy?"…":"Забрать"}</button>{/if}
        </div>
      {/if}
      {#if surprise?.surpriseOn}
        <div class="club-row">
          <Gift/><span>Сюрприз дня
            <small>{surpriseWon!==null?"Получено +"+caps(surpriseWon):surprise.claimedToday?"Следующий сюрприз завтра":"От 1 до 3 кэпсов раз в день"}</small>
          </span>
          {#if surprise.claimedToday}<BadgeCheck/>
          {:else}<button class="club-action" disabled={surpriseBusy} onclick={claimSurpriseNow}>{surpriseBusy?"…":"Открыть"}</button>{/if}
        </div>
      {/if}
    </section>
  {:else if !daily && !failed && !revive?.needRevive}
    <p>Ежедневные награды пока недоступны.</p>
  {/if}
  {#if failed}<p role="alert">Не удалось обновить часть наград. Открой раздел ещё раз.</p>{/if}
{/if}
<ClubMedals/>
<p class="club-note mt-5">Кэпсы — бесплатная игровая валюта Toys. Это не Telegram Stars. Кэпсы нельзя купить или вывести. Игра для лиц 18+. <a class="underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">Соглашение</a></p>

<style>
  header{display:flex;align-items:center;justify-content:space-between;gap:6px}
  header button{width:44px;height:44px;display:grid;place-items:center;flex:none}
  dialog{position:fixed;inset:0;margin:auto;width:min(92vw,390px);max-height:85dvh;border:2px solid;border-radius:10px;box-shadow:0 4px;padding:12px 16px 18px;font-size:14px;background:#fffdf6;color:#193444}
  dialog::backdrop{background:#102636ad}
  dialog h2{font:850 16px var(--font-display)}
  dialog h3{margin:12px 0 4px;font-weight:850}
  dialog p+p{margin-top:8px}
  .units{font-size:13px;font-weight:800;background:var(--color-primary);padding:10px 10px 0}
  .stamps{display:grid;grid-template-columns:repeat(auto-fit,minmax(30px,1fr));gap:5px;padding:10px 10px 16px;background:var(--color-primary);border-bottom:2px dashed}
  .stamps div{display:grid;place-items:center;min-height:44px;background:#fffdf6;border:1px dashed;border-radius:4px;font-weight:850;font-size:14px}
  .stamps .today{background:#ffcf56;border:2px solid;transform:rotate(-6deg);box-shadow:0 3px}
  .stamps .done{background:var(--ink);color:#fffdf6;box-shadow:none}
  progress{margin-top:6px}
</style>
