'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const dist=path.resolve(__dirname,'../dist');
function page(name,configure){
 const dom=new JSDOM(fs.readFileSync(path.join(dist,name+'.html'),'utf8'),{url:'https://preview.example.test/'+name,runScripts:'outside-only'});
 const w=dom.window;w.RM_CONFIG={apiUrl:'https://api.example.test',supabaseUrl:'https://db.example.test',supabaseKey:'synthetic',stripeKey:'',isPreview:true};w.HTMLElement.prototype.scrollIntoView=()=>{};configure(w);
 new vm.Script(fs.readFileSync(path.join(dist,'assets',name+'.js'),'utf8')).runInContext(dom.getInternalVMContext());return dom;
}
test('account preview uses the saved packing reference in full and shows pending when it is absent',async()=>{
 for(const reference of ['RM-12345678901234567890',null]){
  let callback,scheduled;const data={id:'account-ABCDE',first_name:'Alpha',last_name:'Example',plan:'starter',status:'active',vehicles:[{id:'vehicle',plate:'ABC123',state:'QLD',rego_day:31,rego_month:'7',rego_period:12,lic_day:28,lic_month:'2',lic_year:2030,is_primary:true,packing_reference:reference}],orders:[]};
  const dom=page('account',w=>{w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{callback=fn;}}})};w.setTimeout=fn=>{scheduled=fn;return 1;};w.fetch=async url=>({ok:true,json:async()=>url.endsWith('/account/me')?data:{hasCard:false}});});
  try{callback('SIGNED_IN',{access_token:'synthetic',user:{email:'owner@example.test'}});await scheduled();assert.equal(dom.window.document.getElementById('s-order').textContent,reference||'Reference pending');assert.equal(dom.window.document.getElementById('s-order').textContent.includes('ABCDE'),false);}finally{dom.window.close();}
 }
});
test('an account identity change clears the old customer and loads the new customer',async()=>{
 let callback;const scheduled=[];
 const dom=page('account',w=>{w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{callback=fn;}}})};w.setTimeout=fn=>{scheduled.push(fn);return 1;};w.fetch=async(url,options)=>({ok:true,json:async()=>url.endsWith('/account/me')?{first_name:options.headers.Authorization.endsWith('alpha')?'Alpha':'Beta',vehicles:[],orders:[]}:{hasCard:false}});});
 try{const d=dom.window.document;callback('SIGNED_IN',{access_token:'alpha',user:{id:'alpha',email:'alpha@example.invalid'}});await scheduled.shift()();assert.equal(d.getElementById('p-first').value,'Alpha');callback('SIGNED_IN',{access_token:'beta',user:{id:'beta',email:'beta@example.invalid'}});assert.equal(d.getElementById('p-first').value,'');assert.equal(d.getElementById('hero-email').textContent,'—');assert.equal(d.querySelector('.content').style.visibility,'hidden');await scheduled.shift()();assert.equal(d.getElementById('p-first').value,'Beta');assert.equal(d.getElementById('hero-email').textContent,'beta@example.invalid');assert.equal(d.querySelector('.content').style.visibility,'');}finally{dom.window.close();}
});
test('an account response started before sign-out cannot restore customer details',async()=>{
 let callback,resolveResponse;const scheduled=[],response=new Promise(resolve=>{resolveResponse=resolve;});
 const dom=page('account',w=>{w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{callback=fn;}}})};w.setTimeout=fn=>{scheduled.push(fn);return 1;};w.fetch=async()=>response;});
 try{callback('SIGNED_IN',{access_token:'alpha',user:{id:'alpha',email:'alpha@example.invalid'}});const pending=scheduled.shift()();callback('SIGNED_OUT',null);resolveResponse({ok:true,json:async()=>({first_name:'Must not return',vehicles:[],orders:[]})});await pending;const d=dom.window.document;assert.equal(d.getElementById('p-first').value,'');assert.equal(d.getElementById('hero-email').textContent,'—');assert.equal(d.querySelector('.content').style.visibility,'hidden');assert.equal(d.getElementById('loading').style.display,'flex');}finally{dom.window.close();}
});

