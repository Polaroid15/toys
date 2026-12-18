<script lang="ts">
  let {stage}:{stage:number}=$props();
  // Кузов, остекление и воздухозаборник в едином масштабе.
  const cars=[
    ["M4 35Q5 26 18 26L39 23 48 10H52L51 24H65L70 19H87L94 26V38H4Z","M44 22L49 14V22Z","M29 30H39L34 34H29Z"],
    ["M4 38V30Q9 24 28 23L42 11Q54 5 69 14L83 22 94 24V38Z","M35 23L46 14Q55 10 64 15L74 22Z","M54 26L70 24 62 34H58Z"],
    ["M4 36Q5 19 25 21L39 11Q49 3 62 9L86 21 94 23V37L88 39H6Z","M31 21Q47 3 65 15L74 21Z","M29 27H55L47 31H29Z"],
    ["M3 38L6 29 32 21 49 9H53L49 22 62 21 67 13 87 18 95 27 93 38Z","M38 21L48 14 45 21Z","M42 35L69 23 61 36Z"],
    ["M2 39L7 31 44 12 62 11 80 19 94 17 96 24 92 37 81 39Z","M29 24L47 15H60L68 20Z","M37 36L55 26 72 22 60 35Z"],
    ["M2 39L6 32 25 24 42 13Q52 5 65 14L74 20H90L97 29 93 37 87 39Z","M35 23Q51 6 65 18L68 21Z","M30 30Q44 35 56 26L71 23 59 37H37Z"]
  ] as const;
  const car=$derived(cars[stage]??cars[0]);
</script>

<svg viewBox="0 0 100 52" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" fill="currentColor">
  {#if stage===5}<path d="M75 5H98V12H93L89 24H82L85 12H75Z"/>{/if}
  <path d={car[0]} fill="#fffdf6" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>
  <path d={car[1]}/><path d={car[2]}/>
  <path d="M6 29L15 27 12 32H5Z" fill="#ffb932"/>
  {#each [20,79] as x}
    <circle cx={x} cy="37" r="11"/>
    <circle cx={x} cy="37" r="5" fill="#fffdf6"/>
  {/each}
</svg>
