<script lang="ts">
  import { caps } from "../counts.js";
  import coins from "@phosphor-icons/core/assets/duotone/coins-duotone.svg?raw";
  import { ArrowUpRight } from "lucide-svelte";
  import { onMount } from "svelte";

  import { claimAlphaStars, fetchAlphaStatus, type AlphaStatus } from "../api.js";


  let alpha = $state<AlphaStatus | null>(null);
  let loading = $state(true);
  let failed = $state(false);
  let claiming = $state(false);
  let claimedNote = $state("");

  onMount(async () => {
    try {
      alpha = await fetchAlphaStatus();
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  });

  async function claimStars() {
    if (claiming) return;
    claiming = true;
    try {
      const res = await claimAlphaStars();
      claimedNote = `+${caps(res.amount)} — баланс ${res.balance}`;
      alpha = alpha ? { ...alpha, claimedToday: true, balance: res.balance } : alpha;
    } catch (err) {
      claimedNote = err instanceof Error ? err.message : "не вышло";
    } finally {
      claiming = false;
    }
  }

</script>

<h1 class="club-title">Магазин</h1>
<section class="club-print">
  <div class="awning" aria-hidden="true"></div>
  <div class="window">
    <div class="coin" aria-hidden="true">{@html coins}</div>
    <div><h2>Киоск кэпсов</h2>
      {#if alpha}<p>На счету <b>{alpha.balance}</b></p>{:else}<p>Бесплатная альфа</p>{/if}
    </div>
  </div>
  <div class="p-4 text-sm">
    {#if loading}<p role="status">Проверяем баланс…</p>
    {:else if failed}<p role="alert">Не удалось проверить баланс. Открой магазин ещё раз.</p>
    {:else if alpha?.faucetOn}
      <p>Если баланс ниже {alpha.threshold}, раз в сутки его можно бесплатно пополнить до {alpha.topUpTo}.</p>
      {#if claimedNote}<p class="mt-2 font-bold" role="status">{claimedNote}</p>{/if}
      {#if alpha.claimedToday}<p class="mt-2">Сегодня уже получено. Загляни завтра.</p>{/if}
    {:else}<p>Пополнение пока недоступно.</p>{/if}
    {#if alpha?.faucetOn && !alpha.claimedToday && alpha.balance<alpha.threshold}
      <button class="club-action mt-4 w-full" disabled={claiming} onclick={claimStars}>
        {claiming?"Получаем…":"Получить +"+(alpha.topUpTo-alpha.balance)}
      </button>
    {:else}
      <a class="club-action mt-4" href="#/game">Выбрать трассу <ArrowUpRight size={18}/></a>
    {/if}
  </div>
</section>
<p class="club-note">В альфе покупки отключены. Кэпсы — игровая валюта Toys. Это не Telegram Stars. Кэпсы нельзя купить или вывести. Смотреть гонки можно с любым балансом.</p>

<style>
  .awning{height:40px;background:repeating-linear-gradient(100deg,#ff886d 0 24px,#fffdf6 24px 48px);border-bottom:3px solid;box-shadow:0 6px #19344440;position:relative}
  .window{background:radial-gradient(#19344433 1px, transparent 1px) 0 0/5px 5px,var(--color-primary);padding:26px 8px;display:flex;align-items:center;justify-content:center;gap:14px;border-bottom:6px double}
  .coin{background:#ffcf56;width:clamp(64px,21vw,84px);padding:8px;border:3px solid;border-radius:50%;box-shadow:0 5px;transform:rotate(-12deg)}
  h2{font:900 clamp(16px,5vw,21px) var(--font-display);letter-spacing:-.05em}
  .window p{margin-top:5px;font-weight:650}
  b{background:var(--ink);color:#fffdf6;padding:2px 6px;font-variant-numeric:tabular-nums}
</style>
