<script lang="ts">
  import flag from "@phosphor-icons/core/assets/duotone/flag-checkered-duotone.svg?raw";
  import tire from "@phosphor-icons/core/assets/duotone/tire-duotone.svg?raw";
  import helmet from "./helmet.svg?raw";
  import wheel from "@phosphor-icons/core/assets/duotone/steering-wheel-duotone.svg?raw";
  import speed from "@phosphor-icons/core/assets/duotone/speedometer-duotone.svg?raw";
  import SportsCar from "./SportsCar.svelte";
  import trophy from "@phosphor-icons/core/assets/duotone/trophy-duotone.svg?raw";
  import {ChevronRight, X, Check} from "lucide-svelte";
  import {rankAt, finishes, series, circuit, bodies, carSeries, thresholds} from "../driverRank.js";
  import {races as raceCount} from "../counts.js";

  let {races,name}:{races:number;name:string}=$props();
  const icons=[tire,speed,helmet,wheel,null,trophy];
  const paints=["#c5d5df","#ffab75","#56dbc6","#c0a3ff","#ffcb41","#a1eaff"];
  const rank=$derived(rankAt(races));
  let selected=$state(0);
  const levels=$derived(thresholds(rank.lap,selected));
  const title=$derived(rank.icon<0?"На старте":(rank.icon===carSeries?bodies[rank.finish]:series[rank.icon])+" · "+finishes[rank.finish]);
  let dialog:HTMLDialogElement;
</script>

{#snippet emblem(index:number,finish:number)}
  <span aria-hidden="true" class="pin" class:car={index===carSeries} class:gem={finish===5} style:--paint={paints[finish]??"#fffdf6"}>
    {#if index===carSeries}<SportsCar stage={Math.max(0,finish)}/>{:else}{@html icons[index]??flag}{/if}
  </span>
{/snippet}

<button class="rank" aria-haspopup="dialog" aria-label={"Уровень гонщика · "+title+". Открыть все уровни"} onclick={()=>{selected=rank.group;dialog.showModal()}}>
  <span class="portrait">
    {@render emblem(rank.icon,rank.finish)}
    <b>{rank.number || "Старт"}</b>
  </span>
  <span class="details">
    <strong>{name}</strong>
    <span class="title">{title}<ChevronRight size={14}/></span>
    <span class="bar"><i style:width={100*(races-rank.from)/(rank.to-rank.from)+"%"}></i></span>
    <small>До улучшения · {raceCount(rank.to-races)}</small>
  </span>
</button>

<dialog bind:this={dialog} aria-labelledby="rank-title">
  <header><h2 id="rank-title">Уровни гонщика</h2><button aria-label="Закрыть уровни" onclick={()=>dialog.close()}><X/></button></header>
  <p>Учитываются гонки с поддержкой фишки кэпсами. Каждая гонка засчитывается один раз. Просмотр и личный прогноз уровень не повышают.</p>
  <h3>Серии · круг {rank.lap+1}</h3>
  <div class="series">
    {#each series as label,i}
      <button aria-pressed={selected===i} class:future={rank.group<i} onclick={()=>selected=i}>
        {@render emblem(i,i<rank.group?5:i===rank.group?rank.stage-1:-1)}
        {label}
      </button>
    {/each}
  </div>
  <h3 aria-live="polite">{series[selected]} · {levels[0]}–{levels.at(-1)} гонок</h3>
  <ol>
    {#each levels as target,i}
      <li class:active={target===rank.to}>
        {@render emblem(selected,i)}
        {#if selected===carSeries}<span class="model">{bodies[i]}<small>{finishes[i]}</small></span>{:else}{finishes[i]}{/if}
        {#if target<=races}<Check size={16}/>{/if}
        <b>{raceCount(target)}</b>
      </li>
    {/each}
  </ol>
  <p>В каждой серии между уровнями нужно пройти 1, 2, 3, 5, 8 и 13 гонок. После {circuit} гонок начинается новый круг. Номер уровня продолжает расти.</p>
  <button class="club-action mt-4 w-full" onclick={()=>dialog.close()}>Понятно</button>
</dialog>

<style>
  .rank,.title,header,li{display:flex;align-items:center}
  .rank{flex:1;min-width:0;gap:12px;text-align:left}
  .portrait{position:relative;width:clamp(54px,16vw,68px);flex:none;margin-bottom:6px}
  .pin{display:block;width:100%;aspect-ratio:1;padding:12%;color:var(--ink);border:2px solid;border-radius:50%;background:linear-gradient(125deg,#fff7 0 25%,transparent 25% 63%,#fff5 63% 70%,transparent 70%),var(--paint);box-shadow:inset 0 0 0 2px #fff9,0 2px}
  .pin.gem{background:conic-gradient(#8bdbff,#fffef0,#ceacff,#86e5e2,#fff,#8bdbff)}
  .pin :global(svg){display:block;width:100%;height:100%}
  .portrait b{position:absolute;bottom:-8px;left:50%;transform:translateX(-50%) skew(-9deg);background:var(--ink);color:#fffdf6;text-align:center;padding:1px 7px;font-size:12px;min-width:32px}
  .details{min-width:0;flex:1}
  strong{display:block;font:850 17px/1.2 var(--font-display);letter-spacing:-.04em;overflow-wrap:anywhere}
  .title{margin:4px 0;font-size:12px;line-height:1.15;font-weight:800}
  .bar{display:block;background:#fffdf6;height:7px;border:1px solid}
  i{display:block;background:var(--ink);height:100%}
  small{display:block;font-size:11px;font-weight:650;margin-top:3px}
  dialog{position:fixed;inset:0;margin:auto;padding:0 14px 18px;width:min(92vw,380px);max-height:86dvh;background:#fffdf6;color:var(--ink);border:2px solid;border-radius:10px;box-shadow:0 4px;font-size:13px}
  dialog::backdrop{background:#102636ad}
  header{position:sticky;top:0;justify-content:space-between;background:#fffdf6;border-bottom:2px solid}
  header button{width:44px;height:44px;display:grid;place-items:center}
  h2{font:850 15px var(--font-display)}
  h3{margin:14px 0 6px;font-weight:850}
  p{margin-top:10px}
  .series{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;font-weight:750;font-size:12px}
  .series button{display:grid;justify-items:center;gap:5px;border:1px dashed;padding:6px 0}
  .series .pin{width:38px;padding:4px}
  .series button[aria-pressed=true]{border:2px solid;padding:5px 0}
  .future{color:#536475;background:#e6eceb}
  .active{background:var(--color-primary)}
  li{padding:5px;gap:8px;font-weight:650}
  li+li{border-top:1px dashed}
  li b{margin-left:auto}
  li .pin{width:29px;padding:3px;box-shadow:none}
  .pin.car{padding:4%;display:grid;place-items:center}
  .series .pin.car{padding:1px}
  li .pin.car{width:54px;height:34px;border-radius:6px;padding:2px}
  .model small{margin:0;font-weight:500}
  li b{white-space:nowrap}
  @media(max-width:350px){li{gap:5px;font-size:12px}}
</style>
