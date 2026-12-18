#!/usr/bin/env node
/**
 * Генератор SVG-игрушек (docs/05: «воздушный» стиль, без эмодзи).
 * Запуск: node content/generate.mjs  → перезаписывает content/variants/*.
 * Палитра производна от бренда (Pantone 14-4812 Aqua Splash).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const OUT = join(root, "variants");

const PALETTE = [
  "#4FB8C4",
  "#7BD3DC",
  "#A7DDE2",
  "#2F97A4",
  "#8FC7A9",
  "#F2C57C",
  "#F2A5A0",
  "#B8A7E2",
];

function svg(content, color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
<circle cx="60" cy="60" r="52" fill="${color}" opacity="0.12"/>
${content.replace(/\{C\}/g, color)}
</svg>`;
}

const stroke = `stroke="{C}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;

const FRUITS = [
  [
    "Яблоко",
    `<circle cx="60" cy="66" r="26" ${stroke}/><path d="M60 40 q2 -12 14 -14" ${stroke}/><path d="M74 26 q14 2 10 14 q-12 2 -10 -14z" fill="{C}" opacity="0.5"/>`,
  ],
  [
    "Лимон",
    `<ellipse cx="60" cy="64" rx="30" ry="20" ${stroke}/><path d="M90 58 q8 -2 8 6 q0 8 -8 6" ${stroke}/>`,
  ],
  [
    "Вишня",
    `<circle cx="48" cy="72" r="16" ${stroke}/><circle cx="76" cy="76" r="13" ${stroke}/><path d="M48 56 Q60 30 84 28 M76 63 Q66 40 84 28" ${stroke}/>`,
  ],
  [
    "Груша",
    `<path d="M60 34 q14 22 14 34 a14 16 0 1 1 -28 0 q0 -12 14 -34z" ${stroke}/><path d="M60 34 q0 -10 8 -12" ${stroke}/>`,
  ],
  [
    "Арбуз",
    `<path d="M32 62 a28 28 0 0 1 56 0 z" ${stroke}/><path d="M40 62 a20 20 0 0 1 40 0" fill="{C}" opacity="0.35"/><path d="M36 62 q24 8 48 0" ${stroke}/>`,
  ],
  [
    "Апельсин",
    `<circle cx="60" cy="64" r="26" ${stroke}/><path d="M60 38 v52 M34 64 h52 M42 46 q18 18 36 36 M78 46 q-18 18 -36 36" stroke="{C}" stroke-width="2" opacity="0.6"/>`,
  ],
  [
    "Слива",
    `<circle cx="60" cy="68" r="24" ${stroke}/><path d="M60 44 q0 -12 10 -16" ${stroke}/><path d="M70 28 q12 0 12 10" fill="{C}" opacity="0.5"/>`,
  ],
  [
    "Киви",
    `<circle cx="60" cy="64" r="26" fill="{C}" opacity="0.15"/><circle cx="60" cy="64" r="26" ${stroke}/><circle cx="60" cy="64" r="6" fill="{C}"/><path d="M60 44 v-6 M60 84 v6 M40 64 h-6 M80 64 h6 M46 50 l-4-4 M74 78 l4 4 M46 78 l-4 4 M74 50 l4-4" stroke="{C}" stroke-width="2"/>`,
  ],
];

const ANIMALS = [
  [
    "Кот",
    `<circle cx="60" cy="66" r="26" ${stroke}/><path d="M42 46 L38 30 L54 38 M78 46 L82 30 L66 38" ${stroke}/><circle cx="52" cy="62" r="2.5" fill="{C}"/><circle cx="68" cy="62" r="2.5" fill="{C}"/><path d="M56 74 q4 4 8 0" ${stroke}/>`,
  ],
  [
    "Панда",
    `<circle cx="60" cy="66" r="26" ${stroke}/><circle cx="42" cy="44" r="9" fill="{C}"/><circle cx="78" cy="44" r="9" fill="{C}"/><ellipse cx="52" cy="64" rx="6" ry="8" fill="{C}" opacity="0.7"/><ellipse cx="68" cy="64" rx="6" ry="8" fill="{C}" opacity="0.7"/><circle cx="52" cy="64" r="2.5" fill="{C}"/><circle cx="68" cy="64" r="2.5" fill="{C}"/><path d="M56 76 q4 4 8 0" ${stroke}/>`,
  ],
  [
    "Лис",
    `<path d="M40 44 L36 28 L52 36 L68 36 L84 28 L80 44 a24 24 0 1 1 -40 0z" ${stroke}/><path d="M46 72 q14 10 28 0" fill="{C}" opacity="0.3"/><circle cx="52" cy="60" r="2.5" fill="{C}"/><circle cx="68" cy="60" r="2.5" fill="{C}"/><circle cx="60" cy="68" r="3" fill="{C}"/>`,
  ],
  [
    "Зайка",
    `<circle cx="60" cy="70" r="24" ${stroke}/><ellipse cx="50" cy="34" rx="7" ry="18" ${stroke}/><ellipse cx="70" cy="34" rx="7" ry="18" ${stroke}/><circle cx="52" cy="66" r="2.5" fill="{C}"/><circle cx="68" cy="66" r="2.5" fill="{C}"/><path d="M56 76 q4 4 8 0" ${stroke}/>`,
  ],
  [
    "Жаба",
    `<ellipse cx="60" cy="68" rx="30" ry="22" ${stroke}/><circle cx="48" cy="56" r="10" ${stroke}/><circle cx="72" cy="56" r="10" ${stroke}/><circle cx="48" cy="56" r="3.5" fill="{C}"/><circle cx="72" cy="56" r="3.5" fill="{C}"/><path d="M50 80 q10 6 20 0" ${stroke}/>`,
  ],
  [
    "Пингвин",
    `<ellipse cx="60" cy="66" rx="24" ry="28" ${stroke}/><circle cx="52" cy="56" r="3" fill="{C}"/><circle cx="68" cy="56" r="3" fill="{C}"/><path d="M56 64 l4 6 l4 -6z" fill="{C}"/><path d="M48 76 q12 6 24 0" fill="{C}" opacity="0.3"/>`,
  ],
  [
    "Медведь",
    `<circle cx="60" cy="68" r="25" ${stroke}/><circle cx="42" cy="48" r="9" ${stroke}/><circle cx="78" cy="48" r="9" ${stroke}/><circle cx="52" cy="64" r="2.5" fill="{C}"/><circle cx="68" cy="64" r="2.5" fill="{C}"/><ellipse cx="60" cy="74" rx="6" ry="5" fill="{C}" opacity="0.5"/>`,
  ],
  [
    "Сова",
    `<ellipse cx="60" cy="66" rx="26" ry="28" ${stroke}/><circle cx="50" cy="58" r="9" ${stroke}/><circle cx="70" cy="58" r="9" ${stroke}/><circle cx="50" cy="58" r="3" fill="{C}"/><circle cx="70" cy="58" r="3" fill="{C}"/><path d="M56 72 l4 4 l4 -4" ${stroke}/><path d="M44 86 q16 8 32 0" ${stroke}/>`,
  ],
];

const SHAPES = [
  ["Круг", `<circle cx="60" cy="60" r="30" ${stroke}/>`],
  ["Квадрат", `<rect x="32" y="32" width="56" height="56" rx="10" ${stroke}/>`],
  ["Треугольник", `<path d="M60 28 L90 84 L30 84z" ${stroke}/>`],
  ["Гексагон", `<path d="M60 28 l27 16 v32 l-27 16 l-27 -16 v-32z" ${stroke}/>`],
  [
    "Звезда",
    `<path d="M60 26 l9 20 22 3 -16 15 4 22 -19 -11 -19 11 4 -22 -16 -15 22 -3z" ${stroke}/>`,
  ],
  ["Ромб", `<path d="M60 26 L92 60 L60 94 L28 60z" ${stroke}/>`],
  [
    "Кольцо",
    `<circle cx="60" cy="60" r="30" ${stroke}/><circle cx="60" cy="60" r="16" ${stroke}/>`,
  ],
  ["Пентагон", `<path d="M60 26 l29 21 -11 34 h-36 l-11 -34z" ${stroke}/>`],
];

const NEURO = [
  [
    "Узел",
    `<circle cx="60" cy="60" r="26" ${stroke}/><circle cx="60" cy="60" r="8" fill="{C}"/><path d="M60 34 v-10 M60 86 v10 M34 60 h-10 M86 60 h10" ${stroke}/>`,
  ],
  [
    "Слой",
    `<circle cx="36" cy="44" r="10" ${stroke}/><circle cx="36" cy="76" r="10" ${stroke}/><circle cx="84" cy="60" r="12" ${stroke}/><path d="M46 44 L72 56 M46 76 L72 64" ${stroke}/>`,
  ],
  [
    "Сеть",
    `<circle cx="40" cy="42" r="9" ${stroke}/><circle cx="80" cy="42" r="9" ${stroke}/><circle cx="60" cy="78" r="9" ${stroke}/><path d="M48 48 L56 70 M72 48 L64 70 M49 42 h22" ${stroke}/>`,
  ],
  [
    "Чип",
    `<rect x="34" y="34" width="52" height="52" rx="10" ${stroke}/><rect x="50" y="50" width="20" height="20" rx="4" fill="{C}" opacity="0.5"/><path d="M46 34 v-8 M74 34 v-8 M46 86 v8 M74 86 v8 M34 46 h-8 M34 74 h-8 M86 46 h8 M86 74 h8" ${stroke}/>`,
  ],
  [
    "Синапс",
    `<circle cx="38" cy="60" r="14" ${stroke}/><circle cx="86" cy="60" r="9" fill="{C}"/><path d="M52 60 h20" ${stroke}/><path d="M66 54 l6 6 -6 6" ${stroke}/>`,
  ],
  [
    "Поток",
    `<path d="M30 72 q15 -24 30 -24 q15 0 15 -24" ${stroke}/><path d="M45 72 q15 -12 30 -12 q15 0 15 -12" ${stroke} opacity="0.6"/><circle cx="90" cy="36" r="5" fill="{C}"/>`,
  ],
  [
    "Измерение",
    `<circle cx="60" cy="60" r="28" ${stroke}/><path d="M60 32 a28 28 0 0 1 28 28" ${stroke}/><path d="M60 60 L78 42" ${stroke}/><circle cx="60" cy="60" r="4" fill="{C}"/>`,
  ],
  [
    "Ядро",
    `<circle cx="60" cy="60" r="28" ${stroke}/><circle cx="60" cy="60" r="16" ${stroke}/><circle cx="60" cy="60" r="6" fill="{C}"/><path d="M60 32 q10 8 0 12 M60 88 q-10 -8 0 -12" ${stroke}/>`,
  ],
];

const VARIANTS = [
  { slug: "fruits", title: "Фрукты", set: FRUITS },
  { slug: "animals", title: "Зверушки", set: ANIMALS },
  { slug: "shapes", title: "Фигуры", set: SHAPES },
  { slug: "neuralogo", title: "Нейронки", set: NEURO },
];

for (const variant of VARIANTS) {
  const dir = join(OUT, variant.slug);
  mkdirSync(dir, { recursive: true });
  variant.set.forEach(([, body], i) => {
    const color = PALETTE[i % PALETTE.length];
    writeFileSync(join(dir, `${i + 1}.svg`), svg(body, color));
  });

  // Превью лобби: сетка первых 4 игрушек
  const cells = variant.set
    .slice(0, 4)
    .map(([, body], i) => {
      const color = PALETTE[i % PALETTE.length];
      const x = 8 + (i % 2) * 64;
      const y = 8 + Math.floor(i / 2) * 64;
      return `<g transform="translate(${x} ${y}) scale(0.42)">${body.replace(/\{C\}/g, color)}</g>`;
    })
    .join("\n");
  writeFileSync(
    join(dir, "preview.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" fill="none"><rect width="140" height="140" rx="24" fill="#13262A"/>\n${cells}\n</svg>`,
  );

  // Фон игрового экрана (по умолчанию; перекрывается загрузкой в админке)
  writeFileSync(join(dir, "background.svg"), backgroundSvg(variant.slug));

  console.log(`✓ ${variant.slug}: ${variant.set.length} игрушек + preview + background`);
}
console.log("Готово.");

/** Пастельные фоны per вариант: вертикальный кадр 780×1400, композиция своя у каждого. */
function backgroundSvg(slug) {
  const dots = (n, colors, r) =>
    Array.from({ length: n }, (_, i) => {
      const x = 60 + Math.random() * 660;
      const y = 60 + Math.random() * 1280;
      const c = colors[i % colors.length];
      const rr = r + Math.random() * r;
      return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rr.toFixed(0)}" fill="${c}" opacity="0.5"/>`;
    }).join("\n");
  const wave = (color, amp, y0, op) => {
    let d = `M0 ${y0}`;
    for (let x = 0; x <= 780; x += 60) d += ` Q ${x + 30} ${y0 - amp} ${x + 60} ${y0}`;
    return `<path d="${d} V1400 H0 Z" fill="${color}" opacity="${op}"/>`;
  };
  const bodies = {
    fruits: `<rect width="780" height="1400" fill="#FFF4E8"/>${dots(18, ["#FFD9A8", "#FFB08A", "#FFE9C7", "#F56D3D33"], 34)}
      <circle cx="120" cy="1180" r="180" fill="#FFC24B" opacity="0.25"/><circle cx="660" cy="220" r="150" fill="#FF8A5C" opacity="0.22"/>`,
    animals: `<rect width="780" height="1400" fill="#EAF7EE"/>${wave("#CDEBD8", 60, 320, 0.7)}${wave("#B8DCC6", 80, 700, 0.6)}${wave("#DFF2E5", 70, 1080, 0.8)}
      ${dots(14, ["#7AC79655", "#A5D8B755"], 40)}`,
    shapes: `<rect width="780" height="1400" fill="#EEF0FA"/>
      ${Array.from({ length: 14 }, (_, i) => {
        const x = 70 + Math.random() * 640,
          y = 80 + Math.random() * 1240,
          s = 40 + Math.random() * 70;
        const c = ["#B8A7E244", "#5CC8F744", "#FFC24B44", "#FF8A5C33"][i % 4];
        const shape =
          i % 3 === 0
            ? `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="14" fill="${c}" transform="rotate(${Math.random() * 40 - 20} ${x} ${y})"/>`
            : i % 3 === 1
              ? `<circle cx="${x}" cy="${y}" r="${s / 2}" fill="${c}"/>`
              : `<polygon points="${x},${y - s / 2} ${x + s / 2},${y + s / 2} ${x - s / 2},${y + s / 2}" fill="${c}"/>`;
        return shape;
      }).join("\n")}`,
    neuralogo: `<rect width="780" height="1400" fill="#EEF9FA"/>
      ${Array.from({ length: 16 }, () => {
        const x = 50 + Math.random() * 680,
          y = 60 + Math.random() * 1280,
          r = 10 + Math.random() * 26;
        return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(0)}" fill="#2FA8B533"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(r / 2.2).toFixed(0)}" fill="#7AC79644"/>`;
      }).join("\n")}
      ${Array.from({ length: 12 }, () => {
        const x1 = 50 + Math.random() * 680,
          y1 = 60 + Math.random() * 1280;
        const x2 = x1 + (Math.random() * 300 - 150),
          y2 = y1 + (Math.random() * 300 - 150);
        return `<line x1="${x1.toFixed(0)}" y1="${y1.toFixed(0)}" x2="${x2.toFixed(0)}" y2="${y2.toFixed(0)}" stroke="#2FA8B522" stroke-width="2"/>`;
      }).join("\n")}`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 1400" preserveAspectRatio="xMidYMid slice">${bodies[slug] ?? bodies.fruits}\n</svg>`;
}
