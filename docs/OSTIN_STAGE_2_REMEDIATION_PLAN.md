# Ostin Stage 2 remediation plan

Phase 2.0 plan, written 16 November 2026 on branch `audit/stage-2-remediation` at commit `4b73ba0`. The fixes that followed are recorded in `docs/OSTIN_REMEDIATION_REPORT.md` and `docs/OSTIN_REGRESSION_TEST_REPORT.md`. This file remains the classification written before those edits.

## Source of truth

The brief describes a React Native and Expo app. The repository is a Next.js 16.3.8 website (React 19) deployed as one Vercel project, with Neon Postgres behind `DATABASE_URL`. Authentication is the app's own scrypt cookie `baumb_session`, not Neon Auth and not a bearer token. There is no Expo app and no React Native dependency in `package.json`.

Stage 2 uses that codebase. It does not rebuild the app and it does not add a mobile framework.

## Documents

| Role | File | Status |
| --- | --- | --- |
| Stage 0 measurement | `docs/OSTIN_BASELINE_REPORT.md` | Present. Tests, lint, build, timings, and recorded AI outcomes from 16 November 2026. |
| Stage 0 structure | `docs/architecture/baseline-audit.md` | Present. Screens, APIs, tables, auth, and packages. |
| Stage 1 scanners | `docs/OSTIN_SECURITY_AND_CODE_AUDIT.md` | Present. Renamed from `BAUMB_SECURITY_AND_CODE_AUDIT.md`. The title now says Ostin. Findings were not regenerated. |

No other file is named as a Stage 0 or Stage 1 report. Nothing required for this plan is missing. Scanners were not rerun.

## Working tree

`main` was not checked out and was not modified.

Uncommitted changes that are not part of this plan:

- Nineteen tracked files show as modified. `git diff --ignore-cr-at-eol` is empty for the sample checked earlier and for `src/app/(app)/nutrition/page.tsx`, `src/calculations/session-day.ts`, and `src/components/app-dock.tsx`. They are line-ending differences. They stay unstaged.
- Untracked audit documents: the two reports above, `docs/architecture/baseline-audit.md`, and this plan.

The branch was created with `git checkout -b`. Those files came along. Nothing was committed, pushed, or deployed.

## Test environment and rollback

Available now: Vitest 5 (`npm test`), ESLint (`npm run lint`), `tsc`, and `npm run build`. The Stage 0 run was 481/481 tests, lint exit 1 (35 errors, 23 warnings), and a successful production build in 97.1 seconds. There are no API, page, or component tests. Line coverage is not collected.

Not available for this phase: a running local server (port 3000 did not answer during Stage 0), and a dedicated staging database that this plan is allowed to write. Production Neon must not be migrated, truncated, or used for load tests.

Rollback for later code fixes is a normal git revert of the remediation commits. There is no schema change in this plan, so there is no migration to roll back. A Next.js upgrade, if approved later, rolls back by restoring `package.json` and `package-lock.json`. Turning on database certificate verification, if approved later, rolls back by restoring the current `ssl` option in `src/server/db.ts`.

## How findings were consolidated

Stage 1 recorded 130 rows: 24 Gitleaks, 10 Trivy, 1 Semgrep, 58 ESLint, 37 SonarQube. Many rows are the same defect. This plan keeps every original ID and groups them into 16 unique items. Confidence is based on the Stage 1 report plus a check of `package.json` (`next` is still `16.3.8`) and `src/server/db.ts` line 87 (`rejectUnauthorized: false` is still there). Sort bugs and ESLint lines were not re-executed.

## Unique items

### U1. Next.js advisories — approval required

