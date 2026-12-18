import type { RoundDto } from "@toys/shared";

/** Дистанция зависит только от своих очков и хода времени. Рывок соперника
 * не двигает фишку назад. Финишную черту пересекают подтверждённые лидеры. */
export function lanePosition(
  round: Pick<RoundDto, "state" | "iterationsCount" | "currentIteration">,
  toy: Pick<RoundDto["toys"][number], "isWin" | "points">,
  max: number,
  step = 100,
) {
  if (round.state === "finished" && toy.isWin) return 100;
  if (round.state === "choosing" || !max || !toy.points) return 0;
  const count = Math.max(1, round.iterationsCount);
  const elapsed = Math.min(1, round.currentIteration / count);
  const distance = toy.points / (count * Math.max(1, step));
  // На последнем этапе приближаем всю группу к черте по итоговым очкам.
  // До решения сервера оставляем место для пересечения, в том числе при ничьей.
  const path = 22 * elapsed + 65 * (1 - Math.exp(-2.5 * distance));
  if (round.state === "finished") return Math.max(path, (89 * toy.points) / max);
  return path;
}
