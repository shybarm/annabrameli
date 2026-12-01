// Runs production ingestion/media helpers against synthetic records and providers.
// No network requests, real patient records, messages, or credentials are used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

const source = await readFile('supabase/functions/clinic-whatsapp-bot/lead-media.ts', 'utf8');
let fetched = [];
let fakeFetch = async () => { throw Error('Unexpected network'); };
const exports = {};
const context = vm.createContext({exports, URL, Request, Response, Uint8Array, TextEncoder, AbortSignal, crypto: webcrypto,
  fetch: (...args) => { fetched.push(args); return fakeFetch(...args); }});
vm.runInContext(ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText, context);
const {parseWhatsAppMessage, approvedMediaUrl, downloadBounded, processLeadMedia, importWhatsAppHistory, persistWhatsAppLead, MAX_MEDIA_BYTES} = exports;
const fixture = {
  typeWebhook: 'incomingMessageReceived', idMessage: 'synthetic-provider-message', timestamp: 1796120000,
  senderData: {chatId:'972500000001@c.us',senderName:'שם פונה'},
  messageData:{typeMessage:'documentMessage',fileMessageData:{fileName:'../../report.pdf',mimeType:'application/pdf',caption:'תוצאות לבדיקה',downloadUrl:'https://7107.media.greenapi.com/test.pdf'}},
};
const parsed = parseWhatsAppMessage(fixture);
assert.equal(parsed.phone,'972500000001'); assert.equal(parsed.name,'שם פונה'); assert.equal(parsed.body,'תוצאות לבדיקה');
assert.equal(parsed.media.fileName,'.._.._report.pdf'); assert.equal(parsed.media.mimeType,'application/pdf');
assert.equal(parsed.occurredAt,new Date(fixture.timestamp*1000).toISOString());
assert.equal(parseWhatsAppMessage({...fixture,senderData:{chatId:'123456789@g.us'}}),null);
assert.equal(parseWhatsAppMessage({...fixture,timestamp:'not-a-time'}),null);
assert.equal(parseWhatsAppMessage({...fixture,typeWebhook:'outgoingMessageReceived'}).name,'');
const longMessage = 'נתון '.repeat(10000);
assert.equal(parseWhatsAppMessage({...fixture,messageData:{typeMessage:'textMessage',textMessageData:{textMessage:longMessage}}}).body,longMessage);

for(const url of ['http://sw-media.storage.greenapi.net/a','https://127.0.0.1/a','https://sw-media.storage.greenapi.net.evil.test/a','https://attacker@sw-media.storage.greenapi.net/a','https://sw-media.storage.greenapi.net:444/a','file:///etc/passwd',
 'https://untrusted.fra1.digitaloceanspaces.com/a','https://do-media-7108.fra1.digitaloceanspaces.com/a','https://do-mediaout-7107.nyc3.digitaloceanspaces.com/a','https://do-media-7107.fra1.digitaloceanspaces.com.evil.test/a',
 'https://attacker@do-media-7107.fra1.digitaloceanspaces.com/a','http://do-mediaout-7107.fra1.digitaloceanspaces.com/a','https://do-mediaout-7107.fra1.digitaloceanspaces.com:444/a']) assert.equal(approvedMediaUrl(url),null);
for(const url of ['https://sw-media.storage.greenapi.net/a','https://sw-media.storage.yandexcloud.net/a','https://7107.media.greenapi.com/a','https://api.green-api.com/a',
 'https://do-media-7107.fra1.digitaloceanspaces.com/a','https://do-mediaout-7107.fra1.digitaloceanspaces.com/a']) assert.ok(approvedMediaUrl(url));
let requested = [];
await assert.rejects(downloadBounded('https://7107.media.greenapi.com/a', async (url) => { requested.push(url);return new Response(null,{status:302,headers:{Location:'http://169.254.169.254/latest'}});}),/media_url_rejected/);
assert.equal(requested.length,1);
await assert.rejects(downloadBounded('https://7107.media.greenapi.com/a', async () => new Response('x',{headers:{'content-length':String(MAX_MEDIA_BYTES+1)}})),/media_too_large/);
const bytes=await downloadBounded('https://7107.media.greenapi.com/a', async () => new Response(new Uint8Array([1,2,3])));
assert.deepEqual([...bytes],[1,2,3]);
const redirected=[];
assert.deepEqual([...await downloadBounded('https://7107.media.greenapi.com/a',async url=>{redirected.push(url);return redirected.length===1?new Response(null,{status:302,headers:{Location:'https://do-media-7107.fra1.digitaloceanspaces.com/file'}}):new Response(new Uint8Array([4,5]));})],[4,5]);
assert.equal(redirected[1],'https://do-media-7107.fra1.digitaloceanspaces.com/file');
await assert.rejects(downloadBounded('https://do-mediaout-7107.fra1.digitaloceanspaces.com/a',async()=>new Response(null,{status:302,headers:{Location:'https://untrusted.fra1.digitaloceanspaces.com/file'}})),/media_url_rejected/);

