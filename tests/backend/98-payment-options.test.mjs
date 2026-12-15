import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export default async function({db,check,state}){
 const h=state.harness,{api,ids}=h;
 // Restore the installed constraint after the historical newsletter upgrades.
 await db.exec('alter table tlb.outbox drop constraint outbox_order_reference, add constraint outbox_order_reference '+state.currentOutboxCheck);
 let current=(await api('admin_bootstrap',{},ids.owner)).settings;
 const original=structuredClone(current);
 const option=(label,number)=>({id:randomUUID(),label,account_name:'QA Account Only',account_number:number,note:'',enabled:true});
 let options=[option('GCash','00000000001'),option('BDO','000000000002'),option('East West','000000000003')];
 const alerts=async()=> (await db.query("select event_key,to_email,payload from tlb.outbox where payload->>'channel'='payment_settings' order by created_at,id")).rows;
 const initialCount=(await alerts()).length;
 await check('payment options: conservative migration keeps exact text and leading zeros',async()=>{
  const text='Accepted Payment Methods:\n\nGCash\nQA Account\n00000000001\n\nBDO\nQA Bank\n000000000002';
  const result=await h.scalar('select tlb.parse_legacy_payment_options($1)',[text]);
  assert.equal(result.length,2);assert.equal(result[1].account_number,'000000000002');
  for(const value of ['Other instructions',text+'\nDo not change this note',text.replace('00000000001','not a number')])assert.equal(await h.scalar('select tlb.parse_legacy_payment_options($1)',[value]),null);
 })();
 await check('payment options: owner-only edits validate structure and preserve numeric strings',async()=>{
  for(const user of [null,ids.staff,ids.customer,ids.unverified])await assert.rejects(api('save_settings',{settings:{payment_options:options,payment_note:'',payment_options_revision:0}},user),/owner|authorized|verified/i);
  current=await api('save_settings',{settings:{payment_options:options,payment_note:'Use your order reference.',payment_options_revision:0,paused:false}},ids.owner);
  assert.equal(current.payment_options_revision,1);assert.deepEqual(current.payment_options,options);
  const notices=await alerts();
  assert.equal(notices.length,initialCount+1);
  const added=notices.at(-1);
  assert.equal(added.to_email,'owner@example.test');
  assert.equal(added.payload.changes.length,3);
  assert.equal(added.payload.changes[0].after,'0001');
  assert.doesNotMatch(JSON.stringify(added.payload),/0000000|QA Account|Use your order reference/);
  assert.match(current.payment_instructions,/BDO\nQA Account Only\n000000000002/);assert.match(current.payment_instructions,/Use your order reference\./);
  const bad=[null,{},[{...options[0],account_number:123}], [{...options[0],enabled:'true'}], [{...options[0],account_number:'000\n111'}], [options[0],options[0]], [{...options[0],id:'bad'}], [{...options[0],account_name:''}], [{...options[0],note:'x'.repeat(301)}], [{...options[0],extra:true}], Array.from({length:21},()=>option('Bank','000111'))];
  for(const list of bad)await assert.rejects(api('save_settings',{settings:{payment_options:list,payment_note:'',payment_options_revision:1}},ids.owner),/payment options/i);
  await assert.rejects(api('save_settings',{settings:{payment_note:'x'.repeat(1001)}},ids.owner),/1000/);
  await assert.rejects(api('save_settings',{settings:{payment_options:options.map(p=>({...p,enabled:false})),payment_options_revision:1}},ids.owner),/at least one/i);
 })();
 await check('payment options: checkout and queued email freeze the supplied account details',async()=>{
  const {product,date}=await h.fixture(5);
  const before=await api('create_order',h.checkout(product,date));
  assert.deepEqual(before.payment_options,options);assert.equal(before.payment_note,'Use your order reference.');
  const beforeEmail=await h.scalar("select payload from tlb.outbox where order_id=$1 and event_type='order_submitted'",[before.id]);
  assert.deepEqual(beforeEmail.order.payment_options,options);assert.equal(beforeEmail.order.payment_instructions,current.payment_instructions);
  const fourth=option('Another bank','000000000004');
  options=[fourth,{...options[2],account_number:'000000000009'}, {...options[0],enabled:false}];
  current=await api('save_settings',{settings:{payment_options:options,payment_note:'Updated instructions.',payment_options_revision:1}},ids.owner);
  assert.equal(current.payment_options_revision,2);assert.doesNotMatch(current.payment_instructions,/GCash|000000000001/);
  const after=await api('create_order',h.checkout(product,date));
  assert.deepEqual(after.payment_options,options.filter(p=>p.enabled));assert.equal(after.payment_note,'Updated instructions.');
  assert.equal((await h.order(before.id)).payment_instructions,before.payment_instructions);
  assert.deepEqual((await h.order(before.id)).payment_options,before.payment_options);
  assert.deepEqual(await h.scalar("select payload from tlb.outbox where order_id=$1 and event_type='order_submitted'",[before.id]),beforeEmail);
 })();
 await check('payment options: stale updates cannot overwrite bank details; unchanged retries remain safe',async()=>{
  const retry=await api('save_settings',{settings:{payment_options:options,payment_note:'Updated instructions.',payment_options_revision:1}},ids.owner);
  assert.equal(retry.payment_options_revision,2);
  await assert.rejects(api('save_settings',{settings:{payment_options:[...options].reverse(),payment_options_revision:1}},ids.owner),/another window/);
  const stable=await api('save_settings',{settings:{shop_name:current.shop_name}},ids.owner);
  assert.deepEqual(stable.payment_options,options);assert.equal(stable.payment_options_revision,2);
  // Legacy callers cannot replace generated account instructions behind the cards.
  const overwrite=await api('save_settings',{settings:{payment_instructions:'Wrong account'}},ids.owner);
  assert.equal(overwrite.payment_instructions,current.payment_instructions);
  assert.equal((await alerts()).length,initialCount+2,'failed, identical and unrelated saves stay silent');
 })();
 await check('payment changes use the pinned owner address and only masked data, including a reverted change',async()=>{
  const before=await alerts();
  const opts=structuredClone(options);
  Object.assign(opts[0],{account_number:'0101-6789-1245',account_name:'Private recipient',label:'Private label',note:'Private note'});
  opts[1].enabled=false;
  const changed=await api('save_settings',{settings:{owner_email:'different@example.test',payment_options:opts,payment_options_revision:2}},ids.owner);
  const first=(await alerts()).at(-1);
  assert.equal(first.to_email,'owner@example.test');
  assert.equal(first.payload.changes[0].after,'1245');
  assert.deepEqual(first.payload.changes[0].fields,['number','name','label','note']);
  assert.deepEqual(first.payload.changes[1].fields,['disabled']);
  assert.doesNotMatch(JSON.stringify(first.payload),/0101|6789|Private|different@/);
  const undo=await api('save_settings',{settings:{payment_options:options,payment_options_revision:changed.payment_options_revision}},ids.owner);
  await api('save_settings',{settings:{payment_note:'Confidential bank instructions',payment_options_revision:undo.payment_options_revision}},ids.owner);
  const after=await alerts();
  assert.equal(after.length,before.length+3);
  assert.equal(new Set(after.map(a=>a.event_key)).size,after.length);
  assert.equal(after.at(-1).payload.shared_note,true);
  assert.doesNotMatch(JSON.stringify(after.at(-1).payload),/Confidential/);
  for (const user of [null,ids.staff,ids.customer,ids.owner]) {
   await assert.rejects(h.as(user,()=>h.scalar('select address from tlb.payment_alert_recipients')),/permission denied/i);
  }
  assert.equal(await h.scalar("select tlb.payment_alert_suffix('1234')"),null);
  assert.equal(await h.scalar("select tlb.payment_alert_suffix('private-55556666')"),null);
 })();
 await check('immediate dispatch is transactional and an unavailable worker leaves an alert queued',async()=>{
  const before=(await alerts()).length;
  await db.exec('begin');
  try {
   await db.exec(`
     create schema if not exists net;
     create schema if not exists vault;
     create table if not exists vault.decrypted_secrets(name text,decrypted_secret text);
     insert into vault.decrypted_secrets(name,decrypted_secret) values('tlb_project_url','https://example.supabase.co'),('tlb_email_worker_token',repeat('x',32));
     create temp table wakeups(endpoint text);
     create or replace function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)
     returns bigint language plpgsql as $$ begin insert into pg_temp.wakeups values(url);return 1;end $$;
     update tlb.settings set data=data||'{"payment_note":"test wake"}';
   `);
   assert.equal(await h.scalar('select endpoint from wakeups'),'https://example.supabase.co/functions/v1/email-worker');
   await db.exec(`drop table wakeups; update tlb.settings set data=data||'{"payment_note":"test fallback"}';`);
   assert.equal((await alerts()).length,before+2);
  }finally{await db.exec('rollback');}
  assert.equal((await alerts()).length,before);
 })();
 // Restore fixture settings without sending anything outside the local database.
 await db.query('update tlb.settings set data=$1::jsonb where id',[JSON.stringify(original)]);
}
