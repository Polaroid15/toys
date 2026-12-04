/**
 * Чистая доменная логика раунда: ставки, выплаты, победитель, очки.
 * Никакого I/O — всё проверяется юнит-тестами (правила денег, docs/02).
 * Все суммы — целые минорные единицы (Stars).
 */

export type BetInput = {
  betId: number;
  customerId: string;
  mascotId: number;
  amount: number;
};

export type Payout = {
  betId: number;
  customerId: string;
  /** выплата игроку (0 для проигравших); всегда целая */
  award: number;
  /** true — ставка выиграла; false — проиграла (включая возврат) */
  isWin: boolean;
  /** возврат ставки без выигрыша (победитель не определён) */
  isRefund: boolean;
};

/**
 * Паримутюш с RTP: банк делится между поставившими на победителя
 * пропорционально ставкам, rtpBps/10000 от банка возвращается игрокам,
 * остаток — доход дома. Суммы floor'ятся (копейки остаются дому).
 *
 * Если на победителя никто не поставил — полный возврат всем.
 */
export function computePayouts(
  bets: BetInput[],
  winnerMascotId: number,
  rtpBps: number,
): { payouts: Payout[]; bank: number; houseMargin: number } {
  const bank = bets.reduce((sum, b) => sum + b.amount, 0);
  if (bets.length === 0) {
    return { payouts: [], bank: 0, houseMargin: 0 };
  }

  const winnerPool = bets
    .filter((b) => b.mascotId === winnerMascotId)
    .reduce((sum, b) => sum + b.amount, 0);

  if (winnerPool === 0) {
    // Победителя не угадал никто — возврат ставок.
    return {
      payouts: bets.map((b) => ({
        betId: b.betId,
        customerId: b.customerId,
        award: b.amount,
        isWin: false,
        isRefund: true,
      })),
      bank,
      houseMargin: 0,
    };
  }

  const payouts = bets.map((b) => {
    if (b.mascotId !== winnerMascotId) {
      return { betId: b.betId, customerId: b.customerId, award: 0, isWin: false, isRefund: false };
    }
    const award = Math.floor((b.amount * bank * rtpBps) / 10000 / winnerPool);
    return { betId: b.betId, customerId: b.customerId, award, isWin: true, isRefund: false };
  });

  const paidOut = payouts.reduce((sum, p) => sum + p.award, 0);
  return { payouts, bank, houseMargin: bank - paidOut };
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
  state: "betting" | "running" | "finished";
  choiceEndTime: number;
  now: number;
};

/** Ставка принимается только в окне приёма. */
export function canAcceptBet(timing: RoundTimingInput): boolean {
  return timing.state === "betting" && timing.now < timing.choiceEndTime;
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
