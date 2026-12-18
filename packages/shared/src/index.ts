import { z } from "zod";

/** Состояния раунда (совпадает с Round.state в БД). */
export const RoundState = z.enum(["choosing", "running", "finished"]);
export type RoundState = z.infer<typeof RoundState>;

/** Причина начисления очков (PointsEntry.reason). */
export const PointsReason = z.enum(["participation", "win"]);
export type PointsReason = z.infer<typeof PointsReason>;

/** Вид движения по ledger (docs/02-architecture.md, правила денег). */
export const LedgerKind = z.enum([
  "Choice",
  "Award",
  "Purchase",
  "Gift",
  "Admin",
  "Refund",
  "Bonus",
]);
export type LedgerKind = z.infer<typeof LedgerKind>;

/** Режим победителей раунда: один или тройка лидеров (приз делится). */
export const WinnerMode = z.enum(["single", "podium3", "olymp"]);
export type WinnerMode = z.infer<typeof WinnerMode>;

/** Конфигурация варианта игры. Снапшот пишется в round.config при старте. */
/** Базовая схема конфигурации (нужна отдельно для .partial() в админке). */
export { drawRace, raceRates } from "./deck.js";
export const RoundConfigObject = z.object({
  collection: z.literal(1).optional(),
  neuralDeck: z.literal(1).optional(),
  economyVersion: z.literal(2).optional(),
  minChoice: z.number().int().positive(),
  maxChoice: z.number().int().positive(),
  /** доля фонда, возвращаемая игрокам, в базисных пунктах: 9500 = 95% */
  rtpBps: z.number().int().min(0).max(10000),
  choiceWindowSec: z.number().int().positive(),
  gapBetweenRoundsSec: z.number().int().min(0),
  iterationsCount: z.number().int().positive(),
  iterationMs: z.number().int().positive(),
  maxStepPerIteration: z.number().int().positive(),
  /** сколько игрушек участвует в раунде (ротация из доступных) */
  toysPerRound: z.number().int().min(3).max(8).default(8),
  /** шанс, что раунд станет «золотым» (платформа 0%, весь фонд игрокам), бпс: 1500 = 15% */
  goldenChanceBps: z.number().int().min(0).max(5000).default(0),
  /** факт золотого раунда — пишется в снапшот при старте раунда */
  golden: z.boolean().default(false),
  /** один победитель или тройка лидеров */
  winnerMode: WinnerMode.default("single"),
  pointsRule: z.object({
    participationPoints: z.number().int().min(0),
    winPointsPerAward: z.number().min(0),
  }),
});

/** Принимает и старый ключ окна выбора из раундов, начатых до 3.2. */
export const RoundConfigSchema = z.preprocess((v) => {
  if (v && typeof v === "object" && "bettingWindowSec" in v) {
    const { bettingWindowSec: legacy, ...rest } = v as Record<string, unknown>;
    return { ...rest, choiceWindowSec: legacy };
  }
  return v;
}, RoundConfigObject);
export type RoundConfig = z.infer<typeof RoundConfigSchema>;

export const DEFAULT_ROUND_CONFIG: RoundConfig = {
  minChoice: 10,
  maxChoice: 10000,
  rtpBps: 9500,
  choiceWindowSec: 12,
  gapBetweenRoundsSec: 3,
  iterationsCount: 10,
  iterationMs: 750,
  maxStepPerIteration: 100,
  toysPerRound: 8,
  goldenChanceBps: 0,
  golden: false,
  winnerMode: "single",
  pointsRule: { participationPoints: 10, winPointsPerAward: 1 },
};

export const LEADERBOARD_MIN_POINTS_DEFAULT = 200;

/** Тема оформления: базовый слой варианта, ивентовый слой перекрывает. */
export const ThemeSchema = z.object({
  palette: z.object({
    brand: z.string(),
    background: z.string(),
    surface: z.string(),
    text: z.string(),
  }),
  assets: z.record(z.string(), z.string()),
  texts: z.record(z.string(), z.string()),
});
export type Theme = z.infer<typeof ThemeSchema>;

export const ThemeResponse = z.object({
  activeEvent: z.string().nullable(),
  theme: ThemeSchema,
});
export type ThemeResponse = z.infer<typeof ThemeResponse>;

export const HealthResponse = z.object({
  status: z.enum(["ok", "degraded"]),
  checks: z.record(z.string(), z.string()),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ErrorViewModel = z.object({
  code: z.string(),
  message: z.string(),
});
export type ErrorViewModel = z.infer<typeof ErrorViewModel>;

// ---------- DTO ----------

/** Режим варианта для бейджа в лобби: easy — ротация, norm — подиум, rich — классика. */
export const LobbyMode = z.enum(["easy", "norm", "rich", "olymp"]);
export type LobbyMode = z.infer<typeof LobbyMode>;

export const GameDto = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  isActive: z.boolean(),
  theme: ThemeSchema.nullable(),
  previewImage: z.string().nullable(),
  previewToys: z.array(z.string()).default([]),
  ccu: z.number().int().min(0),
  mode: LobbyMode,
});
export type GameDto = z.infer<typeof GameDto>;

export const ToyDto = z.object({
  id: z.number(),
  title: z.string(),
  imageUrl: z.string(),
  orderNumber: z.number(),
  points: z.number(),
  totalChoice: z.number(),
  usersCount: z.number(),
  isWin: z.boolean().nullable(),
});

