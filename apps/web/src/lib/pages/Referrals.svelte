<script lang="ts">
  import { caps } from "../counts.js";
  import { onMount } from "svelte";
  import { ArrowLeft, Share2 } from "lucide-svelte";
  import { fetchReferrals, type ReferralsInfo } from "../api.js";

  let info = $state<ReferralsInfo | null>(null);
  let error = $state("");

  onMount(async () => {
    try {
      info = await fetchReferrals();
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
    }
  });

  async function share() {
    if (!info?.code) return;
    const url = `https://t.me/share/url?url=${encodeURIComponent(window.location.origin + window.location.pathname + "#/game")}&text=${encodeURIComponent(`Играй со мной в Toys! Мой код: ${info.code}`)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }
</script>

<a href="#/profile" class="inline-flex min-h-11 items-center gap-2 font-bold"><ArrowLeft size={18}/> Профиль</a>
<h1 class="club-title">Пригласить друзей</h1>
{#if error}
  <p role="alert">Не удалось загрузить приглашения. Открой раздел ещё раз.</p>
{:else if !info}
  <p role="status">Загружаем приглашения…</p>
{:else}
  <section class="club-print">
    <h2 class="club-strip">Твой код приглашения</h2>
    {#if info.code}
      <strong>{info.code}</strong>
      <div class="p-4">
        <p class="mb-3 text-sm">Бонус за первый выбор друга в гонке · +{caps(info.bonus)}</p>
        <button class="club-action w-full" onclick={share}><Share2 size={18}/>Поделиться в Telegram</button>
      </div>
    {:else}
      <p class="p-4">Код пока недоступен.</p>
    {/if}
  </section>
  <h2 class="mb-3 font-bold">Приглашённые · {info.invited.length}</h2>
  {#if info.invited.length === 0}
    <p class="club-note">Здесь появятся друзья, которые присоединились по коду.</p>
  {:else}
    <ul class="club-sheet">
      {#each info.invited as inv}
        <li class="club-row">
          <span>{inv.username ?? "Игрок"}</span>
          <small>{inv.firstGameDone?"Участвует":"Ждём первую гонку"}</small>
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  strong{display:block;text-align:center;padding:24px 12px;font:800 22px var(--font-display);letter-spacing:.08em;background:var(--color-primary);border-bottom:2px dashed;overflow-wrap:anywhere;user-select:all}
</style>
