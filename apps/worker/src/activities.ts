import { Context } from "@temporalio/activity";
import { makeRoundActivities } from "./activities-impl.js";

/**
 * Инстанс activities с env-конфигурацией. Единственный модуль, где
 * live-подключения создаются на импорте (используется только worker.ts;
 * воркфлоу импортируют типы — без side effects).
 */
const instance = makeRoundActivities({
  dbUrl: process.env.DATABASE_URL ?? "postgres://toys:toys@localhost:5432/toys",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
});

export const roundInit = instance.roundInit;
export const roundIteration = instance.roundIteration;
export const roundFinalize = instance.roundFinalize;
export const botWave = instance.botWave;
export const creditPayment = instance.creditPayment;
export const computeDailyMetrics = instance.computeDailyMetrics;
export const awardDailyPrizes = instance.awardDailyPrizes;
export const forceFinishRound = instance.forceFinishRound;
export const seasonalDelays = instance.seasonalDelays;
export const activateEvent = instance.activateEvent;
export const deactivateEvent = instance.deactivateEvent;

export async function greet(name: string): Promise<string> {
  Context.current().log.info(`greeting ${name}`);
  return `Hello, ${name}!`;
}
