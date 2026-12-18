import { continueAsNew, executeChild, patched, sleep, workflowInfo } from "@temporalio/workflow";
import { roundWorkflow } from "./round.js";

/** Историю Temporal обновляем только после финиша и межраундной паузы.
 * Номер следующего заезда переходит в новый запуск. */
export async function gameLoopWorkflow(gameId: string, first = 0): Promise<void> {
  let seq = first;
  for (;;) {
    const { pauseMs } = await executeChild(roundWorkflow, {
      workflowId: `${workflowInfo().workflowId}-round-${seq}`,
      args: [gameId],
    });
    seq++;
    await sleep(pauseMs);
    if (seq - first >= 250 && patched("race-history-250-v1")) {
      return continueAsNew<typeof gameLoopWorkflow>(gameId, seq);
    }
  }
}
