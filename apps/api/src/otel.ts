/**
 * OpenTelemetry bootstrap (Этап 0: минимальный).
 * Экспортирует в OTLP endpoint, если задан OTEL_EXPORTER_OTLP_ENDPOINT;
 * иначе — no-op, чтобы локальная разработка не требовала коллектора.
 * Пакеты OTel подключим в Этапе 4 вместе с дашбордами Grafana.
 */
export async function startOtel(): Promise<void> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) {
    return;
  }
  const moduleName = "@opentelemetry/sdk-node";
  const { NodeSDK } = (await import(moduleName)) as unknown as {
    NodeSDK: new (opts: Record<string, unknown>) => { start(): void };
  };
  const sdk = new NodeSDK({});
  sdk.start();
}