| | |
| --- | --- |
| IDs | TV-001, TV-002, TV-003 |
| Severity | Critical for TV-001 and TV-002. High for TV-003. |
| Confidence | High that version 16.3.8 is installed. Medium that the named exploit path is reachable. |
| Evidence | `package.json` and `package-lock.json` pin `next` 16.3.8. Advisories name fixes in 16.4.1 (and 15.5.28, which is the wrong major line for this app). Stage 1 found no `images.dangerouslyAllowSVG`, no `use cache`, and no `use server` under `src`. |
| Component | Framework dependency. Image optimization, cache functions, Server Actions. |
| Root cause | The locked Next.js release is older than the fixed release. |
| Failure | If an advisory's precondition is met, an outsider could run code or exhaust the server. Those preconditions were not found in this app. |
| Fix | Move `next` and `eslint-config-next` together to 16.4.1 or a later 16.x release that contains the fixes. Read that release's changelog first. |
| Side effects | A Next.js minor bump can change routing, caching, or the build. |
| Tests | `npm test`, `npm run build`, and a smoke check of sign-in, journal save, and one nutrition route on a non-production server. |
| Rollback | Restore the lockfile. |
| Action | Code and lockfile change. **Do not start until you approve the upgrade.** |

### U2. Database TLS verification off — approval required

| | |
| --- | --- |
| IDs | SG-001. Same issue as the Stage 0 security note. Not a second defect. |
| Severity | High |
| Confidence | High. Line 87 of `src/server/db.ts` still sets `rejectUnauthorized: false` for every non-local pool. |
| Component | `src/server/db.ts`. Every query, including sessions and journals. |
| Root cause | The pool accepts any certificate so a machine with broken DNS can still reach Neon. |
| Failure | Someone on the path between the server and Neon can present another certificate and read or change queries. |
| Fix | Verify the server certificate with Neon's CA. Prove a connection still opens before the change ships. |
| Side effects | A wrong CA drops every database call, including sign-in. |
| Tests | A connection check against a non-production Neon branch, then the existing Vitest suite. |
| Rollback | Restore the current `ssl` option. |
| Action | Code change. **Do not start until you approve it.** No production `DATABASE_URL` will be printed or changed. |

### U3. Local credential file — no code change

| | |
| --- | --- |
| IDs | GL-004 `.env.local:5`, GL-005 `.env.local:12`, GL-006 `.env.local:10` |
| Severity | Medium |
| Confidence | High that Gitleaks matched the gitignored file. The values were not opened for this plan. |
| Evidence | Git history scan of 51 commits found no leaks. `.gitignore` ignores `.env*` and keeps `.env.example`. |
| Component | Local environment only. |
| Root cause | Secrets belong in `.env.local`. The file is present on this machine and is not in git. |
| Failure | The secrets leak only if the file is committed, copied into a ticket, or pasted into chat. |
| Fix | Leave the file gitignored. Do not commit it. Rotate a credential only if you know it was shared. Rotation is an external action and is not authorized here. |
| Side effects | None if the file stays untracked. |
| Tests | A later Gitleaks history scan should stay clean. |
| Rollback | Not applicable. |
| Action | Operational. No code change. |

### U4. Generated `.next` secret matches — false positives

| | |
| --- | --- |
| IDs | GL-001, GL-002, GL-003, GL-007 through GL-024 (21 rows) |
| Severity | Low |
| Confidence | High that these are build artifacts. Entropy was about 3.8 to 4.8. `/.next/` is gitignored. |
| Component | Local build cache. |
| Root cause | Gitleaks walked generated files. |
| Failure | None for the deployed site. |
| Fix | Keep `/.next/` ignored. Exclude it from later secret scans. |
| Side effects | None. |
| Tests | None. |
| Rollback | Not applicable. |
| Action | No code change. Disposition: false positive. |

### U5. Vite advisories — dev toolchain, approval required to upgrade

