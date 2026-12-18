import { check, sleep } from "k6";
import http from "k6/http";
export const options = {
  vus: 50,
  ...(__ENV.STRESS ? { duration: "20s" } : { iterations: 200 }),
  thresholds: { http_req_duration: ["p(95)<300"], checks: ["rate>0.99"] },
};
export default function () {
  const result = http.get("http://127.0.0.1:3000/games");
  check(result, { catalog: (r) => r.status === 200 && Array.isArray(r.json("games")) });
  sleep(0.5);
}
