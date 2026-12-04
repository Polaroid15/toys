<script lang="ts">
  // Этап 0: заготовка. Auth через Telegram initData + whitelist — Этап 2.
</script>

<main class="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-4 p-8">
  <h1 class="text-2xl font-semibold">Toys Admin</h1>
  <p class="text-sm text-text-dim">
    Админ-панель в сборке Этапа 0 — заготовка. Auth и разделы появятся
    с Этапом 2 (ивенты, флаги, варианты, статистика).
  </p>
  <div class="rounded-xl border border-surface bg-surface p-4 text-sm text-text-dim">
    Ожидается: вход через Telegram (whitelist ADMIN_TELEGRAM_IDS) → JWT с admin-claim.
  </div>
</main>
