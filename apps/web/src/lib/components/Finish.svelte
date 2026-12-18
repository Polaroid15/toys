<script lang="ts">
  import { points } from "../counts.js";
  import type {RoundDto} from "@toys/shared";
  import {Share2,ChevronRight,X} from "lucide-svelte";
  let {round,verdict,reward="",current=false,outcome}:{round:RoundDto;verdict?:{title:string;hit:boolean};reward?:string;current?:boolean;outcome:{win:boolean;toy:string;stake:number;full:boolean;credited?:number}|null}=$props();
  const winners=$derived(round.toys.filter(t=>t.isWin).sort((a,b)=>b.points-a.points||a.orderNumber-b.orderNumber));
  const label=$derived(current?(winners.length>1?"Призёры":"Победитель"):"Прошлая гонка");
  const tied=$derived(winners.length===1 && round.toys.some(t=>!t.isWin && t.points===winners[0]?.points));
  let status=$state("");
  let dialog=$state<HTMLDialogElement>();
  async function share(){
    const text=`Гонки фишек · ${winners.length>1?"Подиум":"Финиш"}\n`+winners.map(t=>t.title+" — "+points(t.points)).join("\n");
    try{
      if(navigator.share)await navigator.share({text});
      else {await navigator.clipboard.writeText(text);status="Скопировано";}
    }catch(e){if(!(e instanceof DOMException && e.name==="AbortError"))status="Ошибка";}
  }
</script>

{#if winners.length}
  <section class:current aria-label="Итог гонки">
    <button class="result" aria-haspopup="dialog" aria-label={label+" · "+winners.map(t=>t.title).join(", ")} onclick={()=>dialog?.showModal()}>
      <span class="portraits">
        {#each winners as t (t.id)}
          <span><img class="toy-art" src={t.imageUrl} alt=""/></span>
        {/each}
      </span>
      <span class="label">
        <small>{label}{#if verdict && !current} · {verdict.hit?"точно!":"мимо"}{/if}</small>
        <strong>{winners.length>1?"Подиум · 3 места":winners[0]?.title+" · "+winners[0]?.points+" очк."}</strong>
      </span>
      <ChevronRight size={16}/>
    </button>
    <button class="share" aria-label="Поделиться итогом" onclick={share}><Share2 size={16}/><span role="status">{status||"Поделиться"}</span></button>
  </section>
  <dialog bind:this={dialog} aria-label="Подробности финиша">
    <header><h2>{winners.length>1?"Подиум":"Финиш"}</h2><button aria-label="Закрыть итог" onclick={()=>dialog?.close()}><X/></button></header>
    <ol class="podium" class:solo={winners.length===1}>
      {#each winners as t,i (t.id)}
        <li>
          <span><img class="toy-art" src={t.imageUrl} alt=""/></span>
          <strong>{t.title}</strong>
          <small>{points(t.points)}</small>
          <b>{i+1}</b>
        </li>
      {/each}
    </ol>
    {#if verdict}
      <p class="private-result"><b>{verdict.hit?"Прогноз сбылся!":"Прогноз не сбылся"}</b> · {verdict.title}</p>
    {/if}
    {#if tied}<p>При равных очках побеждает меньший номер дорожки — №{winners[0]?.orderNumber}.</p>{/if}
    {#if reward}<p>{reward}</p>{/if}
    {#if outcome}
      <p>{outcome.toy} · {outcome.win?"в призах":"вне призовых мест"}</p>
      {#if outcome.full}<p>Лидеров никто не выбрал. Вся поддержка вернулась.</p>{/if}
      <p>Поддержка {outcome.stake}{#if outcome.credited!==undefined} · начислено {outcome.credited} · итог {outcome.credited>outcome.stake?"+":""}{outcome.credited-outcome.stake}{/if}</p>
    {/if}
    <button class="bg-brand mt-3 w-full py-3" onclick={share}>{status||"Поделиться итогом"}</button>
  </dialog>
{/if}

<style>
  section,.result,.portraits,.share,header{display:flex;align-items:center}
  section{height:100%;background:#fff5da;color:#152e43}
  section.current{background:#ffcf56}
  .result{flex:1;min-width:0;height:100%;gap:7px;padding:0 6px 0 10px;text-align:left}
  .label{min-width:0;flex:1}
  small,strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  small{font-size:10px;font-weight:750;line-height:1.2}
  strong{font-size:13px;font-weight:900}
  .portraits span,.podium span{display:block;width:32px;aspect-ratio:1;border:2px solid;background:white;border-radius:50%;overflow:hidden}
  .portraits span+span{margin-left:-13px}
  img{width:100%;height:100%;object-fit:contain}
  .share{justify-content:center;gap:6px;border-left:1px dashed #19344477;height:100%;padding:0 10px;font-size:12px;font-weight:850}
  dialog{position:fixed;inset:0;margin:auto;padding:12px 16px 16px;width:min(92vw,360px);max-height:85dvh;color:#193444;background:#fffdf6;border:2px solid;border-radius:10px;box-shadow:0 4px;font-size:14px}
  dialog::backdrop{background:#102636ad}
  header{justify-content:space-between;border-bottom:2px solid}
  h2{font:850 16px var(--font-display)}
  header button{display:grid;place-items:center;width:44px;height:44px}
  .podium{
    display:flex;align-items:end;justify-content:center;gap:4px;
    background:repeating-conic-gradient(#193444 0 25%,#fffdf6 0 50%) center top/16px 16px repeat-x,
      radial-gradient(#19344424 1px,transparent 1px) 0 0/5px 5px,#b6eae4;
    margin:0 -16px 12px;padding:38px 8px 0;border-bottom:3px solid;
  }
  li{flex:1;min-width:0;text-align:center;--step:60px;--paint:#ffcf56}
  li:nth-child(2){order:-1;--step:42px;--paint:#e4edf0}
  li:nth-child(3){--step:30px;--paint:#ffab79}
  .podium span{width:min(74%,60px);margin:0 auto 8px;box-shadow:0 3px;outline:4px solid var(--paint)}
  li:first-child span{width:min(83%,74px)}
  .solo li{max-width:80%;--step:34px}
  .solo li span{width:90px}
  .podium strong{white-space:normal;overflow-wrap:anywhere;line-height:1.15}
  .solo strong{font:850 17px var(--font-display)}
  .podium small{font-size:12px;margin:4px 0 8px}
  .podium b{display:block;height:var(--step);background:var(--paint);border:2px solid;border-bottom:none;font:900 20px/28px var(--font-display)}
  p{margin-top:8px}
  @media(max-width:365px){.share{flex-direction:column;gap:1px;font-size:10px;padding:0 7px}.result{gap:4px;padding-left:6px}.portraits span{width:29px}strong{font-size:12px}}
</style>
