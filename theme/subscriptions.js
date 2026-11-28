(function(){
 'use strict';
 var root=document.querySelector('[data-subscriptions]');if(!root)return;
 var form=root.querySelector('form'),status=root.querySelector('[data-subscription-status]'),send=form.querySelector('[type=submit]');
 var input=form.querySelector('[name=email]'),token='',widget=null,busy=false,preview=root.dataset.preview==='true';
 var endpoint=root.dataset.endpoint,apiKey=root.dataset.key;
 function message(text,error){status.textContent=text;status.dataset.state=error?'error':'success';}
 function request(data){var controller=new AbortController(),timeout=setTimeout(function(){controller.abort();},15000);return fetch(endpoint,{method:'POST',signal:controller.signal,headers:{apikey:apiKey,'Content-Type':'application/json'},body:JSON.stringify(data)}).then(function(r){return r.json().then(function(data){if(!r.ok)throw Error(data.error||'Please try again.');return data;});}).finally(function(){clearTimeout(timeout);});}
 function loadTurnstile(){
  if(window.turnstile)return Promise.resolve();if(window.ttTurnstileLoading)return window.ttTurnstileLoading;
  window.ttTurnstileLoading=new Promise(function(resolve,reject){var script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=resolve;script.onerror=function(){script.remove();window.ttTurnstileLoading=null;reject(Error('The spam check could not load. Try again in a moment.'));};document.head.append(script);});return window.ttTurnstileLoading;
 }
 function startWidget(){
  if(preview){message('Email signup will be available on the live website.');return;}
  if(widget!==null)return;
  loadTurnstile().then(function(){if(widget!==null)return;widget=window.turnstile.render(root.querySelector('[data-subscription-turnstile]'),{sitekey:root.dataset.sitekey,action:'subscribe',cData:'newsletter',theme:'auto',size:'flexible',
   callback:function(t){token=t;send.disabled=false;},'expired-callback':function(){token='';send.disabled=true;},'error-callback':function(){token='';send.disabled=true;message('The spam check could not finish. Please try again.',true);}});}).catch(function(e){message(e.message,true);});
 }
 input.addEventListener('focus',startWidget);
 form.addEventListener('submit',function(e){e.preventDefault();if(busy||preview)return;if(!token){startWidget();message('Please complete the spam check.',true);return;}if(!form.reportValidity())return;busy=true;send.disabled=true;message('Submitting…');
  request({action:'subscribe',email:input.value,turnstile_token:token,website:form.querySelector('[name=website]').value}).then(function(data){message(data.message+' Allow a few minutes, and check spam too.');form.reset();}).catch(function(e){message(e.name==='AbortError'?'The request timed out. Please try again.':e.message,true);}).finally(function(){busy=false;token='';if(widget!==null)window.turnstile.reset(widget);});
 });
 // Tokens stay in the URL fragment: they are not sent to the web host or referrers.
 var actionBox=root.querySelector('[data-subscription-action]');
 if(actionBox){
  window.addEventListener('hashchange',function(){location.reload();});
  var params=new URLSearchParams(location.hash.slice(1)),action=params.get('action'),actionToken=params.get('token');
  if((action==='confirm'||action==='unsubscribe')&&/^[a-f0-9]{64}$/.test(actionToken||'')){
   form.hidden=true;root.querySelector('[data-subscription-intro]').hidden=true;actionBox.hidden=false;
   var actionText=actionBox.querySelector('p'),button=actionBox.querySelector('button');
   actionText.textContent=action==='confirm'?'One last step: confirm that you’d like new posts by email.':'Stop receiving new posts from Time Turner?';button.textContent=action==='confirm'?'Confirm subscription':'Unsubscribe';
   button.addEventListener('click',function(){if(preview)return;button.disabled=true;request({action:action,token:actionToken}).then(function(){message(action==='confirm'?'You’re subscribed. I’ll email you when there’s a new post.':'You’re unsubscribed. You won’t receive new-post emails.');actionBox.hidden=true;history.replaceState(null,'',location.pathname);}).catch(function(e){message(e.message,true);button.disabled=false;});});
  }else if(location.hash){message('This link is invalid. Enter your email below to request a fresh confirmation.',true);}
 }
})();
