import http from "k6/http";
import { check, sleep } from "k6";

// Measured ramp only. The higher profiles in proposed-capacity.js stay unrun:
// this Neon project is on the free plan with a 2 CU ceiling, and there is no empty staging host.
export const options = {
  scenarios: {
    readonly: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "20s", target: 10 },
        { duration: "30s", target: 25 },
        { duration: "30s", target: 50 },
        { duration: "15s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
  },
};

const base = "https://baumb-app.vercel.app";

export default function () {
  const nutrients = http.get(`${base}/api/v1/foods/nutrients`, { tags: { name: "nutrients" } });
  check(nutrients, { "nutrients 200": (res) => res.status === 200 });
  const signin = http.get(`${base}/signin`, { tags: { name: "signin" } });
  check(signin, { "signin 200": (res) => res.status === 200 });
  sleep(1);
}
