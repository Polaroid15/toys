<script lang="ts">
  import { points } from "../counts.js";
  import {onMount} from "svelte";
  import {Cheer,Party,PartySelf,PartyRoster,PartyReaction,PartyNotice,type RoundDto} from "@toys/shared";
  import {Users,Send,Copy,Medal,Trophy,Crown,ChevronDown} from "lucide-svelte";
  import type {Socket} from "socket.io-client";
  import {avatar,invitation,clearInvitation,inviteLink} from "../tribune.js";
  let {socket,slug,account,round,canPick}:{socket:Socket;slug:string;account:string;round:RoundDto;canPick:boolean}=$props();
  const storageKey=$derived("toys:tribune:"+account);
  let code=$state("");
  let draft=$state("");
  let invited=$state(false);
  let expanded=$state(false);
  let alias=$state("");
  let roster=$state<PartyRoster>();
  let reaction=$state<PartyReaction>();
  let message=$state("");
  let cooldown=$state(false);
  let noticeTimer:ReturnType<typeof setTimeout>;
  let reactionTimer:ReturnType<typeof setTimeout>;
  let cooldownTimer:ReturnType<typeof setTimeout>;
  let retryTimer:ReturnType<typeof setTimeout>;
  const link=$derived(code?inviteLink(location.origin,slug,code,import.meta.env.VITE_TELEGRAM_APP_URL??""):"");
  const local=$derived(/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(link));
  const picks=$derived(roster?.picks.filter(p=>p.roundId===round.roundId)??[]);
  const fans=$derived(roster?.members.slice().sort((a,b)=>Number(b===alias)-Number(a===alias)) ?? []);
  const mine=$derived(picks.find(p=>p.alias===alias));
  export function hasFanPick(){return !!mine;}
  const medals=[{at:1,name:"Дуэт",icon:Medal},{at:5,name:"Команда",icon:Trophy},{at:20,name:"Легенды",icon:Crown}];
  function flash(text:string){
    clearTimeout(noticeTimer);
    message=text;
    noticeTimer=setTimeout(()=>message="",3500);
  }
  function connect(){
    if(!code||!socket.connected)return;
    socket.emit("party:join",{slug,code});
  }
  function join(value:string,creating=false){
    const p=Party.safeParse({slug,code:value.trim().toUpperCase()});
    if(!p.success){flash("Введи 12 символов. Подойдут цифры 0–9 и латинские буквы A–F.");return;}
    invited=false;
    clearInvitation();
    code=p.data.code;
    draft="";
    expanded=creating;
    connect();
  }
  function create(){
    join(Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>x.toString(16).padStart(2,"0")).join(""),true);
  }
  function reset(){
    roster=undefined;
    reaction=undefined;
    alias="";
    clearTimeout(retryTimer);
  }
  function decline(){
    clearInvitation();
    invited=false;
    expanded=false;
    draft="";
    const saved=Party.safeParse({slug,code:localStorage.getItem(storageKey)});
    if(saved.success){code=saved.data.code;connect();}
  }
  function leave(){
    if(code&&socket.connected)socket.emit("party:leave");
    reset();
    code="";
    message="";
    draft="";
    clearInvitation();
    invited=false;
    expanded=false;
    localStorage.removeItem(storageKey);
  }
  function promptInvite(){
    if(invitation?.slug!==slug)return;
    const incoming=invitation.code;
    if(incoming===code){clearInvitation();expanded=true;return;}
    if(code&&socket.connected)socket.emit("party:leave");
    reset();
    code="";
    draft=incoming;
    invited=true;
    expanded=true;
  }
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);flash("Скопировано");}
    catch {flash("Выдели и скопируй код вручную");}
  }
  function share(){
    const url="https://t.me/share/url?url="+encodeURIComponent(link)+"&text="+encodeURIComponent("Болеем вместе? Вход на нашу трибуну");
    if(window.Telegram?.WebApp?.openTelegramLink)window.Telegram.WebApp.openTelegramLink(url);
    else window.open(url,"_blank","noopener,noreferrer");
  }
  function cheer(text:string){
    socket.volatile.emit("party:cheer",text);
    cooldown=true;
    cooldownTimer=setTimeout(()=>cooldown=false,1550);
  }
  export function watched(roundId:number){
    if(alias&&socket.connected)socket.emit("party:watched",{roundId});
  }
  onMount(()=>{
    function self(raw:unknown){
      const p=PartySelf.safeParse(raw);
      if(!p.success||p.data.slug!==slug||p.data.code!==code)return;
      alias=p.data.alias;
      localStorage.setItem(storageKey,code);
    }
    function update(raw:unknown){
      const p=PartyRoster.safeParse(raw);
      if(!p.success||p.data.slug!==slug||p.data.code!==code)return;
      const before=roster?.finishes;
      roster=p.data;
      if(before!==undefined&&before<roster.finishes){
        const medal=medals.find(m=>m.at===p.data.finishes);
        flash(medal?"Открыт значок «"+medal.name+"»!":"Ещё один общий финиш!");
      }
    }
    function react(raw:unknown){
      const p=PartyReaction.safeParse(raw);
      if(!p.success||p.data.slug!==slug||p.data.code!==code)return;
      clearTimeout(reactionTimer);
      reaction=p.data;
      reactionTimer=setTimeout(()=>reaction=undefined,2200);
    }
    function notice(raw:unknown){
      const n=PartyNotice.safeParse(raw);
      if(code&&n.success){
        flash(n.data==="Выбор уже закрыт или сделан"?"В этой гонке уже нельзя выбрать фишку":n.data);
        if(!alias){clearTimeout(retryTimer);retryTimer=setTimeout(connect,900);}
      }
    }
    socket.on("connect",connect).on("disconnect",reset).on("party:self",self).on("party:roster",update).on("party:reaction",react).on("party:notice",notice);
    window.addEventListener("tribune-invite",promptInvite);
    const saved=Party.safeParse({slug,code:localStorage.getItem(storageKey)});
    if(saved.success)code=saved.data.code;
    promptInvite();
    connect();
    return ()=>{
      window.removeEventListener("tribune-invite",promptInvite);
      clearTimeout(noticeTimer);clearTimeout(reactionTimer);clearTimeout(cooldownTimer);clearTimeout(retryTimer);
      socket.off("connect",connect).off("disconnect",reset).off("party:self",self).off("party:roster",update).off("party:reaction",react).off("party:notice",notice);
      if(code&&socket.connected)socket.emit("party:leave");
    };
  });