let rpcCalls=[],uploads=[],providerCalls=[],jobs=[];
const mediaDb={rpc:async(name,args)=>{rpcCalls.push({name,args});return {data:name==='claim_clinic_lead_media'?jobs.shift():null,error:null};},storage:{from:bucket=>({upload:async(path,bytes,options)=>{uploads.push({bucket,path,bytes,options});return {error:null};}})}};
jobs.push({id:'attachment-id',lead_id:'lead-id',claim:'claim-id',provider:{chat_id:'972500000001@c.us',message_id:'id',download_url:'https://evil.test/private'},mime_type:'application/pdf'});
fakeFetch = async () => new Response(new Uint8Array([37,80,68,70]));
const provider=async(name,args)=>{providerCalls.push({name,args});return {downloadUrl:'https://do-media-7107.fra1.digitaloceanspaces.com/fresh.pdf'};};
assert.deepEqual(JSON.parse(JSON.stringify(await processLeadMedia(mediaDb,provider))),{stored:1,failed:0});
assert.equal(uploads[0].bucket,'clinic-lead-documents');assert.equal(uploads[0].path,'lead-id/attachment-id/original');
assert.equal(providerCalls[0].name,'downloadFile');assert.equal(fetched[0][0],'https://do-media-7107.fra1.digitaloceanspaces.com/fresh.pdf');
assert.equal(rpcCalls.find(x=>x.name==='finish_clinic_lead_media').args.p_storage_path,'lead-id/attachment-id/original');
assert.equal(rpcCalls.find(x=>x.name==='finish_clinic_lead_media').args.p_file_size,4);
assert.equal(rpcCalls.find(x=>x.name==='finish_clinic_lead_media').args.p_error,null);
jobs.push({id:'outgoing-attachment',lead_id:'lead-id',claim:'outgoing-claim',provider:{chat_id:'972500000001@c.us',message_id:'outgoing-id',download_url:'https://do-mediaout-7107.fra1.digitaloceanspaces.com/report.pdf'},mime_type:'application/pdf'});
assert.deepEqual(JSON.parse(JSON.stringify(await processLeadMedia(mediaDb,provider))),{stored:1,failed:0});
assert.equal(providerCalls.length,1);assert.equal(fetched.at(-1)[0],'https://do-mediaout-7107.fra1.digitaloceanspaces.com/report.pdf');
assert.equal(uploads.at(-1).path,'lead-id/outgoing-attachment/original');
jobs.push({id:'oversize',lead_id:'lead-id',claim:'claim-id',provider:{},mime_type:'application/pdf',file_size:MAX_MEDIA_BYTES+1});
await processLeadMedia(mediaDb,provider); assert.equal(uploads.length,2);
assert.equal(rpcCalls.filter(x=>x.name==='finish_clinic_lead_media').at(-1).args.p_error,'media_too_large');
assert.equal(rpcCalls.filter(x=>x.name==='finish_clinic_lead_media').at(-1).args.p_storage_path,null);

// Capture opaque LIDs without treating their digits as telephone numbers.
const unresolved = parseWhatsAppMessage({...fixture,senderData:{chatId:'123456789012345@lid',senderName:'שם נוסף'}});
const records=[];
await persistWhatsAppLead({rpc:async(name,args)=>{records.push({name,args});return {data:'lead-id',error:null};}},unresolved,null);
assert.equal(records[0].args.p_phone,'');assert.equal(records[0].args.p_metadata.contact_key,'whatsapp:123456789012345@lid');
assert.equal(records[1].args.p_message,null);assert.equal(records[1].args.p_source_key,'whatsapp-media:synthetic-provider-message');

// Replaying history preserves identity/provider IDs and never invokes a send RPC.
const conversations=new Map(),messages=new Map(),events=new Map();let writes=0;
const historyDb={
 rpc:async(name,args)=>{assert.ok(['record_clinic_lead','register_clinic_lead_media','archive_clinic_whatsapp_api_message'].includes(name));
  if(name==='archive_clinic_whatsapp_api_message') {if(!messages.has(args.p_provider_id)){messages.set(args.p_provider_id,{id:'archived-message',provider_id:args.p_provider_id,body:args.p_body,message_type:args.p_type,status:args.p_status,created_at:args.p_timestamp});writes++;}return {data:messages.get(args.p_provider_id).id,error:null};}
  events.set(args.p_source_key,args);return {data:'lead-id',error:null};},
 from(table){return {
  mode:'read',filters:[],payload:null,
  select(){return this;},eq(key,value){this.filters.push([key,value]);return this;},
  async upsert(data){const target=table==='whatsapp_conversations'?conversations:messages;const key=table==='whatsapp_conversations'?data.phone:data.provider_id;if(!target.has(key)){target.set(key,{id:table+'-'+target.size,...data});writes++;}return {error:null};},
  update(payload){this.mode='update';this.payload=payload;return this;},
  async single(){const target=table==='whatsapp_conversations'?conversations:messages;return {data:[...target.values()].find(x=>this.filters.every(([k,v])=>x[k]===v)),error:null};},
  then(resolve){const target=table==='whatsapp_conversations'?conversations:messages;for(const row of target.values())if(this.filters.every(([k,v])=>row[k]===v))Object.assign(row,this.payload);return Promise.resolve({error:null}).then(resolve);}
 };}
};
const historyRecords=[{type:'incoming',chatId:'972500000001@c.us',idMessage:'old-text',timestamp:1700000000,typeMessage:'textMessage',textMessage:'שלום',senderName:'שם היסטורי'},
 {type:'outgoing',chatId:'972500000001@c.us',idMessage:'old-extended-text',timestamp:1700000002,typeMessage:'extendedTextMessage',extendedTextMessage:{text:'תשובה מהמרפאה'},statusMessage:'delivered'},
 {type:'outgoing',chatId:'972500000001@c.us',idMessage:'old-pdf',timestamp:1700000001,typeMessage:'documentMessage',caption:'מסמך',fileName:'report.pdf',mimeType:'application/pdf',statusMessage:'read'}];
