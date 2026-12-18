<script lang="ts">
  import type {Album} from "@toys/shared";
  import {ArrowUpRight,Stamp} from "lucide-svelte";
  let {items,stamps,tracks}:{items:Album;stamps:number;tracks:number}=$props();
  const owned=$derived(items.filter(t=>t.appearances??t.finishes).sort((a,b)=>Number(b.favorite)-Number(a.favorite)||Date.parse(b.last??"")-Date.parse(a.last??"")));
  const front=$derived([...new Set([...owned,...items.filter(t=>t.raceRate===5),...items])].slice(0,3));
</script>
<a class="cover" href={"#/album/"+(owned[0]?.slug??"olymp")}>
  <span class="copy">
    <strong>Альбом фишек</strong>
    <span class="meter"><b>{owned.length} / {items.length}</b><i><em style:width={100*owned.length/items.length+"%"}></em></i></span>
    <span class="passport"><Stamp size={15}/> {stamps===tracks?"Все печати":"Печати гонщика"} · {stamps}/{tracks}</span>
  </span>
  <span class="fan" aria-hidden="true">
    {#each front as toy (toy.id)}
      <span class="mini"><img class="toy-art" alt="" src={toy.image}/><b>{toy.title}</b></span>
    {/each}
  </span>
  <span class="arrow"><ArrowUpRight size={17} strokeWidth={3}/></span>
</a>
<style>
  .cover{position:relative;display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;isolation:isolate;overflow:hidden;padding:15px 13px 15px 24px;color:#142d41;background:repeating-linear-gradient(128deg,transparent 0 74%,#0e5c670f 74% 77%,transparent 77% 79%,#0e5c670f 79% 82%,transparent 82% 100%),radial-gradient(#224a5326 .7px,transparent 1px) 0 0/5px 5px,#83ded1;border:2px solid #142d41;border-radius:5px 10px 10px 5px;box-shadow:0 3px #fff3d4,0 6px #142d41}
  .cover::before{content:"";position:absolute;inset:0 auto 0 0;width:13px;background:repeating-linear-gradient(#182e45 0 12px,#f9c852 12px 15px,#182e45 15px 18px);border-right:3px solid #458c91}
  .copy{display:grid;width:62%;gap:7px;position:relative;z-index:2}
  strong{font:900 clamp(14px,4.35vw,19px)/1.2 var(--font-display);letter-spacing:-.05em}
  .meter,.passport{display:flex;align-items:center;gap:6px;font-size:clamp(10px,3.2vw,12px);font-weight:750}
  .meter{width:90%}
  .meter b{font-size:15px}
  i{flex:1;height:9px;border:2px solid;background:#fffcf0;transform:skewX(-14deg)}
  em{display:block;height:100%;background:#ff7959}
  .fan{position:absolute;width:33%;right:5%;top:50%;transform:translateY(-50%);height:78%}
  .mini{position:absolute;left:25%;width:52%;height:100%;display:grid;justify-items:center;align-content:center;gap:3px;transform:rotate(-5deg);background:repeating-conic-gradient(#ffce54 0 12deg,#ffe68e 12deg 24deg);border:3px solid #fff9ec;border-radius:4px;box-shadow:0 0 0 1.5px #193444,0 4px 0 #193444;transition:rotate .2s}
  .mini:nth-child(2){left:1%;transform:rotate(-21deg) translateY(9%);z-index:-1;background:#ff8868}
  .mini:nth-child(3){left:49%;transform:rotate(18deg) translateY(5%);z-index:-1;background:#beaaff}
  img{width:78%;aspect-ratio:1;border-radius:50%;background:white;border:1.5px solid}
  .mini b{font-size:8px;letter-spacing:-.04em}
  .cover:hover .mini:first-child{rotate:9deg}
  @media(max-width:350px){.fan{width:30%;right:5%;height:72%}.copy{width:65%}.passport{gap:4px}}
  .arrow{position:absolute;right:4px;top:4px}
</style>
