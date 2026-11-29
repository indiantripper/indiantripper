import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const src=await readFile(new URL('../supabase/functions/blog-subscriptions/index.ts',import.meta.url),'utf8');
const{createHandler,mailPayload,hashToken,previewExcerpt}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const env={COMMENTS_NOTIFY_TO:'owner@example.com',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SECRET_KEYS:'{"default":"private"}',SUPABASE_PUBLISHABLE_KEYS:'{"default":"public"}',TURNSTILE_SECRET_KEY:'challenge-secret',RESEND_API_KEY:'send-secret',SUBSCRIPTIONS_FROM:'Time Turner <stories@updates.indiantripper.in>',SUBSCRIPTIONS_WORKER_TOKEN:'private-worker-token-'.repeat(3)};
const token='a'.repeat(64),row={id:'mail-1',lease_token:'lease',kind:'post',post_id:'4227',email:'reader@example.com',unsubscribe_token:'b'.repeat(64),title:'वक्त <tag>',path:'/2026/waqt/',excerpt:'A & B'};
function mock(opts={}){const calls=[];return {calls,fetcher:async(url,init={})=>{calls.push({url:String(url),init});if(String(url).includes('siteverify'))return Response.json(opts.challenge||{success:true,hostname:'indiantripper.in',action:'subscribe',cdata:'newsletter'});if(String(url).endsWith('subscriptions-posts.json'))return Response.json({posts:opts.posts||[{id:'4227',title:'वक्त',path:'/2026/waqt/',excerpt:'Time',published_at:'2026-11-28T12:00:00+05:30'}]});if(String(url).includes('claim_blog'))return Response.json(calls.filter(c=>c.url.includes('claim_blog')).length===1?[{...row,...opts.row}]:[]);if(String(url).includes('prepare_blog'))return Response.json(JSON.parse(init.body).p_payload);if(String(url).includes('api.resend.com'))return opts.providerFail?Response.json({error:'private'},{status:429}):Response.json({id:'provider-id'});if(opts.dbFail)throw Error('db');return Response.json(true);}};}
const request=(data,headers={})=>new Request('https://test.supabase.co/functions/v1/blog-subscriptions',{method:'POST',headers:{origin:'https://indiantripper.in',apikey:'public','content-type':'application/json',...headers},body:JSON.stringify(data)});
const signup={action:'subscribe',email:'Reader@Example.com',turnstile_token:'challenge'};
test('no public subscriber listing and no missing/foreign origin writes',async()=>{const m=mock(),h=createHandler(env,m.fetcher);assert.equal((await h(new Request('https://test/'))).status,405);assert.equal((await h(request(signup,{origin:'https://evil.test'}))).status,403);assert.equal((await h(request(signup,{apikey:'wrong'}))).status,401);assert.equal(m.calls.length,0);});
test('signup validates email/body size before sending anything',async()=>{const m=mock(),h=createHandler(env,m.fetcher);assert.equal((await h(request({...signup,email:'invalid'}))).status,400);assert.equal((await h(request({...signup,email:'a'.repeat(11000)}))).status,413);assert.equal(m.calls.length,0);});
test('challenge is bound to hostname, action and newsletter',async()=>{for(const changed of [{hostname:'evil.test'},{action:'comment'},{cdata:'4227'},{success:false}]){const m=mock({challenge:{success:true,hostname:'indiantripper.in',action:'subscribe',cdata:'newsletter',...changed}});assert.equal((await createHandler(env,m.fetcher)(request(signup))).status,400);assert.equal(m.calls.some(c=>c.url.includes('/rpc/')),false);}});
test('normalizes email, hashes raw address and confirmation token; generic accepted response',async()=>{const m=mock(),r=await createHandler(env,m.fetcher)(request(signup,{'cf-connecting-ip':'192.0.2.1'}));assert.equal(r.status,202);const data=JSON.parse(m.calls.find(c=>c.url.includes('request_blog')).init.body);assert.equal(data.p_email,'reader@example.com');assert.match(data.p_client,/^[a-f0-9]{64}$/);assert.notEqual(data.p_client,'192.0.2.1');assert.equal(data.p_hash,await hashToken(data.p_payload.confirmation_token));assert.equal(JSON.stringify(await r.json()).includes('reader@'),false);assert.equal(m.calls.some(c=>c.url.includes('api.resend.com')),false);});
test('confirm/unsubscribe need possession token, no emails returned',async()=>{for(const action of ['confirm','unsubscribe']){const m=mock(),h=createHandler(env,m.fetcher);assert.equal((await h(request({action,token:'bad'}))).status,400);const r=await h(request({action,token}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});const body=JSON.parse(m.calls[0].init.body);assert.equal(action==='confirm'?body.p_hash:body.p_token,action==='confirm'?await hashToken(token):token);}});
test('public key cannot run mail worker',async()=>{const m=mock();const r=await createHandler(env,m.fetcher)(new Request('https://test/?task=deliver',{method:'POST',headers:{apikey:'public'}}));assert.equal(r.status,401);assert.equal(m.calls.length,0);});
const worker=()=>new Request('https://test/?task=deliver',{method:'POST',headers:{'x-subscriptions-worker-token':env.SUBSCRIPTIONS_WORKER_TOKEN}});
test('worker queues new posts; stable recipient, sender and idempotency key',async()=>{const m=mock();assert.equal((await createHandler(env,m.fetcher)(worker())).status,200);const sent=m.calls.find(c=>c.url.includes('api.resend.com'));assert.equal(sent.init.headers['Idempotency-Key'],'subscription-mail/mail-1');const data=JSON.parse(sent.init.body);assert.equal(data.from,env.SUBSCRIPTIONS_FROM);assert.deepEqual(data.to,['reader@example.com']);assert.match(data.text,/Unsubscribe:/);assert.match(data.html,/&lt;tag&gt;/);assert.match(data.html,/A &amp; B/);assert.equal(m.calls.filter(c=>c.url.includes('queue_blog_subscription_posts')).length,1);});
test('withdrawn posts skipped; provider failure retains queued retry',async()=>{let m=mock({posts:[]});await createHandler(env,m.fetcher)(worker());assert.equal(m.calls.some(c=>c.url.includes('api.resend.com')),false);assert.equal(JSON.parse(m.calls.find(c=>c.url.includes('finish_blog')).init.body).p_skip,true);m=mock({providerFail:true});await createHandler(env,m.fetcher)(worker());assert.equal(JSON.parse(m.calls.find(c=>c.url.includes('finish_blog')).init.body).p_error,'provider_http_429');});
test('confirmation tokens are fragments; confirmation email also offers unsubscribe',()=>{const payload=mailPayload({...row,kind:'confirmation',payload:{confirmation_token:token}},env.SUBSCRIPTIONS_FROM);assert.match(payload.text,/\/subscribe\/#action=confirm&token=/);assert.match(payload.text,/Unsubscribe:/);assert.throws(()=>mailPayload({...row,path:'//evil.test'},env.SUBSCRIPTIONS_FROM));});

test('new-post preview is short, ends with ellipsis and falls back to live content',async()=>{
 assert.equal(previewExcerpt('A short opening.'),'A short opening…');
 assert.ok(Array.from(previewExcerpt('word '.repeat(100))).length<=221);
 assert.match(previewExcerpt('आज घर लौटते समय ट्राइपॉड और बैम्बी मिले।'),/…$/);
 const m=mock({row:{excerpt:''}});await createHandler(env,m.fetcher)(worker());
 const payload=JSON.parse(m.calls.find(c=>c.url.includes('api.resend.com')).init.body);
 assert.match(payload.text,/Time…/);assert.match(payload.html,/Time…/);
});

test('confirmed subscriber alerts go only to the configured owner, without reader tokens',async()=>{
 const m=mock({row:{kind:'owner_alert',post_id:null,payload:null}});
 const r=await createHandler(env,m.fetcher)(worker());assert.equal(r.status,200);
 const sent=JSON.parse(m.calls.find(c=>c.url.includes('api.resend.com')).init.body);
 assert.deepEqual(sent.to,['owner@example.com']);assert.match(sent.subject,/new confirmed subscriber/);
 assert.match(sent.text,/reader@example.com/);assert.match(sent.text,/No approval is needed/);
 assert.equal(JSON.stringify(sent).includes(row.unsubscribe_token),false);
 assert.equal(sent.html,undefined);
});

test('future Shristi post emails carry her author credit',()=>{
 const payload=mailPayload({...row,author:'Shristi'},env.SUBSCRIPTIONS_FROM);
 assert.match(payload.text,/By Shristi/);assert.match(payload.html,/By Shristi/);
});
