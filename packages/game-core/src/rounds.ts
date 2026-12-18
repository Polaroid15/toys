/**
 * Чистая доменная логика раунда: выбор, призы, победитель, очки.
 * Никакого I/O — всё проверяется юнит-тестами (правила денег, docs/02).
 * Все суммы — целые минорные единицы (Stars).
 */

export type ChoiceInput = {
  choiceId: number;
  customerId: string;
  toyId: number;
  amount: number;
};

export type AwardResult = {
  /** Частичный возврат уже включён в award. */
  returnAmount?: number;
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
  winnerToyId: number,
  rtpBps: number,
): { awards: AwardResult[]; fund: number; platformShare: number } {
  const fund = choices.reduce((sum, c) => sum + c.amount, 0);
  if (choices.length === 0) {
    return { awards: [], fund: 0, platformShare: 0 };
  }

  const winnerPool = choices
    .filter((c) => c.toyId === winnerToyId)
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
    if (c.toyId !== winnerToyId) {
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

/**
 * Подиум: призовой пул (fund × rtpBps) делится на равные части между
 * лидерами тройки; внутри части — пропорционально ставкам на этого лидера.
 * На лидера не ставил никто → его часть уходит платформе (деньги не теряются).
 * На всю тройку не ставил никто → полный возврат (паритет с single-режимом).
 * Консервация: сумма призов + platformShare = fund.
 */
export function computeAwardsPodium(
  choices: ChoiceInput[],
  winners: number[],
  rtpBps: number,
): { awards: AwardResult[]; fund: number; platformShare: number } {
  const fund = choices.reduce((sum, c) => sum + c.amount, 0);
  if (choices.length === 0 || winners.length === 0) {
    return { awards: [], fund: 0, platformShare: 0 };
  }

  const prizePool = Math.floor((fund * rtpBps) / 10000);
  const part = Math.floor(prizePool / winners.length);

  const awards: AwardResult[] = choices.map((c) => ({
    choiceId: c.choiceId,
    customerId: c.customerId,
    award: 0,
    isWin: false,
    isRefund: false,
  }));

  let paidOut = 0;
  for (const winnerToyId of winners) {
    const pool = choices
      .filter((c) => c.toyId === winnerToyId)
      .reduce((sum, c) => sum + c.amount, 0);
    if (pool === 0) {
      continue; // часть лидера без поддержки — платформе
    }
    for (let i = 0; i < choices.length; i++) {
      const c = choices[i] as ChoiceInput;
      if (c.toyId !== winnerToyId) {
        continue;
      }
      const award = Math.floor((c.amount * part) / pool);
      awards[i] = {
        choiceId: c.choiceId,
        customerId: c.customerId,
        award,
        isWin: true,
        isRefund: false,
      };
      paidOut += award;
    }
  }

  // Никто не поддержал ни одного лидера — возврат поддержки всем.
  if (paidOut === 0) {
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

  return { awards, fund, platformShare: fund - paidOut };
}

export type RoundToyLike = {
  toyId: number;
  points: number;
  orderNumber: number;
};

/**
 * Лидеры по очкам, упорядоченно; при равенстве — меньший orderNumber
 * (детерминированно при равных очках).
 */
export function pickWinners(toys: RoundToyLike[], count: number): number[] {
  if (toys.length === 0 || count <= 0) {
    return [];
  }
  const sorted = [...toys].sort((a, b) => b.points - a.points || a.orderNumber - b.orderNumber);
  return sorted.slice(0, Math.min(count, sorted.length)).map((t) => t.toyId);
}

/** Победитель — максимум очков; при равенстве — меньший orderNumber. */
export function pickWinner(toys: RoundToyLike[]): number | null {
  return pickWinners(toys, 1)[0] ?? null;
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
  toyId: number;
  delta: number;
};

/** Накопление очков за итерацию: чистая функция для редьюса состояния. */
export function applyPointsDelta(toys: RoundToyLike[], deltas: PointsDelta[]): RoundToyLike[] {
  const byId = new Map(deltas.map((d) => [d.toyId, d.delta]));
  return toys.map((m) => {
    const delta = byId.get(m.toyId);
    return delta ? { ...m, points: m.points + delta } : m;
  });
}
