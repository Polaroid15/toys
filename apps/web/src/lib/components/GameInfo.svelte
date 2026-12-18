<script lang="ts">
  import {winterTitle} from "../winter.js";
  import type {GameDto} from "@toys/shared";
  import {Info,X} from "lucide-svelte";
  let {title,mode,compact=false}:{title:string;mode:GameDto["mode"];compact?:boolean}=$props();
  let dialog:HTMLDialogElement;
  const intro={
    olymp:"Пять стихий поднимаются к вершине. Побеждает одна — та, у которой больше всего очков.",
    norm:"Гонка за три места на подиуме. Твоя фишка должна попасть в первую тройку.",
    easy:"Короткая гонка с меняющимся составом. Выбери одну фишку, которая наберёт больше всех очков.",
    rich:"Гонка по прямой. Из всех участников побеждает только один — лидер по очкам."
  };
</script>
<button type="button" class="info" class:compact aria-label={"Правила игры «"+title+"»"} aria-haspopup="dialog" onclick={()=>dialog.showModal()}>
  <Info size={22} strokeWidth={2.5}/>
</button>
<dialog bind:this={dialog} aria-label={"Правила игры «"+title+"»"}>
  <header><h2>{title}</h2><button aria-label="Закрыть правила" onclick={()=>dialog.close()}><X size={24}/></button></header>
  <div>
    <p class="font-bold">{title===winterTitle?"Пять новогодних фишек мчатся вверх к звезде. Побеждает одна — та, у которой больше всего очков.":intro[mode]}</p>
    <h3>Коллекция</h3>
    {#if title==="Нейронки"}
      <p>На старт выходят 6 из 9 нейросетей. Смотри финиш, чтобы добавить в альбом все шесть фишек. Поддержка не нужна. Mistral появляется в 5% гонок, DeepSeek и Perplexity — по 27,5%, остальные — по 90%. Редкость не даёт преимущества на трассе.</p>
    {:else}
      <p>Досмотри гонку и собери всех её участников бесплатно. Частоты выхода на старт указаны в альбоме. Редкость не влияет на скорость и очки.</p>
    {/if}
    <h3>До старта</h3>
    <p>Смотреть можно бесплатно. Чтобы участвовать, нажми на фишку и подтверди сумму в кэпсах до конца отсчёта. До старта можно увеличить поддержку той же фишки.</p>
    <h3>На дистанции</h3>
    <p>Если пропустишь выбор на старте, нажми на дорожку до последнего этапа. Попробуй угадать {mode==="norm"?"одного из трёх призёров":"победителя"}. Прогноз видишь только ты. Его нельзя изменить. Кэпсы и очки трибуны за него не начисляются и не списываются.</p>
    <p>Очки прибавляются случайно. Поддержка не влияет на скорость. При равенстве очков выше фишка с меньшим номером дорожки.</p>
    <h3>На финише</h3>
    <p>Если никто не выбрал {mode==="norm"?"призёров":"победителя"}, всем вернётся вся поддержка. В остальных случаях из фонда сначала вычитается доля платформы, указанная при выборе. В золотой гонке она равна нулю.</p>
    <p>70% остатка с округлением вниз возвращаются всем по доле участия. {mode==="norm"?"Остальное делится поровну между призёрами с поддержкой, затем по вкладу игроков.":"Остальное получают те, кто выбрал победителя, пропорционально своему вкладу."}</p>
    <button class="bg-brand w-full py-3" onclick={()=>dialog.close()}>Понятно</button>
  </div>
</dialog>
<style>
  .info,header button{display:grid;place-items:center;flex:none;width:44px;height:44px}
  .info{background:#fffdf6;color:#193444;border:2px solid;border-radius:10px;box-shadow:0 2px}
  .compact{background:transparent;color:inherit;border:0;box-shadow:none;width:38px}
  dialog{position:fixed;inset:0;margin:auto;max-height:85dvh;width:min(92vw,400px);background:#fffdf6;color:#193444;border:2px solid;border-radius:12px;box-shadow:0 5px;overscroll-behavior:contain}
  dialog::backdrop{background:#102636ad}
  header{position:sticky;top:0;background:var(--color-primary);display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid;padding:4px 6px 4px 16px}
  h2,h3{font:750 16px var(--font-display)}
  div{padding:16px;font-size:14px;line-height:1.45}
  p{margin-bottom:14px}
  h3{margin-bottom:4px;font-size:12px}
</style>
