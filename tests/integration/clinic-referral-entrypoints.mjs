// Executes the committed handlers with fake providers; never opens a network connection.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, webcrypto } from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';

async function handler(path, extras) {
  let serve;
  const source=(await readFile(path,'utf8')).replace(/^import .*;\n/gm,'');
  const context=vm.createContext({Request,Response,URL,URLSearchParams,TextEncoder,AbortSignal,
    crypto:webcrypto,btoa,console:{info(){},warn(){},error(){}},
    Deno:{env:{get:key=>({ZADARMA_API_SECRET:'fake-test-secret',GREEN_API_TOKEN:'fake-token'}[key])},serve:fn=>{serve=fn;}},
    serve:fn=>{serve=fn;}, fetch:()=>{throw Error('Unexpected network call');},...extras});
  vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context);
  return req=>serve(req);
}
let scheduled='scheduled', rpcError=null, calls=[], sends=[];
const table={insert:async()=>({error:null}),update:()=>({eq:async()=>({error:null})})};
const phoneHandler=await handler('supabase/functions/clinic-call-whatsapp/index.ts',{
  createClient:()=>({rpc:async(name,args)=>{calls.push({name,args});return {data:name==='record_clinic_lead'?'lead-id':scheduled,error:rpcError};},from:()=>table}),
  fetch:async(url,options)=>{sends.push(JSON.parse(options.body));return Response.json({idMessage:'fake-message-id'});}
});
async function call(overrides={}, signatureValid=true) {
  const body={caller_id:'0500000001',called_did:'972555070399',call_start:'2026-11-24 10:00:00',event:'NOTIFY_IVR','wait_dtmf[name]':'clinic_menu','wait_dtmf[digits]':'1',...overrides};
  const signature=btoa(createHmac('sha1','fake-test-secret').update(body.caller_id+(body.event==='NOTIFY_ANSWER'?body.destination:body.called_did)+body.call_start).digest('hex'));
  return phoneHandler(new Request('https://example.test/ivr',{method:'POST',body:new URLSearchParams(body),headers:{Signature:signatureValid?signature:'bad'}}));
}
assert.equal((await call({},false)).status,403);assert.equal(calls.length,0);
assert.deepEqual(await (await call({'wait_dtmf[digits]':'0'})).json(),{redirect:'100'});assert.equal(calls.filter(c=>c.name==='record_clinic_lead').length,1);assert.equal(calls.filter(c=>c.name==='schedule_clinic_referral').length,0);assert.equal(sends.length,0);
assert.deepEqual(await (await call({called_did:'972500000002'})).json(),{});assert.equal(calls.length,1);
assert.equal((await (await call()).json()).wait_dtmf.name,'clinic_done');
const scheduledCall=calls.find(c=>c.name==='schedule_clinic_referral');assert.equal(scheduledCall.args.p_phone,'972500000001');assert.equal(scheduledCall.args.p_source,'phone_ivr');assert.equal(sends.length,0);
for(const state of ['duplicate','suppressed']) {scheduled=state;assert.equal((await call()).status,200);assert.equal(sends.length,0);}
rpcError={code:'XX000'};assert.equal((await call()).status,503);assert.equal(sends.length,0);
rpcError=null;scheduled='disabled';assert.equal((await call()).status,200);assert.equal(sends.length,1); // Existing fallback stays available.
// Internal 101 on the shared menu must not resend the old referral.
const count=calls.length;
await call({event:'NOTIFY_INTERNAL',internal:'101'});
assert.equal(calls.length,count+1);
assert.equal(calls.at(-1).name,'record_clinic_lead');
assert.equal(sends.length,1);
const menu=await (await call({event:'NOTIFY_START'})).json();
assert.equal(menu.wait_dtmf.name,'clinica_menu');
assert.equal(menu.wait_dtmf.default,'100');
scheduled='queued';
const press=(digits, name='clinica_menu')=>call({'wait_dtmf[name]':name,'wait_dtmf[digits]':digits});
assert.equal((await (await press('1')).json()).wait_dtmf.name,'clinic_done');
assert.equal(calls.at(-1).name,'queue_clinica_callback');
assert.equal(calls.at(-1).args.p_route,'tel_aviv');
assert.equal((await (await press('2')).json()).wait_dtmf.name,'clinica_hod_consent');
assert.equal(calls.at(-1).name,'record_clinic_lead');
assert.deepEqual(await (await press('0')).json(),{redirect:'100'});
await press('1','clinica_hod_consent');
assert.equal(calls.at(-1).args.p_route,'hod_to_tel_aviv');
scheduled='duplicate';
assert.equal((await (await press('1')).json()).wait_dtmf.name,'clinic_done');
await call({event:'NOTIFY_END',duration:'62'});
assert.equal(calls.at(-1).args.p_metadata.duration,'62');
assert.equal(sends.length,1);

