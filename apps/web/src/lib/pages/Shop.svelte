<script lang="ts">
  import { Bell, ShoppingBag } from "lucide-svelte";

  let notified = $state(false);

  function notifyMe() {
    // Телеметрия shop_notify_clicked появится в Этапе 1 вместе с API.
    notified = true;
  }
</script>

<h1 class="mb-4 text-xl font-semibold">Магазин</h1>

<div class="flex flex-col items-center gap-4 rounded-2xl border border-surface-raised bg-surface p-8 text-center">
  <div class="relative">
    <ShoppingBag size={40} strokeWidth={1.25} class="text-brand" />
    <span class="absolute -top-1 -right-6 rounded-full bg-brand/15 px-2 py-0.5 text-[10px] tracking-widest text-brand">
      SOON
    </span>
  </div>
  <p class="text-sm text-text-dim">
    Готовим магазин: товары, подарки и специальные предложения.
  </p>
  <button
    type="button"
    onclick={notifyMe}
    disabled={notified}
    class="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-bg
      {notified ? 'opacity-60' : 'active:bg-brand-strong'}"
  >
    <Bell size={16} strokeWidth={1.5} />
    {notified ? "Мы сообщим!" : "Уведомить меня"}
  </button>
</div>
