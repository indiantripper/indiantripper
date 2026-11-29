// Plain JavaScript, deployable in Deno and testable without a transpiler.
const TOKEN=/^[a-f0-9]{64}$/;
const SITE='https://indiantripper.in';
const ORIGINS=new Set([SITE,'https://www.indiantripper.in']);
const HOSTS=new Set(['indiantripper.in','www.indiantripper.in']);
const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=s=>{try{return JSON.parse(s||'{}').default||''}catch{return''}};
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
export async function hashToken(value){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));}
async function fingerprint(value,secret){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(value)));}
async function jsonBody(req){
 const reader=req.body?.getReader();if(!reader)throw Error('bad_body');let chunks=[],size=0;
 while(true){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>10000){await reader.cancel();throw Error('too_large');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
export function previewExcerpt(value){
 const text=String(value||'').trim().replace(/[.\u2026]+$/u,'');if(!text)return '';
 let cut=Array.from(text).slice(0,220).join('');if(cut.length<text.length)cut=cut.replace(/\s+\S*$/u,'');
 return cut.trim()+'…';
}
export function mailPayload(row,from,owner){
 if(row.kind==='owner_alert'){
  if(!owner || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner))throw Error('owner_not_configured');
  return {from,to:[owner],subject:'Time Turner: new confirmed subscriber',
   text:'A new reader has confirmed their email subscription.\n\nEmail: '+row.email+'\n\nNo approval is needed. They will receive future posts automatically.\n\nView your private subscriber list:\nhttps://supabase.com/dashboard/project/uyncwplmenormkebmecn/editor/17908?schema=public\n'};
 }

 const unsubscribe=SITE+'/subscribe/#action=unsubscribe&token='+row.unsubscribe_token;
 let subject,text,heading,copy,url,label;
 if(row.kind==='confirmation'){
  const token=row.payload?.confirmation_token;if(!TOKEN.test(token||''))throw Error('invalid_confirmation');
  subject='Confirm your Time Turner subscription';heading='A new page, when I write one.';
  copy='Confirm that you’d like an email when I publish a new post. This link expires in 24 hours.';
  url=SITE+'/subscribe/#action=confirm&token='+token;label='Confirm subscription';
  text=heading+'\n\n'+copy+'\n\n'+url+'\n\nIf you didn’t ask for this, ignore this email. You will not be subscribed.\n';
 }else{
  subject='Time Turner: '+String(row.title).replace(/[\r\n]/g,' ').slice(0,150);heading=row.title;copy=previewExcerpt(row.excerpt);
  if(typeof row.path!=='string'||!row.path.startsWith('/')||row.path.startsWith('//'))throw Error('invalid_path');
  url=SITE+row.path;label='Read the post';text=heading+'\n\n'+copy+'\n\nRead: '+url+'\n';
 }
 if(row.kind==='post'&&row.author==='Shristi')text='By Shristi\n\n'+text;
 text+='\nUnsubscribe: '+unsubscribe+'\n\nTime Turner · Stories from my life\n';
 return {from,to:[row.email],subject,text,html:'<div style="max-width:580px;margin:32px auto;padding:24px;font-family:Georgia,serif;color:#29302b;line-height:1.7"><p style="font:14px Arial,sans-serif;color:#216e69">TIME TURNER</p><h1 style="font-size:26px;font-weight:400">'+safe(heading)+'</h1>'+(row.kind==='post'&&row.author==='Shristi'?'<p style="font:14px Arial,sans-serif">By Shristi</p>':'')+'<p style="font-size:17px;line-height:1.7">'+safe(copy)+'</p><p><a href="'+safe(url)+'" style="color:#216e69">'+label+' →</a></p>'+(row.kind==='confirmation'?'<p style="font:13px Arial,sans-serif">If you didn’t ask for this, ignore this email. You will not be subscribed.</p>':'')+'<hr style="border:0;border-top:1px solid #d7cec0;margin-top:32px"><p style="font:12px Arial,sans-serif">Time Turner · Stories from my life<br><a href="'+safe(unsubscribe)+'" style="color:#59655e">Unsubscribe</a></p></div>'};
}
export function createHandler(env,fetcher=fetch){
 const db=env.SUPABASE_URL||'',secret=key(env.SUPABASE_SECRET_KEYS)||env.SUPABASE_SERVICE_ROLE_KEY||'';
 const pub=key(env.SUPABASE_PUBLISHABLE_KEYS)||env.COMMENTS_PUBLISHABLE_KEY||'';
 const ready=()=>!!(db&&secret&&pub&&env.TURNSTILE_SECRET_KEY&&env.RESEND_API_KEY&&env.SUBSCRIPTIONS_FROM);
 async function rpc(name,data={}){const r=await fetcher(db+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:secret,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('database_unavailable');return r.status===204?null:r.json();}
 async function manifest(){const r=await fetcher(SITE+'/subscriptions-posts.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('feed_unavailable');const data=await r.json();if(!Array.isArray(data.posts)||data.posts.length>100||data.posts.some(p=>!p||!/^\w[\w-]{0,63}$/.test(p.id)||typeof p.title!=='string'||typeof p.excerpt!=='string'||typeof p.path!=='string'||!/^\/(?!\/)/.test(p.path)||!Number.isFinite(Date.parse(p.published_at))))throw Error('feed_invalid');return data.posts;}
 async function deliver(liveIds,details){let row;try{
  row=(await rpc('claim_blog_subscription_mail'))?.[0];if(!row)return false;
  if(row.kind==='post'&&!liveIds.has(row.post_id)){await rpc('finish_blog_subscription_mail',{p_id:row.id,p_lease:row.lease_token,p_error:'post_unavailable',p_skip:true});return true;}
  let payload=row.payload;
  if(!payload||payload.confirmation_token){payload=await rpc('prepare_blog_subscription_mail',{p_id:row.id,p_lease:row.lease_token,p_payload:mailPayload({...row,author:details.get(row.post_id)?.author||'Harsh',excerpt:row.excerpt||details.get(row.post_id)?.excerpt||''},env.SUBSCRIPTIONS_FROM,env.COMMENTS_NOTIFY_TO)});}
  if(!payload)return true;
  const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'subscription-mail/'+row.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('provider_http_'+r.status);if(typeof(await r.json()).id!=='string')throw Error('provider_unconfirmed');
  await rpc('finish_blog_subscription_mail',{p_id:row.id,p_lease:row.lease_token});return true;
 }catch(e){if(row)await rpc('finish_blog_subscription_mail',{p_id:row.id,p_lease:row.lease_token,p_error:/^provider_http_\d{3}$/.test(e.message)?e.message:'delivery_retry'}).catch(()=>{});return false;}}
 return async req=>{
  const origin=req.headers.get('origin'),headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  if(ORIGINS.has(origin))headers['Access-Control-Allow-Origin']=origin;
  const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!ORIGINS.has(origin))return reply(403,{error:'Please use the form on the blog.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type','Access-Control-Max-Age':'600'}});
  if(req.method!=='POST')return reply(405,{error:'Method not allowed.'});
  if(!ready())return reply(503,{error:'Email signup is temporarily unavailable. Please try again later.'});
  if(new URL(req.url).searchParams.get('task')==='deliver'){
   const token=env.SUBSCRIPTIONS_WORKER_TOKEN||'';
   if(token.length<32||req.headers.get('x-subscriptions-worker-token')!==token)return reply(401,{error:'Not authorized.'});
   try{const posts=await manifest();await rpc('queue_blog_subscription_posts',{p_posts:posts});const ids=new Set(posts.map(p=>p.id)),details=new Map(posts.map(p=>[p.id,p]));let processed=0;while(processed<5&&await deliver(ids,details))processed++;return reply(200,{processed});}
   catch{return reply(503,{error:'Delivery will retry.'});}
  }
  if(req.headers.get('apikey')!==pub)return reply(401,{error:'A publishable key is required.'});
  if(!ORIGINS.has(origin))return reply(403,{error:'Please use the form on the blog.'});
  try{
   const data=await jsonBody(req);if(!data||typeof data!=='object')return reply(400,{error:'Invalid request.'});
   if(data.action==='confirm'||data.action==='unsubscribe'){
    if(!TOKEN.test(data.token||''))return reply(400,{error:'This link is invalid. Please request a new email.'});
    const result=await rpc(data.action==='confirm'?'confirm_blog_subscription':'unsubscribe_blog_reader',data.action==='confirm'?{p_hash:await hashToken(data.token)}:{p_token:data.token});
    return result?reply(200,{ok:true}):reply(400,{error:'This link has expired or is invalid. Please request a new email.'});
   }
   const accepted=()=>reply(202,{ok:true,message:'Check your inbox for a confirmation link. If you already subscribe, you’re all set.'});
   if(data.action!=='subscribe')return reply(400,{error:'Invalid request.'});
   if(data.website)return accepted();
   const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
   if(email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))return reply(400,{error:'Please enter a valid email address.'});
   if(typeof data.turnstile_token!=='string'||data.turnstile_token.length>2048||!data.turnstile_token)return reply(400,{error:'Please complete the spam check.'});
   const check=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:data.turnstile_token}),signal:AbortSignal.timeout(8000)});
   if(!check.ok)throw Error('challenge_unavailable');const challenge=await check.json();
   if(!challenge.success||!HOSTS.has(challenge.hostname)||challenge.action!=='subscribe'||challenge.cdata!=='newsletter')return reply(400,{error:'The spam check expired. Please try again.'});
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const client=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',')[0].trim()||'unknown';
   await rpc('request_blog_subscription',{p_email:email,p_client:await fingerprint(client,env.TURNSTILE_SECRET_KEY),p_email_hash:await fingerprint(email,env.TURNSTILE_SECRET_KEY),p_hash:await hashToken(token),p_payload:{confirmation_token:token}});
   // The private cron worker sends queued email and retries failures. No emails are exposed by this API.
   return accepted();
  }catch(e){return reply(e.message==='too_large'?413:503,{error:e.message==='too_large'?'Request is too large.':'Email signup is temporarily unavailable. Please try again.'});}
 };
}
if(typeof Deno!=='undefined')Deno.serve(createHandler(Deno.env.toObject()));