export const RoundDto = z.object({
  botCount: z.number().int().nonnegative().optional(),
  roundId: z.number(),
  gameId: z.string(),
  gameSlug: z.string(),
  state: RoundState,
  choiceEndTime: z.string(),
  iterationsCount: z.number(),
  currentIteration: z.number(),
  config: RoundConfigSchema,
  toys: z.array(ToyDto),
});
export type RoundDto = z.infer<typeof RoundDto>;

export const MeResponse = z.object({
  customerId: z.string(),
  telegramUserId: z.string(),
  username: z.string().nullable(),
  balance: z.number(),
  totalPoints: z.number(),
  roundsPlayed: z.number(),
  bestPrize: z.number(),
  referralCode: z.string().nullable(),
  isAdmin: z.boolean(),
  /** требуется акцепт пользовательского соглашения (docs/legal/terms-ru.md) */
  termsNeedAccept: z.boolean().default(false),
  remindersEnabled: z.boolean().default(false),
});
export type MeResponse = z.infer<typeof MeResponse>;

export const LeaderboardEntryDto = z.object({
  rank: z.number().int().positive(),
  customerId: z.string(),
  username: z.string().nullable(),
  totalPoints: z.number().int(),
});

export const LeaderboardResponse = z.object({
  minPoints: z.number().int(),
  entries: z.array(LeaderboardEntryDto),
  me: z.object({
    customerId: z.string(),
    totalPoints: z.number().int(),
    onBoard: z.boolean(),
    rank: z.number().int().nullable(),
  }),
});
export type LeaderboardResponse = z.infer<typeof LeaderboardResponse>;

// ---------- Реалтайм-события (worker → Redis → socket.io → web) ----------

export const GameEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("board"),
    gameId: z.string(),
    round: RoundDto,
  }),
  z.object({
    type: z.literal("round-ended"),
    gameId: z.string(),
    round: RoundDto,
    winnerToyId: z.number().nullable(),
  }),
  z.object({
    type: z.literal("balance"),
    customerId: z.string(),
    balance: z.number(),
  }),
  z.object({
    type: z.literal("theme"),
    gameId: z.string(),
    theme: ThemeSchema,
  }),
]);
export type GameEvent = z.infer<typeof GameEventSchema>;

export const REDIS_EVENTS_CHANNEL = "toys:events";

/**
 * Дефолтная тема: светлая Aqua Splash — база игры.
 * Тёмная тема — разблокируемая награда (web/themeClient DARK_PALETTE),
 * ивентовая тема перекрывает обе.
 */
export const DEFAULT_THEME: Theme = {
  palette: {
    brand: "#2fa8b5",
    background: "#eef9fa",
    surface: "#13262a",
    text: "#17323a",
  },
  assets: {},
  texts: {},
};

export const FinishInput = z.object({ roundId: z.number().int().positive() }).strict();
export const FavoriteInput = z.object({ toyId: z.number().int().positive() }).strict();
export const Album = z.array(
  z.object({
    id: z.number().int().positive(),
    title: z.string(),
    image: z.string(),
    slug: z.string(),
    track: z.string(),
    cardNumber: z.number().int().positive().nullable().optional(),
    raceRate: z.number().min(0).max(100).optional(),
    appearances: z.number().int().nonnegative().optional(),
    finishes: z.number().int().nonnegative(),
    best: z.number().int().nullable(),
    last: z.string().nullable(),
    favorite: z.boolean(),
  }),
);
export type Album = z.infer<typeof Album>;
export const Saved = z.object({ saved: z.boolean() });
export const MySupport = z.array(
  z.object({
    toyId: z.number().int(),
    amount: z.number().int().positive(),
    credited: z.number().int().nonnegative().nullish(),
  }),
);
export const Party = z
  .object({ slug: z.string().regex(/^[a-z0-9-]{2,50}$/), code: z.string().regex(/^[A-F0-9]{12}$/) })
  .strict();
export const Cheer = z.enum(["Браво!", "Вперёд!", "Вот это финиш!"]);
export const PartySize = z.number().int().nonnegative();

export const PartyPick = FinishInput.extend({ toyId: z.number().int().positive() }).strict();
const Spectator = z.string().regex(/^[0-9a-f]{16}$/);
export const PartySelf = Party.extend({ alias: Spectator });
export const PartyRoster = Party.extend({
  members: z.array(Spectator),
  standings: z.array(z.object({ alias: Spectator, score: z.number().int().nonnegative() })),
  picks: z.array(PartyPick.extend({ alias: Spectator })),
  finishes: z.number().int().nonnegative(),
});
export const PartyReaction = PartySelf.extend({ text: Cheer });
export const PartyNotice = z.enum([
  "Выбор уже закрыт или сделан",
  "Трибуна временно недоступна",
  "Финиш не засчитан",
]);
export type PartyRoster = z.infer<typeof PartyRoster>;
export type PartyReaction = z.infer<typeof PartyReaction>;
export type Party = z.infer<typeof Party>;

export const AnalyticsChoice = z.object({ enabled: z.boolean() }).strict();
export const AnalyticsStatus = z.object({ enabled: z.boolean().nullable() }).strict();
export const AnalyticsHit = z
  .object({
    event: z.enum([
      "game",
      "game-detail",
      "profile",
      "rewards",
      "shop",
      "leaderboard",
      "referrals",
      "finish",
    ]),
  })
  .strict();
export type ScreenEvent = z.infer<typeof AnalyticsHit>["event"];

export const LocalGuestInput = z.object({}).strict();
export const LocalGuestSession = z.object({ token: z.string().min(1) }).strict();
