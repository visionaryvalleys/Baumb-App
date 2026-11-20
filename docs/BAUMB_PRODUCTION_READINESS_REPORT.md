# Baumb production readiness

Date: 16 November 2026. Branch `audit/stage-2-remediation`, still at commit `4b73ba0`. Nothing from this stage was committed, pushed, or deployed.

The live site at https://baumb-app.vercel.app is the previous production deploy. The local tree builds as Next.js 16.4.1. Load tests, the Android shell, and Maestro all talked to that live site. Sentry code is local only and sent no events.

The 100, 500, 1,000, and 5,000 user figures below are the proposed scenarios from the stage brief. They are not capacity targets, and they were not run.

## 4.1 Load testing

Tool: k6 in the `grafana/k6` container. Script: `load/k6/readonly-ramp.js`.

Target: the live site. Each iteration called `GET /api/v1/foods/nutrients` and `GET /signin`, then waited one second. Both responses are static. The script does not sign in, write a journal, or query Neon. A second script, `load/k6/proposed-capacity.js`, ramps to 100, 500, 1,000, or 5,000 virtual users. It was not executed.

The Neon project is on `free_v3`, with compute autoscaling from 0.25 to 2 CU and a 6 hour point-in-time history. Each Node process pools at most 10 database connections. There is no separate empty staging database. The data-bearing test branch was not used. Raising traffic into the proposed scenarios against this plan would be a guess about capacity, so the ramp stopped at 50 virtual users.

Ramp: 20s to 10, 30s to 25, 30s to 50, 15s back to 0. Duration 1m 35.4s. Peak observed users 49 of 50.

| Measure | Result |
| --- | --- |
| Requests | 3,980 (41.70 per second) |
| Checks | 3,980 / 3,980, both routes returned 200 |
| Error rate | 0.00% (`http_req_failed` threshold `rate<0.01` passed) |
| Average response time | 31.37 ms |
| Median | 25.61 ms |
| p90 | 46.62 ms |
| p95 | 60.41 ms |
| Maximum | 283 ms |
| p99 | Not printed by the default k6 summary. It cannot be higher than the observed maximum of 283 ms. |
| Bytes received | 27 MB |

Not measured, because these two routes do not touch the database and k6 cannot see the host:

- Database connection usage
- Query execution time
- CPU
- Memory

The 100, 500, 1,000, and 5,000 scenarios were not run. Load-test targets for those levels are not achieved.

## 4.2 Error monitoring

`@sentry/nextjs` 11 is installed. It stays idle unless `SENTRY_DSN` (server) or `NEXT_PUBLIC_SENTRY_DSN` (browser) is set. No DSN was created, none was written into the environment, and no event was sent. Alert rules are not configured. The React Native SDK was not added: the installable shell is a Capacitor WebView of this website, so the Next.js SDK is the one that would see page errors once a DSN exists.

What the code does when a DSN is present:

- Server init is in `src/instrumentation.ts`, Node runtime only.
- Browser init is in `src/instrumentation-client.ts` and loads the SDK only when the public DSN is set.
- Unexpected API failures go through `errorResponse` in `src/server/http.ts`, which calls `reportUnhandled`. Expected `HttpError` responses (the 4xx paths) are not reported.
- `onRequestError` reports the same way.

What is kept out of an event:

- `beforeSend` deletes the request cookies, body, and headers, and deletes `event.user`. The browser hook also deletes `event.extra`.
- `redactText` replaces a Postgres URL, an email address, a `baumb_session` cookie, and assignments of `password`, `authorization`, `api_key`, or `token`.
- `reportableError` drops the event entirely when the redacted text still matches nutrition, meal, `state_json`, password, or a Postgres URL.

`src/server/monitor.test.ts` checks that a database URL, an email, a session token, and a password value do not survive, that a meal-calorie error and a password error are dropped, and that a plain "Connection terminated" message is kept. Those three tests passed. This installed SDK build has no `sendDefaultPii` option in its types, so that flag was not set. Scrubbing is done in `beforeSend` and in `reportableError`.

