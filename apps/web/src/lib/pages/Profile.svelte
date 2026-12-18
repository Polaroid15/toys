<script lang="ts">
  import { onMount } from "svelte";
  import wheel from "@phosphor-icons/core/assets/duotone/steering-wheel-duotone.svg?raw";
  import { Bell, ChevronRight, LockKeyhole, Moon, Pencil, UsersRound } from "lucide-svelte";
  import { fetchMe, setReminders, updateUsername } from "../api.js";
  import { DARK_THEME_UNLOCK_ROUNDS, isDarkThemeEnabled, setDarkThemeEnabled } from "../themeClient.js";
  import { navigate } from "../router.js";
  import { hapticLight } from "../telegram.js";
  import type { MeResponse } from "@toys/shared";

  let me = $state<MeResponse | null>(null);
  let remindersOn = $state(false);
  // Тёмная тема — разблокируемая награда: 10 раундов
  let darkUnlocked = $state(false);
  let darkOn = $state(false);
  let roundsPlayed = $state(0);
  let name = $state("");
  let editing = $state(false);
  let pending = $state(false);
  let reminderError = $state(false);
  let saving = $state(false);
  let message = $state("");
  let error = $state("");

  onMount(async () => {
    try {
      me = await fetchMe();
      remindersOn = me.remindersEnabled;
      roundsPlayed = me.roundsPlayed;
      darkUnlocked = me.roundsPlayed >= DARK_THEME_UNLOCK_ROUNDS;
      darkOn = isDarkThemeEnabled();
      name = me.username ?? "";
    } catch (err) {
      error = err instanceof Error ? err.message : "failed";
    }
  });

  function toggleDark(on: boolean): void {
    if (!darkUnlocked) return;
    darkOn = on;
    setDarkThemeEnabled(on);
    hapticLight();
  }

  async function toggleReminders() {
    pending=true;
    reminderError=false;
    const next = !remindersOn;
    try {
      await setReminders(next);
      remindersOn = next;
    } catch {
      reminderError=true;
    } finally {
      pending=false;
    }
  }

  async function save() {
    if (!me || saving || name.trim().length < 2) {
      return;
    }
    saving = true;
    message = "";
    try {
      await updateUsername(name.trim());
      me = { ...me, username: name.trim() };
      editing=false;
      message = "Сохранено";
      setTimeout(() => (message = ""), 2000);
    } catch (err) {
      message = err instanceof Error ? err.message : "ошибка";
    } finally {
      saving = false;
    }
  }
</script>

{#if error}
  <p role="alert">Не удалось загрузить профиль. Открой его ещё раз.</p>
{:else if !me}
  <p role="status">Загружаем профиль…</p>
{:else}
  <section class="club-print">
    <h1 class="club-strip">Лицензия гонщика</h1>
    <div class="driver">
      <div class="wheel" aria-hidden="true">{@html wheel}</div>
      <strong>{me.username || "Игрок"}</strong>
      <button class="club-action" aria-label="Изменить имя" aria-expanded={editing}
        onclick={()=>{editing=!editing; name=me?.username ?? "";message=""}}><Pencil size={18}/></button>
    </div>
    {#if editing}
      <form class="flex gap-2 p-3" onsubmit={event=>{event.preventDefault();void save()}}>
        <input aria-label="Имя гонщика" class="min-w-0 flex-1 border-2 rounded-md p-2" bind:value={name} maxlength={32} placeholder="Имя гонщика"/>
        <button class="club-action" disabled={saving || name.trim().length<2}>Сохранить</button>
      </form>
    {/if}
    {#if message}<p class="px-3 pb-2" role="status">{message}</p>{/if}
    <dl>
      <div><dt>Гонки</dt><dd>{me.roundsPlayed}</dd></div>
      <div><dt>Очки</dt><dd>{me.totalPoints}</dd></div>
      <div><dt>Лучший приз</dt><dd>{me.bestPrize}</dd></div>
    </dl>
  </section>
  <div class="club-sheet">
    <button class="club-row" onclick={()=>navigate("/profile/referrals")}>
      <UsersRound/><span>Пригласить друзей</span><ChevronRight/>
    </button>
    <button class="club-row" role="switch" aria-checked={darkOn} disabled={!darkUnlocked} onclick={()=>toggleDark(!darkOn)}>
      <Moon/><span>Тёмная тема
        {#if !darkUnlocked}<small>Откроется после {DARK_THEME_UNLOCK_ROUNDS} гонок · {roundsPlayed}/{DARK_THEME_UNLOCK_ROUNDS}</small>{/if}
      </span>
      {#if darkUnlocked}<i></i>{:else}<LockKeyhole size={20}/>{/if}
    </button>
    <button class="club-row" role="switch" aria-checked={remindersOn} disabled={pending} onclick={toggleReminders}>
      <Bell/><span>Напоминания<small>О серии, заданиях и сюрпризах</small></span><i></i>
    </button>
  </div>
  {#if reminderError}<p role="alert">Не удалось изменить напоминания. Попробуй ещё раз.</p>{/if}
  <p class="club-note">Кэпсы — бесплатная игровая валюта Toys. Это не Telegram Stars. Кэпсы нельзя купить или вывести. Игра для лиц 18+. <a class="underline" href="/legal/terms-ru.md" target="_blank" rel="noreferrer">Соглашение</a></p>
{/if}

<style>
  .driver{display:flex;align-items:center;gap:14px;padding:18px 12px;background:radial-gradient(#19344424 1px,transparent 1px) 0 0/5px 5px,var(--color-primary)}
  .wheel{width:64px;flex:none;padding:4px;background:#fffdf6;border:2px solid;border-radius:50%;box-shadow:0 3px;transform:rotate(-18deg)}
  strong{flex:1;overflow-wrap:anywhere;font:850 18px/1.2 var(--font-display);letter-spacing:-.04em}
  dl{display:grid;grid-template-columns:repeat(3,1fr);padding:14px 0;border-top:2px solid;text-align:center}
  dl div+div{border-left:1px dashed}
  dt{font-size:12px;font-weight:650}
  dd{font:800 17px var(--font-display);overflow-wrap:anywhere}
  i{display:flex;width:44px;background:#bccdd2;padding:2px;border:2px solid var(--ink);border-radius:20px}
  i::before{content:"";width:18px;height:18px;border-radius:50%;background:var(--ink)}
  [aria-checked=true] i{background:var(--color-primary);justify-content:flex-end}
</style>
