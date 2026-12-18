<script lang="ts">
  import { caps, cards as cardCount } from "../counts.js";
  import { canPredict, predictedToy, predictionResult, readPrediction, savePrediction, type Prediction } from "../prediction.js";
  import {winter,winterTitle} from "../winter.js";
  import PartyPanel from "../components/Party.svelte";
  import GameInfo from "../components/GameInfo.svelte";
  import Track from "../components/Track.svelte";
  import Finish from "../components/Finish.svelte";
  import { fetchAlbum, fetchSupport, recordFinish } from "../api.js";
  import { onMount, tick } from "svelte";
  import { Coins, Users, WifiOff } from "lucide-svelte";
  import type { GameDto, GameEvent, RoundDto } from "@toys/shared";
  import { ApiError, claimSecondChance, fetchActiveRound, fetchGames, fetchLastWinner, fetchMe, makeChoice, countScreen } from "../api.js";
  import { connectGameSocket, joinGameRoom, leaveGameRoom, offGameEvents } from "../socket.js";
  import { navigate } from "../router.js";
  import { hasStamp, stampFinish } from "../passport.js";
  import { hapticLight } from "../telegram.js";

  let { slug }: { slug: string } = $props();

  const CHOICE_PRESETS = [10, 15, 20, 25];

  let round = $state<RoundDto | null>(null);
  let confetti = $state<{ left: string; color: string; delay: string }[]>([]);
  let balance = $state(0);
  let beforeFinish=$state<number|null>(null);
  /** Модалка прогноза: открытая колонна (игрушка). null — закрыта. */
  let chooserToyId: number | null = $state(null);
  let insured = $state(false); // страховка ставки: +20% сейчас, +50% возврата при проигрыше
  let choiceAmount = $state(10);
  let placing = $state(false);
  let uncertain=$state(false);
  let authExpired=$state(false);
  let offline = $state(false);
  let lastWinBanner: { title: string; subtitle: string } | null = $state(null);
  let lastWinner = $state<{ title: string; imageUrl: string } | null>(null);
  let finish=$state<RoundDto|null>(null);
  let account=$state("");
  let partyPanel=$state<ReturnType<typeof PartyPanel>>();
  let track=$state<ReturnType<typeof Track>>();
  let trackArea=$state<HTMLDivElement>();
  const crossing=$derived(round?.state==="finished" && round.roundId!==finish?.roundId);
  const sprinting=$derived(crossing || (round?.state==="running" && round.currentIteration===round.iterationsCount));
  let albumError=$state(false);
  let trackMode=$state<GameDto["mode"]>("rich");
  let trackName=$state("");
  let syncing=$state(true);
  // Персональный итог раунда: игрок всегда видит свой результат явно
  let lastOutcome = $state<{ win: boolean; toy: string; stake: number; full:boolean; credited?:number } | null>(null);
  // «+N» всплывает у баланс-чипа при любом начислении/списании
  let balanceFly = $state<number | null>(null);
  let balanceFlyTimer: ReturnType<typeof setTimeout> | null = null;
  // фон варианта: загруженный в админке или сгенерированный по умолчанию
  let backgroundUrl = $state<string | null>(null);

  let secondChanceRoundId: number | null = $state(null);
  let secondChanceBusy = $state(false);
  let now = $state(Date.now());

  let socket = $state.raw<ReturnType<typeof connectGameSocket> | null>(null);
  /** МаскотId → сумма поддержки игрока в этом раунде (для бейджа «твой/сумма»). $state-объект — бейдж обновляется сразу. */
  let myChoiceAmounts = $state<Record<number, number>>({});

  const secondsLeft = $derived(round ? Math.max(0, Math.ceil((new Date(round.choiceEndTime).getTime() - now) / 1000)) : 0);
  const choosingOpen = $derived(round?.state === "choosing" && secondsLeft > 0);
  const progress = $derived(
    round?.state==="finished" ? 100 : round && round.state === "running" ? Math.min(100, (round.currentIteration / round.iterationsCount) * 100) : 0,
  );
  let legendaryId=$state<number>();
  const legend=$derived(round?.toys.find(t=>t.id===legendaryId));
  let cards:Set<number>|undefined;
  let reward=$state("");
  let stamped = $state(false);
  let newStamp = $state(false);
  const supported = $derived(round?.toys.find((toy) => myChoiceAmounts[toy.id] !== undefined));
  let prediction=$state<Prediction>();
  const predictionKey=$derived("toys:prediction:"+account+":"+slug);
  const predicted=$derived(round && !supported ? predictedToy(round,prediction) : undefined);
  const predictionOpen=$derived(!!round && !track?.findingLeader() && !!account && !offline && !syncing && !placing && !uncertain &&
    canPredict(round, !!supported || !!predicted || !!partyPanel?.hasFanPick()));
  let verdict=$state<ReturnType<typeof predictionResult>>();
  function predict(id:number){
    if(!round || !predictionOpen || !round.toys.some(t=>t.id===id))return;
    prediction={roundId:round.roundId,toyId:id};
    savePrediction(predictionKey,prediction);
    hapticLight();
  }
  const settled=$derived(round?.state==="finished"&&!crossing);
  const modeHint = $derived(round?.config.winnerMode==="olymp"?"Один победитель":round?.config.winnerMode === "podium3"
    ? "Три призовых места"
    : "Один победитель");
  // модалка прогноза: текущая игрушка + блокировка кнопки с явной причиной
  const chooserToy = $derived(round?.toys.find((m) => m.id === chooserToyId) ?? null);
  const total = $derived(choiceAmount+(insured?Math.ceil(choiceAmount*0.2):0));
  const betBlocked = $derived(
    offline || syncing || uncertain || placing || !choosingOpen || !Number.isSafeInteger(choiceAmount) || choiceAmount > (round?.config.maxChoice ?? 0) || choiceAmount < (round?.config.minChoice ?? 1) || total > balance,
  );

  let tipTitle=$state("");
  function choose(id:number){
    if(supported && supported.id!==id){
      tipTitle="Уже выбрана фишка «"+supported.title+"»";
      setTimeout(()=>tipTitle="",2200);
      return;
    }
    insured=false;
    chooserToyId=id;
  }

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
    let revision=0;
    let activePage=true;
    let syncId=0;
    let retry:ReturnType<typeof setTimeout>;
    let balanceVersion=0;
    void fetchAlbum().then(items=>{
      legendaryId=items.find(t=>t.slug===slug&&t.raceRate===5)?.id;
      cards=new Set(items.filter(t=>t.appearances??t.finishes).map(t=>t.id));
      if(!newStamp) stamped=items.some(t=>t.slug===slug&&t.finishes>0);}).catch(()=>stamped=hasStamp(slug));
    function applyBoard(next:RoundDto){
      if(round && next.roundId<round.roundId)return;
      if(round?.roundId===next.roundId && (round.state==="finished" || (next.state!=="finished" && next.currentIteration<round.currentIteration)))return;
      if(round?.roundId!==next.roundId){
        myChoiceAmounts={};
        chooserToyId=null;
        beforeFinish=null;

        uncertain=false;
      }
      round=next;
      if(next.state!=="choosing")chooserToyId=null;
    }
    async function sync(){
      const serial=++syncId;
      const snapshot=revision;
      const version=balanceVersion;
      syncing=true;
      clearTimeout(retry);
      try{
        const [me,active]=await Promise.all([fetchMe(),fetchActiveRound(slug)]);
        const support=active ? await fetchSupport(active.roundId).catch(err=>{if(err instanceof ApiError && err.status===404)return [];throw err;}) : [];
        if(!activePage||serial!==syncId)return;
        if(placing){retry=setTimeout(sync,1000);return;}
        if(account!==me.customerId){
          account=me.customerId;
          prediction=readPrediction(predictionKey);
        }
        if(balanceVersion===version)balance=me.balance;
        if(snapshot===revision){
          if(active)applyBoard(active);
          else if(round?.state!=="finished"){round=null;myChoiceAmounts={};chooserToyId=null;}
        }
        if(active && round?.roundId===active.roundId && round.state!=="finished"){
          myChoiceAmounts=Object.fromEntries(support.map(t=>[t.toyId,t.amount]));
        }
        syncing=false;
      }catch(err){
        if(!activePage||serial!==syncId)return;
        if(err instanceof ApiError && err.status===401){navigate("/profile");return;}
        retry=setTimeout(sync,5000);
      }
    }
    function resume(){if(document.visibilityState==="visible")void sync();}
    document.addEventListener("visibilitychange",resume);
    const timer = setInterval(() => (now = Date.now()), 250);

    void (async () => {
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
        trackMode=game?.mode??"rich";
        trackName=game?.title??slug;
        backgroundUrl = game?.theme?.assets?.background ?? (slug==="olymp"? null : `/content/variants/${slug}/background.svg`);
      } catch {
        backgroundUrl = (slug==="olymp"? null : `/content/variants/${slug}/background.svg`);
      }
    })();

    let pendingFinish:number|null=null;
    async function showFinish(event:Extract<GameEvent,{type:"round-ended"}>){
        const id=event.round.roundId;
        if((round && id<round.roundId)||finish?.roundId===id||pendingFinish===id)return;
        pendingFinish=id;
        revision++;
        applyBoard(event.round);
        // Ждём фактические переходы дорожек, а не бесконечные анимации декора.
        await tick();
        if(!activePage||round?.roundId!==id)return;
        const pieces=Array.from(trackArea?.querySelectorAll<HTMLElement>(".piece")??[]);
        if(typeof Element.prototype.getAnimations==="function"){
          const moves=pieces.flatMap(piece=>piece.getAnimations()).map(move=>move.finished);
          await Promise.allSettled(moves);
        }else if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches){
          await new Promise(resolve=>setTimeout(resolve,1050));
        }
        // Финишная позиция должна остаться в кадре до появления карточки.
        await new Promise(resolve=>setTimeout(resolve,380));
        if(!activePage||round?.roundId!==id||pendingFinish!==id)return;
        pendingFinish=null;

        lastOutcome=null;
        reward="";
        finish=event.round;
        verdict=supported ? undefined : predictionResult(event.round,prediction);
        if(verdict?.hit)spawnConfetti();
        const podium = event.round.toys.filter((m) => m.isWin === true);
        const winner = event.round.toys.find((m) => m.id === event.winnerToyId);
        if (winner) {
          if(document.visibilityState==="visible"){
            countScreen("finish");
            const first=!stamped;
            void recordFinish(event.round.roundId).then(({saved})=>{
              if(!saved)return;
              if(activePage)partyPanel?.watched(event.round.roundId);
              if((event.round.config.collection || event.round.config.neuralDeck) && finish?.roundId===event.round.roundId){
                const fresh=event.round.toys.filter(t=>!cards?.has(t.id));
                reward=!cards?"Карточки в альбоме":fresh.length>2?cardCount(fresh.length):fresh.length?"Впервые в альбоме · "+fresh.map(t=>t.title).join(", "):"Коллекция обновлена";
                for(const toy of fresh)cards?.add(toy.id);
              }
              albumError=false;
              stamped=true;
              newStamp=first;
            }).catch(()=>{
              albumError=true;
              stampFinish(slug,true);
            });
          }
          // подиум: плашка помнит всех лидеров, в UI — первый и «+2»
          lastWinner = {
            title: podium.length > 1 ? `${winner.title} +${podium.length - 1}` : winner.title,
            imageUrl: winner.imageUrl,
          };
        }
        const myWin = event.round.toys.find(
          (m) => myChoiceAmounts[m.id] !== undefined && m.isWin === true,
        );
        if(myWin)spawnConfetti();
        const myLost = myWin
          ? null
          : event.round.toys.find((m) => myChoiceAmounts[m.id] !== undefined);

        secondChanceRoundId = event.round.config.economyVersion!==2 && myLost && !myWin && podium.some(t=>t.totalChoice>0) ? event.round.roundId : null;
        // Персональный итог: не заставляем игрока гадать по колоннам
        const myStake = Object.values(myChoiceAmounts).reduce((sum, v) => sum + v, 0);
        if (myStake > 0) {
          lastOutcome = {
            full:!podium.some(t=>t.totalChoice>0),
            win: Boolean(myWin),
            toy: (myWin ?? myLost)?.title ?? "",
            stake: myStake,
          };
          if(event.round.config.economyVersion===2){
            const id=event.round.roundId;
            void fetchSupport(id).then(rows=>{
              if(finish?.roundId!==id||!lastOutcome||!rows.length||rows.some(r=>r.credited==null))return;
              lastOutcome.credited=rows.reduce((s,r)=>s+(r.credited??0),0);
            }).catch(()=>{});
          }
        }
        myChoiceAmounts = {};
        chooserToyId = null; // раунд закрыт — модалка прогноза больше не нужна
    }

    const onGameEvent = (event: GameEvent) => {
      if (event.type === "board" && event.round.gameSlug === slug) {
        revision++;
        applyBoard(event.round);
        if(event.round.state==="running")newStamp=false;
      } else if (event.type === "round-ended" && event.round.gameSlug === slug) {
        void showFinish(event);
      } else if (event.type === "balance") {
        if(sprinting && supported)beforeFinish??=balance;
        balanceVersion++;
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
    const connection=socket;
    function disconnect(){chooserToyId=null;offline=true;syncId++;clearTimeout(retry);}
    function connectionError(error:Error){
      disconnect();
      if(error.message==="unauthorized") authExpired=true;
    }
    function connect(){
      authExpired=false;
      offline=false;
      joinGameRoom(connection,slug);
      void sync();
    }
    socket.on("disconnect",disconnect).on("connect_error",connectionError).on("connect",connect);
    if(socket.connected)connect();
    else offline=true;
    return () => {
      activePage=false;
      document.removeEventListener("visibilitychange",resume);
      clearTimeout(retry);
      clearInterval(timer);
      if (socket) {
        // сокет общий на приложение: только покидаем комнату и снимаем подписку
        leaveGameRoom(socket, slug);
        offGameEvents(onGameEvent);
        socket.off("disconnect",disconnect).off("connect_error",connectionError);
        socket.off("connect",connect);
      }
    };
  });

  async function useSecondChance() {
    if (secondChanceRoundId === null || secondChanceBusy) return;
    secondChanceBusy = true;
    try {
      const res = await claimSecondChance({ roundId: secondChanceRoundId });
      balance = res.balance;
      lastWinBanner = { title: `Второй шанс: +${caps(res.amount)}`, subtitle: "Часть поддержки возвращена" };
    } catch {
      lastWinBanner = {title:"Возврат недоступен",subtitle:"Проверь баланс"};
    } finally {
      secondChanceRoundId = null;
      secondChanceBusy = false;
      setTimeout(() => (lastWinBanner = null), 3000);
    }
  }

  async function submitBet(toyId: number) {
    if (!round || betBlocked) {
      return;
    }
    hapticLight();
    const target=round.roundId;
    const amount=choiceAmount;
    placing = true;
    try {
      const res = await makeChoice(slug, {
        roundId: round.roundId,
        toyId,
        amount: choiceAmount,
        insured,
        idempotencyKey: crypto.randomUUID(),
      });
      if(round?.roundId!==target || round.state==="finished")return;
      balance = res.balance;
      // топ-ап: сумма накапливается на выбранной игрушке
      myChoiceAmounts[toyId] = (myChoiceAmounts[toyId] ?? 0) + amount;
      chooserToyId = null; // ставка подтверждена — модалка закрылась
    } catch (err) {
      chooserToyId=null;
      if (err instanceof ApiError && err.code === "insufficient_funds") {
        lastWinBanner = { title: "Не хватает кэпсов", subtitle: "Получи кэпсы бесплатно в Магазине" };
        setTimeout(() => (lastWinBanner = null), 3000);
      } else if (err instanceof ApiError && err.code === "choice_toy_locked") {
        // клиент не знал о прошлой ставке (например, после перезагрузки страницы)
        lastWinBanner = { title: "Одна игрушка на раунд", subtitle: err.message };
        setTimeout(() => (lastWinBanner = null), 3500);
      } else {
        lastWinBanner={title:"Не удалось подтвердить выбор",subtitle:"Обнови экран и проверь поддержку перед повтором"};
        uncertain=true;
      }
    } finally {
      placing = false;
    }
  }
