<script lang="ts">
  import {winter} from "./lib/winter.js";
  import { onMount } from "svelte";
  import { navigate, onRouteChange, parseHash, tabOf, type Route } from "./lib/router.js";
  import { hapticLight } from "./lib/telegram.js";
  import {
  readConsent,chooseAnalytics,countScreen,
  acceptLegal,
  fetchDailyRewards,
  fetchQuestToday,
  fetchStreakReviveStatus,
  fetchSurpriseStatus,
  ensureAuth,
  fetchLegalStatus,

  fetchMe,
  fetchTheme,
  fetchFeaturesActive,
  claimGift,
} from "./lib/api.js";
  import { applyCurrentTheme, DARK_THEME_UNLOCK_ROUNDS, isDarkThemeEnabled } from "./lib/themeClient.js";
  import type { Theme } from "@toys/shared";
  import TabBar from "./lib/components/TabBar.svelte";
  import {BookOpen} from "lucide-svelte";
  import Album from "./lib/components/Album.svelte";
  import Lobby from "./lib/pages/Lobby.svelte";
  import Rewards from "./lib/pages/Rewards.svelte";
  import GameScreen from "./lib/pages/GameScreen.svelte";
  import Leaderboard from "./lib/pages/Leaderboard.svelte";
  import Shop from "./lib/pages/Shop.svelte";
  import Profile from "./lib/pages/Profile.svelte";
  import Referrals from "./lib/pages/Referrals.svelte";

  let route: Route = $state(parseHash());
  const racing=$derived(route.page==="game" || route.page==="game-detail");
  let authState: "loading" | "ok" | "error" = $state("loading");
  let termsNeed = $state(false);
  let termsVersion = $state("1.0");
  let termsAge = $state(false);
  let consent=$state<boolean|null|undefined>();
  let saving=$state(false);
  let failed=$state(false);
  async function loadConsent(){
    failed=false;
    try{consent=await readConsent();if(route.page!=="album")countScreen(route.page);}
    catch{failed=true;}
  }
  async function selectConsent(enabled:boolean){
    saving=true;
    failed=false;
    try{consent=await chooseAnalytics(enabled);}
    catch{failed=true;}
    finally{saving=false;}
  }
  let termsBusy = $state(false);
  // Точка на «Наградах»: есть что забрать (сюрприз/квест/вход/стрик)
  let rewardPoint = $state(false);
  let rewardPointAt = 0;

  async function refreshRewardPoint(): Promise<void> {
    const now = Date.now();
    if (now - rewardPointAt < 15_000) return;
    rewardPointAt = now;
    try {
      const [surprise, quest, revive, daily] = await Promise.all([
        fetchSurpriseStatus(),
        fetchQuestToday(),
        fetchStreakReviveStatus(),
        fetchDailyRewards(),
      ]);
      rewardPoint =
        surprise.claimedToday === false ||
        (quest.made >= quest.goal && !quest.claimed) ||
        revive.needRevive ||
        (daily.active && !daily.claimedToday);
    } catch {
      /* статус не критичен */
    }
  }
  let authError = $state("");
  let activeEventCode: string | null = $state(null);
  let gift = $state<{ active: boolean; amount: number } | null>(null);
  let giftBusy = $state(false);
  let giftMessage = $state("");

  onMount(async () => {
    try {
      await ensureAuth();
      const legal=await fetchLegalStatus();
      termsVersion=legal.version;
      termsNeed=legal.needAccept;
      authState="ok";
      if(!termsNeed)void loadConsent();
      void refreshRewardPoint();
      try {
        const t = await fetchTheme();
        activeEventCode = t.activeEvent;
        // ивентовая тема поверх; иначе светлая база / тёмная награда (toggle в Профиле)
        if (isDarkThemeEnabled() && (await fetchMe()).roundsPlayed < DARK_THEME_UNLOCK_ROUNDS) {
          localStorage.removeItem("theme_dark");
        }
        applyCurrentTheme(t.activeEvent ? t.theme : null);
      } catch {
        /* тема не критична */
      }
      try {
        const f = await fetchFeaturesActive();
        gift = { active: f.gift.active, amount: f.gift.amount };
      } catch {
        gift = null;
      }
    } catch (err) {
      authError = err instanceof Error ? err.message : "auth failed";
      authState = "error";
    }
  });


  async function acceptTerms() {
    if (termsBusy || !termsAge) return;
    termsBusy = true;
    try {
      await acceptLegal(termsVersion);
      termsNeed = false;
      void loadConsent();
    } finally {
      termsBusy = false;
    }
  }

  async function claim() {
    if (giftBusy) {
      return;
    }
    giftBusy = true;
    try {
      const res = await claimGift();
      giftMessage = `Подарок +${res.amount}!`;
      gift = gift ? { ...gift, active: false } : null;
      hapticLight();
    } catch (err) {
      giftMessage = err instanceof Error ? err.message : "ошибка";
      gift = null;
    } finally {
      giftBusy = false;
      setTimeout(() => (giftMessage = ""), 3000);
    }
  }

  onRouteChange((r) => {
    if(route.page==="album" || r.page==="album")window.scrollTo(0,0);
    route = r;
    if(authState==="ok"&&!termsNeed&&r.page!=="album")countScreen(r.page);
    void refreshRewardPoint();
  });
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-md flex-col" class:snowy={winter} class:racing>
  {#if winter}
    <div class="valley" aria-hidden="true"></div>
  {/if}
  {#if authState === "loading"}
    <div class="flex flex-1 items-center justify-center">
      <div class="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" ></div>
    </div>
  {:else if authState === "error"}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <p class="text-sm text-text-dim">{authError}</p>
      <button
        type="button"
        class="rounded-full bg-brand px-4 py-2 text-sm font-medium text-bg"
        onclick={() => window.location.reload()}
      >
        Повторить
      </button>
    </div>
  {:else}
    {#if termsNeed}
      <!-- Юридический акцепт: блокирует игру до подтверждения (docs/legal/terms-ru.md) -->
      <div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
        <div class="w-full max-w-sm rounded-2xl border border-surface-raised bg-surface p-5 pop-in">
          <div class="text-lg font-bold">Прежде чем играть</div>
          <ul class="mt-3 space-y-2 text-sm text-text-dim">
            <li>🎮 Toys — бесплатная развлекательная игра</li>
            <li>⭐ Кэпсы — игровая валюта: выдаются бесплатно, не покупаются, не выводятся и не связаны с Telegram Stars</li>
            <li>🔞 Игра для лиц 18 лет и старше</li>
            <li>Статистика экранов добровольна. Настройка доступна в профиле.</li>
            <li>🔒 Обрабатываем твой Telegram ID и имя — <a class="text-brand underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">Пользовательское соглашение</a></li>
          </ul>
          <label class="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" bind:checked={termsAge} class="mt-0.5 h-4 w-4" />
            Мне 18 лет и старше; принимаю условия <a class="text-brand underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">соглашения</a>
          </label>
          <button
            type="button"
            class="mt-3 w-full rounded-full bg-brand py-2.5 text-sm font-semibold text-bg disabled:opacity-40"
            disabled={!termsAge || termsBusy}
            onclick={acceptTerms}
          >
            {termsBusy ? "Секунду…" : "Принимаю и играю"}
          </button>
        </div>
      </div>
    {:else}
    {#if winter}
      <div class="festoon" aria-hidden="true">
        {#each ["#ff795f","#ffdb69","#7fe2d4","#fff9e0","#ff8c76","#ffdb69","#82d9d4","#fffcdb","#ff7966","#ffe372","#7ddbcc"] as color,i}
          <i style:--paint={color} style:--sag={Math.sin(i*Math.PI/10)*10+"px"}></i>
        {/each}
      </div>
    {/if}
    {#if route.page==="album"}
      <Album slug={route.slug}/>
    {:else}
    <div class="flex-1 px-4 pt-4 pb-24">
      <div class="brandline">
        <div class="masthead">Гонки фишек</div>
        <a class="bookmark" href={route.page==="game-detail"?"#/album/"+route.slug:"#/album"}><BookOpen size={16}/> Альбом</a>
      </div>
      {#if route.page!=="game-detail"}{@render notices()}{/if}
      {#if route.page === "game"}
        <Lobby />
      {:else if route.page === "rewards"}
        <Rewards />
      {:else if route.page === "game-detail"}
        <!-- key по slug: при переходе между играми экран пересоздаётся
             (свежий board-запрос и подпись на комнату), иначе колонны застывают -->
        {#key route.slug}
          <GameScreen slug={route.slug} />
        {/key}
        {@render notices()}
      {:else if route.page === "leaderboard"}
        <Leaderboard />
      {:else if route.page === "shop"}
        <Shop />
      {:else if route.page === "referrals"}
        <Referrals />
      {:else}
        <Profile />
        <section class="club-sheet my-4 p-4 text-sm">
          <h2 class="masthead">Статистика игры</h2>
          <p>Поможешь понять, какие экраны открывают и сколько финишей смотрят? Это добровольно и не влияет на игру.</p>
          <p class="my-2">Сохраняем твой выбор в профиле. В статистике только дата, название экрана или финиш и общий счётчик за день. Храним текущий день и 30 предыдущих. После отключения новые события не считаем, общие итоги остаются до удаления.</p>
          <p role="status">{failed?"Не удалось подтвердить настройку. Отправка на этом устройстве приостановлена.":consent===undefined?"Загрузка…":consent?"Сбор включён":"Сбор выключен"}</p>
          {#if consent===undefined && failed}
            <button class="py-3 underline" onclick={loadConsent}>Повторить</button>
          {:else if consent!==undefined}
            <div class="mt-2 grid grid-cols-2 gap-2">
              <button class="rounded-md border-2 py-3 font-bold" disabled={saving} aria-pressed={consent===true} onclick={()=>selectConsent(true)}>Разрешить</button>
              <button class="rounded-md border-2 py-3 font-bold" disabled={saving} aria-pressed={consent===false} onclick={()=>selectConsent(false)}>{consent?"Отключить":"Нет, спасибо"}</button>
            </div>
          {/if}
        </section>
      {/if}
    </div>

    <TabBar
      active={tabOf(route)}
      onSelect={(tab) => navigate(`/${tab}`)}
      hasRewardPoint={rewardPoint}
    />
    {/if}
    {/if}
  {/if}
</main>


<style>
  .snowy{isolation:isolate;color:#fffdf6}
  .snowy:not(.racing) :global(:is(.club-sheet,.period,.bg-surface)){color:var(--color-text)}
  .snowy:not(.racing) :global(.flex-1 > .club-note),.snowy :global(.album > p){background:#102942eb;color:#fffdf6;padding:10px 12px;border-radius:6px}
  .snowy.racing{--color-text:#fffdf6;--color-text-dim:#d4edea;--color-brand:#93e5da;--color-surface:#17354c;--color-surface-raised:#25465c;--color-bg:#193444}
  .valley{position:fixed;inset:0;pointer-events:none;z-index:-1;background:url('/winter/valley.svg') center bottom / max(760px,115vh) auto repeat-x,linear-gradient(168deg,#102542 0%,#1d4c68 34%,#41979d 62%,#8cdadd)}
  .valley::before{content:"";position:absolute;inset:0;opacity:.5;background:url('/winter/flakes.svg') 0 0/230px 190px repeat;animation:driftSnow 24s linear infinite}
  @keyframes driftSnow{to{background-position:230px 380px}}
  .snowy .brandline .masthead{font-size:13px;font-style:normal;letter-spacing:-.02em;color:#fffcf0;margin-bottom:12px}
  .snowy .brandline .masthead::after{border-color:var(--color-primary);background:repeating-linear-gradient(90deg,#82d9d4 0 9px,transparent 9px 13px)}
  .festoon{height:28px;display:flex;position:relative;justify-content:space-around;margin:0 0 -13px;pointer-events:none;flex:none}
  .festoon::before{position:absolute;content:"";inset:-15px -0px auto;width:100%;height:28px;border-bottom:3px solid #091e30;border-radius:50%}
  .festoon i{position:relative;top:calc(2px + var(--sag));width:10px;height:14px;border:2px solid #101e2c;border-radius:50% 50% 40% 40%;background:var(--paint);box-shadow:0 0 7px color-mix(in srgb,var(--paint) 50%,transparent);rotate:-17deg}
  .festoon i:nth-child(2n){rotate:16deg}
  .festoon i::before{content:"";position:absolute;top:-5px;left:0;width:6px;height:5px;background:#091e30}
  .snowy :global(.race-track),.snowy :global(details.bg-surface),.snowy :global(.rounded-2xl.bg-surface){border-color:#0f273c;box-shadow:0 3px #0f273c}
  .snowy :global(details.bg-surface){background:#fffdf6;color:#193444;--color-text:#193444;--color-text-dim:#385469;--color-surface-raised:#deefed;--color-brand:#12635d}
  .snowy :global(.race-track){background:#19384e}
  .brandline{display:flex;align-items:center;gap:12px;position:sticky;top:0;z-index:20;margin:-4px 0 8px;pointer-events:none}
  .brandline .masthead{flex:1;margin:0}
  .bookmark{display:flex;align-items:center;gap:6px;min-height:34px;background:#ffcf56;color:#142d41;border:2px solid;border-radius:4px;box-shadow:0 2px #142d41;padding:0 10px;font-size:13px;font-weight:900;pointer-events:auto}
  .brandline{background:var(--color-bg);box-shadow:0 0 0 5px var(--color-bg)}
  .snowy .brandline{background:#142f49;box-shadow:0 0 0 5px #142f49}
</style>

{#snippet notices()}
      {#if activeEventCode && activeEventCode!=="new_year_2027"}
        <div class="mb-3 rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-center text-xs text-brand">
          Сезонный ивент активен: {activeEventCode} — оформление обновлено
        </div>
      {/if}
      {#if gift?.active}
        <div class="mb-3 flex items-center justify-between rounded-2xl border border-brand/40 bg-brand/10 p-3">
          <div class="text-sm">
            <div class="font-semibold text-brand">Подарок дня</div>
            <div class="text-xs text-text-dim">+{gift.amount} к балансу</div>
          </div>
          <button
            type="button"
            class="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg active:bg-brand-strong"
            disabled={giftBusy}
            onclick={claim}
          >
            {giftBusy ? "…" : "Забрать"}
          </button>
        </div>
      {/if}
      {#if giftMessage}
        <div class="mb-3 rounded-xl bg-brand/15 px-3 py-2 text-center text-xs text-brand">{giftMessage}</div>
      {/if}
{/snippet}
