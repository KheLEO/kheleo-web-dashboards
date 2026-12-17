# GitHub sign-in and reviewer access

Production sign-in uses GitHub through Supabase. The browser posts to `/api/session/github` using a same-origin request and navigates to the returned authorization URL; this retains the restrictive `form-action self` CSP without cross-origin form redirects. The server keeps a short-lived PKCE verifier in Redis and an opaque HttpOnly nonce in the browser. Supabase completes GitHub authorization, then redirects to `/api/session/github/callback`. The server exchanges the authorization code, sends the Supabase proof to NestJS `POST /api/v1/auth/github`, and creates the existing Redis-backed KheLEO session. Supabase/provider tokens never enter application JavaScript, URLs or local storage.

The backend validates the proof against the configured Supabase `/auth/v1/user` endpoint. Confirmed email and a server-returned GitHub identity are required. New users receive only ATHLETE access and remain government-ID unverified. Existing subject IDs keep their original passport. A different local account with the same email is not automatically merged; deactivated, revoked, recovery-blocked and privileged accounts cannot bypass their existing protections.

## Provider configuration

- GitHub app homepage: `https://kheleo-web-dashboards.onrender.com`.
- GitHub app callback: `https://rlmyuvtmexluxandnhld.supabase.co/auth/v1/callback`.
- Supabase site URL: `https://kheleo-web-dashboards.onrender.com`.
- Supabase allowed app callback: `https://kheleo-web-dashboards.onrender.com/api/session/github/callback` (already covered by the existing same-host redirect allowance).
- Requested scopes: `read:user user:email`; no repository scopes.
- Store the GitHub client secret only in Supabase's GitHub provider configuration. It is not needed in the frontend's environment.

Frontend runtime environment requires APP_ORIGIN, NEST_API_URL, SESSION_STORE=redis and REDIS_URL as before, plus `GITHUB_LOGIN_ENABLED=true` only after the provider is configured. Supabase URL/key are read server-side at runtime from SUPABASE_URL/SUPABASE_PUBLISHABLE_KEY, falling back to the existing NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables. The Docker build declares only the public socket-origin arguments so browser Socket.IO connections and CSP use the deployed backend rather than a compiled localhost default. No private Redis, JWT or signing key is a build argument. No secret should be pasted into source, a PR or chat. Backend uses its existing SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY configuration. This change requires no database schema migration.

Email/SMS registration is not offered in production: SMS is disabled and custom SMTP is not configured. Legacy credential forms remain available only in local/test environments. Production's backend credential endpoints retain their contact-proof requirement; do not bypass it, set NODE_ENV to development, or use in-memory sessions to make an error disappear.

## Reviewer demo

`/demo` is a separate public read-only preview. It contains fictional sample data and does not call authenticated APIs, read athlete records, request camera/device permissions or mutate application state. This is a portfolio preview, not evidence of a running tournament, real GTI ratings, physical wearable integration or clinical validation.

## Redis incident, 2026-12-17

Both Render services were using an Upstash database whose 500,000 monthly command limit was exhausted. EVAL-based session/rate-limit and BullMQ operations failed even though PING-based health checks could still report success. Both REDIS_URL values were moved to a Singapore Render Free Key Value instance, with internal authentication, no public inbound IP allowances and noeviction policy. No Supabase database credentials were changed.

The replacement is limited to 25MB and 50 connections and has no disk persistence. A restart can end sessions and discard queued jobs. Existing Upstash data was retained, not deleted or migrated; previously queued work is not automatically replayed by this switch. Core persisted athlete/application records remain in Supabase PostgreSQL. This is a $0 portfolio recovery configuration, not durable production queue hosting. Monitor memory/connections and use a persistent appropriately sized Redis service for operational events.

Readiness probes alone do not verify login/signup, Redis write/script permissions or signed-in features. After enabling the provider, verify a real GitHub redirect, confirmed account creation/sign-in, session refresh/logout and rejection of anonymous protected requests. Do not report end-to-end login as verified until the owner's GitHub confirmation/consent and live test have completed.