let contactCalls=[], emails=0, mailError=null, storageError=null, contactActions=[];
const contactTable={select(){return this;},eq(){return this;},limit(){return this;},async maybeSingle(){return {data:null};}};
const contactHandler=await handler('supabase/functions/notify-contact/index.ts',{
  readLeadAttribution:()=>({source:'contact_form',labels:{},referrer:''}),
  Resend:class {emails={send:async()=>{emails++;contactActions.push('email');return {error:mailError};}};},
  createClient:()=>({from:()=>contactTable,rpc:async(name,args)=>{contactCalls.push({name,args});contactActions.push(name);return {data:true,error:name==='record_clinic_lead'?storageError:null};}})
});
const contact=async(consent)=>contactHandler(new Request('https://example.test/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'בדיקה',phone:'0500000001',whatsappServiceConsent:consent})}));
assert.equal((await contact(false)).status,200);assert.equal(contactCalls.filter(c=>c.name==='schedule_clinic_contact').length,1);
assert.equal((await contact(true)).status,200);assert.equal(contactCalls.filter(c=>c.name==='schedule_clinic_contact').length,2);assert.equal(contactCalls.at(-1).args.p_subject,'');
mailError={message:'test failure'};const savedDespiteEmailFailure=await contact(true);assert.equal(savedDespiteEmailFailure.status,200);assert.equal((await savedDespiteEmailFailure.json()).saved,true);assert.equal(contactCalls.filter(c=>c.name==='schedule_clinic_contact').length,3);assert.equal(contactCalls.filter(c=>c.name==='record_clinic_lead').length,3);
assert.equal(emails,3);
console.log('PASS: real handler authentication, key 0, key 1, DID, phone normalization, delayed scheduling without immediate send, error handling, legacy fallback, automatic form service follow-up and durable storage despite failed email. All providers mocked.');

mailError=null;
assert.equal((await contact(undefined)).status,200);
assert.equal(contactCalls.filter(c=>c.name==='schedule_clinic_contact').length,4);
const waitlistHandler=await handler('supabase/functions/notify-waitlist/index.ts',{
 readLeadAttribution:()=>({source:'waitlist',labels:{},referrer:''}),
 Resend:class {emails={send:async()=>({error:null})};},
 createClient:()=>({from:()=>contactTable,rpc:async(name,args)=>{contactCalls.push({name,args});return {data:true,error:null};}})
});
const response=await waitlistHandler(new Request('https://example.test/waitlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Owner test',phone:'0525916393'})}));
assert.equal(response.status,200);
assert.equal(contactCalls.filter(c=>c.name==='register_whatsapp_waitlist').length,1);
assert.equal(contactCalls.find(c=>c.name==='register_whatsapp_waitlist').args.p_start,true);
console.log('PASS: missing checkbox fields still schedule contact and waitlist once per handler call. No network sends.');

const detailResponse=await contactHandler(new Request('https://example.test/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Owner test',phone:'0525916393',subject:'תגר לבוטנים',message:'תור לבן שלי בן שנתיים עם אלרגיה לבוטנים'})}));
assert.equal(detailResponse.status,200);
const details=contactCalls.filter(c=>c.name==='schedule_clinic_contact').at(-1).args;
assert.equal(details.p_phone,'972525916393');assert.equal(details.p_subject,'תגר לבוטנים');assert.equal(details.p_message,'תור לבן שלי בן שנתיים עם אלרגיה לבוטנים');
console.log('PASS: submitted subject and full message reach the transactional scheduling RPC.');

const stableId='9f61e91a-7c51-4b50-b6c3-6af9b70fa239';
contactActions=[];
const savedForm=await contactHandler(new Request('https://example.test/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request_id:stableId,name:'Synthetic name',phone:'0500000001',subject:'נושא',message:'כל פרטי הפנייה'})}));
assert.equal(savedForm.status,200);assert.equal((await savedForm.json()).inquiry_reference,stableId);
assert.equal(contactCalls.findLast(c=>c.name==='record_clinic_lead').args.p_source_key,'contact-form:'+stableId);
assert.ok(contactActions.indexOf('record_clinic_lead')<contactActions.indexOf('email'));
storageError={code:'XX000'};const emailsBefore=emails;const scheduleBefore=contactCalls.filter(c=>c.name==='schedule_clinic_contact').length;
assert.equal((await contact(true)).status,500);assert.equal(emails,emailsBefore);assert.equal(contactCalls.filter(c=>c.name==='schedule_clinic_contact').length,scheduleBefore);
storageError=null;
await call({event:'NOTIFY_ANSWER',called_did:'',destination:'972555070399'});assert.equal(calls.at(-1).name,'record_clinic_lead');
await call({event:'NOTIFY_START',caller_id:'anonymous'});assert.equal(calls.at(-1).args.p_phone,'');assert.ok(calls.at(-1).args.p_metadata.contact_key.startsWith('call:'));
console.log('PASS: persistence precedes notifications, stable request IDs, storage failure prevents all notifications, documented ANSWER signature, and anonymous call preservation.');
