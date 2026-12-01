import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as crypto from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';

let pages = [], requests = [], records = [];
const env = { RESEND_API_KEY: 'fixture-email-key', ZADARMA_API_KEY: 'fixture-call-key', ZADARMA_API_SECRET: 'fixture-call-secret' };
const context = {
  exports: {}, require: name => { assert.equal(name, 'node:crypto'); return crypto; },
  Deno: { env: { get: name => env[name] } }, URL, URLSearchParams, AbortSignal, btoa,
  setTimeout: callback => { callback(); return 1; },
  fetch: async (url, options) => {
    assert.equal(options.method, undefined, 'Recovery never sends provider writes');
    assert.equal(options.redirect, 'error');
    requests.push(url);
    assert(pages.length, 'Unexpected network operation');
    return Response.json(pages.shift());
  },
};
const source = readFileSync('supabase/functions/clinic-whatsapp-bot/lead-recovery.ts', 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
const { parseLeadNotification, plainEmailText, callTimestamp, handleLeadRecovery, zadarmaAuthorization } = context.exports;
const id = '20000000-0000-4000-8000-000000000001';
const ref = '30000000-0000-4000-8000-000000000002';
const email = { id, from: 'מרפאת אנה <info@ihaveallergy.com>', subject: 'פנייה חדשה מהאתר - בדיקה', created_at: '2026-11-21T08:30:00Z',
  html: `<div><p><strong>שם:</strong> בדיקת &lt;ייבוא&gt;</p><p><strong>טלפון:</strong> 050-000-0011</p><p><strong>נושא:</strong> בקשת תור</p><p><strong>פרטים:</strong> שורה ראשונה<br>שורה שנייה &amp; פרטים</p><p><strong>דוא”ל:</strong> fixture@example.test</p><p><strong>מזהה פנייה:</strong> ${ref}</p></div>` };
const parsed = parseLeadNotification(email);
assert.equal(parsed.p_name, 'בדיקת <ייבוא>');
assert.equal(parsed.p_phone, '050-000-0011');
assert.equal(parsed.p_body, 'שורה ראשונה\nשורה שנייה & פרטים');
assert.equal(parsed.p_occurred_at, '2026-11-21T08:30:00.000Z');
assert.equal(parsed.p_source_key, `contact-form:${ref}`);
assert.equal(parsed.p_email, 'fixture@example.test');
assert.equal(parseLeadNotification({ ...email, from: 'other@other-clinic.test' }), null);
assert.equal(parseLeadNotification({ ...email, subject: 'חשבונית' }), null);
assert.equal(plainEmailText('<script>secret()</script><p>text &amp; &#x5d0;</p>'), 'text & א');
const waitlist = parseLeadNotification({ ...email, subject: 'בקשה חדשה לרשימת המתנה - בדיקה' });
assert.equal(waitlist.p_source_key, `waitlist-form:${ref}`);
assert.equal(waitlist.p_channel, 'waitlist');
const incomplete = parseLeadNotification({ ...email, html: '<p>הודעת פנייה ישנה שלא זוהתה תבניתה</p>' });
assert.equal(incomplete.p_phone, '');
assert.equal(incomplete.p_metadata.contact_key, `resend:${id}`);
assert.equal(incomplete.p_metadata.identity_incomplete, true);
assert.throws(() => parseLeadNotification({ ...email, created_at: '' }), /missing_timestamp/);
assert.equal(callTimestamp('2026-11-21 10:30:00', 'UTC+2'), '2026-11-21T08:30:00.000Z');
assert.equal(callTimestamp('2026-11-21 10:30:00', 'UTC-5:30'), '2026-11-21T16:00:00.000Z');
assert.throws(() => callTimestamp('2026-11-21 10:30:00', 'unknown'), /unknown_timezone/);
const expected = crypto.createHmac('sha1', 'secret').update('/v1/info/timezone/' + crypto.createHash('md5').update('').digest('hex')).digest('hex');
assert.equal(zadarmaAuthorization('/v1/info/timezone/', '', 'key', 'secret'), 'key:' + Buffer.from(expected).toString('base64'));
const db = { rpc: async (name, args) => { assert.equal(name, 'record_clinic_lead'); records.push(args); return { data: 'fixture-lead', error: null }; } };
pages = [{ data: [{ id, from: email.from, subject: email.subject }, { id: ref, from: 'other@elsewhere.test', subject: email.subject }], has_more: true }, email];
const page = await handleLeadRecovery(db, { action: 'history_email_page' });
assert.equal(page.saved, 1); assert.equal(page.scanned, 2); assert.equal(page.next_after, ref);
assert.equal(requests.length, 2); assert.equal(records.length, 1);
pages = [{ data: [], has_more: false }];
await handleLeadRecovery(db, { action: 'history_email_page', after: ref });
assert(requests.at(-1).includes('after=' + ref));
await assert.rejects(() => handleLeadRecovery(db, { action: 'history_email_page', after: '../credentials' }), /invalid_cursor/);
env.RESEND_API_KEY = '';
assert.equal((await handleLeadRecovery(db, { action: 'history_email_page' })).available, false);
env.ZADARMA_API_KEY = '';
assert.equal((await handleLeadRecovery(db, { action: 'history_call_window' })).available, false);
env.ZADARMA_API_KEY = 'fixture-call-key';
pages = [{ status: 'success', timezone: 'UTC+2' }, { status: 'success', stats: [
  { id: 'fixture-call-1', from: '972500000011', to: '972555070399', callstart: '2026-11-21 10:30:00', disposition: 'no answer', billseconds: 0 },
  { id: 'other-clinic', from: '972500000012', to: '972500000013', callstart: '2026-11-21 10:30:00', disposition: 'answered', billseconds: 100 },
] }];
const calls = await handleLeadRecovery(db, { action: 'history_call_window', start: '2026-11-20 00:00:00', end: '2026-11-22 23:59:59' });
assert.equal(calls.saved, 1); assert.equal(calls.excluded_other_numbers, 1);
assert.equal(records.at(-1).p_occurred_at, '2026-11-21T08:30:00.000Z');
assert.equal(records.at(-1).p_metadata.duration_seconds, 0);
assert.equal(records.at(-1).p_source_key, 'zadarma-history:fixture-call-1');
await assert.rejects(() => handleLeadRecovery(db, { action: 'history_call_window', start: '2026-01-01 00:00:00', end: '2026-12-01 00:00:00' }), /invalid_window/);
assert.equal(pages.length, 0);
console.log('Lead recovery tests passed: provider scoping, historical timestamps, idempotency, unavailable identity, cursors, no sends and missing access. All providers mocked.');
