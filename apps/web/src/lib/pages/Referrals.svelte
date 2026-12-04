<script lang="ts">
  import { onMount } from "svelte";
  import { Gift, Share2, UserPlus } from "lucide-svelte";
  import { fetchReferrals, type ReferralsInfo } from "../api.js";
  import { navigate } from "../router.js";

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
    const url = `https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(`Играй с мной в Toys! Мой код: ${info.code}`)}`;
    window.open(url, "_blank");
  }
</script>

<div class="mb-3 flex items-center justify-between">
  <button type="button" class="text-sm text-text-dim" onclick={() => navigate("/profile")}>← Профиль</button>
</div>

<h1 class="mb-4 text-xl font-semibold">Рефералы</h1>

{#if error}
  <p class="text-sm text-red-400">{error}</p>
{:else if !info}
  <div class="h-40 animate-pulse rounded-2xl bg-surface" />
{:else}
  <div class="mb-4 flex flex-col items-center gap-2 rounded-2xl border border-brand/40 bg-brand/10 p-5 text-center">
    <UserPlus size={32} strokeWidth={1.25} class="text-brand" />
    <div class="text-sm text-text-dim">Твой код приглашения</div>
    <div class="font-mono text-2xl font-bold tracking-widest text-brand">{info.code ?? "—"}</div>
    <button
      type="button"
      class="mt-1 flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg active:bg-brand-strong"
      onclick={share}
    >
      <Share2 size={16} strokeWidth={1.5} />
      Поделиться
    </button>
    <p class="mt-1 text-xs text-text-dim">+{info.bonus} звёзд, когда друг сделает первый прогноз</p>
  </div>

  <h2 class="mb-2 text-sm font-medium">Приглашённые ({info.invited.length})</h2>
  {#if info.invited.length === 0}
    <div class="rounded-2xl border border-surface-raised bg-surface p-6 text-center text-sm text-text-dim">
      Пока никого. Поделись кодом — и получай звёзды вместе с друзьями.
    </div>
  {:else}
    <div class="flex flex-col gap-1.5">
      {#each info.invited as inv (inv.username ?? "?")}
        <div class="flex items-center justify-between rounded-xl border border-surface-raised bg-surface px-3 py-2 text-sm">
          <span>{inv.username ?? "Игрок"}</span>
          {#if inv.firstGameDone}
            <span class="text-xs text-brand">активирован +{info.bonus}★</span>
          {:else}
            <span class="text-xs text-text-dim">ещё не начал</span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
{/if}

__zcode_status=$?
if [ "$__zcode_status" -eq 0 ]; then pwd -P > '/var/folders/f1/hlsxj85s4tbgfy5v0p6_7zbc0000gq/T/zcode-c287c6e1-1c9b-44e2-8817-306a9db18ed6-cwd'; fi
exit "$__zcode_status"