test('a stopped phone shows START instructions and cannot resume from switches alone',async()=>{
 let changed,scheduled;const data={mobile:'+61412345678',sms_rego:true,sms_licence:true,sms_marketing:false,vehicles:[],orders:[],smsStatus:{configured:true,sender:'+61499999999',phones:[{vehicleId:null,mobile:'+61412345678',blocked:true,startVerified:false,canResume:false}]}};
 const dom=page('account',w=>{w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{changed=fn;},getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}}}})}})};w.setTimeout=fn=>{scheduled=fn;};w.fetch=async url=>({ok:true,json:async()=>url.endsWith('/account/me')?data:{hasCard:false}});});
 try{changed('SIGNED_IN',{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}});await scheduled();const d=dom.window.document;
  assert.match(d.getElementById('sms-delivery-status').textContent,/paused after STOP/);assert.match(d.getElementById('sms-start-link').href,/^sms:\+61499999999\?body=START$/);assert.equal(d.getElementById('sms-marketing').checked,false);
  d.getElementById('sms-resume-consent').checked=true;d.getElementById('sms-resume-consent').dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.equal(d.getElementById('sms-resume-button').disabled,true);
 }finally{dom.window.close();}
});

test('verified START plus explicit reminder choices submits only the owned selection and leaves marketing off',async()=>{
 let changed,scheduled,submitted;const data={mobile:'+61412345678',sms_rego:true,sms_licence:false,sms_marketing:false,vehicles:[],orders:[],smsStatus:{configured:true,sender:'+61499999999',phones:[{vehicleId:null,mobile:'+61412345678',blocked:false,startVerified:true,canResume:true}]}};
 const dom=page('account',w=>{w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{changed=fn;},getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}}}})}})};w.setTimeout=fn=>{scheduled=fn;};w.fetch=async(url,options)=>{if(url.endsWith('/sms-resume')){submitted=JSON.parse(options.body);return {ok:true,json:async()=>({message:'Selected reminders enabled. Marketing remains off.'})};}return {ok:true,json:async()=>url.endsWith('/account/me')?data:{hasCard:false}};};});
 try{changed('SIGNED_IN',{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}});await scheduled();const d=dom.window.document;
  assert.equal(d.getElementById('sms-resume-button').disabled,true);d.getElementById('sms-resume-consent').checked=true;d.getElementById('sms-resume-consent').dispatchEvent(new dom.window.Event('change',{bubbles:true}));d.getElementById('sms-resume-button').click();for(let n=0;n<4;n++)await new Promise(setImmediate);
  assert.deepEqual(submitted,{vehicleId:null,consent:true,sms_rego:true,sms_licence:false});assert.equal(d.getElementById('sms-marketing').checked,false);assert.match(d.getElementById('sms-feedback').textContent,/Marketing remains off/);assert.equal(d.getElementById('sms-resume-button').disabled,true);
 }finally{dom.window.close();}
});

