// Real React page and document controls; fake data boundary, no network or patient data.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

const window = new Window({ url: 'https://clinic.test/admin/leads?lead=lead-0' });
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? window : key === 'document' ? window.document : key === 'getComputedStyle' ? window.getComputedStyle.bind(window) : window[key], configurable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.fetch = () => { throw new Error('Unexpected network request'); };
window.document.addEventListener('click', event => { if (event.target?.closest?.('a')) event.preventDefault(); });

const fixture = {
  allowed: true, queries: [], downloads: [], rpcCalls: [], failSave: false,
  leads: Array.from({ length: 26 }, (_, index) => ({
    id: `lead-${index}`, phone: index === 1 ? null : `97250000${String(index).padStart(4, '0')}`,
    name: `פונה בדיקה ${index}`, email: '', subject: `בירור ${index}`, patient_id: index === 0 ? 'patient-1' : null,
    clinic_id: 'clinic-1', status: 'new', created_at: '2026-12-01T08:00:00Z', updated_at: `2026-12-01T08:${String(59 - index).padStart(2, '0')}:00Z`,
  })),
  events: Array.from({ length: 60 }, (_, index) => ({
    id: `event-${String(index).padStart(2, '0')}`, lead_id: 'lead-0', channel: index === 0 ? 'form' : 'whatsapp',
    subject: index === 0 ? 'נושא הפנייה המקורית' : '', body: `תוכן מלא ${index}`,
    metadata: { kind: 'message', direction: index % 2 ? 'incoming' : 'outgoing' },
    delivery_status: index % 2 ? 'received' : 'read', occurred_at: `2026-12-01T08:${String(index).padStart(2, '0')}:00Z`,
  })),
  files: [
    { id: 'file-1', lead_id: 'lead-0', file_name: 'מסמך בדיקה.pdf', mime_type: 'application/pdf', file_size: 1024, storage_path: 'lead-0/file-1/original', status: 'stored', created_at: '2026-12-01T08:01:00Z' },
    { id: 'file-2', lead_id: 'lead-0', file_name: 'ממתין.jpg', mime_type: 'image/jpeg', file_size: null, storage_path: null, status: 'pending', created_at: '2026-12-01T08:02:00Z' },
    { id: 'file-3', lead_id: 'lead-0', file_name: 'לניסיון נוסף.pdf', mime_type: 'application/pdf', file_size: null, storage_path: null, status: 'failed', error_code: 'media_download_unavailable', created_at: '2026-12-01T08:03:00Z' },
  ],
  candidates: [{ id: 'patient-1', first_name: 'פונה', last_name: 'בדיקה', phone: '972500000000' }, { id: 'patient-2', first_name: 'בן', last_name: 'משפחה', phone: '972500000000' }],
};
class Query {
  constructor(table) { this.table = table; this.filters = []; this.orders = []; }
  select(columns, options) { this.columns = columns; this.options = options; return this; }
  eq(column, value) { this.filters.push([column, value]); return this; }
  or(value) { this.search = value; return this; }
  order(column, options) { this.orders.push([column, options.ascending]); return this; }
  range(start, end) { this.bounds = [start, end]; return this; }
  maybeSingle() { this.single = true; return this; }
  then(resolve, reject) {
    fixture.queries.push({ table: this.table, filters: this.filters, bounds: this.bounds, search: this.search });
    let rows = this.table === 'clinic_leads' ? fixture.leads : this.table === 'clinic_lead_events' ? fixture.events : this.table === 'clinic_lead_attachments' ? fixture.files : this.table === 'whatsapp_conversations' ? [{ id: 'conversation-1', phone: fixture.leads[0].phone }] : [];
    rows = rows.filter(row => this.filters.every(([column, value]) => row[column] === value));
    for (const [column, ascending] of [...this.orders].reverse()) rows = [...rows].sort((a, b) => (String(a[column]).localeCompare(String(b[column]))) * (ascending ? 1 : -1));
    const count = rows.length;
    if (this.bounds) rows = rows.slice(this.bounds[0], this.bounds[1] + 1);
    return Promise.resolve({ data: this.single ? rows[0] || null : rows, count, error: null }).then(resolve, reject);
  }
}
fixture.db = {
  from: table => new Query(table),
  rpc: async (name, args) => {
    fixture.rpcCalls.push({ name, args });
    if (name === 'clinic_lead_patient_candidates') return { data: fixture.candidates, error: null };
    if (fixture.failSave) return { data: null, error: { message: 'Mock failure' } };
    if (name === 'update_clinic_lead') Object.assign(fixture.leads.find(lead => lead.id === args.p_lead), { name: args.p_name, email: args.p_email, subject: args.p_subject, status: args.p_status });
    return { data: null, error: null };
  },
  storage: { from: bucket => ({ createSignedUrl: async (path, ttl, options) => { fixture.downloads.push({ bucket, path, ttl, options }); return { data: { signedUrl: 'https://download.test/private.pdf?download=1' }, error: null }; } }) },
};
globalThis.__leadFixture = fixture;
const folder = await mkdtemp(resolve('node_modules/.leads-ui-test-'));
try {
  const result = await build({
    stdin: { contents: 'export {default as WebsiteLeads} from "@/pages/admin/WebsiteLeads"; export {PatientLeadDocuments} from "@/components/admin/LeadDocuments"; export {leadSearchFilter} from "@/lib/lead-api"; export {submissionAttempt} from "@/lib/submission-attempt";', resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic',
    plugins: [{ name: 'test-boundaries', setup(build) {
      build.onResolve({ filter: /^@\/hooks\/useAuth$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      build.onResolve({ filter: /^@\/integrations\/supabase\/client$/ }, () => ({ path: 'db', namespace: 'mock' }));
      build.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: path === 'auth' ? 'export function useAuth(){return {user:{id:"staff-test"},hasPermission:()=>globalThis.__leadFixture.allowed}}' : 'export const supabase=globalThis.__leadFixture.db;', loader: 'js' }));
      build.onResolve({ filter: /^@\// }, args => ({ path: resolve('src', args.path.slice(2) + (args.path.includes('/ui/') || args.path.includes('/admin/') ? '.tsx' : '.ts')) }));
    } }],
  });
  const modulePath = resolve(folder, 'ui.mjs'); await writeFile(modulePath, result.outputFiles[0].text);
  const { WebsiteLeads, PatientLeadDocuments, leadSearchFilter, submissionAttempt } = await import(pathToFileURL(modulePath));
  const React = await import('react'); const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { MemoryRouter } = await import('react-router-dom');
  const { Simulate } = await import('react-dom/test-utils');
  const { act } = React;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } });
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  const pause = () => new Promise(resolve => setTimeout(resolve, 10));
  const settle = async () => { for (let i = 0; i < 5; i++) await act(pause); };
  const button = label => [...container.querySelectorAll('button')].find(node => node.textContent.trim() === label);
  const click = async node => { assert.ok(node, 'Expected control exists'); await act(async () => { node.click(); await pause(); }); await settle(); };
  const render = async component => { await act(() => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(MemoryRouter, { initialEntries: ['/admin/leads?lead=lead-0'], future: { v7_startTransition: true, v7_relativeSplatPath: true } }, component)))); await settle(); };

  assert.ok(leadSearchFilter('052-123 4567').includes('phone.ilike.%972521234567%'));
  assert.ok(!leadSearchFilter('x,phone.eq.123(%)"').includes('phone.eq.123(%)'));
  assert.equal(leadSearchFilter(' %,()_\\"\' '), '');
  const first = submissionAttempt(null, { name: 'בדיקה', phone: '0500000001' });
  assert.equal(submissionAttempt(first, { name: 'בדיקה', phone: '0500000001' }).id, first.id);
  assert.notEqual(submissionAttempt(first, { name: 'שם אחר', phone: '0500000001' }).id, first.id);

  await render(React.createElement(WebsiteLeads));
  assert.match(container.textContent, /לידים מהאתר/);
  assert.match(container.textContent, /26 פניות/);
  assert.ok(!container.textContent.includes('תוכן מלא 0'));
  await click(button('טעינת פניות והודעות קודמות'));
  assert.match(container.textContent, /תוכן מלא 0/);
  assert.match(container.textContent, /נושא הפנייה המקורית/);
  await click(button('הבא'));
  assert.match(container.textContent, /פונה בדיקה 25/);
  assert.ok(fixture.queries.some(query => query.table === 'clinic_leads' && query.bounds?.[0] === 25));
  assert.ok(fixture.queries.some(query => query.table === 'clinic_lead_events' && query.bounds?.[0] === 50));

  await click(container.querySelector('[aria-label="הורדת מסמך בדיקה.pdf"]'));
  assert.deepEqual(fixture.downloads[0], { bucket: 'clinic-lead-documents', path: 'lead-0/file-1/original', ttl: 60, options: { download: 'מסמך בדיקה.pdf' } });
  assert.equal(container.querySelector('[aria-label="הורדת ממתין.jpg"]'), null);
  await click(button('ניסיון שמירה נוסף'));
  assert.equal(fixture.rpcCalls.find(call => call.name === 'retry_clinic_lead_media').args.p_attachment, 'file-3');
  assert.match(container.textContent, /הקובץ הועבר לניסיון שמירה נוסף/);
  await click(button('שיוך לתיק מטופל'));
  assert.match(container.textContent, /משותף לכמה מטופלים/);
  assert.ok(button('שיוך לתיק זה').disabled, 'Shared number cannot be attributed to another chart');

  await click(button('עריכת פרטי הפנייה'));
  const name = container.querySelector('#lead-name');
  await act(() => Simulate.change(name, { target: { value: 'שם מתוקן' } }));
  fixture.failSave = true;
  await act(() => Simulate.submit(name.closest('form'))); await settle();
  assert.equal(container.querySelector('#lead-name').value, 'שם מתוקן');
  assert.match(container.textContent, /העריכה נשארה פתוחה/);
  fixture.failSave = false;
  await act(() => Simulate.submit(name.closest('form'))); await settle();
  assert.match(container.textContent, /פרטי הפנייה נשמרו/);
  assert.equal(fixture.rpcCalls.filter(call => call.name === 'update_clinic_lead').at(-1).args.p_name, 'שם מתוקן');

  await render(React.createElement(PatientLeadDocuments, { patientId: 'patient-1' }));
  assert.match(container.textContent, /מסמכים מהפניות למרפאה/);
  assert.ok(fixture.queries.some(query => query.table === 'clinic_leads' && query.filters.some(([key, value]) => key === 'patient_id' && value === 'patient-1')));
  await render(React.createElement(PatientLeadDocuments, { patientId: 'unrelated-patient' }));
  assert.equal(container.textContent, '', 'Unrelated patient does not receive phone-level attachments');
  fixture.allowed = false;
  const before = fixture.queries.length;
  await render(React.createElement(WebsiteLeads));
  assert.match(container.textContent, /נדרשות הרשאות/);
  assert.equal(fixture.queries.length, before, 'Unauthorized page makes no lead queries');
  await act(() => root.unmount()); client.clear();
  console.log('PASS: real leads UI pagination, complete historical messages, signed document downloads, shared phone guard, failed save retry, exact patient linkage and access guard. Request IDs stable on retries. No network calls.');
} finally {
  await rm(folder, { recursive: true, force: true });
  await window.happyDOM.close();
}
