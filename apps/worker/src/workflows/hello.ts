import { proxyActivities } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const { greet } = proxyActivities<typeof activities>({
  startToCloseTimeout: "10s",
});

/** Этап 0: проверка конвейера workflow → activity → результат. */
export async function helloWorkflow(name: string): Promise<string> {
  return greet(name);
}
