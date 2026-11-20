# Background work and outside services

## Schedulers, queues, workers

**NOT FOUND.** There is no `cron` file, no queue package in `package.json`, and no `.github` workflow. `setInterval` in the repo is a screen clock (`src/components/workout/session-logger.tsx`), not a server job.

Work that looks like background work actually runs while a request is being handled:

| Work | When | Failure |
| --- | --- | --- |
| Delete `ai_requests` older than 90 days | At most once an hour inside `createDbUsageStore` | The delete error is ignored (`.catch`) |
| Write `ops_alerts` | After five unexpected server errors in five minutes | Only outside tests, and only if the insert runs |
| Sentry event | Unexpected error and `SENTRY_DSN` is set | Skipped when unset |
| Alert webhook | `ALERT_WEBHOOK_URL` is set | Skipped when unset |

```mermaid
flowchart TD
  request[An API request arrives]
  sweep[usage-store may delete ai_requests older than 90 days]
  alert[Five unexpected errors can write ops_alerts]
  mail[Password reset or board review sends email if Resend is configured]
  none[No cron, queue, or worker process was found]

  request --> sweep
  request --> alert
  request --> mail
  none
```

## Email

**VERIFIED.** `src/server/mail.ts` posts to `https://api.resend.com/emails`. Used for password recovery and board-name review. If `RESEND_API_KEY` or `EMAIL_FROM` is missing, the function throws 503. The message body is supplied by the caller. This document does not include any address or key.

## Photos

**VERIFIED.** `src/server/photos.ts` speaks the S3 API to `https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com`. Objects are private keys under `users/{userId}/`. If the four R2 variables are missing, `photosConfigured()` is false.

`neon.ts` also declares a preview bucket named `uploads` with private access. That is Neon object-storage configuration. The running photo code uses R2, not that Neon bucket. **VERIFIED** as two different storage configs. Which one production uses is the R2 path in code.

## Payments, push, webhooks from other companies

**NOT FOUND** for Stripe, push notifications, or an inbound webhook route. The only outbound webhook is the optional alert URL.

## Google

**VERIFIED as optional.** `src/server/google.ts` talks to Google's OAuth endpoints when client id and secret are set. The sign-in form can ask `/api/auth/google/pending`. The button's presence on the current page was not re-checked visually in this pass.
