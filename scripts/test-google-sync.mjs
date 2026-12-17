// Run with Node 24 or later: node scripts/test-google-sync.mjs
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { claimGoogleSync, canSyncGoogle } from '../supabase/functions/_shared/google-sync-auth.ts';

const nonce = randomBytes(32).toString('hex');
const key = 'internal_job:ga4-sync';
const proof = createHash('sha256').update('ga4-sync:' + nonce).digest('hex');
let pending = true;
let created = Date.now();
const db = {
  from(table) {
    assert.equal(table, 'clinic_settings');
    const row = { key, 'value->>proof': proof, updated_at: new Date(created).toISOString() };
    let matched = true;
    return {
      delete() { return this; },
      eq(col, val) { matched &&= row[col] === val; return this; },
      gte(col, val) { matched &&= row[col] >= val; return this; },
      lte(col, val) { matched &&= row[col] <= val; return this; },
      select(col) { assert.equal(col, 'key'); return this; },
      async maybeSingle() {
        if (!matched || !pending) return { data: null };
        pending = false;
        return { data: { key } };
      },
    };
  },
  auth: { getUser: async jwt => ({ data: { user: { id: jwt } } }) },
  rpc: async (name, args) => ({ data: name === 'is_staff' && args._user_id === 'staff' }),
};

assert.equal(await claimGoogleSync(db, 'gsc-sync', nonce), false);
assert.equal(await claimGoogleSync(db, 'ga4-sync', proof), false);
assert.equal(await claimGoogleSync(db, 'ga4-sync', ''), false);
created -= 180000;
assert.equal(await claimGoogleSync(db, 'ga4-sync', nonce), false);
created = Date.now();
const attempts = await Promise.all([1, 2].map(() => claimGoogleSync(db, 'ga4-sync', nonce)));
assert.equal(attempts.filter(Boolean).length, 1);
assert.equal(await claimGoogleSync(db, 'ga4-sync', nonce), false);

globalThis.Deno = { env: { get: () => undefined } };
const auth = token => canSyncGoogle(db, new Headers({ Authorization: 'Bearer ' + token }), 'server');
assert.equal(await auth('staff'), true);
assert.equal(await auth('server'), true);
assert.equal(await auth('guest'), false);
assert.equal(await auth('anon'), false);
assert.equal(await canSyncGoogle(db, new Headers(), 'server'), false);
console.log('Google sync: scoped grants, replay, expiry and staff checks passed.');
