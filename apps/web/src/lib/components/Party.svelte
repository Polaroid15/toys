<script lang="ts">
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
  const mine=$derived(picks.find(p=>p.alias===alias));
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
    if(!p.success){flash("Нужны 12 символов от 0 до 9 и от A до F");return;}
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
        flash(n.data);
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
    <span>{roster?"На трассе · "+roster.members.length:code?"Подключаемся…":invited?"":"Смотреть вместе"}</span><ChevronDown size={16}/>
  </button>
  {#if roster}
    <div class="crowd">
      {#each roster.members as id (id)}
        {@const pick=picks.find(p=>p.alias===id)}
        {@const toy=round.toys.find(t=>t.id===pick?.toyId)}
        <div class="fan">
          {@render face(id)}
          <div><b>{id===alias?"Ты":avatar(id).label}</b><span>{toy?.title??"Смотрит"}</span></div>
          {#if toy}<img src={toy.imageUrl} class="choice toy-art" alt=""/>{/if}
        </div>
      {/each}
    </div>
    {#if canPick && !mine}
      <div class="pickers">
        <b>Болею за <br/>· бесплатно</b>
        {#each round.toys as toy (toy.id)}
          <button aria-label={"Болею за "+toy.title} title={toy.title} onclick={()=>socket.emit("party:pick",{roundId:round.roundId,toyId:toy.id})}>
            <img class="choice toy-art" src={toy.imageUrl} alt=""/>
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
        <p>Создавая трибуну или входя в неё, ты показываешь участникам свой игровой псевдоним и бесплатный выбор «Болею за». Имя в Telegram и баланс скрыты.</p>
        <p>Для общего рейтинга сохраняются выборы и финиши под псевдонимом. Очки и значки видны всем, у кого есть ссылка или код.</p>
        <p>Вход сохранится на этом устройстве для всех трасс до выхода. На каждой трассе своя группа зрителей.</p>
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
          <button class="primary" onclick={()=>copy(link)}><Copy size={15}/> Ссылка</button>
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
          <p>Досмотрите гонку хотя бы вдвоём. Если фишка из «Болею за» в призах, получишь 1 очко. Выбор один до старта. Кэпсы не нужны.</p>
          {#each roster.standings as row,i (row.alias)}
            <div class="score">{i+1} {@render face(row.alias)} {avatar(row.alias).label}{row.alias===alias?" · ты":""}<b>{row.score} очк.</b></div>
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
      <div class="shout" role="status">{@render face(reaction.alias)} {avatar(reaction.alias).label} · {reaction.text}</div>
    {/key}
  {/if}
</section>
<style>
  .stand{position:relative;margin:8px 0 12px;color:#193444;background:#fffdf6;border:2px solid;border-radius:10px;box-shadow:0 3px #193444;font-size:13px;line-height:1.35}
  .stand::before{content:"";display:block;height:6px;border-radius:7px 7px 0 0;background:repeating-linear-gradient(-60deg,#193444 0 6px,#82d9d4 6px 12px)}
  .stand.live .crowd{background:linear-gradient(transparent 65%,#102537 65% 73%,transparent 73%)}
  .stand.live{background:#193444;color:#fffdf6;border-color:#193444}
  .heading,.actions,.score,.identity,.crowd,.fan,.pickers,.cheers,.shout,form,.primary{display:flex;align-items:center;gap:6px}
  .heading{width:100%;padding:0 10px;min-height:40px;font-weight:850}
  .heading span{margin-left:auto;font-size:11px}
  .heading[aria-expanded=true] :global(svg:last-child){rotate:180deg}
  .crowd,.pickers{overflow-x:auto;padding:3px 8px 7px}
  .fan{flex:none;padding-right:8px;border-right:1px solid #ffffff44;font-size:11px}
  .fan span{display:block;color:#89e1d6}
  .face,.choice{width:32px;height:32px;border-radius:50%;border:2px solid #fffdf6;background:white;object-fit:contain;flex:none}
  .face{display:grid;place-items:center;overflow:hidden;border-width:3px}
  .face img{width:100%;height:100%;scale:1.55}
  .choice{width:26px;height:26px;border:1px solid #193444}
  .pickers{font-size:11px;color:#ffce57;padding-block:0;gap:3px}
  .pickers button{min-width:34px;min-height:42px;display:grid;place-items:center;flex:1}
  .pickers .choice{width:33px;height:33px}
  .pickers:has(button:nth-of-type(7)){display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0}
  .pickers:has(button:nth-of-type(7)) b{grid-column:1/-1;text-align:center}
  .pickers:has(button:nth-of-type(7)) br{display:none}
  @media(max-width:365px){
    .pickers{flex-wrap:wrap}
    .pickers b{width:100%;text-align:center}
    .pickers br{display:none}
  }
  .cheers{padding:5px 7px 7px}
  .cheers button{min-height:36px;flex:auto;background:#82d9d4;color:#193444;font-size:12px;font-weight:800;border-radius:5px}
  button:disabled{opacity:.55}
  .flash{text-align:center;background:#ffcf56;color:#193444;border-radius:4px;padding:4px;font-weight:800;font-size:12px}
  .shout{position:absolute;z-index:6;left:50%;transform:translateX(-50%);white-space:nowrap;pointer-events:none;background:#ffcf56;color:#193444;font-weight:900;border-radius:6px;border:2px solid;box-shadow:0 3px;padding:4px 10px}
  .shout{animation:rise 2.2s ease both;bottom:calc(100% + 11px);padding:2px 8px;font-size:12px}
  .shout .face{width:24px;height:24px}
  @keyframes rise{0%{translate:0 16px;opacity:0}12%,80%{opacity:1}100%{translate:0 -16px;opacity:0}}
  .panel{border-top:2px dashed #19344455;color:#193444;background:#fffdf6;padding:10px;border-radius:0 0 8px 8px}
  .panel p{font-size:12px;margin:3px 0 9px}
  .primary,input{padding:8px;min-height:42px;border-radius:6px;border:2px solid #193444;min-width:0}
  .primary{justify-content:center;flex:1;font-weight:850;box-shadow:0 2px;background:#82d9d4}
  .actions button:last-child{background:#ffcf56}
  .panel>.primary{width:100%}
  form,.actions{margin:10px 0 6px}
  input{width:62%;font-family:monospace;text-transform:uppercase}
  .link{min-height:40px;text-decoration:underline;font-weight:700}
  .roomcode{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  strong{font-family:monospace;user-select:all}
  .medals{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .medals div{display:grid;gap:3px;justify-items:center;border:1px dashed #415566;padding:8px 0;background:#eeeada;font-size:12px;font-weight:750;border-radius:5px}
  .medals .earned{background:repeating-conic-gradient(#ffce54 0 12deg,#ffe68e 12deg 24deg);border:2px solid;box-shadow:0 2px}
  h3{font:800 13px var(--font-display);margin:14px 0 8px}
  .score{border-bottom:1px solid #19344433;padding:3px 0}
  .score b{margin-left:auto}
</style>
