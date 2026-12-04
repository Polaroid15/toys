import { executeChild, proxyActivities, sleep, workflowInfo } from "@temporalio/workflow";
import type * as activities from "../activities.js";
import { roundWorkflow } from "./round.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
});
void act; // proxyActivities держит activity-типы в бандле воркфлоу

const GAP_MS_DEFAULT = 5000;

/**
 * Бесконечный игровой цикл варианта: раунд за раундом с паузой между ними.
 * Переживает рестарты воркера — Temporal возобновляет с места остановки.
 */
export async function gameLoopWorkflow(gameId: string): Promise<void> {
  let seq = 0;
  for (;;) {
    await executeChild(roundWorkflow, {
      workflowId: `${workflowInfo().workflowId}-round-${seq}`,
      args: [gameId],
    });
    seq++;
    // gapBetweenRoundsSec; параметризация конфигом — Этап 2
    await sleep(GAP_MS_DEFAULT);
  }
}
