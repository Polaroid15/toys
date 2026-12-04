import { proxyActivities, sleep } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
  retry: { maximumAttempts: 3 },
});

/**
 * Раунд: окно ставок → серия итераций-«гонки» → финализация с выплатами.
 * Только детерминированный код: таймеры и вызовы activities (docs/02).
 */
export async function roundWorkflow(
  gameId: string,
): Promise<{ winnerMascotId: number | null; pauseMs: number }> {
  const snapshot = await act.roundInit(gameId);

  await sleep(snapshot.choiceWindowMs);

  for (let i = 0; i < snapshot.config.iterationsCount; i++) {
    await sleep(snapshot.config.iterationMs);
    await act.roundIteration(snapshot.roundId, i);
  }

  const { winnerMascotId } = await act.roundFinalize(snapshot.roundId);
  return { winnerMascotId, pauseMs: snapshot.config.gapBetweenRoundsSec * 1000 };
}
