<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { Coins, Users, WifiOff } from "lucide-svelte";
  import type { GameDto, GameEvent, RoundDto } from "@toys/shared";
  import { ApiError, claimSecondChance, fetchActiveRound, fetchGames, fetchLastWinner, fetchMe, makeChoice, requestTopup } from "../api.js";
  import { connectGameSocket, joinGameRoom, leaveGameRoom, offGameEvents } from "../socket.js";
  import { navigate } from "../router.js";
  import { hapticLight } from "../telegram.js";

  let { slug }: { slug: string } = $props();

  const CHOICE_PRESETS = [10, 25, 50, 100, 250];

  let round = $state<RoundDto | null>(null);
  let confetti = $state<{ left: string; color: string; delay: string }[]>([]);
  let balance = $state(0);
  /** Модалка прогноза: открытая колонна (игрушка). null — закрыта. */
  let chooserToyId: number | null = $state(null);
  let insured = $state(false); // страховка ставки: +20% сейчас, +50% возврата при проигрыше
  let choiceAmount = $state(50);
  let placing = $state(false);
  let offline = $state(false);
  let lastWinBanner: { title: string; subtitle: string } | null = $state(null);
  let lastWinner = $state<{ title: string; imageUrl: string } | null>(null);
  let refCode = $state<string | null>(null); // для шеринг-ссылки
  let shareableWin = $state(false); // «По хвастаться» после твоей победы
  // Персональный итог раунда: игрок всегда видит свой результат явно
  let lastOutcome = $state<{ win: boolean; toy: string; stake: number } | null>(null);
  // «+N» всплывает у баланс-чипа при любом начислении/списании
  let balanceFly = $state<number | null>(null);
  let balanceFlyTimer: ReturnType<typeof setTimeout> | null = null;
  // фон варианта: загруженный в админке или сгенерированный по умолчанию
  let backgroundUrl = $state<string | null>(null);
  let secondChanceRoundId: number | null = $state(null);
  let secondChanceBusy = $state(false);
  let now = $state(Date.now());

  let socket: ReturnType<typeof connectGameSocket> | null = null;
  /** МаскотId → сумма поддержки игрока в этом раунде (для бейджа «твой/сумма»). $state-объект — бейдж обновляется сразу. */
  let myChoiceAmounts = $state<Record<number, number>>({});

  const secondsLeft = $derived(round ? Math.max(0, Math.ceil((new Date(round.choiceEndTime).getTime() - now) / 1000)) : 0);
  const choosingOpen = $derived(round?.state === "choosing" && secondsLeft > 0);
  const progress = $derived(
    round && round.state === "running" ? Math.min(100, (round.currentIteration / round.iterationsCount) * 100) : 0,
  );
  const maxPoints = $derived(round ? Math.max(...round.toys.map((m) => m.points), 1) : 1);
  // Драматургия: последние два такта — «ФИНИШ» (сервер ещё и замедляет их ×2)
  const isFinishing = $derived(
    Boolean(
      round &&
        round.state === "running" &&
        round.currentIteration >= round.iterationsCount - 2,
    ),
  );
  // честное описание режима: шанс угадать ↔ размер приза (без азартной лексики)
  const modeHint = $derived.by(() => {
    if (!round) return "";
    if (round.config.winnerMode === "podium3") {
      return "Приз у трёх лидеров гонки — угадать легче, приз делится между ними";
    }
    const n = round.toys.length;
    return n >= 8
      ? "8 игрушек в гонке — угадать труднее, зато приз крупнее"
      : `${n} игрушек в гонке — угадать проще, приз скромнее`;
  });
  // модалка прогноза: текущая игрушка + блокировка кнопки с явной причиной
  const chooserToy = $derived(round?.toys.find((m) => m.id === chooserToyId) ?? null);
  const betBlocked = $derived(
    placing || !choosingOpen || choiceAmount < (round?.config.minChoice ?? 1) || choiceAmount > balance,
  );

  // масштаб юнитов: чем больше игрушек, тем компактнее аватар (отступы равные)
  const avatarPx = $derived(
    round ? (round.toys.length <= 6 ? 48 : round.toys.length <= 8 ? 40 : 32) : 48,
  );

  // имя игрушки: hover (title) + долгий тап/клик (мобилка) — docs/05
  let pressTimer: ReturnType<typeof setTimeout> | null = $state(null);
  let tipTitle = $state("");

  function startPress(title: string) {
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      tipTitle = title;
      setTimeout(() => (tipTitle = ""), 1600);
    }, 450);
  }
  function cancelPress() {
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = null;
  }

  const TOY_COLORS = ["#2fa8b5", "#ff8a5c", "#ffc24b", "#b8a7e2", "#7ac796", "#f2a0b5", "#5cc8f7", "#f56d3d"];

  function spawnConfetti() {
    const colors = ["#2fa8b5", "#ff8a5c", "#ffc24b", "#b8a7e2", "#7ac796", "#f2a0b5"];
    confetti = Array.from({ length: 28 }, (_, i) => ({
      left: `${(i * 3.6 + Math.random() * 3).toFixed(1)}%`,
      color: colors[i % colors.length] as string,
      delay: `${(Math.random() * 0.6).toFixed(2)}s`,
    }));
    setTimeout(() => (confetti = []), 3200);
  }

  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 250);

    void (async () => {
      try {
        const me = await fetchMe();
        balance = me.balance;
        refCode = me.referralCode;
      } catch {
        /* не критично для экрана */
      }
      try {
        const active = await fetchActiveRound(slug);
        if (active) {
          round = active; // в паузе между раундами держим итоги прошлого
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          navigate("/profile");
        }
      }
      try {
        if (!lastWinner) {
          lastWinner = await fetchLastWinner(slug); // плашка победителя — сразу, а не после первого финала
        }
      } catch {
        /* нет завершённых раундов — покажем «—» */
      }
      try {
        const games = await fetchGames();
        const game = games.find((g: GameDto) => g.slug === slug);
        backgroundUrl = game?.theme?.assets?.background ?? `/content/variants/${slug}/background.svg`;
      } catch {
        backgroundUrl = `/content/variants/${slug}/background.svg`;
      }
    })();

    const onGameEvent = (event: GameEvent) => {
      if (event.type === "board" && event.round.gameSlug === slug) {
        round = event.round;
        if (event.round.state === "choosing") {
          lastOutcome = null; // новый раунд — старый итог не висит
        }
        offline = false;
      } else if (event.type === "round-ended" && event.round.gameSlug === slug) {
        round = event.round;
        const podium = event.round.toys.filter((m) => m.isWin === true);
        const winner = event.round.toys.find((m) => m.id === event.winnerToyId);
        if (winner) {
          // подиум: плашка помнит всех лидеров, в UI — первый и «+2»
          lastWinner = {
            title: podium.length > 1 ? `${winner.title} +${podium.length - 1}` : winner.title,
            imageUrl: winner.imageUrl,
          };
          lastWinBanner = {
            title:
              podium.length > 1
                ? `В тройке лидеров: ${podium.map((m) => m.title).join(", ")}`
                : `Победил: ${winner.title}`,
            subtitle: "Новый раунд вот-вот начнётся",
          };
          setTimeout(() => (lastWinBanner = null), 4000);
        }
        const myWin = event.round.toys.find(
          (m) => myChoiceAmounts[m.id] !== undefined && m.isWin === true,
        );
        if (myWin) {
          shareableWin = true;
          spawnConfetti();
          lastWinBanner = {
            title:
              podium.length > 1
                ? `Твоя ${myWin.title} в тройке лидеров!`
                : `Твоя ${myWin.title} победила!`,
            subtitle: "Приз начислен — новый раунд вот-вот начнётся",
          };
        }
        const myLost = myWin
          ? null
          : event.round.toys.find((m) => myChoiceAmounts[m.id] !== undefined);
        secondChanceRoundId = myLost && !myWin ? event.round.roundId : null;
        // Персональный итог: не заставляем игрока гадать по колоннам
        const myStake = Object.values(myChoiceAmounts).reduce((sum, v) => sum + v, 0);
        if (myStake > 0) {
          lastOutcome = {
            win: Boolean(myWin),
            toy: (myWin ?? myLost)?.title ?? "",
            stake: myStake,
          };
        }
        myChoiceAmounts = {};
        chooserToyId = null; // раунд закрыт — модалка прогноза больше не нужна
        setTimeout(() => (shareableWin = false), 4000); // «По хвастаться» живёт с баннером
      } else if (event.type === "balance") {
        const delta = event.balance - balance;
        if (delta !== 0) {
          balanceFly = delta;
          if (balanceFlyTimer) clearTimeout(balanceFlyTimer);
          balanceFlyTimer = setTimeout(() => (balanceFly = null), 1600);
        }
        balance = event.balance;
      }
    };
    socket = connectGameSocket(onGameEvent);
    joinGameRoom(socket, slug);
    socket.on("disconnect", () => (offline = true));
    socket.on("connect", () => {
      offline = false;
      joinGameRoom(socket as NonNullable<typeof socket>, slug);
    });

    return () => {
      clearInterval(timer);
      if (socket) {
        // сокет общий на приложение: только покидаем комнату и снимаем подписку
        leaveGameRoom(socket, slug);
        offGameEvents(onGameEvent);
        socket.off("disconnect");
        socket.off("connect");
      }
    };
  });

  async function useSecondChance() {
    if (secondChanceRoundId === null || secondChanceBusy) return;
    secondChanceBusy = true;
    try {
      const res = await claimSecondChance({ roundId: secondChanceRoundId });
      balance = res.balance;
      lastWinBanner = { title: `Второй шанс: +${res.amount} кэпсов`, subtitle: "Часть поддержки возвращена" };
    } catch {
      lastWinBanner = null;
    } finally {
      secondChanceRoundId = null;
      secondChanceBusy = false;
      setTimeout(() => (lastWinBanner = null), 3000);
    }
  }

  function shareWin(): void {
    const base = window.location.origin;
    const text = refCode
      ? `Угадываю игрушки в Toys и выигрываю кэпсы! Мой код: ${refCode}`
      : "Угадываю игрушки в Toys!";
    const url = `https://t.me/share/url?url=${encodeURIComponent(base)}&text=${encodeURIComponent(text)}`;
    if (window.Telegram?.WebApp?.openTelegramLink) {
      window.Telegram.WebApp.openTelegramLink(url);
    } else {
      window.open(url, "_blank");
    }
  }

  async function topup() {
    try {
      const res = await requestTopup(100);
      window.open(res.url, "_blank");
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        // альфа: реальные платежи выключены — кран кэпсов в магазине
        navigate("/shop");
      }
    }
  }

  async function submitBet(toyId: number) {
    if (!round || placing) {
      return;
    }
    hapticLight();
    placing = true;
    try {
      const res = await makeChoice(slug, {
        roundId: round.roundId,
        toyId,
        amount: choiceAmount,
        insured,
        idempotencyKey: crypto.randomUUID(),
      });
      balance = res.balance;
      // топ-ап: сумма накапливается на выбранной игрушке
      myChoiceAmounts[toyId] = (myChoiceAmounts[toyId] ?? 0) + choiceAmount;
      chooserToyId = null; // ставка размещена — модалка закрылась
    } catch (err) {
      if (err instanceof ApiError && err.code === "insufficient_funds") {
        lastWinBanner = { title: "Не хватает кэпсов", subtitle: "Получи кэпсы бесплатно в Магазине" };
        setTimeout(() => (lastWinBanner = null), 3000);
      } else if (err instanceof ApiError && err.code === "choice_toy_locked") {
        // клиент не знал о прошлой ставке (например, после перезагрузки страницы)
        lastWinBanner = { title: "Одна игрушка на раунд", subtitle: err.message };
        setTimeout(() => (lastWinBanner = null), 3500);
      }
    } finally {
      placing = false;
    }
  }
