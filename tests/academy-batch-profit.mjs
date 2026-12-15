import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setup} from './academy-portal.mjs';
import {makeHarness} from './backend/helpers.mjs';

const {db}=await setup({fixtures:false});
try{
 const h=await makeHarness(db),{owner,staff,customer}=h.ids;
 const api=(user,a,p={})=>h.as(user,()=>h.scalar('select public.academy_booking_api($1,$2::jsonb)',[a,JSON.stringify(p)]));
 const write=(a,p)=>api(owner,a,{request_id:randomUUID(),...p});
 const spent_on=await h.day(0),first_day=await h.day(7);
 const batch=dates=>write('create_batch',{title:'Cupcakes',dates,capacity:12,fee_cents:100000,deposit_cents:40000});
 const first=await batch([first_day,await h.day(8)]),second=await batch([await h.day(14)]);
 const batch_id=first.id;
 const report=async()=>h.api('accounting_report',{report_version:2,start:first_day,end:first_day},owner);
 const stats=async()=> (await api(owner,'analytics',{batch_id}))[0];
 const expense={batch_id,spent_on,category:'Ingredients',description:'Butter',amount_cents:12525,note:'Supplier invoice',request_id:randomUUID()};
 for(const actor of [null,staff,customer]){
  for(const action of ['expenses','save_expense','remove_expense'])await assert.rejects(api(actor,action,expense));
  await assert.rejects(h.as(actor,()=>db.query('select * from tlb.academy_batch_expenses')));
 }
 for(const amount_cents of [0,null,-2,'1.5',1000000000])await assert.rejects(write('save_expense',{...expense,amount_cents}));
 await assert.rejects(write('save_expense',{...expense,spent_on:first_day}));
 console.log('PASS Only owners can manage batch expenses and invalid amounts and dates fail');
 const item=await write('save_expense',expense);
 assert.deepEqual(await write('save_expense',expense),item);
 await assert.rejects(write('save_expense',{...expense,amount_cents:20}));
 const other=await write('save_expense',{...expense,request_id:randomUUID(),description:'Boxes',category:'Packaging',amount_cents:5000});
 assert.equal((await stats()).profit_cents,-17525);
 assert.equal((await api(owner,'expenses',{batch_id})).length,2);
 assert.equal((await api(owner,'expenses',{batch_id:second.id})).length,0);
 assert.equal((await api(owner,'analytics',{start:first_day,end:first_day})).length,1);
 assert.equal((await api(owner,'analytics',{batch_id:second.id}))[0].profit_cents,0);
 assert.equal((await report()).entries.filter(e=>e.source==='Academy'&&e.kind==='expense').length,2);
 console.log('PASS Multiple batches, no income, negative profit, filtered results and request replay');
 const booking=await write('reserve',{batch_id,parent_name:'Test Parent',contacts:{messenger:'Test only'},email:'sample@example.test',children:[{name:'Sample',age:9,allergies:'None'}],plan:'deposit'});
 const payment=async (action,p={})=>{
  const b=await api(owner,'detail',{id:booking.id});
  await write(action,{id:b.id,revision:b.revision,method:'Cash',received_on:spent_on,...p});
 };
 await payment('record');
 let row=await stats();
 assert.equal(row.net_cents,40000);assert.equal(row.outstanding_cents,60000);assert.equal(row.profit_cents,22475);
 await payment('record');
 row=await stats();
 assert.equal(row.profit_cents,82475);assert.equal(row.expense_cents,17525);
 assert.equal(row.net_cents,100000);
 assert.equal((await report()).summary.reduce((sum,s)=>sum+s.sales_cents-s.expense_cents,0),82475);
 console.log('PASS Paid amounts exclude unpaid balances and reconcile with Accounting without multiplying payment or expense rows');
 const edit={...expense,...item,request_id:randomUUID(),amount_cents:14575};
 await assert.rejects(write('save_expense',{...edit,batch_id:second.id}));
 await write('save_expense',edit);
 await assert.rejects(write('save_expense',{...edit,request_id:randomUUID()}));
 await write('remove_expense',other);
 await assert.rejects(write('remove_expense',other));
 assert.equal((await api(owner,'expenses',{batch_id})).length,1);
 assert.equal((await stats()).profit_cents,85425);
 await payment('cancel',{refunded_cents:100000});
 assert.equal((await stats()).profit_cents,-14575);
 assert.equal((await report()).summary.reduce((sum,s)=>sum+s.sales_cents-s.expense_cents,0),-14575);
 console.log('PASS Edits, deletion, revision conflicts and refunds retain the right expense on its batch');
}finally{await db.close()}

// Exercise the narrower repair on the upgrade path that missed welcome settings.
const legacy=await setup({fixtures:false,excludeMigrations:['academy_approved_comparison_management.sql','academy_final_recipe_import.sql']});
try{
 const db=legacy.db,h=await makeHarness(db),{owner,staff,customer}=h.ids;
 const portal=(user,action,p={})=>h.as(user,()=>h.scalar('select public.academy_portal_api($1,$2::jsonb)',[action,JSON.stringify(p)]));
 const upload={purpose:'welcome',mime_type:'image/webp',width:700,height:400,size_bytes:18000,idempotency_key:randomUUID()};
 for(const actor of [null,staff,customer]){
  await assert.rejects(portal(actor,'welcome_config'));
  await assert.rejects(portal(actor,'save_welcome_config',{revision:1}));
  await assert.rejects(portal(actor,'reserve_media',upload));
 }
 assert.equal((await portal(null,'public_welcome')).photo_path,null);
 const initial=await portal(owner,'welcome_config');
 const media=await portal(owner,'reserve_media',upload);
 assert.deepEqual(await portal(owner,'reserve_media',upload),media);
 const info=await h.as(owner,()=>h.scalar('select public.academy_portal_upload_check($1)',[media.id]));
 assert.equal(info.bucket,'academy-welcome');
 const confirm=()=>h.as(null,()=>h.scalar('select public.academy_portal_confirm_upload($1,$2,$3)',[media.id,owner,'a'.repeat(64)]),'service_role');
 await assert.rejects(confirm());
 await db.query("insert into storage.objects(bucket_id,name,metadata) values('academy-welcome',$1,$2)",[media.path,JSON.stringify({size:18000,mimetype:'image/webp'})]);
 await confirm();
 const save={media_id:media.id,photo_alt:'Fresh rolls',revision:initial.revision,idempotency_key:randomUUID()};
 const saved=await portal(owner,'save_welcome_config',save);
 assert.deepEqual(await portal(owner,'save_welcome_config',save),saved);
 const visible=await portal(null,'public_welcome');
 assert.equal(visible.photo_path,media.path);assert.equal(visible.photo_alt,save.photo_alt);
 assert.equal(visible.media_id,undefined);
 await assert.rejects(portal(owner,'save_welcome_config',{...save,idempotency_key:randomUUID()}));
 await portal(owner,'save_welcome_config',{revision:saved.revision,media_id:null});
 assert.equal((await portal(null,'public_welcome')).photo_path,null);
 console.log('PASS Legacy welcome settings support owner-only upload, replay, publishing, anonymous display and reset');
}finally{await legacy.db.close()}
