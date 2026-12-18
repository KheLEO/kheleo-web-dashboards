# Vercel frontend migration

Target topology: Vercel Next.js frontend and same-origin API relay → Render NestJS backend → Supabase PostgreSQL. Render continues hosting backend Redis/jobs. The frontend also needs an authenticated Redis connection reachable from Vercel; a Render private hostname will not work there. Keep SESSION_STORE=redis; memory sessions are prohibited in production.

## Release configuration

Use Node 22 and the checked-in pnpm version. Deploy this recovery branch's reviewed commit, not the unchanged main branch. Keep production deployment protection configured so the mentor can access the intended public site without a Vercel account. Preview deployments must not inherit production secrets or production athlete access by default.

| Variable                      | Production configuration                                                         |
| ----------------------------- | -------------------------------------------------------------------------------- |
| APP_ENV                       | production                                                                       |
| APP_ORIGIN                    | Exact final HTTPS Vercel production origin                                       |
| NEST_API_URL                  | https://kheleo-core-backend.onrender.com/api/v1                                  |
| NEXT_PUBLIC_SOCKET_ORIGIN     | https://kheleo-core-backend.onrender.com                                         |
| SESSION_STORE                 | redis                                                                            |
| REDIS_URL                     | Authenticated TLS external Redis URL, stored as a sensitive server variable      |
| DRILL_HMAC_SECRET             | Existing matching backend secret; server only                                    |
| TELEMETRY_SERVICE_HMAC_SECRET | Existing matching backend secret; server only                                    |
| BFF_PROXY_SECRET              | Existing matching backend secret if configured; server only                      |
| TRUSTED_PROXY_HOPS            | Configure only after verifying Vercel's forwarded-address semantics; otherwise 0 |
| GITHUB_LOGIN_ENABLED          | false; player access uses passwords                                              |

Copy existing capability flags deliberately. Do not enable simulated ingestion merely to make a deployment pass. No Supabase service key or DATABASE_URL belongs in browser-exposed variables. The frontend accesses application data through the backend; changing frontend hosts does not require moving PostgreSQL.

Add the exact final Vercel origin to backend CORS_ORIGINS for Socket.IO. Retain the old origin during verification. Do not use a wildcard. If external Redis access needs a wider network allowlist, review that access change before enabling it, or use a separate authenticated frontend Redis service. Preserve backend private Redis connectivity.

## Cutover gates

1. Confirm Vercel production build and public login/signup/demo pages.
2. Verify live signup, password login, session reload/refresh/logout, wrong-password rejection, own-account access and other-account denial through the Vercel origin. Use fictional test contact information, omit Aadhaar and deactivate the test account afterwards.
3. Confirm Render health reports db=ok and redis=ok; verify realtime origin configuration separately.
4. Update mentor/public links and PulseHarbor to monitor only the backend's /api/v1/health. Vercel does not need keep-awake pings.
5. Suspend the old Render frontend only after the Vercel checks pass. Suspension can break old reviewer URLs; update their link first. Preserve the service for rollback until the new URL is accepted.

Completed 2026-12-18: https://kheleo-web-dashboards.vercel.app is public on Vercel (deployment dpl_5bgMmpKnLQJfZEi9YHZQC73JWfdw, source ec97a4e). Live signup/login/refresh/logout and account isolation passed; the synthetic account was deactivated. Render backend deployment dep-dcicsarncjis73apu8a0 reports healthy PostgreSQL and Redis; HTTP and Socket.IO accept the exact Vercel origin. The old Render frontend is suspended. Backend-only GitHub keepalive run 50238094149 passed.

Vercel production variables were transferred directly through authenticated CLIs without printing secrets. Shared Redis uses its authenticated TLS external URL; Render external networking permits incoming IPs because Hobby Vercel functions do not have a fixed egress address configured. Backend Redis stays on the private authenticated connection. Production credentials were not added to preview/development environments. Frontend Git integration is not connected; deployment currently uses the CLI.

Only the KheLEO frontend was suspended. Other applications in the same Render workspace still share its free-hour allowance. This migration does not reset already consumed monthly usage. The previous Render frontend URL is retired; share the Vercel URL.
