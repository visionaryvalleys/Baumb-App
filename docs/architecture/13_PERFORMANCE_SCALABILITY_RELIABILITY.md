# Performance, reliability, and scale

Confirmed observations are separated from recommendations.

## Confirmed

| Topic | What the code does | Source |
| --- | --- | --- |
| Connections | At most 10 Postgres connections per Node process | `src/server/db.ts` lines 82–86 |
| Schema on startup | The first query in a process runs all of `db/schema.sql` | `db.ts` lines 95–104 |
| Food search | `pg_trgm` indexes on alias and product name | `db/schema.sql` lines 199 and 338 |
| Pagination | Food search clamps the limit (the v1 search route). A general cursor for every list was not found | `src/app/api/v1/foods/search/route.ts` |
| Journal size | `PUT /api/data` allows up to 40,000,000 characters | `data/route.ts` line 10 |
| Cache | Nutrient dictionary is cached for a day. Journal is not | nutrients route |
| AI concurrency | A semaphore caps chat streams (`AI_MAX_STREAMS`, default 32) and food AI (`AI_MAX_CONCURRENCY`, default 8) | chat route line 14, `food-ai.ts` line 48 |
| Rate limits | Shared in Postgres outside tests | `rate-window.ts` |
| Retries | Journal save retries after 5 seconds. AI failover tries the next provider | `session.ts` line 36, `model-router.ts` |
| Logging | `console.error` on unexpected errors, then optional Sentry | `http.ts`, `monitor.ts` |
| Recovery | Database connection errors become 503 with a short message | `http.ts` lines 47–48 |

## Confirmed risks

- **One JSON journal.** Every save rewrites `user_data.state_json`. Growth is one large document per person, not many small rows. Large photos are supposed to move to object storage (comment on line 9 of the data route). A huge document makes each save expensive.
- **ensureSchema on the hot path.** A new serverless instance runs the full schema script before its first real query. That adds latency to cold starts.
- **Pool of 10.** Many concurrent Vercel instances each open up to 10 connections. Neon on a small plan can run out of connections. This is a structural limit, not a measured outage from this pass.
- **No read replica in code.** Every query uses the same `DATABASE_URL`.
- **N+1.** Not proven by a trace of every nutrition screen. Search uses one SQL statement with a join. A page that then fetches each food by id would be N+1. **UNKNOWN** without a runtime profile.
- **In-process semaphore.** Chat slots are per instance, so they do not cap the whole project.

## Recommendations, not bugs by themselves

- Put a connection pooler in front of Postgres if more than a handful of instances run at once.
- Split the journal into tables only if the document size becomes a measured problem. The revision field is doing a real job today.
- Add a scheduled job only if the 90-day AI delete must run even when nobody calls the model. Today it runs on use.