test('a resumption response after sign-out cannot restore phone status or private feedback',async()=>{
 let changed,scheduled,resolveResume;const pending=new Promise(resolve=>{resolveResume=resolve;}),data={mobile:'+61412345678',sms_rego:true,sms_licence:false,vehicles:[],orders:[],smsStatus:{configured:true,sender:'+61499999999',phones:[{vehicleId:null,mobile:'+61412345678',blocked:false,startVerified:true,canResume:true}]}};
 const dom=page('account',w=>{w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{changed=fn;},getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}}}})}})};w.setTimeout=fn=>{scheduled=fn;};w.fetch=async url=>url.endsWith('/sms-resume')?pending:{ok:true,json:async()=>url.endsWith('/account/me')?data:{hasCard:false}};});
 try{changed('SIGNED_IN',{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}});await scheduled();const d=dom.window.document;d.getElementById('sms-resume-consent').checked=true;d.getElementById('sms-resume-consent').dispatchEvent(new dom.window.Event('change',{bubbles:true}));d.getElementById('sms-resume-button').click();await new Promise(setImmediate);changed('SIGNED_OUT',null);resolveResume({ok:true,json:async()=>({message:'Must not return'})});for(let n=0;n<3;n++)await new Promise(setImmediate);
  assert.equal(d.getElementById('sms-feedback').textContent,'');assert.equal(d.getElementById('sms-resume-phone').options.length,0);assert.equal(d.getElementById('sms-start-link').hidden,true);assert.equal(d.getElementById('sms-resume-button').disabled,true);
 }finally{dom.window.close();}
});
function billingPage({decline=false,defer=false}={}){
 let changed,scheduled,resolveSetup,confirmRequests=0,saved=false;const data={first_name:'Billing',vehicles:[],orders:[]},card={mount(){},clear(){},destroy(){}};
 const pending=defer?new Promise(resolve=>{resolveSetup=resolve;}):null;
 const dom=page('account',w=>{w.RM_CONFIG.stripeKey='pk_test_synthetic';w.Stripe=()=>({elements:()=>({create:()=>card}),confirmCardSetup:async()=>pending|| (decline?{error:{message:'Your card was declined.'}}:{setupIntent:{id:'seti_verified'}})});w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{changed=fn;},getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}}}})}})};w.setTimeout=fn=>{scheduled=fn;};w.fetch=async(url,options)=>{if(url.endsWith('/setup-intent'))return {ok:true,json:async()=>({clientSecret:'synthetic_setup_secret'})};if(url.endsWith('/confirm-payment-method')){confirmRequests++;saved=true;assert.deepEqual(JSON.parse(options.body),{setupIntentId:'seti_verified'});return {ok:true,json:async()=>({success:true})};}return {ok:true,json:async()=>url.endsWith('/account/me')?data:saved?{hasCard:true,brand:'visa',last4:'4242',expMonth:12,expYear:2034}:{hasCard:false}};};});
 return {dom,init:async()=>{changed('SIGNED_IN',{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}});await scheduled();dom.window.document.getElementById('pm-update-btn').click();},saveCard:async()=>{dom.window.document.getElementById('pm-save-btn').click();for(let n=0;n<5;n++)await new Promise(setImmediate);},signOut:()=>changed('SIGNED_OUT',null),resolveSetup:()=>resolveSetup({setupIntent:{id:'seti_verified'}}),confirmRequests:()=>confirmRequests};
}

test('a saved card leaves a visible success message and refreshes the displayed card',async()=>{
 const fixture=billingPage();try{await fixture.init();await fixture.saveCard();const d=fixture.dom.window.document;assert.equal(fixture.confirmRequests(),1);assert.equal(d.getElementById('pm-form').style.display,'none');assert.equal(d.getElementById('pm-success').classList.contains('show'),true);assert.match(d.getElementById('pm-current').textContent,/Visa ending in 4242/);}finally{fixture.dom.window.close();}
});

test('a declined replacement card stays editable and is never saved as the default',async()=>{
 const fixture=billingPage({decline:true});try{await fixture.init();await fixture.saveCard();const d=fixture.dom.window.document;assert.equal(fixture.confirmRequests(),0);assert.equal(d.getElementById('pm-form').style.display,'block');assert.equal(d.getElementById('pm-error').classList.contains('show'),true);assert.match(d.getElementById('pm-error').textContent,/declined/);assert.equal(d.getElementById('pm-success').classList.contains('show'),false);assert.equal(d.getElementById('pm-save-btn').disabled,false);}finally{fixture.dom.window.close();}
});

test('a card setup finishing after sign-out cannot save or restore private billing feedback',async()=>{
 const fixture=billingPage({defer:true});try{await fixture.init();const pending=fixture.saveCard();for(let n=0;n<3;n++)await new Promise(setImmediate);fixture.signOut();fixture.resolveSetup();await pending;for(let n=0;n<4;n++)await new Promise(setImmediate);const d=fixture.dom.window.document;assert.equal(fixture.confirmRequests(),0);assert.equal(d.getElementById('pm-success').textContent,'');assert.equal(d.getElementById('pm-error').textContent,'');assert.equal(d.getElementById('pm-current').textContent,'Loading…');assert.equal(d.getElementById('pm-save-btn').disabled,false);}finally{fixture.dom.window.close();}
});

