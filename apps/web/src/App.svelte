<script lang="ts">
  import { onMount } from "svelte";
  import { navigate, onRouteChange, parseHash, tabOf, type Route } from "./lib/router.js";
  import { hapticLight } from "./lib/telegram.js";
  import {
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
  import { applyCurrentTheme, DARK_THEME_UNLOCK_ROUNDS } from "./lib/themeClient.js";
  import type { Theme } from "@toys/shared";
  import TabBar from "./lib/components/TabBar.svelte";
  import Lobby from "./lib/pages/Lobby.svelte";
  import Rewards from "./lib/pages/Rewards.svelte";
  import GameScreen from "./lib/pages/GameScreen.svelte";
  import Leaderboard from "./lib/pages/Leaderboard.svelte";
  import Shop from "./lib/pages/Shop.svelte";
  import Profile from "./lib/pages/Profile.svelte";
  import Referrals from "./lib/pages/Referrals.svelte";

  let route: Route = $state(parseHash());
  let authState: "loading" | "ok" | "error" = $state("loading");
  let termsNeed = $state(false);
  let termsVersion = $state("1.0");
  let termsAge = $state(false);
  let termsBusy = $state(false);
  // Онбординг «Как играть» — 3 карточки, один раз
  let onboardingStep = $state<number | null>(null);
  const ONBOARDING_SLIDES = [
    {
      emoji: "🕹️",
      title: "Как играть",
      text: "Окно выбора открыто 20 секунд — жми на игрушку, выбирай сумму и поддерживай.",
    },
    {
      emoji: "🏁",
      title: "Дальше — гонка",
      text: "Очки игрушек растут случайно. Угадал победителя — забираешь долю фонда кэпсов.",
    },
    {
      emoji: "🎁",
      title: "Награды каждый день",
      text: "Сюрприз дня, квест и стрик — вкладка «Награды». 10 раундов — и тёмная тема твоя.",
    },
  ];


  const onboardingSlide = $derived(
    onboardingStep !== null ? ONBOARDING_SLIDES[onboardingStep] : undefined,
  );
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
      authState = "ok";
      try {
        const legal = await fetchLegalStatus();
        termsVersion = legal.version;
        if (legal.needAccept) {
          const me = await fetchMe();
          termsNeed = me.termsNeedAccept;
        }
      } catch {
        /* legal не критичен */
      }
      void refreshRewardPoint();
      if (!localStorage.getItem("onboarding_seen") && !termsNeed) {
        onboardingStep = 0;
      }
      try {
        const t = await fetchTheme();
        activeEventCode = t.activeEvent;
        // ивентовая тема поверх; иначе светлая база / тёмная награда (toggle в Профиле)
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

  function onboardingNext(): void {
    if (onboardingStep === null) return;
    if (onboardingStep >= ONBOARDING_SLIDES.length - 1) {
      localStorage.setItem("onboarding_seen", "1");
      onboardingStep = null;
      return;
    }
    onboardingStep += 1;
  }

  async function acceptTerms() {
    if (termsBusy || !termsAge) return;
    termsBusy = true;
    try {
      await acceptLegal(termsVersion);
      termsNeed = false;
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
      giftMessage = `+${res.amount} кэпсов!`;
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
    route = r;
    void refreshRewardPoint();
  });
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
  {#if authState === "loading"}
    <div class="flex flex-1 items-center justify-center">
      <div class="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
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
    {/if}
    {#if onboardingSlide}
      {@const slide = onboardingSlide}
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-4">
        <div class="w-full max-w-sm rounded-2xl border border-surface-raised bg-surface p-6 text-center pop-in">
          <div class="text-5xl">{slide.emoji}</div>
          <div class="mt-3 text-lg font-bold">{slide.title}</div>
          <p class="mt-2 text-sm leading-snug text-text-dim">{slide.text}</p>
          <div class="mt-4 flex justify-center gap-1.5">
            {#each ONBOARDING_SLIDES as _, i (i)}
              <span class="h-1.5 w-6 rounded-full {i === onboardingStep ? 'bg-brand' : 'bg-surface-raised'}"></span>
            {/each}
          </div>
          <button
            type="button"
            class="mt-4 w-full rounded-full bg-brand py-2.5 text-sm font-semibold text-bg active:bg-brand-strong"
            onclick={onboardingNext}
          >
            {(onboardingStep ?? 0) < ONBOARDING_SLIDES.length - 1 ? "Дальше" : "Понятно, поехали!"}
          </button>
        </div>
      </div>
    {/if}
    <div class="flex-1 px-4 pt-4 pb-24">
      {#if activeEventCode}
        <div class="mb-3 rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-center text-xs text-brand">
          Сезонный ивент активен: {activeEventCode} — оформление обновлено
        </div>
      {/if}
      {#if gift?.active}
        <div class="mb-3 flex items-center justify-between rounded-2xl border border-brand/40 bg-brand/10 p-3">
          <div class="text-sm">
            <div class="font-semibold text-brand">Подарок дня</div>
            <div class="text-xs text-text-dim">+{gift.amount} кэпсов — забирай бесплатно</div>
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
      {:else if route.page === "leaderboard"}
        <Leaderboard />
      {:else if route.page === "shop"}
        <Shop />
      {:else if route.page === "referrals"}
        <Referrals />
      {:else}
        <Profile />
      {/if}
    </div>

    <TabBar
      active={tabOf(route)}
      onSelect={(tab) => navigate(`/${tab}`)}
      hasRewardPoint={rewardPoint}
    />
  {/if}
</main>
