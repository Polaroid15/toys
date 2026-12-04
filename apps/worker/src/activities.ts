import { Context } from "@temporalio/activity";

export async function greet(name: string): Promise<string> {
  Context.current().log.info(`greeting ${name}`);
  return `Hello, ${name}!`;
}
