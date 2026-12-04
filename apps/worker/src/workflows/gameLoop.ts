import { executeChild, proxyActivities, sleep, workflowInfo } from "@temporalio/workflow";
import type * as activities from "../activities.js";
import { roundWorkflow } from "./round.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
});
void act; // proxyActivities держит activity-типы в бандле воркфлоу

/**
 * Непрерывный игровой цикл варианта (правило продукта): раунды идут
 * друг за другом, пауза берётся из конфига раунда. Рестарты воркера
 * не прерывают цикл — Temporal возобновляет с места остановки.
 */
export async function gameLoopWorkflow(gameId: string): Promise<void> {
  let seq = 0;
  for (;;) {
    const { pauseMs } = await executeChild(roundWorkflow, {
      workflowId: `${workflowInfo().workflowId}-round-${seq}`,
      args: [gameId],
    });
    seq++;
    await sleep(pauseMs);
  }
}
