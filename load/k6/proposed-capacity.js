import http from "k6/http";
import { check, sleep } from "k6";

// Proposed capacity profiles. Do not run this file against production.
// There is no isolated staging database, and the Neon plan tops out at 2 CU.
const profile = __ENV.PROFILE || "100";
const targets = { "100": 100, "500": 500, "1000": 1000, "5000": 5000 };
const target = targets[profile] || 100;

export const options = {
  scenarios: {
    proposed: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "1m", target: Math.min(50, target) },
        { duration: "2m", target },
        { duration: "1m", target: 0 },
      ],
    },
  },
};

export default function () {
  const res = http.get("https://baumb-app.vercel.app/api/v1/foods/nutrients");
  check(res, { "200": (r) => r.status === 200 });
  sleep(1);
}
