<script lang="ts">
  import race from "@phosphor-icons/core/assets/duotone/flag-checkered-duotone.svg?raw";
  import gift from "@phosphor-icons/core/assets/duotone/gift-duotone.svg?raw";
  import medal from "@phosphor-icons/core/assets/duotone/medal-duotone.svg?raw";
  import shop from "@phosphor-icons/core/assets/duotone/storefront-duotone.svg?raw";
  import pilot from "@phosphor-icons/core/assets/duotone/identification-card-duotone.svg?raw";
  import { hapticLight } from "../telegram.js";

  export type TabPage = "game" | "rewards" | "leaderboard" | "shop" | "profile";
  let {active,onSelect,hasRewardPoint=false}:{
    active:TabPage; onSelect:(page:TabPage)=>void; hasRewardPoint?:boolean
  }=$props();
  const tabs:{page:TabPage;label:string;icon:string}[]=[
    {page:"game",label:"Гонки",icon:race},
    {page:"rewards",label:"Награды",icon:gift},
    {page:"leaderboard",label:"Топ",icon:medal},
    {page:"shop",label:"Магазин",icon:shop},
    {page:"profile",label:"Профиль",icon:pilot}
  ];
</script>

<nav aria-label="Основная навигация">
  {#each tabs as tab (tab.page)}
    <button type="button" aria-current={active===tab.page?"page":undefined}
      onclick={()=>{hapticLight();onSelect(tab.page)}}>
      <!-- Встроенные SVG только из пакета Phosphor. -->
      <span aria-hidden="true">{@html tab.icon}</span>
      {tab.label}
      {#if tab.page==="rewards" && hasRewardPoint}
        <i aria-label="Есть награда" role="img"></i>
      {/if}
    </button>
  {/each}
</nav>
<style>
  nav{position:fixed;inset:auto 0 0;z-index:30;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));max-width:28rem;margin:auto;background:#172e40;border-top:3px solid #172e40;padding-bottom:env(safe-area-inset-bottom);box-shadow:0 -4px 0 #19344422}
  button{position:relative;display:grid;justify-items:center;align-content:center;gap:3px;height:68px;color:#fffcf2;font-size:clamp(10px,2.9vw,12px);font-weight:680;transition:background .16s}
  button+button{border-left:1px solid #ffffff26}
  button[aria-current]{background:var(--color-primary);color:var(--ink);font-weight:900;box-shadow:inset 0 -4px #4ba9ac}
  button[aria-current]::after{content:"";position:absolute;right:4px;top:3px;width:13px;height:7px;background:repeating-linear-gradient(-60deg,currentColor 0 2px,transparent 2px 4px)}
  button:focus-visible{outline-offset:-4px;outline:2px solid #ffce57}
  span,span :global(svg){display:block;width:28px;height:28px}
  i{position:absolute;top:8px;left:calc(50% + 9px);background:#ff986e;border:2px solid #172e40;width:11px;height:11px;border-radius:50%}
</style>
