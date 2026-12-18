<script lang="ts">
  import { onMount } from "svelte";

  import { claimAlphaStars, fetchAlphaStatus, type AlphaStatus } from "../api.js";


  let alpha = $state<AlphaStatus | null>(null);
  let claiming = $state(false);
  let claimedNote = $state("");

  onMount(async () => {
    try {
      alpha = await fetchAlphaStatus();
    } catch {
      alpha = null;
    }
  });

  async function claimStars() {
    if (claiming) return;
    claiming = true;
    try {
      const res = await claimAlphaStars();
      claimedNote = `+${res.amount} кэпсов — баланс ${res.balance}`;
      alpha = alpha ? { ...alpha, claimedToday: true, balance: res.balance } : alpha;
    } catch (err) {
      claimedNote = err instanceof Error ? err.message : "не вышло";
    } finally {
      claiming = false;
    }
  }

</script>

<h1 class="mb-4 text-xl font-semibold">Магазин</h1>

{#if alpha?.faucetOn}
  <div class="mb-4 rounded-2xl border border-sunny/60 bg-sunny/10 p-4">
    <div class="text-sm font-semibold">Альфа-версия · кэпсы нарисованные</div>
    <div class="mt-0.5 text-[11px] leading-snug text-text-dim">
      Кэпсы — игровая валюта Toys. Не являются Telegram Stars, не покупаются и не выводятся.
    </div>
    <div class="mt-0.5 text-xs text-text-dim">
      {#if alpha.claimedToday}
        Сегодня уже получено — приходи завтра.
      {:else if alpha.balance >= alpha.threshold}
        Кэпсов хватает — играй! Кран выручает, когда баланс падает ниже {alpha.threshold}.
      {:else}
        Баланс ниже {alpha.threshold} — поддержим до {alpha.topUpTo} кэпсов. Раз в сутки.
      {/if}
    </div>
    <button
      type="button"
      class="mt-2 w-full rounded-full bg-sunny py-2.5 text-sm font-bold text-text active:opacity-90
        {alpha.claimedToday || alpha.balance >= alpha.threshold ? 'opacity-50' : ''}"
      disabled={claiming || alpha.claimedToday || alpha.balance >= alpha.threshold}
      onclick={claimStars}
    >
      {claiming ? "Секунду…" : claimedNote || `Получить до ${alpha.topUpTo} кэпсов`}
    </button>
  </div>
{/if}

<p class="text-sm text-text-dim">В бесплатной альфе покупки отключены. Смотреть гонки можно с любым балансом.</p>
