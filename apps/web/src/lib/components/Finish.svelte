<script lang="ts">
  import type {RoundDto} from "@toys/shared";
  import {Share2,ChevronRight,X} from "lucide-svelte";
  let {round,reward="",current=false,outcome}:{round:RoundDto;reward?:string;current?:boolean;outcome:{win:boolean;toy:string;stake:number;full:boolean;credited?:number}|null}=$props();
  const winners=$derived(round.toys.filter(t=>t.isWin).sort((a,b)=>b.points-a.points||a.orderNumber-b.orderNumber));
  const label=$derived(current?(winners.length>1?"Призёры":"Победитель"):"Прошлая гонка");
  const tied=$derived(winners.length===1 && round.toys.some(t=>!t.isWin && t.points===winners[0]?.points));
  let status=$state("");
  let dialog=$state<HTMLDialogElement>();
  async function share(){
    const text=`Гонки фишек · ${winners.length>1?"Подиум":"Финиш"}\n`+winners.map(t=>t.title+" — "+t.points+" очк.").join("\n");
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
        <small>{label}</small>
        <strong>{winners.length>1?"Подиум · 3 места":winners[0]?.title+" · "+winners[0]?.points+" очк."}</strong>
      </span>
      <ChevronRight size={16}/>
    </button>
    <button class="share" aria-label="Поделиться итогом" onclick={share}><Share2 size={16}/><span role="status">{status||"Поделиться"}</span></button>
  </section>
  <dialog bind:this={dialog} aria-label="Подробности финиша">
    <header><h2>{winners.length>1?"Подиум":"Финиш"}</h2><button aria-label="Закрыть итог" onclick={()=>dialog?.close()}><X/></button></header>
    {#each winners as t,i (t.id)}
      <div class="row"><b>{i+1}</b><span><img class="toy-art" src={t.imageUrl} alt=""/></span><strong>{t.title}</strong><b>{t.points} очк.</b></div>
    {/each}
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
  section,.result,.portraits,.share,header,.row{display:flex;align-items:center}
  section{height:100%;background:#fff5da;color:#152e43}
  section.current{background:#ffcf56}
  .result{flex:1;min-width:0;height:100%;gap:7px;padding:0 6px 0 10px;text-align:left}
  .label{min-width:0;flex:1}
  small,strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  small{font-size:10px;font-weight:750;line-height:1.2}
  strong{font-size:13px;font-weight:900}
  .portraits span,.row span{display:block;width:32px;aspect-ratio:1;border:2px solid;background:white;border-radius:50%;overflow:hidden}
  .portraits span+span{margin-left:-13px}
  img{width:100%;height:100%;object-fit:contain}
  .share{justify-content:center;gap:6px;border-left:1px dashed #19344477;height:100%;padding:0 10px;font-size:12px;font-weight:850}
  dialog{position:fixed;inset:0;margin:auto;padding:12px 16px 16px;width:min(92vw,360px);max-height:85dvh;color:#193444;background:#fffdf6;border:2px solid;border-radius:10px;box-shadow:0 4px;font-size:14px}
  dialog::backdrop{background:#102636ad}
  header{justify-content:space-between;border-bottom:5px solid #ffcf56}
  h2{font:850 16px var(--font-display)}
  header button{display:grid;place-items:center;width:44px;height:44px}
  .row{gap:9px;padding:10px 0;border-bottom:1px dashed #19344455}
  .row b:last-child{margin-left:auto}
  p{margin-top:8px}
  @media(max-width:365px){.share{flex-direction:column;gap:1px;font-size:10px;padding:0 7px}.result{gap:4px;padding-left:6px}.portraits span{width:29px}strong{font-size:12px}}
</style>