</script>

<div class="mb-3 flex items-center justify-between">
  <button
    type="button"
    class="flex h-10 items-center gap-1 rounded-full border border-surface-raised bg-surface/90 px-3.5 text-sm font-semibold text-text shadow-sm transition-colors hover:bg-surface active:bg-surface-raised"
    onclick={() => navigate("/game")}
  >
    <span aria-hidden="true">←</span> Варианты
  </button>
  <div class="flex items-center gap-1.5">
    <div class="relative">
      <div class="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">
        <Coins size={16} strokeWidth={1.5} class="text-brand" />
        {balance}
      </div>
      {#if balanceFly !== null}
        <span class="fly-reward {balanceFly > 0 ? 'text-win' : 'text-red-400'}">
          {balanceFly > 0 ? `+${balanceFly}` : balanceFly}
        </span>
      {/if}
    </div>
    <button
      type="button"
      class="rounded-full bg-brand/15 px-2.5 py-1.5 text-xs font-semibold text-brand active:bg-brand/30"
      onclick={topup}
    >+</button>
  </div>
</div>

{#if backgroundUrl}
  <!-- Фон варианта: cover + мягкое затемнение для читаемости + живые пятна -->
  <div class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
    <img src={backgroundUrl} alt="" class="h-full w-full object-cover" />
    <div class="absolute inset-0 bg-gradient-to-b from-bg/55 via-bg/25 to-bg/75"></div>
    <div class="drift-blob bg-brand/20" style="width: 340px; height: 340px; top: -60px; left: -80px;"></div>
    <div class="drift-blob bg-accent/15" style="width: 300px; height: 300px; bottom: 12%; right: -90px; animation-delay: -10s;"></div>
    <div class="drift-blob bg-sunny/15" style="width: 260px; height: 260px; bottom: -70px; left: 18%; animation-delay: -20s;"></div>
  </div>
{/if}

{#if offline}
  <div class="mb-3 flex items-center justify-center gap-2 rounded-xl bg-surface py-2 text-xs text-text-dim">
    <WifiOff size={14} strokeWidth={1.5} />
    Переподключение… выбор временно недоступен
  </div>
{/if}

{#if secondChanceRoundId !== null}
  <div class="mb-3 flex items-center justify-between rounded-2xl border border-brand/40 bg-surface p-3">
    <div class="text-xs text-text-dim">Не угадал? Верни часть поддержки</div>
    <button
      type="button"
      class="rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-bg active:bg-brand-strong"
      disabled={secondChanceBusy}
      onclick={useSecondChance}
    >
      {secondChanceBusy ? "…" : "Второй шанс"}
    </button>
  </div>
{/if}

{#each confetti as c (c.left + c.delay)}
  <span class="confetti-piece" style="left: {c.left}; background: {c.color}; animation-delay: {c.delay}"></span>
{/each}

{#if lastOutcome}
  <div
    class="mb-3 rounded-2xl border p-3 text-center
      {lastOutcome.win ? 'border-win/40 bg-win/10' : 'border-red-400/40 bg-red-400/10'}"
  >
    {#if lastOutcome.win}
      <div class="text-sm font-semibold text-win">Твоя {lastOutcome.toy} победила! 🎉</div>
      <div class="text-xs text-text-dim">Приз начислен — проверь баланс</div>
    {:else}
      <div class="text-sm font-semibold text-red-400">Не угадал — {lastOutcome.stake} кэпсов остались в фонде</div>
      <div class="text-xs text-text-dim">Повезёт в следующем раунде · {lastOutcome.toy} не выиграла</div>
    {/if}
  </div>
{/if}

{#if lastWinBanner}
  <div class="mb-3 rounded-2xl border border-brand/30 bg-brand/10 p-3 text-center">
    <div class="text-sm font-semibold text-brand">{lastWinBanner.title}</div>
    <div class="text-xs text-text-dim">{lastWinBanner.subtitle}</div>
    {#if shareableWin}
      <button
        type="button"
        class="mt-2 rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-white shadow-cta"
        onclick={shareWin}
      >
        Похвастаться друзьям
      </button>
    {/if}
  </div>
{/if}

{#if !round}
  <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
    Ожидание раунда…
  </div>
{:else}
  <div class="mb-4 rounded-2xl border border-surface-raised bg-surface p-4">
    <div class="mb-2 flex items-center justify-between text-sm">
      <span class="font-medium">
        {#if round.state === "choosing"}
          Выбор открыт
        {:else if round.state === "running"}
          Раунд идёт · итерация {round.currentIteration}/{round.iterationsCount}
        {:else}
          Раунд завершён
        {/if}
      </span>
      {#if round.state === "choosing"}
        <span
        class="txt-stroke flex h-11 w-11 items-center justify-center rounded-full text-base font-bold text-white shadow-cta
          {secondsLeft <= 5 ? 'bg-accent-strong' : 'bg-brand'}"
      >{secondsLeft}</span>
      {/if}
    </div>
    <!-- честное описание шансов: связь «угадать легче/труднее ↔ приз скромнее/крупнее» -->
    <div class="mb-2 text-xs leading-snug text-text-dim">{modeHint}</div>
    <div class="h-1.5 overflow-hidden rounded-full bg-surface-raised">
      <div
        class="h-full rounded-full bg-brand transition-all duration-700"
        style="width: {round.state === 'choosing' ? 100 - (secondsLeft / round.config.choiceWindowSec) * 100 : progress}%"
      />
    </div>
  </div>

  {#if round.config.golden}
    <div class="mb-3 rounded-2xl border border-sunny/60 bg-sunny/15 p-2 text-center text-sm font-extrabold text-sunny">
      ✨ ЗОЛОТОЙ РАУНД — платформа не берёт долю, весь фонд игрокам
    </div>
  {/if}
  <div class="race-track relative rounded-[28px] border border-white/60 {backgroundUrl ? 'race-track--clear' : ''} {round.config.golden ? 'golden-track' : ''} p-3 shadow-card">
    <div class="mb-3 flex items-center justify-between rounded-full bg-white/80 px-4 py-2 text-sm">
      <!-- жёсткий тёмный + обводка: плашка белая, а text-text тема может перекрасить в светлый -->
      <span class="txt-stroke font-bold text-[#17323a]">Призовой фонд</span>
      <span class="font-extrabold text-brand">
        {round.toys.reduce((s, m) => s + m.totalChoice, 0)} кэпсов
      </span>
    </div>
    <div class="mb-3 flex items-center justify-between rounded-full bg-surface-raised px-4 py-1.5 text-xs">
      <span class="text-text-dim">Последний победитель</span>
      {#if lastWinner}
        <span class="flex items-center gap-1.5">
          <img src={lastWinner.imageUrl} alt="" class="h-5 w-5 rounded-full border border-white bg-white object-contain shadow-sm" />
          <span class="font-semibold text-text">{lastWinner.title}</span>
        </span>
      {:else}
        <span class="text-text-dim">— первый раунд —</span>
      {/if}
    </div>
    <div class="flex h-[380px] items-stretch gap-1.5">
      {#each round.toys as toy, idx (toy.id)}
        {@const fillPct = Math.max(8, (toy.points / maxPoints) * 92)}
        {@const color = TOY_COLORS[idx % TOY_COLORS.length]}
        {@const isMine = myChoiceAmounts[toy.id] !== undefined}
        {@const isLeader = toy.points === maxPoints && toy.points > 0}
        <div
          class="relative flex h-full flex-1 flex-col justify-end"
          title={toy.title}
          role="button"
          tabindex="-1"
          onpointerdown={() => startPress(toy.title)}
          onpointerup={cancelPress}
          onpointerleave={cancelPress}
          onclick={() => {
            cancelPress();
            if (!choosingOpen) return;
            // правило «одна игрушка на раунд»: клик по другой игрушке — подсказка, не модалка
            const chosenElsewhere = Object.keys(myChoiceAmounts).find((id) => Number(id) !== toy.id);
            if (chosenElsewhere !== undefined) {
              const locked = round?.toys.find((m) => m.id === Number(chosenElsewhere));
              tipTitle = `Ты уже поддержал «${locked?.title ?? "другого"}» в этом раунде`;
              setTimeout(() => (tipTitle = ""), 2200);
              return;
            }
            insured = false;
            chooserToyId = toy.id; // окно выбора открыто — модалка прогноза
          }}
        >
          <!-- колонна: растёт с очками -->
          <div
            class="absolute bottom-0 left-1/2 w-[78%] -translate-x-1/2 rounded-t-2xl transition-all duration-700 ease-out"
            style="height: {fillPct}%; background: linear-gradient(180deg, {color}66 0%, {color}2a 100%); border: 2px solid {color}88; border-bottom: none;"
          ></div>
          <!-- аватар на вершине колонны: поднимается вместе с очками.
               Если есть своя поддержка — бейдж «твой/сумма» (вертикальный) над аватаром,
               весь стек выше, чтобы ничего не перекрывать. -->
          <div
            class="absolute bottom-0 left-1/2 w-full -translate-x-1/2 transition-all duration-700 ease-out"
            style="height: {fillPct}%"
          >
            <div class="absolute left-1/2 flex -translate-x-1/2 flex-col items-center {isMine ? '-top-[5.4rem]' : '-top-12'}">
              {#if isMine}
                <!-- жёсткие тёмные цвета (не тема): трек всегда светлый, бейдж должен быть читаем -->
                <span class="mb-0.5 flex flex-col items-center rounded-xl border-2 border-[#17323a] bg-white px-1.5 py-0.5 text-[9px] font-bold leading-tight text-[#17323a] shadow-sm">
                  <span>твой</span>
                  <span>{myChoiceAmounts[toy.id]}</span>
                </span>
              {/if}
              <div
                class="relative flex items-center justify-center rounded-full border-[3px] bg-white shadow-card transition-all"
                style="border-color: {color}; width: {avatarPx}px; height: {avatarPx}px"
              >
                <img src={toy.imageUrl} alt={toy.title} class="h-[76%] w-[76%] object-contain" />
                {#if isLeader}
                  <span class="pop-in absolute -top-3 rounded-full bg-sunny px-1.5 py-0.5 text-[9px] font-bold text-text">лидер</span>
                {/if}
              </div>
              <span class="txt-stroke-sm mt-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white" style="background: {color}">
                {toy.points}
              </span>
            </div>
          </div>
        </div>
      {/each}
    </div>
  </div>

  {#if round.state === "running"}
    <div class="mt-2 rounded-2xl bg-brand/10 p-2 text-center text-xs font-medium text-brand">
      {#if isFinishing}
        <span class="finish-badge mr-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase text-white">Финиш</span>
      {/if}
      Гонка очков — игрушки поднимаются к финишу!
    </div>
  {/if}

{#if tipTitle}
  <div class="mb-2 rounded-xl bg-surface-raised px-3 py-1.5 text-center text-xs text-text">{tipTitle}</div>
{/if}

  {#if chooserToy}
    <!-- Модалка прогноза: открылась по клику на колонну -->
    <div
      class="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label="Прогноз"
      onclick={(e) => {
        if (e.target === e.currentTarget) chooserToyId = null;
      }}
      onkeydown={(e) => {
        if (e.key === "Escape") chooserToyId = null;
      }}
    >
      <div class="w-full rounded-t-3xl border-t border-white bg-surface p-5 pb-7 shadow-card pop-in sm:max-w-md">
        <div class="mb-4 flex items-center gap-3">
          <img
            src={chooserToy.imageUrl}
            alt=""
            class="h-12 w-12 rounded-full border-2 border-white bg-white object-contain shadow-sm"
          />
          <div class="flex-1">
            <div class="text-base font-bold leading-tight">Поддержать {chooserToy.title}</div>
            <div class="text-xs text-text-dim">
              Окно выбора: {secondsLeft} сек · баланс {balance} кэпсов
              {#if myChoiceAmounts[chooserToy.id] !== undefined}
                · уже поддержано: {myChoiceAmounts[chooserToy.id]}
              {/if}
            </div>
          </div>
        </div>
        <div class="mb-3 flex flex-wrap gap-2">
          {#each CHOICE_PRESETS as preset (preset)}
            <button
              type="button"
              class="rounded-full px-4 py-2 text-sm transition-colors
                {choiceAmount === preset ? 'bg-brand font-semibold text-bg' : 'bg-surface-raised text-text-dim'}"
              onclick={() => (choiceAmount = preset)}
            >
              {preset}
            </button>
          {/each}
        </div>
        <input
          type="number"
          class="mb-3 w-full rounded-xl border border-surface-raised bg-transparent p-2.5 text-center text-lg font-semibold outline-none"
          bind:value={choiceAmount}
          min={round.config.minChoice}
          max={round.config.maxChoice}
        />
        <label class="mb-3 flex items-center gap-2 rounded-xl border border-surface-raised bg-surface-raised/50 p-2.5 text-sm">
          <input type="checkbox" bind:checked={insured} class="h-4 w-4" />
          <span>
            🛡️ Страховка +20%
            <span class="block text-[11px] text-text-dim">проиграешь — вернём 50% ставки (сейчас +{Math.ceil(choiceAmount * 0.2)} к списанию)</span>
          </span>
        </label>
        <button
          type="button"
          disabled={betBlocked}
          class="w-full rounded-full bg-brand py-3 text-sm font-semibold text-bg transition-colors
            {betBlocked ? 'opacity-40' : 'active:bg-brand-strong shadow-cta'}"
          onclick={() => submitBet(chooserToy.id)}
        >
          {placing
            ? "Секунду…"
            : !choosingOpen
              ? "Окно выбора закрылось"
              : choiceAmount < round.config.minChoice
                ? `Минимум ${round.config.minChoice} кэпсов`
                : choiceAmount > balance
                  ? `Не хватает кэпсов — баланс ${balance}`
                  : myChoiceAmounts[chooserToy.id] !== undefined
                    ? `Добавить ещё: ${choiceAmount} кэпсов`
                    : `Поддержать: ${choiceAmount} кэпсов`}
        </button>
        <button
          type="button"
          class="mt-1 w-full rounded-full py-2 text-sm text-text-dim"
          onclick={() => (chooserToyId = null)}
        >
          Отмена
        </button>
      </div>
    </div>
  {/if}
{/if}
