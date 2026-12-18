// Нагрузочный тест (docs/04, Этап 5): выборы в раундах + чтение доски.
// Запуск: k6 run deploy/k6/rounds.js   (TARGET: https://… или http://localhost:3000)
// Цели (docs/04): 5k CCU, p95 < 300ms — на проде; локально проверяем стабильность.

import { uuidv4 } from "https://jslib.k6.io/k6-utils/1.2.0/index.js";
import { check, sleep } from "k6";
import http from "k6/http";

const BASE = __ENV.TARGET || "http://localhost:3000";

export const options = {
  vus: 50,
  duration: "60s",
  thresholds: {
    http_req_duration: ["p(95)<300"],
    checks: ["rate>0.99"],
  },
};

export function setup() {
  // два dev-игрока
  const tokens = [];
  for (const name of ["k6_player_1", "k6_player_2"]) {
    const res = http.post(
      `${BASE}/auth/dev`,
      JSON.stringify({ telegramUserId: name.length * 1e6, username: name }),
      {
        headers: { "content-type": "application/json" },
      },
    );
    tokens.push(res.json().token);
  }
  return { tokens };
}

export default function (data) {
  const token = data.tokens[__VU % data.tokens.length];
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

  const roundRes = http.get(`${BASE}/games/fruits/rounds/active`, { headers });
  check(roundRes, { "rounds 200": (r) => r.status === 200 });
  const round = roundRes.json("round");

  if (round && round.state === "choosing") {
    const mascot = round.mascots[Math.floor(Math.random() * round.mascots.length)];
    const res = http.post(
      `${BASE}/games/fruits/choices`,
      JSON.stringify({
        roundId: round.roundId,
        mascotId: mascot.id,
        amount: 10,
        idempotencyKey: uuidv4(),
      }),
      { headers },
    );
    check(res, {
      "choice accepted": (r) => r.status === 201 || r.status === 200 || r.status === 409,
    });
  }
  sleep(3);
}
