<script lang="ts">
  import {onMount,tick} from "svelte";
  import {ArrowLeft,ArrowUpRight,ChevronLeft,ChevronRight,MountainSnow,Shapes,Apple,PawPrint,Cpu,Star,X,Check,BookOpen} from "lucide-svelte";
  import type {Album} from "@toys/shared";
  import {favoriteToy,fetchAlbum} from "../api.js";

  let {slug}:{slug:string}=$props();
  const chapters=[
    {slug:"olymp",icon:MountainSnow,ink:"#87ded2"},
    {slug:"neuralogo",icon:Cpu,ink:"#bfb0fb"},
    {slug:"animals",icon:PawPrint,ink:"#ffb18e"},
    {slug:"fruits",icon:Apple,ink:"#c3df80"},
    {slug:"shapes",icon:Shapes,ink:"#ffcb59"}
  ];
  let items=$state<Album>([]);
  let loading=$state(true);
  let failed=$state(false);
  let selected=$state<Album[number]>();
  let error=$state("");
  let saving=$state(false);
  let modal:HTMLDialogElement;
  let touchStart:Touch|undefined;
  const collected=(toy:Album[number])=>(toy.appearances??toy.finishes)>0;
  const owned=$derived(items.filter(collected));
  const series=$derived([...new Set(items.map(t=>t.slug))].map(id=>{
    const row=items.filter(t=>t.slug===id);
    const index=chapters.findIndex(c=>c.slug===id);
    const style=chapters[index];
    return {slug:id,row,title:row[0]?.track,count:row.filter(collected).length,icon:style?.icon??BookOpen,ink:style?.ink??"#89daeb",order:index<0?99:index};
  }).sort((a,b)=>a.order-b.order));
  const active=$derived(series.find(s=>s.slug===slug)??series[0]);
  const page=$derived(active?series.indexOf(active):0);
  const number=(n:number)=>String(n).padStart(2,"0");
  const percent=(n:number)=>n.toLocaleString("ru-RU",{maximumFractionDigits:2})+"%";
  const levels=["Обычная","Редкая","Эпическая","Легендарная"];
  function level(rate:number|undefined){
    return rate===undefined?0:rate<=5?3:rate<=15?2:rate<=30?1:0;
  }
  async function load(){
    loading=true;
    failed=false;
    try{items=await fetchAlbum();}catch{failed=true;}
    finally{loading=false;}
  }
  onMount(()=>{void load()});
  function turn(index:number){
    const target=series[index];
    if(target&&index!==page)location.replace("#/album/"+target.slug);
  }
  function swipe(e:TouchEvent){
    const end=e.changedTouches[0];
    if(!touchStart||!end)return;
    const dx=end.clientX-touchStart.clientX;
    if(Math.abs(dx)>60&&Math.abs(dx)>2*Math.abs(end.clientY-touchStart.clientY))turn(page+(dx<0?1:-1));
    touchStart=undefined;
  }
  async function inspect(toy:Album[number]){
    selected=toy;
    error="";
    await tick();
    modal.showModal();
  }
  async function pin(id:number){
    saving=true;
    try{
      if(!(await favoriteToy(id)).saved)throw Error();
      items=items.map(t=>({...t,favorite:t.id===id}));
      if(selected?.id===id)selected=items.find(t=>t.id===id);
    }catch{error="Не удалось сохранить. Попробуй ещё раз.";}
    finally{saving=false;}
  }
</script>