const historyProvider=async(name,args)=>{assert.equal(name,'getChatHistory');assert.equal(args.count,1000);return historyRecords;};
const result=await importWhatsAppHistory(historyDb,historyProvider,{chat_id:'972500000001@c.us'});
assert.equal(result.saved,3);assert.equal(result.saturated,false);assert.equal(messages.size,3);assert.equal(conversations.size,1);
assert.equal(messages.get('old-text').message_type,'text');
assert.equal(messages.get('old-extended-text').message_type,'text');
assert.equal(messages.get('old-pdf').message_type,'documentMessage');
// Correct legacy provider aliases on replay while preserving a staff-edited body.
messages.get('old-text').message_type='textMessage';messages.get('old-text').body='עריכת צוות';
messages.get('old-extended-text').message_type='extendedTextMessage';
await importWhatsAppHistory(historyDb,historyProvider,{chat_id:'972500000001@c.us'});assert.equal(writes,4);
assert.equal(messages.get('old-text').message_type,'text');assert.equal(messages.get('old-text').body,'עריכת צוות');
assert.equal(messages.get('old-extended-text').message_type,'text');
assert.equal(messages.get('old-pdf').status,'read');assert.equal(messages.get('old-text').created_at,new Date(1700000000000).toISOString());
assert.ok(events.has('whatsapp-media:old-pdf'));

// Run the actual webhook configuration handler with a fake GREEN API provider.
// Both activation paths must capture outgoing calls, and status must report them.
const botSource=(await readFile('supabase/functions/clinic-whatsapp-bot/index.ts','utf8')).replace(/^import .*;\r?\n/gm,'');
let botHandler;
const config={dispatch_token:'synthetic-dispatch',webhook_secret:'synthetic-webhook',setup_state:'configured'};
const botSettings={webhookUrl:'https://ftatmcyrmeyhghgckvbj.supabase.co/functions/v1/clinic-whatsapp-bot',incomingWebhook:'yes',incomingCallWebhook:'yes',outgoingCallWebhook:'yes',outgoingWebhook:'yes',outgoingMessageWebhook:'yes',outgoingAPIMessageWebhook:'yes'};
const settingWrites=[];const botRequests=[];
const botDb={rpc:async name=>{if(name==='whatsapp_bot_config')return {data:config,error:null};assert.equal(name,'claim_clinic_whatsapp_outbox');return {data:null,error:null};},
 from:table=>{assert.equal(table,'whatsapp_bot_settings');return {update:payload=>({eq:async()=>{settingWrites.push(payload);return {error:null};}})};}};
const botContext=vm.createContext({Response,Request,AbortSignal,console,
 Deno:{env:{get:()=> 'synthetic-token'},serve:handler=>{botHandler=handler;}},
 createClient:()=>botDb,processReferralAi:async()=>{},processLeadMedia:async()=>({stored:0,failed:0}),
 fetch:async(url,options)=>{botRequests.push({url,options});if(url.includes('/getSettings/'))return Response.json(botSettings);assert.ok(url.includes('/setSettings/'));return Response.json({saveSettings:true});}});
vm.runInContext(ts.transpileModule(botSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,botContext);
const callBot=async action=>botHandler(new Request('https://synthetic.test',{method:'POST',body:JSON.stringify({action,key:config.dispatch_token})}));
assert.equal((await callBot('configure_capture')).status,200);
assert.equal(JSON.parse(botRequests.at(-1).options.body).outgoingCallWebhook,'yes');
const captureStatus=await (await callBot('capture_status')).json();
assert.equal(captureStatus.outgoingCallWebhook,'yes');assert.equal(captureStatus.endpoint_matches,true);
config.setup_state='pending';
assert.equal((await callBot('tick')).status,200);
assert.equal(JSON.parse(botRequests.at(-1).options.body).outgoingCallWebhook,'yes');
assert.equal(settingWrites.at(-1).setup_state,'configured');
assert.ok(botRequests.every(({url})=>url.includes('/getSettings/')||url.includes('/setSettings/')));
console.log('PASS: complete text and named media intake, opaque identities, SSRF/redirect/size controls, durable private file upload, explicit failed downloads, replay-safe normalized history, outgoing call capture and no history-generated sends.');
