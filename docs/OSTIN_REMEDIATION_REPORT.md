# Ostin remediation report

Recorded 16 November 2026 on branch `audit/stage-2-remediation` (commit `4b73ba0`, plus uncommitted edits). Production `main` was not checked out. Nothing was committed, pushed, or deployed. No production SQL was run, and `.env.local` was not opened.

Stage 1 is `docs/OSTIN_SECURITY_AND_CODE_AUDIT.md`. The plan written before these edits is `docs/OSTIN_STAGE_2_REMEDIATION_PLAN.md`. Test evidence is `docs/OSTIN_REGRESSION_TEST_REPORT.md`.

The app is the Next.js site in this repository. Workouts and meals live in one `user_data` document per account. Identity comes from the `baumb_session` cookie.

## 2.1 Classification

| Priority | Action | Items |
| --- | --- | --- |
| Critical | Immediate remediation before further deployment | TV-001, TV-002 |
| High | Fix before production-readiness approval | TV-003, TV-004, SG-001, SQ-007–SQ-012 |
| Medium | Fix according to risk and dependencies | GL-004–GL-006, TV-005–TV-008, TV-010, U8 hook findings, SQ-005, SQ-025, SQ-026, SQ-035, U10 regex, U16 product notes, and the Zod advisory found by `npm audit` |
| Low | Schedule as technical-debt improvements | GL-001–GL-003, GL-007–GL-024, TV-009, U11, U12, U13, U14, U15 |

## 2.2 What was done, in dependency order

### 1. Exposed credentials

Git history is still clean: Gitleaks 8.30.1 scanned the same 51 commits and 3.72 MB and reported no leaks. Separate scans of `src`, `db`, and `docs` reported no leaks.

GL-004, GL-005, and GL-006 stay Medium local-file findings. They match `.env.local`, which `.gitignore` already excludes. The file was not opened, copied, or rotated. Rotation is an external action and needs a separate decision if a value was ever shared.

GL-001–GL-003 and GL-007–GL-024 stay Low false positives in generated `.next` files. That tree was not scanned again after the new build. A rebuild only moves those line numbers. `/.next/` stays ignored.

### 2. Authentication and authorisation

No client-supplied user id is read by an API route. `GET` and `PUT /api/data` load and save `user_data` with `user_id` equal to `getSessionUser().id`. Meals and workout history are fields inside that one document, so swapping an id in the request body does not select another account.

Nutrition queries keep the same rule. Shared reference foods and published recipes have a null owner. Private foods, recipes, and products require `owner_user_id` equal to the session user. A progress photo is stored at `users/{sessionUserId}/{photoId}.jpg`, and the photo route passes `user.id` from the session.

`getSessionUser` still keeps a session only when `sessions.expires_at > now()`. The cookie stays `httpOnly`.

These checks are locked by `src/server/access-boundary.test.ts`. Session code itself was not rewritten. Login, password hashing, and the cookie name are unchanged.

Public routes, on purpose: sign-up, sign-in, sign-out, the Google and password-recovery routes, the leaderboard approval link, and `GET /api/v1/foods/nutrients` (static nutrient data). Every other route file calls `getSessionUser`.

### 3. Database access

No schema change. `db/schema.sql` was not edited. No migration was applied to Neon, so there is no new migration to roll back. Ownership remains application SQL, as above. There is no row-level security policy to add in this pass.

SG-001 stays High and is **accepted with this mitigation**. `src/server/db.ts` line 87 still sets `ssl: { rejectUnauthorized: false }` for every non-local pool. The connection is still TLS. Certificate verification is off so a network with broken DNS can reach Neon. Turning verification on without a proven CA, on a non-production branch, can drop every query, including sign-in. Production `DATABASE_URL` was not used for that experiment. The public DNS fallbacks at lines 18 (SQ-017, SQ-018) stay. They run only when the machine resolver fails.

### 4. API validation and error handling

Request contracts were left as they are. Invalid journal bodies still fail in `/api/data` before a write: the body must be a journal envelope or application state, and mutations still check the caller origin. Auth validation still rejects a bad email, a weak password, a mismatched confirmation, and an off-site post-login path. Those rules already have tests, and they passed.

SQ-005 is fixed. The recipe builder's ingredient load now has a rejection handler, so an unexpected failure sets an error and still clears the loading flag.

No stack traces were added to API responses.

### 5. Dependency vulnerabilities