{#snippet sticker(toy:Album[number])}
  {@const rank=level(toy.raceRate)}
  <span class="sticker" class:empty={!collected(toy)} style:--foil={["#7ce4d1","#bda4ff","#ff9fbc","#ffcc43"][rank]}>
    <span class="serial">№{number(toy.cardNumber??toy.id)}
      {#if toy.favorite}<Star size={13} fill="currentColor"/>{:else if collected(toy)}<Check size={14} strokeWidth={4}/>{:else}<span>＋</span>{/if}
    </span>
    <span class="medal"><img src={toy.image} class="toy-art" alt=""/></span>
    <strong>{toy.title}</strong>
    <span class="rarity"><span aria-hidden="true">{"✦".repeat(rank+1)}</span> {toy.raceRate===undefined?"Архив":percent(toy.raceRate)}</span>
  </span>
{/snippet}

<div class="album">
  <header>
    <a href="#/game"><ArrowLeft size={17}/> К трассам</a>
    <span>ГОНКИ ФИШЕК</span>
  </header>
  <div class="title"><h1>Альбом фишек</h1><b>{owned.length} / {items.length}</b></div>
  <div class="progress" aria-hidden="true">{#each items as item,i (item.id)}<i class:full={i<owned.length}></i>{/each}</div>
  {#if loading}<p role="status">Открываем альбом…</p>
  {:else if failed}<button class="py-4 underline" onclick={load}>Не удалось загрузить. Повторить</button>
  {:else if active}
    <nav aria-label="Серии альбома">
      {#each series as chapter,i (chapter.slug)}
        {@const Icon=chapter.icon}
        <button style:--paint={chapter.ink} aria-current={page===i?"page":undefined} aria-label={chapter.title} title={chapter.title} onclick={()=>turn(i)}>
          <Icon size={19} strokeWidth={2.6}/><b>{chapter.count}/{chapter.row.length}</b>
        </button>
      {/each}
    </nav>
    <div role="group" aria-label="Страница альбома" class="binding" ontouchstart={e=>touchStart=e.touches[0]} ontouchend={swipe}>
      {#key active.slug}
      <div class="sheet" style:--paint={active.ink}>
        <div class="chapter">
          <button aria-label="Предыдущая серия" disabled={page===0} onclick={()=>turn(page-1)}><ChevronLeft/></button>
          <div aria-live="polite">
            <small>СЕРИЯ {number(page+1)} / {number(series.length)}</small>
            <h2>{active.title}</h2>
          </div>
          <button aria-label="Следующая серия" disabled={page===series.length-1} onclick={()=>turn(page+1)}><ChevronRight/></button>
        </div>
        <div class="slots">
          {#each active.row as toy (toy.id)}
            <button class="card" aria-label={toy.title+" · "+levels[level(toy.raceRate)]+(collected(toy)?" · в альбоме":" · нет в альбоме")} onclick={()=>inspect(toy)}>
              {@render sticker(toy)}
            </button>
          {/each}
        </div>
        <footer><span>{active.count===active.row.length?"Серия собрана!":"Собрано "+active.count+" из "+active.row.length}</span><b>★ {number(page+1)}</b></footer>
      </div>
      {/key}
    </div>
    <a class="play" href={"#/game/"+active.slug}>На трассу «{active.title}» <ArrowUpRight size={22} strokeWidth={3}/></a>
    <p>Смотри финиш, чтобы собрать всех участников. На карточках указан шанс выхода на старт.</p>
  {:else}<p>Серий пока нет.</p>{/if}
</div>

<dialog bind:this={modal} aria-label={selected?.title??"Карточка"}>
  {#if selected}
    <button class="close" aria-label="Закрыть карточку" onclick={()=>modal.close()}><X/></button>
    <div class="portrait">{@render sticker(selected)}</div>
    <h2>{selected.raceRate===undefined?"В архиве":levels[level(selected.raceRate)]}</h2>
    <p>{selected.track}{selected.raceRate!==undefined?" · на старте в "+percent(selected.raceRate)+" гонок":""}</p>
    {#if collected(selected)}
      <dl>
        <div><dt>Встречи</dt><dd>{selected.appearances??selected.finishes}</dd></div>
        <div><dt>В призах</dt><dd>{selected.finishes}</dd></div>
        <div><dt>Рекорд</dt><dd>{selected.best}</dd></div>
      </dl>
      {#if selected.last}<p>Последняя встреча · {new Date(selected.last).toLocaleDateString("ru-RU")}</p>{/if}
      <button class="play" disabled={saving||selected.favorite} onclick={()=>selected&&pin(selected.id)}><Star size={18}/>{selected.favorite?"На обложке":saving?"Сохраняем…":"На обложку"}</button>
      {#if error}<p role="alert">{error}</p>{/if}
    {:else}
      <p>Чтобы заполнить это место, посмотри финиш с этой фишкой.</p>
      <a class="play" href={"#/game/"+selected.slug}>На трассу <ArrowUpRight size={19}/></a>
    {/if}
  {/if}
</dialog>
<style>
  .album,dialog{--ink:#152e43;--paper:#fff6dd;color:var(--paper);font-weight:700}
  .album{min-height:100dvh;padding:14px 12px 24px;background:radial-gradient(#ffffff12 .8px,transparent 1px) 0 0/5px 5px,linear-gradient(116deg,#205364,#122942 75%)}
  :global(.snowy) .album{background:transparent;min-height:0;flex:1}
  header,.title,.chapter,footer,.serial,.play,nav,nav button,header a,.progress,dl{display:flex;align-items:center;justify-content:space-between}
  header{font-size:13px}
  header a{gap:5px;min-height:36px}
  header span,small,footer,.serial{font:900 11px/1.2 monospace;letter-spacing:.05em}
  header span{color:#8be4d3;letter-spacing:.1em}
  h1{font-size:clamp(20px,6vw,27px);font-weight:900}
  .title b{font-size:16px;color:#ffcf56;white-space:nowrap}
  .progress{gap:2px;margin:9px 0 20px}
  .progress i{height:8px;flex:1;background:#ffffff38;transform:skew(-15deg)}
  .progress .full{background:#ffcf56}
  nav{margin:0 6px 0 13px;gap:2px;align-items:end}
  nav button{gap:3px;flex:1;justify-content:center;flex-wrap:wrap;background:var(--paint);color:var(--ink);font-size:11px;padding:4px 1px 8px;min-height:42px;border-radius:8px 8px 0 0;box-shadow:inset 0 -7px #102f443b;transition:padding .18s}
  nav button[aria-current]{padding-top:10px;padding-bottom:12px;box-shadow:inset 0 4px #fff8df}
  .binding{position:relative;background:#b9a783;border-radius:5px 10px 10px 5px;box-shadow:0 3px #a59c83,0 5px #f7eac5,0 8px #112337;perspective:900px}
  .binding::after{content:"";position:absolute;inset:5px auto 5px -5px;width:23px;background:linear-gradient(transparent 38%,#142a3e 38% 41%,#ccdbd6 41% 44%,#fff 44% 47%,#76989c 47% 52%,#142a3e 52% 56%,transparent 56%) 0 0/17px 12.5% repeat-y,radial-gradient(circle at 16px 47%,#132b40 5px,#cebfa2 5px 6px,transparent 6px) 0 0/100% 12.5%;pointer-events:none}
  .sheet{background:linear-gradient(90deg,#bdafa0,#f6e8c6 9px,#e6d9bb 11px,transparent 22px),radial-gradient(#a886511c .8px,transparent .9px) 0 0/4px 4px,var(--paper);color:var(--ink);padding:10px 10px 9px 25px;border-radius:inherit;transform-origin:left;animation:open .24s ease-out}
  @keyframes open{from{transform:rotateY(-18deg);filter:brightness(.85)}}
  .chapter{text-align:center;margin-bottom:10px;padding-bottom:9px;border-bottom:2px solid}
  .chapter button,.close{display:grid;place-items:center;width:34px;height:40px}
  .chapter button:disabled{opacity:.22}
  small{display:inline-block;background:var(--paint);padding:2px 6px;font-size:10px;transform:skew(-6deg)}
  h2{font:900 clamp(14px,4vw,18px)/1.2 var(--font-display);letter-spacing:-.05em;margin-top:4px}
  .slots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px 7px}
  .card{min-width:0;container-type:inline-size}
  .sticker{display:flex;position:relative;isolation:isolate;overflow:hidden;flex-direction:column;align-items:center;justify-content:space-between;aspect-ratio:.79;padding:4cqw;width:100%;color:var(--ink);border:1px solid;border-radius:5cqw;box-shadow:inset 0 0 0 2cqw #fffdf2,0 2px var(--ink);background:repeating-conic-gradient(from 6deg at 50% 43%,#fff4 0 9deg,transparent 9deg 19deg),linear-gradient(145deg,var(--foil) 20%,#fff5b9 48%,var(--foil) 62%)}
  .sticker::before{content:"";position:absolute;inset:0;background:linear-gradient(112deg,transparent 25%,#fff9 42%,transparent 55%);transform:translateX(-120%);pointer-events:none}
  .card:hover .sticker:not(.empty)::before,dialog[open] .sticker:not(.empty)::before{animation:glint .85s ease}
  @keyframes glint{to{transform:translateX(120%)}}
  .serial{width:100%;height:13cqw;font-size:10.5cqw;font-weight:900;padding:0 2cqw}
  .medal{display:grid;place-items:center;width:63%;aspect-ratio:1;border:1.8cqw solid;border-radius:50%;background:white;box-shadow:0 3cqw var(--ink);overflow:hidden}
  img{width:100%;height:100%;object-fit:contain}
  .sticker strong{font-size:13.9cqw;line-height:1.3;letter-spacing:-.045em;font-weight:900;align-self:stretch;background:var(--ink);color:#fffdf1;transform:rotate(-3deg) skew(-5deg);margin:2cqw -2cqw 0;text-align:center}
  .rarity{display:flex;align-items:center;justify-content:space-evenly;width:100%;font-size:10.5cqw;font-weight:900}
  .rarity span{letter-spacing:-.08em}
  .empty{box-shadow:inset 0 0 0 2cqw #fff9e4,0 1px #918872;background:linear-gradient(125deg,#fff9e4,#e8debf);border:1px dashed #7e795f}
  .empty .medal{opacity:.58;filter:grayscale(1) sepia(.35);box-shadow:none;background:transparent;border-style:dotted}
  .empty strong{background:var(--foil);color:var(--ink)}
  footer{margin-top:12px;border-top:1px solid;padding-top:8px}
  .play{color:var(--ink);justify-content:center;text-align:center;gap:8px;padding:11px 6px;width:100%;margin:20px auto 0;background:#ffcf56;border:2px solid;border-radius:7px;box-shadow:0 3px var(--ink);font-weight:900;font-size:14px}
  p{font-size:13px;font-weight:550;margin-top:12px;line-height:1.4}
  dialog{position:fixed;inset:0;margin:auto;width:min(92vw,350px);max-height:92dvh;background:var(--paper);color:var(--ink);border:3px solid;border-radius:12px;padding:24px 16px 18px;text-align:center}
  dialog::backdrop{background:#081e32cf;backdrop-filter:blur(4px)}
  .close{position:absolute;right:5px;top:3px;z-index:2}
  .portrait{width:min(60vw,33dvh,210px);container-type:inline-size;margin:0 auto 20px;transform:rotate(-3deg)}
  dl{margin:12px 0;border-block:1px solid;padding:8px 0;font-size:12px}
  dl div{flex:1}
  dd{font-size:19px;font-weight:900}
  dialog p{margin-top:7px}
</style>
