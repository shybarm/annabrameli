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

## Production activation and recovery, 2026-12-01

Implementation commit: `283b4865eefe36e672d38560b3e07c36b682cf84`. The deployment tooling recorded the database apply and regenerated types in `95492afbc64a5c064ecb9ddd69e2fe1f9791ce7d`. The verified media host fix is `d09ae7724c7a697f41bf94776987a4d40f4840df`.

The migration tool applied its own transaction and created the bucket separately using the storage API. Its `drizzle/migrations/0001_unified_clinic_leads.sql` is byte-for-byte identical to the source migration after removing only the outer `BEGIN`/`COMMIT` and the two-line bucket insert/upsert. The bucket is private and limited to 52,428,800 bytes. The tool uses its own migration journal; this version is not separately registered in `supabase_migrations.schema_migrations`. Do not replay the original migration against this production database.

All four functions deployed successfully. Live GET verification returned `2026-12-01-durable-leads-v1` for `notify-contact` and, after the media fix, `2026-12-01-durable-leads-v2` for `clinic-whatsapp-bot`. Provider verification confirmed the existing endpoint and enabled incoming messages, outgoing messages, outgoing API echoes, incoming calls and outgoing calls.

The frontend is published at `https://ihaveallergy.com/admin/leads`. Its initial HTML contains `noindex, nofollow`. Production serves the new `WebsiteLeads-B03RrMyB.js`, `LeadDocuments-BH5F15tz.js` and `AdminLayout-D5sHtmuP.js` assets. The published Lovable alias redirects to the production domain.

Final production verification found no WhatsApp messages or booking requests missing corresponding lead events. All genuine attachments were stored, no media jobs remained unfinished, and stored object sizes matched attachment records. Operational record counts are reported privately to the owner, not included in this public repository.

Every direct chat returned by the provider was checked. Available messages were archived with no rejected messages or saturated responses. Transient provider rejections were retried successfully. Some chats returned an empty history; this does not prove that they never had older messages. The combined transcript also retains existing local records.

Email recovery exhausted the available Resend notification history. Only the exact clinic sender and recognized lead notification subjects were processed.

Authenticated provider history identified two instance-specific DigitalOcean storage hosts. Only those exact hosts were added to the download allowlist, with regression checks for other buckets, regions, redirects and lookalike domains. Eligible unclaimed URL-rejection jobs were requeued after deployment. Bounded `capture_media` calls and the existing worker completed recovery.

An old generic media marker was a contact card. History recovery restored its `contactMessage` content. Its false, never-stored attachment and queue row were removed under exact type/status/provider/path/claim constraints; the original message and transcript events were retained. No real file or storage object was deleted.

Legacy telephone records without a recoverable caller identity remain visible. Additional historic phone recovery requires a Zadarma API key; the webhook verification secret alone is insufficient. Future verified call notifications retain caller details and activity through the deployed intake handler.

Recovery invoked only the private history, capture-status/configuration and bounded media actions. It did not invoke `tick`, the outbound queue, form notification endpoints, or new patient emails, WhatsApp messages or calls. Integration tests used synthetic data and mocked provider boundaries. An isolated Deno check stalled at dependency resolution and produced no compiler result; actual handler tests and platform function deployments succeeded.
