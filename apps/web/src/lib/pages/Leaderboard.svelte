<script lang="ts">
  import { points } from "../counts.js";
  import { onMount } from "svelte";
  import trophy from "@phosphor-icons/core/assets/duotone/trophy-duotone.svg?raw";
  const periods = [["all","Всё время"],["day","Сегодня"]] as const;
  let request=0;
  import { fetchLeaderboard } from "../api.js";
  import type { LeaderboardResponse } from "@toys/shared";

  let board = $state<LeaderboardResponse | null>(null);
  let error = $state("");
  let period: "day" | "all" = $state("all");
  let loading = $state(false);

  async function load(p: "day" | "all") {
    const id=++request;
    loading = true;
    error = "";
    try {
      const result = await fetchLeaderboard(p);
      if(id===request) board=result;
    } catch (err) {
      if(id===request) error = err instanceof Error ? err.message : "failed";
    } finally {
      if(id===request) loading = false;
    }
  }

  onMount(() => load(period));

  const MEDALS: Record<number, string> = { 1: "I", 2: "II", 3: "III" };
</script>

<h1 class="club-title">Топ гонщиков</h1>
<div class="period">
  {#each periods as [key,label]}
    <button aria-pressed={period===key} onclick={()=>{period=key;void load(key)}}>{label}</button>
  {/each}
</div>
{#if error}
  <p role="alert">Не удалось загрузить таблицу.</p>
  <button class="club-action" onclick={()=>load(period)}>Повторить</button>
{:else if loading || !board}
  <p role="status">Загружаем результаты…</p>
{:else}
  <section class="club-print">
    <div class="score">
      <div class="cup" aria-hidden="true">{@html trophy}</div>
      <div>
        <strong>{board.me.onBoard ? "Место "+board.me.rank : "Твои очки"}</strong>
        <p>{board.me.totalPoints}{#if !board.me.onBoard}<span> / {board.minPoints}</span>{/if}</p>
      </div>
    </div>
    {#if !board.me.onBoard}
      <progress class="club-progress" aria-label="Очки для попадания в топ" max={board.minPoints} value={board.me.totalPoints}></progress>
    {/if}
    <p class="px-3 py-2 text-sm font-bold">Для попадания в топ нужно набрать {points(board.minPoints)}</p>
  </section>
  {#if !board.entries.length}
    <p class="text-center mb-3">Пока никто не прошёл в топ.</p>
    <a class="club-action" href="#/game">Выбрать трассу</a>
  {:else}
    <table class="club-sheet">
      <thead><tr><th>Место</th><th>Гонщик</th><th>Очки</th></tr></thead>
      <tbody>
        {#each board.entries as entry (entry.customerId)}
          <tr class:mine={entry.customerId===board.me.customerId}>
            <td><b data-rank={entry.rank}>{MEDALS[entry.rank] ?? entry.rank}</b></td>
            <td>{entry.username || "Игрок"}</td><td>{entry.totalPoints}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

<style>
  .period{display:flex;margin-bottom:16px;border:2px solid var(--ink);border-radius:8px;overflow:hidden;background:var(--color-surface)}
  button{flex:1;min-height:44px;font-weight:650}
  .score{display:flex;align-items:center;gap:16px;background:var(--ink);color:#fffdf6;padding:14px 18px}
  .cup{width:72px;color:#ffcf56;transform:rotate(-10deg)}
  .score p{font:850 24px var(--font-display)}
  .score span{font-size:16px;color:var(--color-primary)}
  table{width:100%;border-collapse:separate;border-spacing:0;overflow:hidden;font-size:14px;text-align:left;font-weight:700;font-variant-numeric:tabular-nums}
  th,td{padding:9px 6px;overflow-wrap:anywhere}
  th{font-size:12px;background:var(--ink);color:#fffdf6}
  tr+tr td{border-top:1px dashed}
  tr>:first-child{width:60px;text-align:center}
  tr>:last-child{text-align:right;padding-right:14px}
  .mine{background:var(--color-primary);color:var(--ink)}
  b{display:inline-grid;place-items:center;min-width:30px;height:30px;border-radius:50%}
  b:is([data-rank="1"],[data-rank="2"],[data-rank="3"]){background:#ffcf56;color:var(--ink);border:2px solid;box-shadow:0 2px}
  b[data-rank="2"]{background:#dce7e7}
  b[data-rank="3"]{background:#ffaa79}
</style>
