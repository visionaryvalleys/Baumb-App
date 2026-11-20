import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Runs one deterministic engine case. No model provider is called. */
export default class OstinEngines {
  id() {
    return "ostin-engines";
  }

  async callApi(prompt) {
    const result = spawnSync("npx", ["vitest", "run", "src/engine/stage3-ai-eval.test.ts", "-t", prompt], {
      cwd: root,
      encoding: "utf8",
      shell: true,
    });
    const log = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    return { output: result.status === 0 ? "passed" : log.slice(-1500) };
  }
}
