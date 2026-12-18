<script lang="ts">
  import { winter } from "../winter.js";
  import { onMount } from "svelte";
  import { ArrowRight, Flag, Users } from "lucide-svelte";
  import type { GameDto } from "@toys/shared";
  import GameInfo from "../components/GameInfo.svelte";
  import AlbumCover from "../components/AlbumCover.svelte";
  import type {Album} from "@toys/shared";
  import { fetchAlbum, fetchGames } from "../api.js";
  import { navigate } from "../router.js";
  import { hasStamp } from "../passport.js";

  const modes = {
    olymp:["Восхождение","Вверх по склону · один победитель"],
    easy: ["Спринт", "Угадай лидера • до 6 игрушек"],
    norm: ["Подиум", "Угадай любую игрушку из тройки лидеров"],
    rich: ["Классика", "Угадай победителя гонки"],
  } satisfies Record<GameDto["mode"], string[]>;

  let games = $state<GameDto[]>([]);
  let loading = $state(true);
  let failed = $state(false);
  let album=$state<Album|null>(null);
  let visited = $derived(games.filter((game) => album ? album.some(t=>t.slug===game.slug && t.finishes) : hasStamp(game.slug)));

  async function load() {
    failed = false;
    loading = true;
    try {
      album=await fetchAlbum().catch(()=>null);
      games = [...await fetchGames()].sort((a,b) => Number(b.slug==="olymp") - Number(a.slug==="olymp") || b.ccu - a.ccu);
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }
  onMount(() => { void load(); });
</script>

<header class="flex items-center justify-between gap-2">
  <h1 class="text-2xl font-black tracking-tight">Выбери трассу</h1>
  <div class="checks" aria-hidden="true"></div>
</header>
<details class="mb-4 text-sm">
  <summary class="cursor-pointer py-3 font-semibold underline underline-offset-4">Как играть?</summary>
  <p class="pb-3">Можно просто смотреть. Пока открыт выбор, нажми на игрушку и подтверди сумму поддержки. Сменить игрушку до финиша нельзя. Очки растут случайно. Если твоя игрушка попадёт в число лидеров по правилам трассы, ты получишь долю фонда. Если никто не поддержал лидеров, поддержка возвращается. В новых гонках участвуют только игроки. Доля платформы указана до подтверждения. Из остатка 70% возвращаются всем по доле участия. Остальное делится поровну между лидерами с поддержкой, затем по вкладу игроков.</p>
</details>
{#if loading}
  <p role="status">Готовим трассы…</p>
{:else if failed || !games.length}
  <p>{failed ? "Не удалось загрузить трассы" : "Сейчас нет открытых трасс"}</p>
  <button type="button" class="my-3 rounded-xl bg-surface px-5 py-3 font-bold" onclick={load}>Обновить</button>
{:else}
  {#each games as game, index (game.id)}
    {@const holiday=winter && game.slug==="olymp"}
    {#if !index && !holiday}{@render passport()}{/if}
    <article class:holiday class:olymp={game.mode==="olymp"}>
    <button type="button" class="ticket" onclick={() => navigate(`/game/${game.slug}`)}>
      <span class="scene" style:background={holiday?undefined:game.mode==="olymp"?"#a6d9fc":["var(--color-primary)","#ffce57","#ffad91","#c6bdff"][index % 4]}>
        <span class="mode">{holiday?"Сезон 2027":game.mode==="olymp"?"↑ Вверх":modes[game.mode][0]}</span>
        {#if visited.includes(game)}<span class="seal"><Flag size={13} /> Финиш</span>{/if}
        {#each game.previewToys.slice(0, 3) as url, i (i)}
          <span class="racer"><img src={url} alt="" class="toy-art h-full w-full rounded-full object-contain" /></span>
        {:else}
          <Flag size={44} />
        {/each}
      </span>
      <span class="flex items-center gap-3 px-4 py-3">
        <span class="min-w-0 flex-1">
          <span class="flex flex-wrap items-center gap-x-3">
            <strong class="text-lg font-black break-words">{game.title}</strong>
            {#if game.ccu > 0}
              <span class="flex items-center gap-1 text-xs"><Users size={14} /> Онлайн {game.ccu}</span>
            {/if}
          </span>
          <span class="block text-[13px]">{holiday?"5 из 9 · одна вершина":game.slug==="neuralogo"?"6 из 9 · Собери коллекцию":game.slug==="animals"?"5 из 12 · один победитель":game.slug==="fruits"?"8 из 12 · один победитель":game.slug==="shapes"?"8 из 12 · три призовых места":modes[game.mode][1]}</span>
        </span>
        <span class="go">{#if holiday}<span>Старт</span>{/if}<ArrowRight size={23} strokeWidth={3} /></span>
      </span>
    </button>
    <div class="guide"><GameInfo title={game.title} mode={game.mode}/></div>
    </article>
    {#if holiday}{@render passport()}{/if}
  {/each}
{/if}

{#snippet passport()}
  {#if album?.length}
    <AlbumCover items={album} stamps={visited.length} tracks={games.length}/>
  {:else}
    <p class="mb-3">Печати гонщика · {visited.length}/{games.length}. <a class="underline" href="#/album">Открыть альбом</a></p>
  {/if}
{/snippet}

<style>
  @media(max-width:360px){h1{font-size:20px}}
  .checks { width: 64px; height: 16px; transform: skew(-14deg); background: repeating-conic-gradient(currentColor 0 25%, transparent 0 50%) 0 0/16px 16px; }
  .ticket { border-radius: 12px; }
  article {position:relative;margin:0 0 18px}
  .guide{position:absolute;top:7px;right:7px;z-index:2}
  .olymp .scene::before{background:linear-gradient(135deg,transparent 50%,#ecfbff 50%) 0 0/50% 100%,linear-gradient(45deg,#92b7ec 50%,transparent 50%);clip-path:polygon(0 85%,18% 45%,27% 65%,52% 12%,67% 55%,80% 34%,100% 80%,100% 100%,0 100%)}
  .olymp .racer+.racer{margin-bottom:13px}
  .ticket { display: block; width: 100%; overflow: hidden; background: #fffdf6; color: #193444; text-align: left; border: 2px solid; box-shadow: 0 4px #193444; }
  .ticket:active { transform: translateY(3px); box-shadow: 0 1px #193444; }
  .scene { position: relative; display: flex; justify-content: center; align-items: end; height: 108px; padding-bottom: 9px; border-bottom: 2px solid; overflow: hidden; }
  .scene::before { content: ""; position: absolute; inset: 0; background: repeating-linear-gradient(-15deg,transparent 0 28px,#fff6 28px 30px); }
  .racer { position: relative; width: 62px; height: 62px; background: white; border-radius: 50%; border: 2px solid; box-shadow: 0 3px; transform: rotate(-12deg); }
  .racer + .racer { width: 78px; height: 78px; margin: 0 -4px 5px; z-index: 1; transform: none; }
  .racer + .racer + .racer { width: 62px; height: 62px; margin: 0; transform: rotate(12deg); z-index: 0; }
  .mode, .seal { position: absolute; top: 8px; padding: 3px 7px; font-size: 11px; font-weight: 850; text-transform: uppercase; letter-spacing: .04em; }
  .mode { z-index:2;left: 8px; background: #193444; color: white; border-radius: 5px; }
  .seal { left: 7px;top:auto;bottom:6px; background:#fffdf6;z-index:2; display: flex; align-items: center; gap: 3px; border: 2px solid; transform: rotate(5deg); border-radius: 6px; }
  .go { flex:none; margin-left:auto;display: grid; place-items: center; width: 44px; height: 44px; background: var(--color-primary); border: 2px solid; border-radius: 50%; }

  .holiday .ticket{border:3px solid #102638;box-shadow:0 5px #102638,0 0 0 2px #82d9d4}
  .holiday .scene{height:auto;aspect-ratio:720/338;background:#174366 url("/winter/summit.svg") center/cover;padding:0;align-items:flex-end;gap:3%;isolation:isolate}
  .holiday .scene::before{background:url("/winter/flakes.svg") repeat;opacity:.6;animation:powder 16s linear infinite;clip-path:none}
  @keyframes powder{to{background-position:0 190px}}
  .holiday .racer,.holiday .racer+.racer+.racer{width:16%;height:auto;aspect-ratio:1;margin:0 0 3%;transform:rotate(-12deg);box-shadow:0 3px #193444,0 7px 0 #65a2be77}
  .holiday .racer+.racer{width:19%;height:auto;aspect-ratio:1;margin:0 0 9%;transform:none}
  .holiday .racer+.racer+.racer{transform:rotate(12deg)}
  .holiday .mode{background:#ffcf53;color:#16344b;transform:rotate(-3deg);border:2px solid;font-weight:900;font-size:10px}
  .holiday strong{font-size:clamp(14px,4vw,18px);line-height:1.25}
  .holiday .go{display:flex;align-items:center;gap:4px;padding-inline:10px;width:auto;border-radius:8px;box-shadow:0 2px;font-weight:850;font-size:14px}
  .holiday .go :global(svg){transform:rotate(-45deg);width:18px}
  .holiday .seal{font-size:9px;bottom:4px}
  @media(max-width:375px){.holiday .go span{display:none}.holiday .go{width:40px;height:40px}.holiday .mode{font-size:9px}}
</style>
