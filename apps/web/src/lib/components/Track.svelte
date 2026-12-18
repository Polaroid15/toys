<script lang="ts">
  import {winter} from "../winter.js";
  import type {Snippet} from "svelte";
  import type {RoundDto} from "@toys/shared";
  import {lanePosition} from "../track.js";
  let {round,predictionOpen,predicted,predict,amounts,open,choose,crossing,children}:{predictionOpen:boolean;predicted?:{id:number;title:string};predict:(id:number)=>void;children:Snippet;round:RoundDto;crossing:boolean;amounts:Record<number,number>;open:boolean;choose:(id:number)=>void}=$props();
  const colors=["#9ae0ca","#ffae87","#ffce57","#bfb1fa","#cdea8c","#fda9c9","#99d3fa","#ff946a"];
  const max=$derived(Math.max(0,...round.toys.map(t=>t.points)));
  const running=$derived(round.state==="running" || crossing);
  const festive=$derived(winter&&round.gameSlug==="olymp");
  const vertical=$derived(round.config.winnerMode==="olymp");
  const lastStep=$derived(running && round.currentIteration===round.iterationsCount);
  const sprint=$derived(running && round.currentIteration>=round.iterationsCount-2);
  const travel=$derived(Math.min(1800,round.config.iterationMs*.97));
  let play=$state(false);
  export function findingLeader(){return play && running && !crossing;}
  let answered=$state(-1);
  let correct=$state(0);
  let attempts=$state(0);
  let feedback=$state("");
  function tap(id:number,points:number){
    if(open){choose(id);return;}
    if(!play && predictionOpen){predict(id);return;}
    if(!play||!running||crossing||answered===round.currentIteration||!max)return;
    answered=round.currentIteration;
    attempts++;
    if(points===max){correct++;feedback="Точно!";}else feedback="У лидера "+max+" очк.";
  }
</script>

