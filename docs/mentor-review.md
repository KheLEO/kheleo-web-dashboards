# Mentor review guide

Start at https://kheleo-web-dashboards.vercel.app/demo for the explicitly fictional, read-only preview, or create a player account at https://kheleo-web-dashboards.vercel.app/signup. The player flow uses a password and email/phone; no GitHub account is needed. Aadhaar is optional during signup and can be added later. Do not use a real government ID merely to review the interface.

Suggested review: create an athlete account, open the dashboard and sports passport, inspect incomplete-profile guidance, refresh the page, sign out, and sign back in with the same password. Signup also offers Organizer and Scout. New staff accounts can sign in but see an approval-pending workspace; protected tools require administrator approval. The public demo previews those workflows without approval. Administrator signup remains restricted.

## Validation boundary

The frontend has unit/integration, contract, production-build, accessibility/mobile and browser-fixture checks. Browser fixtures exercise UI behavior with synthetic data; they do not prove physical sensor integration, identity-provider approval or real tournament operations. Live release checks are recorded separately in the recovery handoff.

## Prototype limitations to disclose

- Entered email/phone details are not independently OTP-verified in the restored password flow. Password recovery for an account without a valid existing password requires maintainer assistance; there is no working self-service email/SMS recovery channel.
- Entering Aadhaar creates a protected duplicate-passport identifier with pending identity status. Official DigiLocker verification is unfinished. Never present a format-valid number as government-verified identity.
- The public demo uses clearly labeled fictional people/scores. Physical wearable integration, live competition data and pose features labeled under development are not established by this demo.
- The frontend runs on Vercel. The Render Free backend can cold-start. The free private Redis replacement has no durable persistence, so restarts can end sessions or lose queued work; PostgreSQL application records remain in Supabase.
- Deployment uses explicit recovery commits. Draft application recovery PRs remain unmerged. Vercel Git integration is not connected; frontend releases currently use the authenticated CLI. The backend-only keepalive workflow was updated separately on main.

This is a functional project-review/prototype environment, not a claim of production readiness for operating real competitions or processing sensitive athlete data at scale.