| | |
| --- | --- |
| IDs | TV-004 through TV-009 |
| Severity | High for TV-004. Medium for TV-005 through TV-008. Low for TV-009. |
| Confidence | High that Vite 8.3.2 is in the lockfile through Vitest. High that production uses `next build --webpack`, not Vite. |
| Component | Dev dependency. Not a production server. |
| Root cause | The locked Vite release is behind 8.3.3. |
| Failure | The advisories apply to the Vite dev server and `launch-editor`. They do not run in the production webpack build. |
| Fix | Upgrade only if a Vitest release pulls a fixed Vite without a breaking test change. |
| Side effects | A Vitest or Vite bump can change the test runner. |
| Tests | `npm test` after any bump. |
| Rollback | Restore the lockfile. |
| Action | Dependency change. **Approval required.** Not a production blocker by itself. |

### U6. minimatch advisory — not on a request path

| | |
| --- | --- |
| IDs | TV-010 |
| Severity | Medium |
| Confidence | High that minimatch 10.2.6 is in the lockfile. Medium that no request path uses it. Stage 1 did not find meal or workout input going through this glob library. |
| Component | Transitive tooling dependency. |
| Root cause | Locked version is behind 11.0.1. |
| Failure | A crafted glob could waste CPU inside a tool that calls minimatch. Not shown on the app's request path. |
| Fix | Take 11.0.1 only when a parent package allows it. Do not add a direct dependency just to force the version. |
| Side effects | An override can break the tool that depends on the current major. |
| Tests | `npm test` and `npm run build` if an override is approved. |
| Rollback | Restore the lockfile. |
| Action | No change unless you approve an override. |

### U7. Workout-engine sorts — verify before editing

| | |
| --- | --- |
| IDs | SQ-007 through SQ-012 |
| Severity | High as classified for planning. Sonar called them critical bugs. They were not re-executed. |
| Confidence | Medium. The rule is real. Whether each array is numeric, text, or already ordered is not confirmed in this phase. |
| Evidence | `src/engine/workout/context.ts` lines 128, 399, 415. `src/engine/workout/contract.ts` lines 68, 77, 147. |
| Component | Workout decision engine. Not an API route. |
| Root cause | `Array.prototype.sort` with no compare function. |
| Failure | Numbers can sort as strings, so a plan order or a contract check can disagree with the intended order. A wrong compare function would also change order. |
| Fix | Read each call site. Add a numeric or `localeCompare` function only where the element type is clear. Add a unit test that fails on the old order. |
| Side effects | Changing sort order changes workout decisions. |
| Tests | Existing `src/engine/workout/*.test.ts`, plus one new case per site that is actually wrong. |
| Rollback | Revert those functions. |
| Action | Code change after the call sites are read. Stop and ask if a site's element type is ambiguous. |

### U8. ESLint hook and render defects — code, after U7

| | |
| --- | --- |
| IDs | 33 medium errors and one medium warning. Rules: `react-hooks/refs` (16), `react-hooks/purity` (8), `react-hooks/set-state-in-effect` (7), `react-hooks/immutability` (1), `react-hooks/exhaustive-deps` (1). Files include `auth-form.tsx`, `daily-slide.tsx`, `exercise-library.tsx`, `home-archive.tsx`, `review-view.tsx`, `trainer.tsx`, `workout-form.tsx`, `session-close.tsx`, `session-logger.tsx`, `split-workout.tsx`. The full ID list is ES-001 and the other error rows in the Stage 1 report. |
| Severity | Medium |
| Confidence | High. ESLint 9.39.5 exited 1 and the messages match those lines. The behavior was not clicked through again in this phase. |
| Component | Client components. Several of those screens (`home-archive`, `trainer`, `app-dock`) are not mounted by the current shell. |
| Root cause | React 19 hook rules. State and `Date.now` run in render or in an effect. |
| Failure | A timer, rest clock, or form can show a stale value or render twice. Not an authentication bypass. |
| Fix | Change only the cited lines. Do not restyle the screens. |
| Side effects | Session timers and the daily slide are easy to disturb. |
| Tests | `npm run lint` on the touched files, then `npm test`. There is no component test harness. A manual check of a session screen is required before calling the timer fixed. |
| Rollback | Revert the component edits. |
| Action | Code change. Safe to do after approval of this plan. Do not mix it with the Next.js upgrade. |

