# Morning AI continuation fix

## Verified cause
Read-only production inspection found a first inbound WhatsApp flow cancelled by a model decision while the clinic was closed. The closed notice was delivered and a Sunday 08:30 resume time existed, but the AI worker had no service-hours gate. Administrative price/coverage questions were classified as human by the prompt; the SQL handler silently cancelled the flow.

## Changes
- Claim AI work only within the conversation's Israel service window. Recheck the window before committing a decision across closing time.
- Retain the latest inbound message during a pending AI job; invalidate stale claims so a late model result cannot duplicate or contradict a newer answer.
- Distinguish administrative clarification and unresolved questions from explicit staff takeover. Unresolved questions stay resumable without invented prices, insurance coverage or staff callback promises.
- Preserve consent context, opt-outs, genuine staff takeover and the existing one-notice/outbox mechanism.
- Include the two byte-identical November 27 migration files already applied to production but absent from main, so Git represents the deployed prerequisite schema. Do not rerun those two migrations on production.
- No backfill, patient restart, test sends, settings changes, connection changes or credentials changes.

## Verification
Offline PGlite migration-chain tests pass: four entry channels, Thursday to Friday and weekend to Sunday, one closure per window, no night AI claim, latest context in morning, one continuation, duplicate finish ignored, stale result ignored, resumable unresolved questions and real staff takeover. All fixture messages use only the owner's test number and stay inside an in-memory database; no provider is called.
Mocked AI worker tests pass, including the deployment-order guard: new actions cannot reach an old SQL handler and accidentally send referrals. These tests verify routing contracts, not live model classification.
Content-style check, production build and entrypoint tests passed.

## Activation
Apply only 20261129160000_resume_ai_in_service_hours.sql to the existing database, then deploy clinic-whatsapp-bot from this Git revision. Existing secrets and connections must remain unchanged. The two November 27 migrations are already live. Git sync alone does not prove either backend step occurred.
Production activation is not yet verified. The available Supabase connection does not list the clinic project, and this repository has no GitHub deployment workflow. The existing Lovable database connection supports applying the committed migration, but the owner's current instruction restricts publication to Git. Do not extend the earlier exception for two specific migrations to this new migration without authorization.
