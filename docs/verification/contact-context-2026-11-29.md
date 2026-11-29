# Form-aware clinic reply

The notification handler previously passed only name and phone to the bot. The submitted subject and message were present in the email but absent from the conversation context.

Changes:
- A service-role scheduling RPC stores the bounded subject/message on a newly scheduled flow in the same transaction. Duplicate or suppressed scheduling never overwrites an existing request.
- The initial service deadline and closed notice remain unchanged. When due, a contextual form goes to AI routing rather than the generic age question.
- The worker receives the original form for subsequent turns, including after an overnight pause. Later WhatsApp corrections take precedence. The classifier is instructed to ask only missing details, never derive referral consent from the form, and never invent prices or medical facts.
- The first reply acknowledges an exact, bounded topic excerpt from the form. SQL verifies the excerpt before adding it to a reviewed response. Invalid excerpts do not send a generic questionnaire.
- Completion is transactional and claim-bound. Repeated completion cannot duplicate the reply; the existing delayed offer and consent sequence remains in place.
- Forms with no subject or message retain the existing missing-details route. Waitlist registration has no patient-written free-text field, so its existing registration confirmation remains unchanged.

Verification: PGlite tests using only the owner's phone offline passed for overnight context, duplicate scheduling/completion, no repeated intake questions for the supplied complete fixture, and referrals only after consent. Worker tests use mocked model output: they establish context transfer and output validation, not a live-model guarantee. Handler tests confirm full form fields reach scheduling. Content-style check and production build passed. No patient or live owner messages were sent; connections and secrets were untouched.

Activation requires the pending service-hours migration plus 20261129180000_contact_form_context.sql and deployment of notify-contact and clinic-whatsapp-bot from Git. Do not reapply the already-live November 27 migrations. Git publication is not proof of backend deployment. The existing Git-only activation blocker remains; no Lovable write was performed for this change.

## Authorized activation and owner delivery

On 2026-11-29 the owner explicitly authorized deploying only the already committed backend changes through Lovable. Applied the two pending November 29 migrations in one transaction; read-only verification confirmed both features active. Lovable deployed clinic-whatsapp-bot, notify-contact and notify-waitlist; source directories matched 9da256a exactly. Its auto-generated type update c45917d was preserved. No connection, secret or configuration changes were made.

Archived the owner's previous test flow, prepared only phone 972525916393 through schedule_clinic_contact with a synthetic child/peanut-challenge request, and advanced only that test's due time. The existing cron and real paid AI worker processed the request. At 18:38 Israel the contextual opening was sent and marked read. It mentioned תגר לבוטנים and did not repeat patient-group or allergy questions. Repeating the same scheduling request returned duplicate. The existing follow-up reached awaiting_consent, with exactly one opening and one offer and zero pending/processing owner messages. No doctor details were sent without consent. Only the owner was enrolled as a test; no patients were reset or sent test messages.

This verifies the real scheduler, model, queue and first-message delivery for the complete form fixture. It does not constitute a new browser form submission or a general guarantee for all possible free-text inputs. Website frontend publication was outside this backend-only approval.
