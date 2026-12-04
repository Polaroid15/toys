import { proxyActivities } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "5 minutes",
});

/** Раздача дневных призов топ-3 (Temporal Schedule, ежедневно 00:05 UTC). */
export async function dailyPrizesWorkflow(): Promise<{ paid: number }> {
  return act.awardDailyPrizes();
}
