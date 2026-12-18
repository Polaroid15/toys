import type { RoundDto } from "@toys/shared";

type Race = Pick<RoundDto, "roundId" | "state" | "currentIteration" | "iterationsCount"> & {
  toys: ReadonlyArray<Pick<RoundDto["toys"][number], "id" | "title" | "isWin">>;
};

export type Prediction = { roundId: number; toyId: number };

export function canPredict(round: Race, hasChoice: boolean) {
  return !hasChoice && round.state === "running" && round.currentIteration < round.iterationsCount;
}

export function predictedToy(round: Race, pick?: Prediction) {
  if (pick?.roundId !== round.roundId) return;
  return round.toys.find((t) => t.id === pick.toyId);
}

export function predictionResult(round: Race, pick?: Prediction) {
  const toy = predictedToy(round, pick);
  if (round.state !== "finished" || toy?.isWin == null) return;
  return { title: toy.title, hit: toy.isWin };
}

// Только последний выбор на трассе в этой вкладке. Без сетевой синхронизации.
export function readPrediction(key: string): Prediction | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw || !/^\d+:\d+$/.test(raw)) return;
    const [roundId, toyId] = raw.split(":").map(Number);
    if (roundId !== undefined && toyId !== undefined) return { roundId, toyId };
  } catch {
    // В некоторых WebView хранилище отключено.
  }
}

export function savePrediction(key: string, pick: Prediction) {
  try {
    sessionStorage.setItem(key, `${pick.roundId}:${pick.toyId}`);
  } catch {
    // Выбор остаётся в памяти экрана.
  }
}