### U9. Floating promise, dead branch, leaked render, empty reduce

| | |
| --- | --- |
| IDs | SQ-005 `recipe-builder.tsx:258`, SQ-025 `split-workout.tsx:729`, SQ-026 `profile/fields.tsx:135`, SQ-035 `records.ts:72` |
| Severity | Medium |
| Confidence | Medium. Sonar reported them. They were not re-executed. |
| Component | Recipe save, workout render, profile field, records math. |
| Root cause | A promise is not handled, both branches return the same value, a condition can render a non-boolean, or `reduce` has no initial value. |
| Failure | A silent recipe failure, a dead profile condition, a stray `0` on screen, or a throw on an empty record list. |
| Fix | One targeted edit per site, with a unit test where the function is pure (`records.ts`). |
| Side effects | Profile and recipe screens. |
| Tests | Existing calculation tests, plus a new records test if SQ-035 is confirmed. |
| Rollback | Revert the edit. |
| Action | Code change after reading the four sites. Ask if SQ-026's identical branches were intentional. |

### U10. Regular-expression backtracking

| | |
| --- | --- |
| IDs | SQ-001 `decimal.ts:102`, SQ-002 and SQ-003 `food-form.tsx`, SQ-006 `seed-rows.ts:148`, SQ-013 `ai-gateway/validator.ts:21`, SQ-019 through SQ-023 `meal-text.ts`, SQ-029 `food-source.ts:13`, SQ-034 `auth-validation.ts:11` |
| Severity | Medium |
| Confidence | Medium. The patterns exist. No timing exploit was run. |
| Component | Parsers for decimals, food text, emails, and seed data. |
| Root cause | Nested quantifiers. |
| Failure | A crafted string could stall the thread that runs the pattern. Email and meal text are the ones that see user input. Seed rows do not. |
| Fix | Simplify the user-facing patterns and keep the existing length limits. Do not change numeric results. |
| Side effects | A tighter pattern can reject a legal email or food string. |
| Tests | Existing `auth-validation`, `meal-text`, and `decimal` tests, plus one long-input case that must finish quickly. |
| Rollback | Revert the pattern. |
| Action | Code change for the user-facing patterns after approval. Leave seed-row patterns unless a test shows they are reachable with user input. |

### U11. Accessibility warnings — defer

| | |
| --- | --- |
| IDs | SQ-004, SQ-014, SQ-015, SQ-016, SQ-024, SQ-028, SQ-030 through SQ-033. ESLint `react/no-unescaped-entities` (2) and `@next/next/no-img-element` (12). |
| Severity | Low to medium. Sonar major for clickable non-buttons. Low for `autoFocus`, apostrophes, and `<img>`. |
| Confidence | Medium. |
| Component | Recipe builder, workout split, app dock, voice log, meal cards. App dock and voice log are not mounted. |
| Root cause | Divs used as controls, `autoFocus`, plain images, raw apostrophes. |
| Failure | Keyboard users may not reach a control. Images skip the optimizer. Apostrophes are visual only. |
| Fix | Not in the first remediation pass. Changing controls can change layout, which this stage is not allowed to redesign. |
| Side effects | Layout and focus order. |
| Tests | Manual keyboard check if a later pass touches them. |
| Rollback | Revert the component. |
| Action | Deferred. No code change in the first implementation pass. |

### U12. Unused bindings and small code smells — defer

| | |
| --- | --- |
| IDs | ESLint `@typescript-eslint/no-unused-vars` (10 warnings). SQ-027, SQ-036. ESLint `preserve-manual-memoization` (1). |
| Severity | Low |
| Confidence | High for the unused names. |
| Component | Scattered. Includes `src/server/photos.ts` and `src/lib/health-context.ts`. |
| Root cause | Leftover imports and a non-Error rejection. |
| Failure | None for users. |
| Fix | Delete unused names only when the file is already open for another fix. |
| Side effects | Low. |
| Tests | `npm test` if a calculation file is touched. |
| Rollback | Revert. |
| Action | Deferred. Do not open files only to delete an unused import. |

