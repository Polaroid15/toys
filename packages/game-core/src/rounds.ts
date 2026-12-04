/**
 * Чистая доменная логика раунда: выбор, призы, победитель, очки.
 * Никакого I/O — всё проверяется юнит-тестами (правила денег, docs/02).
 * Все суммы — целые минорные единицы (Stars).
 */

export type ChoiceInput = {
  choiceId: number;
  customerId: string;
  mascotId: number;
  amount: number;
};

export type AwardResult = {
  choiceId: number;
  customerId: string;
  /** приз игроку (0 — если не угадал); всегда целое */
  award: number;
  /** true — прогноз угадан */
  isWin: boolean;
  /** возврат поддержки (победитель не определён) */
  isRefund: boolean;
};

/**
 * Призовой фонд делится между теми, кто поддержал победителя,
 * пропорционально объёму поддержки. rtpBps/10000 фонда возвращается
 * игрокам, остаток — доля платформы. Суммы floor'ятся.
 *
 * Если победителя не поддержал никто — полный возврат всем.
 */
export function computeAwards(
  choices: ChoiceInput[],
  winnerMascotId: number,
  rtpBps: number,
): { awards: AwardResult[]; fund: number; platformShare: number } {
  const fund = choices.reduce((sum, c) => sum + c.amount, 0);
  if (choices.length === 0) {
    return { awards: [], fund: 0, platformShare: 0 };
  }

  const winnerPool = choices
    .filter((c) => c.mascotId === winnerMascotId)
    .reduce((sum, c) => sum + c.amount, 0);

  if (winnerPool === 0) {
    // Победителя не поддержал никто — возврат поддержки.
    return {
      awards: choices.map((c) => ({
        choiceId: c.choiceId,
        customerId: c.customerId,
        award: c.amount,
        isWin: false,
        isRefund: true,
      })),
      fund,
      platformShare: 0,
    };
  }

  const awards = choices.map((c) => {
    if (c.mascotId !== winnerMascotId) {
      return {
        choiceId: c.choiceId,
        customerId: c.customerId,
        award: 0,
        isWin: false,
        isRefund: false,
      };
    }
    const award = Math.floor((c.amount * fund * rtpBps) / 10000 / winnerPool);
    return { choiceId: c.choiceId, customerId: c.customerId, award, isWin: true, isRefund: false };
  });

  const paidOut = awards.reduce((sum, a) => sum + a.award, 0);
  return { awards, fund, platformShare: fund - paidOut };
}

export type RoundMascotLike = {
  mascotId: number;
  points: number;
  orderNumber: number;
};

/**
 * Победитель — максимум очков; при равенстве — меньший orderNumber
 * (детерминированно при равных очках).
 */
export function pickWinner(mascots: RoundMascotLike[]): number | null {
  if (mascots.length === 0) {
    return null;
  }
  let best = mascots[0] as RoundMascotLike;
  for (const m of mascots) {
    if (m.points > best.points || (m.points === best.points && m.orderNumber < best.orderNumber)) {
      best = m;
    }
  }
  return best.mascotId;
}

export type RoundTimingInput = {
  state: "choosing" | "running" | "finished";
  choiceEndTime: number;
  now: number;
};

/** Выбор принимается только в окне выбора. */
export function canAcceptChoice(timing: RoundTimingInput): boolean {
  return timing.state === "choosing" && timing.now < timing.choiceEndTime;
}

export type PointsDelta = {
  mascotId: number;
  delta: number;
};

/** Накопление очков за итерацию: чистая функция для редьюса состояния. */
export function applyPointsDelta(
  mascots: RoundMascotLike[],
  deltas: PointsDelta[],
): RoundMascotLike[] {
  const byId = new Map(deltas.map((d) => [d.mascotId, d.delta]));
  return mascots.map((m) => {
    const delta = byId.get(m.mascotId);
    return delta ? { ...m, points: m.points + delta } : m;
  });
}
