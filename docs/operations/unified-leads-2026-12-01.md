# Unified clinic intake

Owner request: retain all incoming and historical website, telephone and WhatsApp leads under `לידים מהאתר`, including the supplied identity, reason, conversation and documents.

## Data and interface

`/admin/leads` is the staff intake directory. Each normalized phone has one lead case, with immutable events for separate submissions and communications. Missing/withheld telephone numbers use an opaque external identity instead of an invented number. Submitted names are retained on the case and events. Conflicting names are marked for review. No guessed medical patient identities are created.

Existing patient linkage requires one unique telephone match and the same normalized full name. A later shared family number removes that linkage. Staff can correct the intake identity and link a verified existing record. Linked intake documents are also available from the patient's documents tab.

The public contact, private-allergist landing and waitlist forms carry stable request IDs across failed retries. Intake persists before notification email or the existing service bot is attempted. A delivery failure cannot erase the submitted form. The intake itself must save successfully before the frontend reports success.

SQL triggers mirror WhatsApp, booking, waitlist and referral intake without changing their business workflows. Message delivery status updates do not duplicate history. Edits retain the original and append the full changed text. An outgoing API echo arriving before its sender saves the provider ID attaches to the original reserved row.

WhatsApp files have private metadata and a durable retry queue. The worker downloads bytes only from validated provider hosts, rejects unchecked redirects, bounds downloads to 50 MiB, and stores a deterministic private object. Provider URLs and credentials are excluded from public tables. Downloads require staff/document/clinic permission and a short-lived signed URL. Restrictive bucket policies fence out broad pre-existing storage grants. A failed file remains visible and can be retried; it is never labelled as a successfully stored file.

## Historical recovery

The migration backfills existing conversations, messages, guest bookings, waitlists, preserved form context, previous referral flows and known telephone events. Legacy call hashes without a recoverable phone remain clearly unidentified. Existing media provider IDs become recovery jobs.

The WhatsApp endpoint supports private dispatch-token actions:

- `import_history`: without `chat_id`, list direct provider chats; with `chat_id` and `count`, archive that chat's available provider history. A saturated result requires a larger request. This API does not offer an offset, and available history is not a guarantee of all-time WhatsApp history.
- `capture_media`: process a bounded media batch without running the reply queue.
- `capture_status` and `configure_capture`: inspect/enable incoming, outgoing API and WhatsApp call capture only at the verified existing webhook endpoint.
- `history_sources`: report existing email/call history credential availability without exposing credentials.
- `history_email_page`: archive only this clinic's retained form/waitlist notification emails, with cursor pagination and original timestamps. Original submission references deduplicate notifications against live intake.
- `history_call_window`: read a bounded Zadarma incoming-call history window and retain only calls to the configured clinic DID. Requires the existing API key and secret. It never sends a call or message.

All history paths avoid bot/referral receiver RPCs and the outbound queue. No historical import sends a new patient message.

## Validation and deployment

Run:

```sh
npm run typecheck
npm run check:content-style
npm run build
node tests/integration/clinic-leads-ui.mjs
node tests/integration/lead-ingestion.mjs
node tests/integration/clinic-lead-recovery.mjs
node tests/integration/clinic-referral-entrypoints.mjs
PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node tests/integration/clinic-leads.mjs
PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node tests/integration/clinic-referral.mjs
PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node tests/integration/clinic-reply-hours.mjs
```

Tests use synthetic data and mocked provider boundaries. The SQL suite executes the actual migration and verifies complete source coverage, idempotency, immutable history, unchanged send state, permission boundaries, shared numbers, media ownership/retries and the private storage fence. The real React page is exercised for history paging, failed edits/retry, signed downloads and staff access. Existing referral consent and service-hours tests remain gates.

Deploy the committed migration once, then exactly `notify-contact`, `notify-waitlist`, `clinic-call-whatsapp`, and `clinic-whatsapp-bot` including its helper files. Publish the frontend only after the schema is present. Git synchronization alone does not prove function deployment. Verify live endpoint versions, private capture settings, source-to-event counts, actual recovery results and published frontend assets. Do not send test emails, calls or WhatsApp messages to patients.
