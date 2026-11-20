import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

/** Routes that are public on purpose. Everything else must take the user from the session. */
const PUBLIC_ROUTES = new Set([
  "src/app/api/auth/signup/route.ts",
  "src/app/api/auth/signin/route.ts",
  "src/app/api/auth/signout/route.ts",
  "src/app/api/auth/google/route.ts",
  "src/app/api/auth/google/callback/route.ts",
  "src/app/api/auth/google/pending/route.ts",
  "src/app/api/auth/google/finish/route.ts",
  "src/app/api/auth/recover/route.ts",
  "src/app/api/auth/recover/arrive/route.ts",
  "src/app/api/auth/recover/verify/route.ts",
  "src/app/api/auth/recover/password/route.ts",
  "src/app/api/leaderboard/report/approve/route.ts",
  "src/app/api/v1/foods/nutrients/route.ts",
]);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (name === "route.ts") out.push(path);
  }
  return out;
}

function rel(path: string) {
  return path.slice(root.length + 1).split("\\").join("/");
}

describe("user isolation", () => {
  it("keeps a progress photo under the signed-in user", () => {
    const photos = readFileSync(join(root, "src/server/photos.ts"), "utf8");
    const route = readFileSync(join(root, "src/app/api/photos/[id]/route.ts"), "utf8");
    expect(photos).toContain("return `users/${userId}/${photoId}.jpg`");
    expect(route).toContain("readPhoto(user.id, id)");
    expect(route).not.toMatch(/searchParams\.get\([\"']user/);
  });

  it("loads the journal only for the session user", () => {
    const source = readFileSync(join(root, "src/app/api/data/route.ts"), "utf8");
    expect(source).toContain("getSessionUser");
    expect(source).toContain("WHERE user_id = $1");
    expect(source).not.toMatch(/body\.userId|body\.user_id/);
  });

  it("scopes foods, recipes and products to the caller", () => {
    const foods = readFileSync(join(root, "src/server/nutrition/foods.ts"), "utf8");
    const recipes = readFileSync(join(root, "src/server/nutrition/recipes.ts"), "utf8");
    const products = readFileSync(join(root, "src/server/nutrition/products.ts"), "utf8");
    expect(foods).toContain("f.owner_user_id = $1");
    expect(recipes).toContain("r.owner_user_id = $1");
    expect(products).toContain("p.owner_user_id = $1::uuid");
  });

  it("requires a session on every private route", () => {
    const routes = walk(join(root, "src/app/api")).map(rel);
    const missing = routes.filter((route) => !PUBLIC_ROUTES.has(route) && !readFileSync(join(root, route), "utf8").includes("getSessionUser"));
    expect(missing).toEqual([]);
  });

  it("rejects an expired session in the session query", () => {
    const source = readFileSync(join(root, "src/server/auth.ts"), "utf8");
    expect(source).toContain("s.expires_at > now()");
    expect(source).toContain("httpOnly: true");
  });
});