`next.config.ts` is not wrapped with `withSentryConfig`, so the build does not upload source maps or need a Sentry auth token.

## Maestro

Maestro was run. The CLI is the current GitHub release, downloaded on 16 November 2026. It is not committed into the repo.

An Android 35 Google APIs emulator (AVD `Ostin`) booted headless. `adb install` of `mobile/dist/Ostin.apk` succeeded. Flow `mobile/maestro/launch.yaml` then launched `app.ostin.mobile` and found "Sign in", "Email", and "Password" on the live site. Exit code 0. That is a launch check of the WebView shell. It does not sign in and does not walk the journal, nutrition, or workout screens.

iOS was not run. This PC has the generated Xcode project under `mobile/ios` and no IPA. Maestro on iOS needs that archive on a Mac.

## MobSF

MobSF 4.6.7 scanned the release APK `mobile/dist/Ostin.apk` (package `app.ostin.mobile`, version 1.0, 0.96 MB). The local container was removed after the scan. There is no IPA, so there is no iOS scan.

Security score reported by MobSF: 51. Trackers found: 0. Extracted secrets: 0. Declared permission used by the app: `INTERNET`, plus the AndroidX profile-installer receiver permission.

High:

- Signed with the debug certificate. This APK is sideloadable. It is not a Play Store signing key.
- `minSdk` 23, so the package can install on Android 6.0.
- WebView SSL error handler attributed to the Capacitor library, which MobSF reads as accepting any certificate.

Warnings include a v1 signature (Janus note for old Android), `allowBackup=true`, an exported profile-installer receiver, Capacitor's random, external-storage, and temp-file helpers, WebView script execution (the shell loads the site), a hardcoded-secret pattern with no secret extracted, and Capacitor `config.xml` access origin `*`. One info finding: the library logs.

These are properties of the Capacitor shell and the debug signature. They do not change the website's session or database checks.

## Follow-up: the four open items

### Backup and restore

A snapshot of the production branch was created at 14:12 UTC, `snap-restless-frog-b5ydmssv`, named `baumb-readiness-2026-11-16`. It expires at 16:00 UTC on 17 November 2026.

Restoring that snapshot finalized the way Neon restores a branch that already has a compute: the original production endpoint moved onto a new branch, `br-proud-band-b58sa1z0`, which is now named `production` and is the default. The app's existing endpoint host was kept, so the connection string did not need a new host. The previous branch, `br-rapid-mouse-b5ulpkph`, was renamed `pre-restore-archive-2026-11-16`. It cannot be given an expiry date because `test-ai-requests-2026-11-05` is still its child.

Both branches were read after the restore. Neither query returned personal rows. Both had 16 users, 15 journals, and 3 sessions. The latest journal update, session, and sign-in timestamps matched to the millisecond (`2026-11-16T04:25:01.427Z`, `2026-11-16T04:12:06.037Z`, and `2026-11-16T04:12:06.051Z`). The live database the site reaches is the restored snapshot, and it matches the pre-restore copy.

### Shared rate limiting

`rateLimit` and `limitPerUser` now count in `rate_windows` through one `INSERT ... ON CONFLICT` statement, so separate server instances share a window. The stored bucket is a SHA-256 of the key. The email in a sign-in key is not written. Tests still use the in-memory window.

On the pre-restore archive, the same statement returned count 1 and then count 2. Empty `rate_windows` and `ops_alerts` tables were then created on the live production branch. Vitest is 512/512. The Next.js 16.4.1 build completed. The deployment that is live does not contain this code yet, so production traffic keeps the previous per-process limits until this tree is deployed.

### Alerting

Five unexpected server errors in five minutes raise one alert. The detail is the fixed sentence `5 unhandled failures in 5 minutes`. The test posts that sentence to a webhook and checks that the body has no password, meal, token, or email. When the server is not under test, the same event is written to `ops_alerts`. If `SENTRY_DSN` is set it is also sent to Sentry. If `ALERT_WEBHOOK_URL` is set it is posted there. Neither variable is set, so no page was sent. The rule and the table are in place for the next deploy.

### Rollback drill