<div class="lanes" class:festive class:vertical class:running class:sprint class:crossing style:--travel={crossing?"1050ms":running?travel+"ms":"360ms"} style:--count={round.toys.length}>
  {#if vertical}<div class="peak">{#if festive}<span>★</span> К звезде <span>★</span>{:else}<span>▲</span> Вершина <span>▲</span>{/if}</div>{/if}
  <div class="gridway">
  {#each round.toys as toy,i (toy.id)}
    {@const mine=amounts[toy.id]}
    {@const position=lanePosition(round,toy,max,round.config.maxStepPerIteration)}
    <button class="lane" class:lead={!lastStep && (running?toy.points===max && max>0:toy.isWin===true)} class:mine={!!mine} class:predicted={predicted?.id===toy.id} disabled={!open && !(predictionOpen && !play) && !(play && running && !crossing && answered!==round.currentIteration && max)}
      aria-label={(predictionOpen&&!play?"Личный прогноз · ":predicted?.id===toy.id?"Твой прогноз · ":"")+"Дорожка "+toy.orderNumber+" · "+toy.title+" · "+toy.points+" очк."} onclick={()=>tap(toy.id,toy.points)}
      style:--paint={colors[i%colors.length]}>
      <span class="name"><b>{toy.orderNumber}</b>{toy.title}{#if mine}<small>Моя · {mine}</small>{:else if predicted?.id===toy.id}<small>Прогноз</small>{/if}</span>
      <span class="road">
        <span class="piece" style:--at={position+"%"}><span class="disc"><img class="toy-art" src={toy.imageUrl} alt=""/></span></span>
      </span>
      <strong>{toy.points}</strong>
    </button>
  {/each}
  </div>
</div>
<div class="rail">
  {#if running && !crossing}
    {#if play}
      <strong>{answered===round.currentIteration ? feedback : "Нажми на лидера"}</strong>
      <span>{correct} / {attempts}</span>
      <button onclick={()=>play=false}>Стоп</button>
    {:else}
      {#if predictionOpen}
        <span class="prompt">Нажми на фишку<br/>Прогноз видишь только ты</span>
      {:else if predicted}
        <span class="prompt">Личный прогноз<br/>{predicted.title}</span>
      {:else}
        <span>На внимание · бесплатно</span>
      {/if}
      <button onclick={()=>play=true}>Найди лидера</button>
    {/if}
  {:else if round.state==="finished" && !crossing && attempts}
    <strong>Лидер найден верно {correct} из {attempts} раз</strong>
  {:else}
    {@render children()}
  {/if}
</div>
<style>
  .rail{display:flex;align-items:center;justify-content:space-around;gap:4px;height:36px;font-size:12px;font-weight:650;text-align:center;padding-top:4px}
  .rail button{font-weight:850;text-decoration:underline;height:100%}
  .rail span{font-size:11px}
  .rail .prompt{font-size:11px;line-height:1.15;font-weight:750}
  .lanes .lane.predicted{background:#ffdf83;box-shadow:inset 0 0 0 2px #193444}
  .predicted small{font-weight:900;line-height:1.1}
  .lane.predicted .piece{outline:2px solid #193444;outline-offset:2px;border-radius:50%}
  .lanes{--row:clamp(30px,min(6.2svh,(100svh - 310px)/var(--count)),56px);--size:min(38px,calc(var(--row) - 4px));border:2px solid #193444;border-radius:8px;overflow:hidden;background:#fffdf6;color:#193444}
  .lane{display:grid;grid-template-columns:30% 1fr 36px;align-items:center;width:100%;height:var(--row);text-align:left;border-left:4px solid var(--paint);position:relative}
  .lane+.lane{border-top:1px dashed #19344444}
  .lane:nth-child(even){background:#19344408}
  .lane.mine,.lane:enabled:active{background:color-mix(in srgb,var(--paint) 50%,white)}
  .lane:focus-visible{outline-offset:-3px}
  .name{display:block;padding-left:4px;font-size:clamp(10px,2.95vw,12px);font-weight:750;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  b{font-size:10px;font-weight:850;margin-right:4px;color:#496374}
  small{display:block;font-size:10px}
  .lane strong{text-align:center;font-variant-numeric:tabular-nums;font-size:13px;font-weight:850;border-radius:4px;margin:0 2px}
  .lead strong{background:#ffcf4d}
  .road{position:relative;isolation:isolate;margin-right:var(--size);height:100%}
  .road::before{content:"";position:absolute;inset:calc(50% - 1px) -23px auto 0;height:2px;background:repeating-linear-gradient(90deg,#1934442b 0 8px,transparent 8px 18px)}
  .running .road::before{animation:speed .6s linear infinite}
  .road::after{content:"";position:absolute;right:calc(2px - var(--size)/2);top:0;width:10px;height:100%;background:repeating-conic-gradient(#193444 0 25%,white 0 50%) 0 0/10px 10px}
  .piece{position:absolute;top:50%;left:var(--at);translate:0 -50%;width:var(--size);height:var(--size);transition:left var(--travel) cubic-bezier(.27,.1,.4,1);z-index:1}
  .crossing .piece{transition-timing-function:cubic-bezier(.27,.12,.58,1)}
  .piece::before{content:"";position:absolute;right:60%;top:27%;width:min(7vw,32px);height:46%;background:repeating-linear-gradient(0deg,var(--paint) 0 3px,transparent 3px 7px);clip-path:polygon(0 50%,100% 0,100% 100%);opacity:0}
  .lanes:not(.vertical) .disc img[src*="/fruits/"],.disc img[src*="/animals/"],.disc img[src*="/shapes/"]{transform:scale(1.34)}
  .running .piece::before{opacity:1}
  img{width:100%;height:100%;object-fit:contain}
  .disc{display:block;width:100%;height:100%;overflow:hidden;border-radius:50%;border:2px solid #193444;background:white;box-shadow:-3px 1px var(--paint)}
  .running .disc{animation:roll .48s ease-in-out infinite alternate}
  .lane:nth-child(even) .disc{animation-delay:-.28s}
  .running .lead .disc{box-shadow:0 0 0 2px #ffbf22,-4px 2px var(--paint)}
  .sprint .road::before{animation-duration:.26s}
  .sprint .disc{animation-duration:.26s}
  @keyframes roll{from{transform:translateY(1px) rotate(-5deg)}to{transform:translateY(-2px) rotate(6deg)}}
  @keyframes speed{to{background-position:-36px 0}}
  @keyframes climb{to{background-position:0 36px}}
  .vertical{background:linear-gradient(#84cbea,#e5faf9 68%,#fff8dd);--size:min(41px,calc((min(100vw,448px) - 70px) / var(--count) - 6px))}
  .peak{text-transform:uppercase;display:flex;justify-content:center;align-items:center;gap:12px;background:#193444;color:white;font:700 11px var(--font-display);letter-spacing:.13em;height:26px}
  .peak span{color:#ffcf4d}
  .vertical .gridway{display:grid;grid-template-columns:repeat(var(--count),minmax(0,1fr))}
  .vertical .lane{grid-template-columns:1fr;grid-template-rows:26px 1fr 48px;justify-items:center;align-items:stretch;height:clamp(185px,min(42svh,100svh - 378px),440px);border:0;border-bottom:5px solid var(--paint);text-align:center;min-width:0}
  .vertical .lane+.lane{border-left:1px dashed #19344466}
  .vertical .road{grid-row:2;width:var(--size);height:auto;margin:0 0 var(--size)}
  .vertical.running .road::before{animation-name:climb}
  .vertical .road::before{inset:12px auto -16px 50%;height:auto;width:2px;background:repeating-linear-gradient(#19344433 0 8px,transparent 8px 18px)}
  .vertical .road::after{width:calc((min(100vw,448px) - 54px) / var(--count));height:10px;left:50%;translate:-50% 0;top:calc(var(--size)/2 + 2px)}
  .vertical .piece{top:calc(100% - var(--at));left:0;translate:none;transition-property:top}
  .vertical .piece::before{rotate:-90deg;top:78%;right:15%}
  .vertical .name{grid-row:3;max-width:100%;padding:0;font-size:clamp(9px,2.75vw,12px);align-self:center}
  .vertical b{display:block;margin:0}
  .vertical strong{grid-row:1;align-self:center;width:90%}
  @media(max-width:355px){.lanes:not(.vertical){--size:min(32px,calc(var(--row) - 4px))}.lane{grid-template-columns:32% 1fr 33px}}
  .festive{background:url("/winter/flakes.svg") repeat,linear-gradient(#8bd7df,#d2f3fa 65%,#fffdf6)}
  .festive .peak{background:repeating-linear-gradient(120deg,#ad3d35 0 14px,#c6493b 14px 24px)}
  .festive .lane{border-bottom-color:#197d75}
  .festive .lane:nth-child(even){border-bottom-color:#d55343}
</style>