</script>

<div class="mb-3 flex items-center justify-between">
  <button
    type="button"
    class="flex h-10 items-center gap-1 rounded-full border border-surface-raised bg-surface/90 px-2 text-sm font-semibold text-text shadow-sm transition-colors hover:bg-surface active:bg-surface-raised"
    onclick={() => navigate("/game")}
  >
    <span aria-hidden="true">←</span> Трассы
  </button>
  <div class="flex min-w-0 items-center"><strong class="truncate text-sm">{trackName===winterTitle?"Олимп · 2027":trackName||slug}</strong>
    <GameInfo compact title={trackName||slug} mode={round?.config.winnerMode==="olymp"?"olymp":round?.config.winnerMode==="podium3"?"norm":trackMode}/>
  </div>
  <div class="flex items-center gap-1.5">
    <div class="relative">
      <div class="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">
        <Coins size={16} strokeWidth={1.5} class="text-brand" />
        {sprinting ? beforeFinish??balance : balance}
      </div>
      {#if balanceFly !== null && !sprinting}
        <span class="fly-reward {balanceFly > 0 ? 'text-win' : 'text-red-400'}">
          {balanceFly > 0 ? `+${balanceFly}` : balanceFly}
        </span>
      {/if}
    </div>
    <button
      type="button"
      class="rounded-full bg-brand/15 px-2.5 py-1.5 text-xs font-semibold text-brand active:bg-brand/30"
      onclick={()=>navigate("/shop")}
    >+</button>
  </div>
</div>

{#if backgroundUrl && !winter}
  <!-- Фон варианта: cover + мягкое затемнение для читаемости + живые пятна -->
  <div class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
    <img src={backgroundUrl} alt="" class="h-full w-full object-cover" />
    <div class="absolute inset-0 bg-gradient-to-b from-bg/55 via-bg/25 to-bg/75"></div>
    <div class="drift-blob bg-brand/20" style="width: 340px; height: 340px; top: -60px; left: -80px;"></div>
    <div class="drift-blob bg-accent/15" style="width: 300px; height: 300px; bottom: 12%; right: -90px; animation-delay: -10s;"></div>
    <div class="drift-blob bg-sunny/15" style="width: 260px; height: 260px; bottom: -70px; left: 18%; animation-delay: -20s;"></div>
  </div>
{/if}

{#each confetti as c (c.left + c.delay)}
  <span class="confetti-piece" style="left: {c.left}; background: {c.color}; animation-delay: {c.delay}"></span>
{/each}

{#if !round}
  <div class="rounded-2xl border border-surface-raised bg-surface p-8 text-center text-sm text-text-dim">
    Ожидание раунда…
  </div>
{:else}
  {@const choosing=round.state==="choosing"}
  {@const rush=round.currentIteration>=round.iterationsCount-1}
  {@const elapsed=choosing?100-secondsLeft/round.config.choiceWindowSec*100:progress}
  <section class="board" class:settled class:urgent={choosing && secondsLeft<=5} aria-label="Табло гонки">
    <div class="phase">
      <div class="captions">
        <h2 aria-live="polite">
          {#if offline || syncing}
            <WifiOff size={16}/> {authExpired?"Вход истёк":"Восстанавливаем связь"}
          {:else if settled}Финиш
          {:else if choosing}{choosingOpen?"Выбор открыт":"На старт!"}
          {:else if rush}Финишный рывок
          {:else}{round.config.winnerMode==="olymp"?"Подъём":"Гонка"}{/if}
        </h2>
        <p>
          {#if settled && verdict}<b role="status">{verdict.hit?"Точно!":"Мимо"} · {verdict.title}</b>
          {:else if predicted && !settled}<b>Твой прогноз · {predicted.title}</b>
          {:else if track?.findingLeader()}Нажимай на лидера гонки
          {:else if predictionOpen}{round.config.winnerMode==="podium3"?"Угадай призёра":"Угадай победителя"} · бесплатно
          {:else if round.config.golden}<b>★ Золотой раунд · 0%</b>
          {:else if settled}{lastOutcome?lastOutcome.toy+(lastOutcome.win?" в призах":" вне призов"):modeHint}
          {:else if supported}Твой выбор · {supported.title}
          {:else if legend}★ {legend.title} на трассе · 5%
          {:else}{modeHint}{/if}
        </p>
      </div>
      {#if authExpired}<button class="underline" onclick={()=>window.location.reload()}>Обновить</button>
      {:else if settled}<span class="checks" aria-hidden="true"></span>
      {:else if choosing}<strong>{secondsLeft} с</strong>
      {:else}<strong aria-label="Этап">{round.currentIteration}/{round.iterationsCount}</strong>{/if}
    </div>
    <div class="meter"><i style:width={Math.max(0,Math.min(100,elapsed))+"%"}></i></div>
    <div class="result-slot">
      {#if finish && !crossing}
        {#key finish.roundId}
          <Finish round={finish} {verdict} {reward} current={settled} outcome={lastOutcome}/>
        {/key}
      {:else if predictionOpen}
        <p>Один прогноз до последнего этапа</p>
      {:else if predicted && !crossing}
        <p>Прогноз принят · ждём финиша</p>
      {:else}
        <p>{crossing?"У финишной черты…":choosing?"Смотри финиш и собери все фишки":stamped?"Следующий выбор после финиша":"Досмотри гонку и получи печать"}</p>
      {/if}
    </div>
  </section>
  <div bind:this={trackArea} class="race-track relative rounded-[28px] border border-white/60 {backgroundUrl && !winter ? 'race-track--clear' : ''} {round.config.golden ? 'golden-track' : ''} p-2 shadow-card">
    {#key round.roundId}
      <Track bind:this={track} {round} {crossing} {predictionOpen} {predict} {predicted} amounts={myChoiceAmounts} open={choosingOpen && !offline && !syncing && !uncertain} {choose}>
        {#if settled && newStamp}
          <button class="stamp" onclick={()=>navigate("/game")}>Печать получена · К трассам →</button>
        {:else if settled && reward}
          <a class="stamp" href={"#/album/"+slug}>{reward} →</a>
        {:else if supported}
          Твой выбор · {supported.title}
        {:else if choosing}
          {legend && round.config.golden?"★ "+legend.title+" на трассе · 5%":"Нажми на фишку или смотри бесплатно"}
        {:else}
          {settled?"Итог гонки на табло":"Финишный рывок"}
        {/if}
      </Track>
    {/key}
  </div>
  {#if socket && account}
    <PartyPanel bind:this={partyPanel} {socket} {slug} {account} {round} canPick={choosingOpen && !offline && !syncing}/>
  {/if}
{#if secondChanceRoundId !== null}
  <div class="mb-3 flex items-center justify-between rounded-2xl border border-brand/40 bg-surface p-3">
    <div class="text-xs text-text-dim">Верни часть поддержки</div>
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

{#if lastWinBanner}
  <div class="mb-3 rounded-2xl border border-brand/30 bg-brand/10 p-3 text-center">
    <div class="text-sm font-semibold text-brand">{lastWinBanner.title}</div>
    <div class="text-xs text-text-dim">{lastWinBanner.subtitle}</div>
    {#if uncertain}<button class="underline" onclick={()=>window.location.reload()}>Обновить</button>{/if}
  </div>
{/if}

  {#if albumError}<p role="status">Не удалось сохранить финиш в профиле.</p>{/if}
    <details class="my-3 bg-surface px-3 text-xs">
      <summary class="cursor-pointer py-3 font-bold">Фонд · {caps(round.toys.reduce((s,t)=>s+t.totalChoice,0))} · {round.botCount===undefined?"возможны боты":"ботов: "+round.botCount}</summary>
      {#if round.config.economyVersion===2}
      <p class="pb-2">Только игроки. Доля платформы {(10000-round.config.rtpBps)/100}% с округлением до кэпса. Из остатка 70% с округлением вниз возвращаются всем по доле участия. Остальное делится поровну между лидерами с поддержкой, затем по вкладу игроков. Если лидеров никто не выбрал, всё вернётся.</p>
      {:else}
      <p class="pb-2">Поддержка ботов входит в фонд. Их призы не зачисляются игрокам. Если никто не поддержал лидеров, поддержка возвращается. {round.config.winnerMode==="podium3"?"На подиуме доля лидера без поддержки остаётся платформе.":""}</p>
      {/if}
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
    </details>

  {#if tipTitle}<div class="tip" role="status">{tipTitle}</div>{/if}
  {#if chooserToy}
    <!-- Модалка прогноза: открылась по клику на колонну -->
    <div
      class="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      role="dialog" tabindex="-1"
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
              До старта {secondsLeft} с · баланс {caps(balance)}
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
        {#if round.config.economyVersion===2}
          <p class="mb-2 text-xs">Доля платформы {Number(((10000-round.config.rtpBps)/100).toFixed(2))}% фонда с округлением до кэпса. Из остатка 70% возвращаются всем по доле участия, остальное — за лидеров. Если лидеров никто не выбрал, всё вернётся.</p>
        {:else}
        <details class="mb-2"><summary class="cursor-pointer py-2 text-sm">Защита поддержки {insured?"включена": "· по желанию"}</summary>
        <label class="mb-3 flex items-center gap-2 rounded-xl border border-surface-raised bg-surface-raised/50 p-2.5 text-sm">
          <input type="checkbox" bind:checked={insured} class="h-4 w-4" />
          <span>
            Доплата 20%
            <span class="block text-[11px] text-text-dim">Если фишка вне призовых мест и нет полного возврата, вернётся половина поддержки с округлением вниз. Доплата не возвращается. «Второй шанс» с защитой не складывается.</span>
          </span>
        </label></details>
        {/if}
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
              : offline || syncing ? "Нет связи" : !Number.isSafeInteger(choiceAmount) || choiceAmount>round.config.maxChoice ? "Введи целое число до "+round.config.maxChoice : choiceAmount < round.config.minChoice
                ? `Минимум ${caps(round.config.minChoice)}`
                : total > balance
                  ? `Не хватает кэпсов — баланс ${balance}`
                  : `Списать ${caps(total)}`}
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

<style>
  .board{--signal:#82d9d4;display:grid;grid-template-rows:55px 5px 44px;background:#172e40;color:#fffdf6;border:2px solid #142b3e;border-radius:10px;overflow:hidden;margin-bottom:10px;box-shadow:0 3px #102437}
  .board.urgent{--signal:#ffab7b}
  .board.settled{--signal:#ffcf56}
  .phase{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 11px;background:repeating-linear-gradient(-60deg,transparent 0 7px,#ffffff0a 7px 10px) right/36% 100% no-repeat}
  .captions{min-width:0}
  h2{display:flex;gap:6px;align-items:center;font:800 clamp(13px,3.8vw,16px)/1.2 var(--font-display);letter-spacing:-.03em}
  .captions p{font-size:12px;color:#d4edea;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .captions b{color:#ffcf56}
  .phase strong{color:#142b3e;font:900 17px/1.1 var(--font-sans);font-variant-numeric:tabular-nums;background:var(--signal);text-align:center;min-width:63px;padding:6px 7px;transform:skew(-6deg);border-radius:4px}
  .meter{background:#36536b}
  .meter i{height:100%;display:block;background:var(--signal);transition:width .34s linear}
  .checks{width:60px;height:24px;transform:skew(-10deg);background:repeating-conic-gradient(#fffdf6 0 25%,transparent 0 50%) 0 0/16px 16px}
  .result-slot{min-width:0;color:#193444;background:#fff5da}
  .result-slot>p{font-size:12px;font-weight:700;line-height:44px;text-align:center}
  .stamp{color:#193444;background:#ffcf56;font-weight:800;display:block;width:100%;line-height:32px;border-radius:4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .tip{position:fixed;bottom:calc(80px + env(safe-area-inset-bottom));left:50%;translate:-50% 0;width:min(90%,400px);background:#193444;color:white;padding:10px;text-align:center;z-index:31}
  @media(max-height:660px){.board{grid-template-rows:45px 4px 40px;margin-bottom:7px}.result-slot>p{line-height:40px}}
</style>