| Package | Was | Now | Findings closed |
| --- | --- | --- | --- |
| `next` and `eslint-config-next` | 16.3.8 | 16.4.1, pinned | TV-001, TV-002, TV-003 |
| `vite` (override; Vitest's dev server) | 8.3.2 | 8.3.3 | TV-004 through TV-009 |
| `zod` (override; not imported by `src`) | 4.6.5 via `@neon/config`, `@neon/env`, and the React hooks lint plugin | 4.6.6 | `npm audit` high: memory exhaustion on oversized constrained collections. Stage 1 Trivy did not list this. |

Trivy 0.76.2, including dev dependencies, now reports one finding: TV-010, minimatch 10.2.6, CVE-2026-118764, fixed in 11.0.1. That stays **accepted**. The fixed release is a new major. minimatch is not on the meal or workout request path. Forcing 11 can break the ESLint toolchain that depends on the current major. `npm audit` still reports this as 8 moderate rows, because the typescript-eslint packages re-export the same advisory. There is no remaining critical or high row in `npm audit`.

### 6. Application logic

SQ-025 is fixed. The workout advice line now passes a boolean into React, so a `0` weight or rep count cannot be painted as text.

SQ-007 through SQ-012 were read. They sort strings, including the canonical JSON used so equal workout decisions hash the same way. The existing `canonicalJson` test already requires code-point key order. A `localeCompare` sort would change those hashes. They stay, and that test is the regression lock.

SQ-026 stays. The body-fat floor is 15 for female and 8 for male and for an unknown sex. The two `8` branches are intentional.

SQ-035 stays. `pendingWeeklyReviews` returns before `reduce` when `state.plans` is empty, so the missing initial value is not reachable.

U10 regular expressions stay. Email input is already capped at 254 characters. Seed-row patterns do not see a request. No pattern was rewritten without a failing test.

U16 product notes stay out of this pass: password reset without Resend, the removed Google button sentence, the missing support address, and the recorded meal-estimate and food-lookup outcomes. Those need configuration, not a code patch, and no keys were invented.

### 7. Performance and maintainability

U8 stays scheduled. ESLint is still 35 errors and 23 warnings, the same counts as Stage 1. The errors are React hook rules in session, form, and timer components. Rewriting them in the same change as the framework upgrade can change rest clocks and daily slides, and there is no component test harness to catch that. They are Medium debt, not an authorisation bypass.

U11 (clickable non-buttons, `autoFocus`, plain `img`, apostrophes) and U12 (unused names) stay deferred so this pass does not restyle screens or delete imports in unrelated files.

U14 stays accepted. `newId()` uses `crypto.randomUUID`. `Math.random` runs only when that API is missing. Session tokens are `randomBytes` on the server.

U15 stays informational. Semgrep still cannot fully parse three template strings in `plan-view.tsx`, `profile-settings.tsx`, and `progress-view.tsx`.

## Files changed for the fixes

- `package.json`, `package-lock.json` — Next.js 16.4.1, Vite 8.3.3, Zod 4.6.6
- `src/components/nutrition/recipe-builder.tsx` — rejection handler on the ingredient load
- `src/components/workout/split-workout.tsx` — boolean advice condition
- `src/server/access-boundary.test.ts` — new ownership and session regression tests

Line-ending-only edits that were already in the working tree were not staged and were not part of this work.

## 2.4 Scanner comparison

| Tool | Stage 1 | This pass | Change |
| --- | --- | --- | --- |
| Gitleaks 8.30.1 | History clean. `src`, `db`, `docs` clean. 24 working-tree matches, 3 in `.env.local` and 21 in `.next`. | History clean (51 commits). `src`, `db`, `docs` clean. | No new leak. The local env file and generated `.next` matches were not re-opened. |
| Trivy 0.76.2 | 10 findings with dev dependencies (3 next, 6 vite, 1 minimatch). 0 misconfig files. | 1 finding: minimatch 10.2.6. 0 misconfig files on the earlier pass. | TV-001 through TV-009 are gone. |
| Semgrep | 292 rules, 404 files, 1 finding at `src/server/db.ts:87`. 3 partial parses. | 292 rules, 407 files, the same TLS finding and the same 3 partial parses. | No new finding. The TLS line is the accepted item above. |
| ESLint 9.39.5 | 35 errors, 23 warnings. | 35 errors, 23 warnings across 343 files. | Unchanged, by decision in section 7. |
| SonarQube | 37 issues. | Not rerun. | The temporary server and its admin token were removed after Stage 1 and were not recreated. SQ-005 and SQ-025 were fixed in source. The other Sonar rows were re-read and disposed above. A new issue count would be invented if it were printed here. |

## Exit criteria

| Criterion | Result |
| --- | --- |
| No unresolved confirmed critical vulnerability | Met. TV-001 and TV-002 were the critical rows. Next.js 16.4.1 is installed, the production build is that version, and Trivy no longer reports them. Their exploit preconditions (`images.dangerouslyAllowSVG`, `use cache`, `use server`) were already absent under `src`. |
| High-risk issues remediated or accepted with mitigation | Met. TV-003 and TV-004 are remediated. SG-001 is accepted with the mitigation in section 3. SQ-007–SQ-012 are accepted because they are code-point string sorts locked by `canonicalJson`. |
| Existing behaviour passes regression tests | Met. 486/486 tests passed. Details are in the regression report. Live sign-in and live journal writes were not sent to production. |
| Builds work | Met. `npm run build` (`next build --webpack`) exited 0 on Next.js 16.4.1, typecheck included, 63 pages. A second build after the Zod patch also exited 0. |
| Deployments work | Not exercised. This pass does not deploy. The previous production deployment was left untouched. |
| Migrations tested and recoverable | Met for this change set. No migration was added or applied. Database recovery is not required. Code recovery is restoring `package.json`, `package-lock.json`, and the two component edits. |

## Still open, with an owner decision

- Rotate any `.env.local` value only if it has been shared.
- Turn on Neon certificate verification only after a connection check on a non-production branch.
- Take minimatch 11 when the ESLint toolchain allows that major.
- Schedule the React hook lint findings file by file, with a manual check of the session timer.
- SonarQube can be repeated when a local server is wanted again.
