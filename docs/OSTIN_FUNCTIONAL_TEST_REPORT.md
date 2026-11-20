# Ostin functional test report

Recorded 16 November 2026. Maestro is the tool named for an Expo development build. This repository has no Expo project, no React Native dependency, and no iOS or Android binary. Maestro was not installed and was not run. The journeys below were checked on the Next.js site that actually ships.

The live checks used `https://baumb-app.vercel.app`, which is the current production deployment. Local engine tests used the working tree. No account was created, and no workout or meal was saved.

## Journeys

| Journey | What ran | Result |
| --- | --- | --- |
| Registration | Browser opened `/signup`. The empty Create account button was pressed. | Stayed on `/signup`. Alert: "Enter your name." No account was created. The API refusal for a sign-up that skips age and AI consent is covered in `docs/OSTIN_API_TEST_REPORT.md`. |
| Login | Browser opened `/signin`. The empty Sign in button was pressed. | Stayed on `/signin`. Alert: "Enter your email and password." A live sign-in of an address that is not an account returned 401 `Incorrect email or password.` A successful sign-in was not performed. |
| Session gate | Browser opened `/dashboard` with no cookie. | Landed on `/signin?next=%2Fdashboard`. The proxy in `src/proxy.ts` is what sends a cookieless page request to sign-in. |
| Profile creation | Not run in the browser. | Profile fields are part of the journal document. Saving one would write the production account that the session belongs to. |
| Workout session creation and exercise logging | Engine tests, not a tapped session. | `src/engine/stage3-ai-eval.test.ts` and the existing workout suite check experience, rep ranges, classification, and readiness. The journal write test checks that a session document is stored for the signed-in user. No set was submitted in the UI. |
| Meal logging | Calculator tests, not a logged meal. | 150 g chicken breast is 248 kcal and 46.5 g protein. The reference recipe is 481.8 kcal. Logging a meal in the UI would write production `user_data`. |
| Dashboard updates | The unsigned visit only. | The dashboard itself did not render. The redirect above is the unsigned behaviour. A signed-in dashboard was not opened. |
| Logout and session restoration | Not run against a real cookie. | A forged `baumb_session` on `PUT /api/data` returned 401. Expiry remains the SQL predicate `expires_at > now()` locked in Stage 2. |

Public pages `/signin`, `/signup`, and `/privacy` returned HTTP 200 in the read-only probe.

## What a later Maestro suite would need

A runnable mobile binary, which this product does not have. If a phone build is added later, the eight journeys in the Stage 3 brief can be recorded then. Until then, the phone-sized website is the user experience, and the checks above are the ones that can run without writing an account.
