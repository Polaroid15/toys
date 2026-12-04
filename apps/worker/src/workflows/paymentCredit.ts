import { proxyActivities } from "@temporalio/workflow";
import type * as activities from "../activities.js";

const act = proxyActivities<typeof activities>({
  startToCloseTimeout: "1 minute",
  retry: { maximumAttempts: 5 },
});

/**
 * Зачисление Telegram Stars (docs/04, 3.7). Идемпотентность:
 * уникальный workflowId `payment-<charge_id>` + unique в БД.
 */
export async function paymentCreditWorkflow(input: {
  customerId: string;
  chargeId: string;
  amount: number;
}): Promise<{ credited: boolean }> {
  return act.creditPayment(input);
}