### U13. Public DNS fallback — accepted

| | |
| --- | --- |
| IDs | SQ-017, SQ-018 |
| Severity | Low |
| Confidence | High. `src/server/db.ts` uses `1.1.1.1` and `8.8.8.8` only when the machine DNS cannot resolve the Neon host. |
| Component | Database connection setup. |
| Root cause | Intentional fallback. |
| Failure | The resolver addresses are public DNS, not an open admin port. |
| Fix | None. |
| Side effects | Removing them brings back connection failures on networks whose DNS rejects the Neon hostname. |
| Tests | None. |
| Rollback | Not applicable. |
| Action | Accepted risk. No code change. |

### U14. Math.random id fallback — accepted

| | |
| --- | --- |
| IDs | SQ-037 |
| Severity | Low. Sonar called it a major vulnerability. That label does not match the code. |
| Confidence | High. `src/lib/store.ts` `newId()` uses `crypto.randomUUID` and calls `Math.random` only when `crypto.randomUUID` is missing. |
| Component | Client-side journal ids. Session tokens are generated on the server with `randomBytes`, not this function. |
| Root cause | A fallback for a runtime without Web Crypto. |
| Failure | Ids would be easier to guess only on that old runtime. Current Node and browsers have `crypto.randomUUID`. |
| Fix | None. |
| Side effects | Removing the fallback breaks id creation on a runtime without crypto. |
| Tests | None required. |
| Rollback | Not applicable. |
| Action | Accepted risk. No code change. |

### U15. Semgrep parse gaps — not defects

| | |
| --- | --- |
| IDs | None. Coverage note only. |
| Severity | Informational |
| Confidence | High. |
| Evidence | Semgrep partly parsed `plan-view.tsx:128`, `profile-settings.tsx:160`, and `progress-view.tsx:133` because of an apostrophe in a template string. |
| Action | No code change. A later Semgrep run should use a version that parses those files, or the gap stays documented. |

### U16. Stage 1 items that are not vulnerabilities

| | |
| --- | --- |
| IDs | None from the scanner list. These come from the Stage 0 report and stay out of the fix list. |
| Items | Password reset returns 503 when Resend is unset. The Google-only reset sentence mentions a button that was removed. Settings has no support address. Food lookup has 0 recorded successes. Meal estimate is 5 of 11 recorded calls. |
| Action | Not part of the approved security fixes. They can be a later product pass. Mail and model settings are external configuration and need your approval before any environment change. |

## What will not be done

- No production deploy, no production env change, no production SQL.
- No table drops, no data deletes, no new migration runner.
- No replacement of cookie auth, and no Neon Auth migration.
- No React Native or Expo addition.
- No rewrite of nutrition or workout engines except a proven sort or calculation defect with a test.
- No commit and no push unless you ask.

## Proposed order after approval

1. U7 and U9 and U10, with tests, because they are local and reversible.
2. U8, file by file, without layout changes.
3. U1 only after you approve the Next.js version.
4. U2 only after you approve the TLS change and a non-production connection check.
5. U5 and U6 only if you want the dev-toolchain bumps.
6. Leave U3, U4, U11, U12, U13, U14, and U15 as documented dispositions.
7. Phases 2.2 through 2.4 then write their reports from targeted inspection. They do not start as bulk edits.
8. Phases 2.7 through 2.9 run after the approved edits, including a rerun of the scanners that those edits can affect.

## Approval requested

Reply with which groups may be implemented.

- **A.** U7, U9, U10, and U8. Local code fixes and tests. No dependency upgrade and no database change.
- **B.** U1. Next.js 16.3.8 to a fixed 16.4.x, after the changelog check.
- **C.** U2. Database certificate verification, tested on a non-production branch first.
- **D.** U5 and U6. Dev-toolchain dependency bumps.

Until you choose, Stage 2 stays on this plan.