</script>

{#snippet face(id:string)}
  {@const a=avatar(id)}
  <span class="face" style:border-color={a.paint}><img class="toy-art" src={"/content/variants/animals/"+a.icon+".svg"} alt=""/></span>
{/snippet}

<section class="stand" class:live={!!roster}>
  <button class="heading" aria-expanded={expanded} onclick={()=>expanded=!expanded}>
    <Users size={18}/>{invited?"Приглашение на трибуну":"Своя трибуна"}
    <span>{roster?"Зрители · "+fans.length:code?"Подключаемся…":invited?"":"Смотреть вместе"}</span><ChevronDown size={16}/>
  </button>
  {#if roster}
    <div class="crowd">
      {#each fans as id (id)}
        {@const pick=picks.find(p=>p.alias===id)}
        {@const toy=round.toys.find(t=>t.id===pick?.toyId)}
        <div class="fan" class:self={id===alias}>
          {@render face(id)}
          <div><b>{id===alias?"Ты":avatar(id).label}</b><span>{toy ? toy.title : id===alias ? "Смотришь" : "Смотрит"}</span></div>
          {#if toy}<span class="choice"><img src={toy.imageUrl} class="toy-art" alt=""/></span>{/if}
        </div>
      {/each}
    </div>
    {#if canPick && !mine}
      <div class="pickers" style:--columns={round.toys.length>6?4:round.toys.length}>
        <b>За кого болеешь? <span>Бесплатно</span></b>
        {#each round.toys as toy (toy.id)}
          <button aria-label={"Выбрать фишку «"+toy.title+"» на трибуне"} title={toy.title} onclick={()=>socket.emit("party:pick",{roundId:round.roundId,toyId:toy.id})}>
            <span class="choice"><img class="toy-art" src={toy.imageUrl} alt=""/></span>
            <span class="toy-name">{toy.title}</span>
          </button>
        {/each}
      </div>
    {/if}
    <div class="cheers">
      {#each Cheer.options as text}
        <button disabled={cooldown} onclick={()=>cheer(text)}>{text}</button>
      {/each}
    </div>
  {/if}
  {#if expanded}
    <div class="panel">
      {#if !code}
        <p>На трибуне другие зрители увидят твой игровой псевдоним и фишку, за которую ты болеешь. Имя в Telegram и баланс скрыты.</p>
        <p>Для рейтинга мы сохраняем твой выбор и финиши под псевдонимом. Очки и значки видны всем, у кого есть ссылка или код.</p>
        <p>Вход сохранится на этом устройстве до выхода. Код общий для всех трасс. Чтобы смотреть вместе, откройте одну и ту же трассу.</p>
        {#if !invited}
          <button class="primary" onclick={create}>Создать трибуну</button>
        {/if}
        <form onsubmit={e=>{e.preventDefault();join(draft)}}>
          <input aria-label="Код трибуны" placeholder="Код друга" maxlength="12" bind:value={draft}/>
          <button class="primary" type="submit">Войти</button>
        </form>
        {#if invited}<button class="link" onclick={decline}>Отклонить приглашение</button>{/if}
      {:else}
        {#if alias}<div class="identity">{@render face(alias)} Твой псевдоним · {avatar(alias).label}</div>{/if}
        <div class="actions">
          <button class="primary" aria-label="Скопировать ссылку" onclick={()=>copy(link)}><Copy size={15}/> Ссылка</button>
          <button class="primary" onclick={share}><Send size={15}/> Telegram</button>
        </div>
        <div class="roomcode"><strong>{code}</strong><button class="link" onclick={()=>copy(code)}>Скопировать код</button></div>
        {#if local}<p>Локальная ссылка откроется только на этом компьютере.</p>{/if}
        {#if roster}
          <h3>Общие финиши · {roster.finishes}</h3>
          <div class="medals">
            {#each medals as m}
              {@const Icon=m.icon}
              <div class:earned={roster.finishes>=m.at}><Icon size={24}/>{m.name}<small>{roster.finishes>=m.at?"Получено":roster.finishes+" / "+m.at}</small></div>
            {/each}
          </div>
          <h3>Рейтинг трибуны</h3>
          <p>До старта выбери одну фишку бесплатно. Изменить выбор нельзя. Досмотри гонку хотя бы с одним другом. Если твоя фишка попадёт в призы, ты получишь 1 очко.</p>
          {#each roster.standings as row,i (row.alias)}
            <div class="score">{i+1} {@render face(row.alias)} {avatar(row.alias).label}{row.alias===alias?" · ты":""}<b>{points(row.score)}</b></div>
          {/each}
        {:else}
          <button class="link" onclick={connect}>Подключиться снова</button>
        {/if}
        <button class="link" onclick={leave}>Покинуть трибуну</button>
      {/if}
    </div>
  {/if}
  {#if message}<p role="status" class="flash">{message}</p>{/if}
  {#if reaction}
    {#key reaction}
      <div class="shout" role="status">{@render face(reaction.alias)} {reaction.alias===alias?"Ты":avatar(reaction.alias).label} · {reaction.text}</div>
    {/key}
  {/if}
</section>
<style>
  .stand{position:relative;margin:8px 0 12px;color:#193444;background:#fffdf6;border:2px solid;border-radius:10px;box-shadow:0 3px #193444;font-size:13px;line-height:1.35}
  .stand::before{content:"";display:block;height:6px;border-radius:7px 7px 0 0;background:repeating-linear-gradient(-60deg,#193444 0 6px,#82d9d4 6px 12px)}

  .stand.live{background:#193444;color:#fffdf6;border-color:#193444}
  .heading,.actions,.score,.identity,.crowd,.fan,.pickers,.cheers,.shout,form,.primary{display:flex;align-items:center;gap:6px}
  .heading{width:100%;padding:0 10px;min-height:44px;font-weight:850}
  .heading span{margin-left:auto;font-size:11px}
  .heading[aria-expanded=true] :global(svg:last-child){rotate:180deg}
  .crowd{overflow-x:auto;padding:2px 8px 8px;scroll-snap-type:x proximity}
  .fan{display:flex;flex:0 0 calc(50% - 3px);min-width:0;padding:6px;gap:5px;background:#102537;border-radius:6px;font-size:12px;scroll-snap-align:start}
  .fan.self{box-shadow:inset 0 0 0 1px #82d9d4}
  .fan div{min-width:0;flex:1}
  .fan b,.fan div span{display:block;overflow-wrap:anywhere;line-height:1.2}
  .fan div span{color:#89e1d6}
  .fan div{display:grid;gap:2px}
  @media(max-width:365px){.fan{font-size:11px;padding:5px 4px;gap:3px}.fan .face{width:26px;height:26px}}
  .face,.choice{width:32px;height:32px;border-radius:50%;border:2px solid #fffdf6;background:white;object-fit:contain;flex:none}
  .face{display:grid;place-items:center;overflow:hidden;border-width:3px}
  .face img{width:100%;height:100%;scale:1.55}
  .choice{display:grid;place-items:center;overflow:hidden;width:26px;height:26px;border:1px solid #193444}
  .choice img{width:100%;height:100%;object-fit:contain}
  .choice img:is([src^="/content/variants/fruits/"],[src^="/content/variants/animals/"],[src^="/content/variants/shapes/"]):is([src$="/1.svg"],[src$="/2.svg"],[src$="/3.svg"],[src$="/4.svg"],[src$="/5.svg"],[src$="/6.svg"],[src$="/7.svg"],[src$="/8.svg"]){scale:1.28}
  .toy-name{max-width:100%;font-size:11px;line-height:1.1;overflow-wrap:anywhere;font-weight:650}
  .fan{align-self:stretch}
  .pickers button{min-width:0;gap:6px;grid-template-rows:36px 1fr;align-items:start;padding:4px 1px}
  @media(max-width:365px){.pickers:has(button:nth-of-type(6):last-child){grid-template-columns:repeat(3,minmax(0,1fr))}}
  .pickers{display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));gap:0;padding:0 8px 6px}
  .pickers b{grid-column:1/-1;display:flex;justify-content:space-between;font-size:12px;margin:2px 2px 4px}
  .pickers b span{color:#ffcf56}
  .pickers button{min-height:44px;display:grid;justify-items:center}
  .pickers button:active{transform:translateY(2px)}
  .pickers .choice{width:36px;height:36px;border:2px solid #fffdf6;box-shadow:0 3px #102537}
  .cheers{padding:5px 7px 7px}
  .cheers button{min-height:44px;flex:auto;background:#82d9d4;color:#193444;font-size:12px;font-weight:800;border-radius:5px}
  button,input{scroll-margin-block:64px 92px}
  button:disabled{opacity:.55}
  .flash{text-align:center;background:#ffcf56;color:#193444;border-radius:4px;padding:4px;font-weight:800;font-size:12px}
  .shout{position:absolute;z-index:6;left:6px;right:32px;min-height:36px;justify-content:center;text-align:center;pointer-events:none;background:#ffcf56;color:#193444;font-weight:900;border-radius:6px;border:2px solid;box-shadow:0 3px;padding:4px 10px}
  .shout{animation:rise 2.2s ease both;top:10px;padding:2px 8px;font-size:12px}
  .stand:has(.shout) .heading{color:transparent}
  .stand:has(.shout) .heading :global(svg:last-child){color:#fffdf6}
  .shout .face{width:24px;height:24px}
  @keyframes rise{0%{translate:0 4px;opacity:0}12%,80%{opacity:1}100%{translate:0 -4px;opacity:0}}
  .panel{border-top:2px dashed #19344455;color:#193444;background:#fffdf6;padding:10px;border-radius:0 0 8px 8px}
  .panel p{font-size:12px;margin:3px 0 9px}
  .primary,input{padding:8px;min-height:44px;border-radius:6px;border:2px solid #193444;min-width:0}
  .primary{justify-content:center;flex:1;font-weight:850;box-shadow:0 2px;background:#82d9d4}
  .actions button:last-child{background:#ffcf56}
  .panel>.primary{width:100%}
  form,.actions{margin:10px 0 6px}
  input{width:62%;font-family:monospace;text-transform:uppercase}
  .link{min-height:44px;text-decoration:underline;font-weight:700}
  .roomcode{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  strong{font-family:monospace;user-select:all}
  .medals{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .medals div{display:grid;gap:3px;justify-items:center;border:1px dashed #415566;padding:8px 0;background:#eeeada;font-size:12px;font-weight:750;border-radius:5px}
  .medals .earned{background:repeating-conic-gradient(#ffce54 0 12deg,#ffe68e 12deg 24deg);border:2px solid;box-shadow:0 2px}
  h3{font:800 13px var(--font-display);margin:14px 0 8px}
  .score{border-bottom:1px solid #19344433;padding:3px 0}
  .score b{margin-left:auto;white-space:nowrap}
  .score{flex-wrap:wrap}
  .heading :global(svg){flex:none}
  input{font-size:16px}
</style>
