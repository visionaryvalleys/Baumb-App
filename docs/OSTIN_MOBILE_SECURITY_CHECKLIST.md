# Ostin mobile security checklist

Recorded 16 November 2026. OWASP MASVS is used here as a checklist for the product that exists: a phone-width Next.js site with a Neon Postgres database and an httpOnly session cookie. There is no Android APK and no iOS IPA, so MobSF binary analysis cannot be run. This file does not invent a mobile binary result.

Sources: `docs/OSTIN_SECURITY_AND_CODE_AUDIT.md`, `docs/OSTIN_REMEDIATION_REPORT.md`, `docs/OSTIN_API_TEST_REPORT.md`, and the code those reports cite.

## MASVS-STORAGE

| Control | Status | Evidence |
| --- | --- | --- |
| Secrets are not in the git history | Met for the scanned history | Gitleaks, 51 commits, no leaks. Repeated in Stage 2. |
| Local secret file stays untracked | Met as a repository control | `.env.local` is gitignored. It was not opened or rotated. |
| User journal is not a world-readable file in the app bundle | Met | The journal is a `user_data` row for the session user. |
| Sensitive tokens in the browser | Partial | The session cookie is httpOnly. Client journal ids may use `crypto.randomUUID`, with `Math.random` only when that API is missing (accepted in Stage 2). |

## MASVS-CRYPTO

| Control | Status | Evidence |
| --- | --- | --- |
| Passwords are not stored raw | Met | scrypt, N=16384, r=8, p=1. The hash format is in `src/server/auth.ts`. |
| Session token is not stored raw | Met | 32 random bytes. Only the SHA-256 is stored. |
| Transport encryption | Partial | Production responses include HSTS. The database pool still sets `rejectUnauthorized: false` for non-local hosts. That remains the accepted Stage 2 item until a non-production connection check exists. |
| Device encryption of the journal | Present as an option | The encrypted envelope is recognised by `isJournalEnvelope`. It is not mandatory for every account. |

## MASVS-AUTH

| Control | Status | Evidence |
| --- | --- | --- |
| Server-side session on every private route | Met in source and tests | `src/server/access-boundary.test.ts`. Live `GET /api/auth/me` without a cookie is 401. |
| Expired or forged token | Met for the unauthenticated cases that were run | Forged cookie on `PUT /api/data` returned 401. The query requires `expires_at > now()`. |
| A caller cannot swap a user id and read another journal | Met in the handler test and the SQL | The row key is the session user. Food, recipe, and product queries require `owner_user_id` of that user. |
| Sign-up states the age and AI consent | Met | The route rejects anything other than `yes` for both. The sign-up screen states 16 or older. |
| Brute force | Partial | Sign-in is limited to 8 attempts per 15 minutes per client and email, in that server process. It is not a shared store across many instances. |

## MASVS-NETWORK

| Control | Status | Evidence |
| --- | --- | --- |
| HTTPS on the public site | Met | HSTS preload header on the responses checked. |
| Certificate pinning | Not applicable to this website | Pinning is a binary-app control. The website trusts the platform trust store. The database client does not currently verify the server certificate. |
| Cross-site mutations | Met for the cases tested | A sign-in with another site's Origin returned 403. Mutations require JSON. |

## MASVS-PLATFORM

| Control | Status | Evidence |
| --- | --- | --- |
| WebView and deep-link handlers in a binary | Not applicable | No APK or IPA. |
| Clickjacking and content-type sniffing headers | Gap | ZAP baseline warned. `next.config.ts` sets no CSP, frame denial, or `X-Content-Type-Options`. HSTS is added by the host. |
| Cookie flags | Met in source | httpOnly, SameSite=Lax, Secure in production. ZAP's passive cookie rules passed on the unsigned crawl. |
| Permissions-Policy and COEP | Gap | ZAP warned that both are unset. |

## MASVS-CODE

| Control | Status | Evidence |
| --- | --- | --- |
| Queries are parameterized | Met for the cases tested | Sign-in and food search keep the hostile string in a bound parameter. Schemathesis reported no server errors on the read-only fuzz. ZAP's active scan of those GET operations reported 0 failures. |
| Input size limits | Met for the cases tested | Sign-in over the limit is 413 on the live site. Chat over 2,000 characters is 413 in the handler test. Food search limit is clamped to 25. |
| Dependency advisories | Partial | Next.js 16.4.1 and the Vite and Zod overrides are in the working tree and are not on the live deployment until a release is made. minimatch 10.2.6 remains the accepted medium finding. |
| Debug errors to the client | Met for the cases tested | Unknown failures return "Something went wrong." The SQL sign-in failure returned the generic password error and no stack. |

## MASVS-RESILIENCE

| Control | Status | Evidence |
| --- | --- | --- |
| Obfuscation, root detection, tamper checks | Not applicable | Those controls belong to a shipped binary. This website has none, and adding them would not protect the server. |
| Reverse engineering of a binary | Not run | MobSF needs an APK or IPA. Neither file exists in this repository. |

## When a binary exists

Run MobSF on that exact APK or IPA, then map its findings back to the rows above. Do not treat this checklist as a MobSF report.
