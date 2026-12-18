<script lang="ts">
  import {onMount} from "svelte";
  import {ArrowUpRight, Check} from "lucide-svelte";
  import compass from "@phosphor-icons/core/assets/duotone/compass-duotone.svg?raw";
  import flag from "@phosphor-icons/core/assets/duotone/flag-pennant-duotone.svg?raw";
  import crown from "@phosphor-icons/core/assets/duotone/crown-duotone.svg?raw";
  import {fetchAlbum} from "../api.js";
  import {achievements} from "../achievements.js";

  let {compact=false}:{compact?:boolean}=$props();
  const pins={tour:[compass,"#82d9d4"], fan:[flag,"#ff9b7c"], album:[crown,"#ffcf56"]} as const;
  let list=$state<ReturnType<typeof achievements>>();
  let failed=$state(false);
  const earned=$derived(list?.filter(m=>m.count>=m.goal) ?? []);
  async function load(){
    failed=false;
    try{list=achievements(await fetchAlbum())}catch{failed=true}
  }
  onMount(()=>{void load()});
</script>

{#snippet pin(id:keyof typeof pins,locked:boolean)}
  <span class="pin" class:locked style:--paint={pins[id][1]} aria-hidden="true">{@html pins[id][0]}</span>
{/snippet}

{#if compact}
  {#if earned.length}
    <a class="badges" href="#/rewards">
      <b>Мои значки</b>
      {#each earned as medal}
        <span title={medal.name} aria-label={medal.name} role="img">{@render pin(medal.id,false)}</span>
      {/each}
      <ArrowUpRight size={18}/>
    </a>
  {/if}
{:else}
  <section class="club-sheet">
    <h2 class="club-strip">Значки гонщика {#if list}· {earned.length}/{list.length}{/if}</h2>
    <p class="club-note px-3 pt-3">Досматривай гонки до финиша. Значки появятся в профиле автоматически. Кэпсы не нужны.</p>
    {#if failed}
      <button onclick={load} class="club-row underline">Загрузить достижения ещё раз</button>
    {:else if !list}
      <p class="club-row">Проверяем финиши…</p>
    {:else}
      {#each list as medal}
        {@const won=medal.count>=medal.goal}
        <a class="club-row" href={won?"#/profile":medal.href}>
          <div class="ribbon">{@render pin(medal.id,!won)}</div>
          <span>
            <b>{medal.name}</b>
            <small>{medal.task}</small>
            <span class="progress">
              {#if won}<Check size={16}/>В лицензии
              {:else}
                <progress class="club-progress" max={medal.goal} value={medal.count} aria-label={medal.name}></progress>
                {medal.count}/{medal.goal} · {medal.action}
              {/if}
              <ArrowUpRight size={14}/>
            </span>
          </span>
        </a>
      {/each}
    {/if}
  </section>
{/if}

<style>
  section{overflow:hidden}
  .ribbon{position:relative;padding-bottom:10px}
  .ribbon::before{content:"";position:absolute;inset:50% 7px 0;background:linear-gradient(90deg,#d45440 36%,#fffdf6 36% 64%,#d45440 64%);clip-path:polygon(0 0,100% 0,100% 100%,50% 76%,0 100%)}
  .ribbon:has(.locked)::before{background:#96a7ac}
  .pin{display:block;position:relative;width:48px;padding:5px;border:2px solid;border-radius:50%;box-shadow:0 3px,inset 0 0 0 2px #fff9;color:var(--ink);background:var(--paint)}
  .locked{background:#e2ebeb;color:#516770;border-style:dashed;box-shadow:none}
  .progress,.badges{display:flex;align-items:center;font-size:12px;gap:6px;margin-top:6px}
  .progress{white-space:nowrap}
  progress{min-width:0;flex:1}
  .badges{border-top:1px dashed;padding:10px 12px;margin:0;font-size:13px}
  .badges b{margin-right:auto}
  .badges .pin{width:34px;padding:3px}
</style>