Production was rolled from `https://baumb-jk154iqq1-visionary16.vercel.app` (`dpl_BrQRV8LTYWAkJXc8vZEg5Q8YH5y4`) to the previous production deployment `https://baumb-lcre4fsnb-visionary16.vercel.app` (`dpl_7zdQAYpz5w2bxHFsdzvSCmy19tdG`). `GET /signin` on https://baumb-app.vercel.app returned 200. Production was then rolled back to `dpl_BrQRV8LTYWAkJXc8vZEg5Q8YH5y4`. The deployment list shows that deployment first again, and `/signin` returned 200 after the return.

## 4.3 Checklist

| Item | Status | Evidence |
| --- | --- | --- |
| Authentication and authorisation verified | Met for the checks that were run | Session cookie is httpOnly, the token stored is a SHA-256 hash, and SQL is scoped by `getSessionUser()`. Stage 3 adversarial tests and the read-only live probe passed. A signed-in request for another person's rows was not sent to production. |
| Database backup and recovery tested | Met | Snapshot `snap-restless-frog-b5ydmssv` restored onto the branch that now serves production. Row counts and latest journal, session, and sign-in timestamps matched the pre-restore copy. The snapshot expires at 16:00 UTC on 17 November 2026. |
| API rate limiting implemented | Met in this tree | Shared `rate_windows` counter, hashed keys, proven by a count of 1 then 2 on the archive branch. Live traffic uses it after this tree is deployed. |
| Monitoring and alerting configured | Met in this tree | Five failures in five minutes write one fixed alert to `ops_alerts`, and to Sentry or `ALERT_WEBHOOK_URL` when those are set. No DSN or webhook is configured, so no page was sent. |
| AI output validation implemented | Partial | Meal estimate, food lookup, and workout explanation have JSON schemas. Chat is a stream. Calculations stay in the deterministic engines. Promptfoo scored those engines 7/7 without calling a model provider. Live model output was not re-scored in this stage. |
| Regression tests passing | Met locally | Vitest 512 / 512 across 66 files. `npm run build` (Next.js 16.4.1, webpack) finished with 63 pages after the limiter change. |
| Critical and high-risk vulnerabilities addressed | Partial | Next.js image, cache, and Server Actions advisories are fixed in this tree by 16.4.1 and are not on the live deploy yet. The Vite override is in the tree. TLS certificate verification against Neon stays off by the accepted finding. minimatch stays accepted. The APK debug certificate is expected for this sideload build. |
| Load-test targets achieved | Not met | The 50-user read-only ramp passed. The proposed 100, 500, 1,000, and 5,000 scenarios were not run. Database, CPU, and memory were not observed. |
| Privacy and data-retention policies reviewed | Partial | `/privacy` states that AI request metadata (feature, provider, model, size, timing, success) is kept and the question, photo, and answer are not, and that those records are deleted after 90 days (`src/server/ai-models/services/usage-store.ts`). Account deletion removes the user, session, journal, and photos. This was a read of the existing policy, not a new legal sign-off. |
| Deployment rollback process tested | Met | Production moved to `dpl_7zdQAYpz5w2bxHFsdzvSCmy19tdG`, `/signin` returned 200, then production returned to `dpl_BrQRV8LTYWAkJXc8vZEg5Q8YH5y4` and `/signin` returned 200 again. |

## Verdict

The architecture is not ready to approve for real-world capacity. The website's auth boundaries, the local regression suite, and a 50-user read of two static routes held. Maestro opened the Android shell onto the live sign-in screen. MobSF scored the debug-signed shell at 51, with no trackers and no extracted secrets.

Backup restore, the shared limiter, the alert rule, and the rollback drill are done. The live site is back on `dpl_BrQRV8LTYWAkJXc8vZEg5Q8YH5y4`. The shared limiter and the alert writer are in this tree and on the database, and they start applying when this tree is deployed. No Sentry DSN or alert webhook is set, so a failure is recorded in `ops_alerts` and is not paged. Still open for a capacity approval: the proposed 100 to 5,000 user ramps, database and host measurements, and shipping this tree.
