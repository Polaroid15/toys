import { patched, proxyActivities, sleep } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
  retry: { maximumAttempts: 3 },
});

/**
 * Выбор, гонка и распределение кэпсов.
 * Только детерминированный код: таймеры и вызовы activities (docs/02).
 */
export async function roundWorkflow(
  gameId: string,
): Promise<{ winnerToyId: number | null; pauseMs: number }> {
  const snapshot = await act.roundInit(gameId);

  const arcade = snapshot.config.economyVersion === 2 && patched("arcade-timing-v1");
  if (arcade) {
    await sleep(snapshot.choiceWindowMs);
  } else {
    const BOT_WAVES = 4;
    for (let wave = 1; wave <= BOT_WAVES; wave++) {
      await sleep(snapshot.choiceWindowMs / BOT_WAVES);
      await act.botWave(snapshot.roundId, wave, BOT_WAVES);
    }
  }
  for (let i = 0; i < snapshot.config.iterationsCount; i++) {
    // Старые гонки сохраняют два замедленных такта.
    const slowdown = !arcade && i >= snapshot.config.iterationsCount - 2 ? 2 : 1;
    await sleep(snapshot.config.iterationMs * slowdown);
    await act.roundIteration(snapshot.roundId, i);
  }

  const { winnerToyId } = await act.roundFinalize(snapshot.roundId);
  return { winnerToyId, pauseMs: snapshot.config.gapBetweenRoundsSec * 1000 };
}
