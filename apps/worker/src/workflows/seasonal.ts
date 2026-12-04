import { proxyActivities, sleep } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
});

/**
 * Сезонный ивент (docs/02): таймер до старта → активация (тема+флаг) →
 * таймер до финиша → деактивация. Живёт неделями — изменения логики
 * только через patching/versioned workflows (правило детерминизма).
 */
export async function seasonalEventWorkflow(input: {
  code: string;
  startsAtMs: number;
  endsAtMs: number;
}): Promise<void> {
  const delays = await act.seasonalDelays({
    startsAtMs: input.startsAtMs,
    endsAtMs: input.endsAtMs,
  });

  if (delays.msUntilStart > 0) {
    await sleep(delays.msUntilStart);
  }
  await act.activateEvent(input.code);

  await sleep(delays.msUntilEnd);
  await act.deactivateEvent(input.code);
}
