import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
const source=await readFile('supabase/functions/clinic-whatsapp-bot/referral-ai.ts','utf8');
let env={LOVABLE_API_KEY:'fake-key'},urls=[];
let jobs=[],results=[],requests=[],modelAction='finish',modelTopic='',fail=false,truncated=false;
const context=vm.createContext({exports:{},AbortSignal,console,Deno:{env:{get:(name)=>env[name]}},fetch:async(url,opts)=>{
 urls.push(url);requests.push(JSON.parse(opts.body));if(fail)throw Error('fake outage');
 return {ok:true,json:async()=>({choices:[{finish_reason:truncated?'length':'stop',message:{content:JSON.stringify({action:modelAction,topic:modelTopic})}}]})};
}});
vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,context);
const client={rpc:async(name,args)=> name==='claim_clinic_referral_ai'?{data:jobs.shift()??null,error:null}:(results.push(args),{error:null})};
const job=(asked=[])=>({service_resume_v2:true,conversation_id:'fake-id',claim:'fake-claim',asked,messages:[{role:'user',content:'ילד, אלרגיה למזון. מספר בדיקה 0500000001 test@example.com'}]});
jobs=[job()];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,'finish');assert.equal(results.at(-1).p_origin,'model');
assert.doesNotMatch(JSON.stringify(requests),/0500000001|test@example.com/);
jobs=[job(['known','age'])];const count=requests.length;await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,'finish');assert.equal(requests.length,count);
modelAction='give_medical_advice';jobs=[job()];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,'finish');
fail=true;jobs=[job()];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_origin,'fallback');
const urgent=job(['known','age']);urgent.messages=[{role:'user',content:'יש קושי לנשום עכשיו'}];jobs=[urgent];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,'medical_human');
console.log('PASS: bounded AI actions, server fallback, identifier redaction, no free-text clinical output, urgent message avoids routine referral even at turn limit. Network fully mocked.');

fail=false;truncated=true;modelAction='finish';jobs=[job()];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_origin,'fallback');assert.equal(results.at(-1).p_action,'finish');assert.ok(requests.at(-1).max_tokens>=2048);
console.log('PASS: truncated model output cannot become a valid decision; adequate reasoning/output budget.');

fail=false;truncated=false;modelAction='reason';
env={GEMINI_API_KEY:'fake-google-key',CLINIC_AI_PROVIDER:'google'};
const remembered=job(['phone_opening']);remembered.history=[{role:'user',content:'test@example.com 0500000001 ילד'}];
jobs=[remembered];await context.exports.processReferralAi(client);
assert.equal(urls.at(-1),'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
assert.equal(requests.at(-1).model,'gemini-3.1-flash-lite');
assert.equal(requests.at(-1).reasoning_effort,'minimal');
let payload=JSON.parse(requests.at(-1).messages[1].content);
assert.equal(payload.previous_conversation.length,1);
assert.doesNotMatch(JSON.stringify(payload),/0500000001|test@example.com/);
assert.match(requests.at(-1).messages[0].content,/Never infer current consent from history/);
remembered.asked=['consent_reply'];modelAction='consent_yes';jobs=[remembered];await context.exports.processReferralAi(client);
payload=JSON.parse(requests.at(-1).messages[1].content);assert.deepEqual(payload.previous_conversation,[]);
assert.equal(results.at(-1).p_action,'consent_yes');
// Missing paid-provider credentials must not leak the request to another provider.
env={CLINIC_AI_PROVIDER:'google',LOVABLE_API_KEY:'fake-old-key'};
const before=urls.length;jobs=[remembered];await context.exports.processReferralAi(client);
assert.equal(urls.length,before);assert.equal(results.at(-1).p_action,'consent_clarify');
console.log('PASS: Google endpoint/model, explicit activation, separate redacted history, historical consent exclusion, no silent provider fallback.');

env={GEMINI_API_KEY:'fake-google-key',CLINIC_AI_PROVIDER:'google'};
for(const [stage,action,expected] of [['phone_opening','reason_ack','reason_ack'],['consent_reply','availability','availability'],['closing_reply','apology','apology'],['consent_reply','finish','consent_clarify'],['closing_reply','consent_yes','hold']]) {
 modelAction=action;jobs=[job([stage])];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,expected);
}
console.log('PASS: contextual responses remain stage-bound; invalid model actions cannot bypass consent or restart closing intake.');

modelAction='human'; jobs=[job(['phone_opening'])]; await context.exports.processReferralAi(client); assert.equal(results.at(-1).p_action,'hold');
modelAction='service_question'; jobs=[job(['phone_opening'])]; await context.exports.processReferralAi(client); assert.equal(results.at(-1).p_action,'service_question');
const staff=job(['phone_opening']);staff.messages=[{role:'user',content:'אפשר לדבר עם נציג?'}];jobs=[staff]; await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,'human');
console.log('PASS: unknown facts do not cause staff takeover; explicit staff request does.');

const legacy=job(['phone_opening']);delete legacy.service_resume_v2;modelAction='service_question';jobs=[legacy];const resultCount=results.length;await context.exports.processReferralAi(client);assert.equal(results.length,resultCount);
console.log('PASS: a function deployment before the migration cannot fall through to unsolicited referrals.');

modelAction='finish';modelTopic='תגר לבוטנים';
const formJob=job(['phone_opening']);formJob.form_opening=true;formJob.form_context={subject:'תגר לבוטנים',message:'לבן שלי בן שנתיים יש אלרגיה לבוטנים. רוצה לקבוע תגר לבוטנים.'};formJob.messages=[];
jobs=[formJob];await context.exports.processReferralAi(client);
assert.equal(results.at(-1).p_action,'finish');assert.equal(results.at(-1).p_topic,'תגר לבוטנים');
let formPayload=JSON.parse(requests.at(-1).messages[1].content);assert.equal(formPayload.form_context.message,formJob.form_context.message);
assert.match(requests.at(-1).messages[0].content,/must never be asked again/);
modelTopic='תגר לחלב';jobs=[formJob];const beforeBadTopic=results.length;await context.exports.processReferralAi(client);assert.equal(results.length,beforeBadTopic);
formJob.form_opening=false;formJob.messages=[{role:'user',content:'כן תודה'}];formJob.asked=['consent_reply'];modelAction='consent_yes';jobs=[formJob];await context.exports.processReferralAi(client);assert.equal(results.at(-1).p_action,'consent_yes');assert.equal(results.at(-1).p_topic,undefined);
console.log('PASS: form context retained, grounded opening, invented topic rejected, later consent uses original route. Model and network mocked.');