test('a cancellation reply after sign-out cannot restore private billing feedback',async()=>{
 let changed,scheduled,resolveCancel;const pending=new Promise(resolve=>{resolveCancel=resolve;});
 const dom=page('account',w=>{w.confirm=()=>true;w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{changed=fn;},getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}}}})}})};w.setTimeout=fn=>{scheduled=fn;};w.fetch=async url=>url.endsWith('/cancel-renewal')?pending:{ok:true,json:async()=>url.endsWith('/account/me')?{first_name:'Owner',vehicles:[],orders:[]}:{hasCard:false}};});
 try{changed('SIGNED_IN',{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}});await scheduled();const d=dom.window.document;[...d.querySelectorAll('button')].find(b=>b.textContent==='Cancel annual renewal').click();await new Promise(setImmediate);changed('SIGNED_OUT',null);resolveCancel({ok:true,json:async()=>({message:'Private cancellation result must not return'})});for(let n=0;n<4;n++)await new Promise(setImmediate);assert.equal(d.getElementById('billing-feedback').textContent,'');}finally{dom.window.close();}
});

test('administrator totals use server counts and order lists retain full saved references in a marked preview',async()=>{
 const reference='RM-12345678901234567890';
 const dom=page('admin',w=>{w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'owner',email:'owner@example.test'}}}}),onAuthStateChange:()=>{}}})};w.fetch=async url=>({ok:true,json:async()=>url.endsWith('/dispatch')?{orders:[]}:{subscribers:[],vehicles:[],orders:[{id:'internal-order',match_code:reference,plan:'starter',amount:19.98,status:'fulfilled',email:'owner@example.test',created_at:'2026-01-01'}],smsLog:[],stats:{subscribers:501,active:400,orders:900,awaitingPrint:98,smsSent:777}}});});
 try{await new Promise(setImmediate);const d=dom.window.document;assert.equal(d.getElementById('stat-subscribers').textContent,'501');assert.equal(d.getElementById('stat-orders').textContent,'900');assert.equal(d.getElementById('stat-unprinted').textContent,'98');assert.equal(d.getElementById('stat-sms').textContent,'777');assert.match(d.getElementById('recent-orders-body').textContent,new RegExp(reference));assert.match(d.getElementById('orders-body').textContent,new RegExp(reference));assert.equal(d.getElementById('env-badge').textContent,'TEST PREVIEW');}finally{dom.window.close();}
});

test('an administrator access failure clears old records and returns to sign-in',async()=>{
 let denied=false;const data={subscribers:[],vehicles:[],orders:[{id:'private-old-record',amount:19.98,status:'paid'}],smsLog:[]};
 const dom=page('admin',w=>{w.console.error=()=>{};w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'admin'}}}}),onAuthStateChange:()=>{}}})};w.fetch=async url=>({ok:!denied,status:denied?403:200,json:async()=>denied?{error:'Administrator access required'}:url.endsWith('/dispatch')?{orders:[]}:data});});
 try{await new Promise(setImmediate);const d=dom.window.document;assert.equal(d.getElementById('app').style.display,'block');assert.match(d.getElementById('orders-body').textContent,/private-old/);denied=true;d.querySelector('.btn-refresh').click();await new Promise(setImmediate);assert.equal(d.getElementById('app').style.display,'none');assert.equal(d.getElementById('login-screen').style.display,'flex');assert.equal(d.getElementById('orders-body').textContent,'');assert.equal(d.getElementById('recent-orders-body').textContent,'');assert.equal(d.getElementById('stat-orders').textContent,'—');assert.match(d.getElementById('login-error').textContent,/Administrator access required/);}finally{dom.window.close();}
});

test('a response started before sign-out cannot restore private administrator records',async()=>{
 let authChanged,resolveResponse;const response=new Promise(resolve=>{resolveResponse=resolve;});
 const dom=page('admin',w=>{w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:'admin'}}}}),onAuthStateChange:callback=>{authChanged=callback;}}})};w.fetch=async()=>response;});
 try{await new Promise(setImmediate);authChanged('SIGNED_OUT',null);resolveResponse({ok:true,json:async()=>({subscribers:[],vehicles:[],orders:[{id:'must-not-return',amount:19.98,status:'paid'}],smsLog:[]})});await new Promise(setImmediate);const d=dom.window.document;assert.equal(d.getElementById('app').style.display,'none');assert.equal(d.getElementById('orders-body').textContent,'');assert.equal(d.getElementById('recent-orders-body').textContent,'');}finally{dom.window.close();}
});
