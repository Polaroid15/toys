import { proxyActivities } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "5 minutes",
});

/** Суточные метрики (Temporal Schedule 00:10 UTC): агрегаты за вчера. */
export async function computeMetricsWorkflow(): Promise<{ day: string }> {
  return act.computeDailyMetrics();
}
