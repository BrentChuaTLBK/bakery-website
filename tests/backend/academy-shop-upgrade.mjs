import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {makeHarness} from './helpers.mjs';

// Replay on a shop which has already received the later stock and deadline changes.
export const bookingMigrations = [
  '20261130073331_academy_class_bookings.sql',
  '20261130211724_academy_parent_registration_links.sql',
  '20261201043046_academy_group_guardians.sql',
  '20261215053012_academy_batch_expenses.sql',
];

export async function verifyShopUpgrade(db) {
  const h = await makeHarness(db);
  const {api, ids, scalar} = h;
  const settings = (await api('admin_bootstrap',{},ids.owner)).settings;
  await api('save_settings',{settings:{...settings,paused:false,pickup_address:'Test kitchen',
    payment_instructions:'Test payments',owner_email:'owner@example.test',contact_email:'owner@example.test',
    site_url:'https://example.test',production_weekdays:[0,1,2,3,4,5,6],fulfillment_weekdays:[0,1,2,3,4,5,6],
    cutoff_time:null,blocked_dates:[],nonproduction_dates:[]}},ids.owner);
  const day = await h.day(14), today = await h.day(0);
  const product = await h.product({option_groups:[{id:'flavor',label:'Flavor',required_count:1,
    choices:[{id:'bbq',label:'BBQ',active:true,surcharge_cents:0}]}]});
  await h.inventory(product,day,12);
  await api('save_product_stock',{product_id:product.id,remaining:10,revision:0},ids.staff);
  await api('save_product_flavor_stock',{product_id:product.id,group_id:'flavor',choice_id:'bbq',
    remaining:8,revision:0,used:0},ids.staff);
  const items = [h.item(product,1,{flavor:{bbq:1}})];
  const checkout = () => api('create_order',h.checkout(product,day,{items}));
  const unpaid = await checkout();
  const review = await h.proof(await checkout());
  const paid = await h.action('approve_payment',await h.proof(await checkout()));
  const direct = {source:'direct_message',method:'pickup',fulfillment_date:day,buyer:{},items,
    discount:{kind:'none'},email_notifications:false,idempotency_key:randomUUID()};
  direct.expected_quote = await api('pos_quote',direct,ids.staff);
  await api('pos_create_order',direct,ids.staff);
  assert.equal(review.payment_status,'under_review');
  assert.equal(paid.payment_status,'paid');
  assert.equal(await scalar('select count(*)::int from tlb.orders'),4);
  assert.ok(await scalar('select exists(select 1 from tlb.outbox where order_id is not null)'));

  // Compare complete rows, including deadlines, revisions, held stock and queued mail.
  const snapshot = async () => {
    const rows = {};
    for (const table of ['orders','payments','allocations','inventory','product_stock','product_flavor_stock',
      'history','action_keys','order_preparation_checks','calendar_events','outbox']) {
      const condition = table==='outbox' ? "where event_type <> 'academy_booking'" : '';
      rows[table] = await scalar(`select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from tlb.${table} t ${condition}`);
    }
    rows.accounting = await scalar(`select jsonb_agg(to_jsonb(t) order by to_jsonb(t))
      from tlb.accounting_rows_v2($1,$2) t where source is distinct from 'Academy'`,[today,day]);
    return rows;
  };
  const before = await snapshot();
  assert.ok(before.accounting?.some(row=>row.order_id===paid.id));
  for (const filename of bookingMigrations) {
    const sql = await readFile(new URL('../../supabase/migrations/'+filename,import.meta.url),'utf8');
    await db.exec(sql.replace(/\r\n/g,'\n'));
    assert.deepEqual(await snapshot(),before,filename+' changed shop records');
  }
  const write = (action,p) => h.as(ids.owner,()=>scalar('select public.academy_booking_api($1,$2::jsonb)',
    [action,JSON.stringify({request_id:randomUUID(),...p})]));
  const batch = await write('create_batch',{title:'Test baking camp',dates:[day],fee_cents:800000,deposit_cents:400000,capacity:4});
  const b = await write('reserve',{batch_id:batch.id,parent_name:'Test contact',email:'contact@example.test',
    children:[{name:'Test student',age:9,allergies:'None'}],plan:'deposit'});
  const payment = {id:b.id,received_on:today,method:'Cash'};
  await write('record',{...payment,revision:1});
  assert.equal(await scalar("select sum(amount_cents)::int from tlb.accounting_rows_v2($1,$1) where source='Academy'",[day]),400000);
  assert.deepEqual(await snapshot(),before,'A class payment changed shop records');
  await write('cancel',{...payment,revision:2,refunded_cents:400000});
  assert.deepEqual(await snapshot(),before,'A class refund changed shop records');
  assert.equal((await h.order(unpaid.id)).payment_deadline,unpaid.payment_deadline);
  const next = await checkout();
  assert.equal(Date.parse(next.payment_deadline)-Date.parse(next.created_at),30*60*1000);
  assert.equal((await api('product_flavor_stock_available',{product_id:product.id})).flavor_stock.flavor.bbq,3);
  assert.equal((await h.action('approve_payment',review)).payment_status,'paid');
  return h;
}
