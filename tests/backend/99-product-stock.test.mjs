import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';

export default async function ({db, check, state}) {
  const h = state.harness;
  const {api, ids, item, checkout, inventory, action, order} = h;
  const oldSettings = await h.scalar('select data from tlb.settings where id');
  const today = await h.day(0), later = await h.day(14), next = await h.day(15);
  const schedule = {paused:false, production_weekdays:[0,1,2,3,4,5,6], fulfillment_weekdays:[0,1,2,3,4,5,6],
    cutoff_time:null, blocked_dates:[], nonproduction_dates:[], delivery_blocked_dates:[today], pickup_blocked_dates:[]};
  await api('save_settings', {settings:schedule}, ids.owner);

  const get = async product => (await api('get_product_stock', {}, ids.staff)).find(row => row.product_id === product.id);
  const save = async (product, remaining) => api('save_product_stock', {product_id:product.id, remaining, revision:(await get(product))?.revision ?? 0}, ids.staff);
  const available = async product => (await api('product_stock_available', {product_id:product.id})).stock_remaining;
  const direct = (product, quantity, date = later) => ({source:'direct_message', method:'pickup', fulfillment_date:date,
    buyer:{}, items:[item(product,quantity)], discount:{kind:'none'}, email_notifications:false});
  const issueMap = async request => {
    let issues;
    await assert.rejects(request(), error => {
      if (error.code !== 'TLB04') return false;
      issues = JSON.parse(error.message);
      return true;
    });
    return issues;
  };
  const amendment = (saved, changes) => ({order_id:saved.id, revision:saved.revision, changes, reason:'QA stock amendment', idempotency_key:randomUUID()});

  try {
    await check('Stock is unlimited by default, separates stock from daily limits and requires staff to set it', async () => {
      const p = await h.product({name:'QA stock permissions'});
      assert.equal(await available(p), null);
      const payload = {product_id:p.id, remaining:4, revision:0};
      for (const user of [null, ids.customer]) {
        await assert.rejects(api('save_product_stock', payload, user), {code:'42501'});
        await assert.rejects(api('get_product_stock', {}, user), {code:'42501'});
      }
      for (const value of [-1, 1.2, '5', 1000001]) {
        await assert.rejects(api('save_product_stock', {...payload, remaining:value}, ids.staff), /whole number/);
      }
      await inventory(p, later, 2);
      assert.equal((await save(p, 4)).remaining, 4);
      assert.equal(await h.remaining(p, later), 2);
      await assert.rejects(api('quote', checkout(p, later, {items:[item(p,3)]})), /Only 2 units/);
      assert.equal((await api('catalog')).products.find(row=>row.id===p.id).stock_remaining, 4);
      await save(p, null);
      assert.equal(await available(p), null);
      assert.equal((await api('quote', checkout(p, next, {items:[item(p,5)]}))).items[0].quantity, 5);
    })();

    await check('Website variants and direct orders share stock across dates, and the final save checks again', async () => {
      const options = [{id:'flavor',label:'Choose a flavor',required_count:1,choices:[
        {id:'vanilla',label:'Vanilla',surcharge_cents:0,active:true},
        {id:'chocolate',label:'Chocolate',surcharge_cents:0,active:true},
      ]}];
      const p = await h.product({name:'QA shared stock',option_groups:options});
      await inventory(p,later,20);
      await inventory(p,next,20);
      const configured = await save(p,4);
      const lines = [item(p,3,{flavor:{vanilla:1}}), {...item(p,2,{flavor:{chocolate:1}}),product_id:p.id.toUpperCase()}];
      await assert.rejects(api('quote', checkout(p,later,{items:lines})), {code:'TLB02'});
      const website = checkout(p,later,{items:[lines[0]]});
      const pos = {...direct(p,2,next),items:[lines[1]],idempotency_key:randomUUID()};
      pos.expected_quote = await api('pos_quote',pos,ids.staff);
      const saved = await api('create_order',website);
      assert.equal((await api('create_order',website)).id,saved.id);
      assert.equal(await available(p),1);
      assert.equal((await api('pos_bootstrap',{},ids.staff)).item_stock[p.id],1);
      await assert.rejects(api('pos_create_order',pos,ids.staff), {code:'TLB02'});
      await assert.rejects(api('save_product_stock',{product_id:p.id,remaining:4,revision:configured.revision},ids.owner), {code:'TLB03'});
      assert.equal(await available(p),1);
      await db.query("update tlb.orders set payment_deadline=clock_timestamp()-interval '1 second' where id=$1",[saved.id]);
      assert.equal(await available(p),4);
      assert.equal((await order(saved.id)).fulfillment_status,'expired');
      const newPos = await api('pos_create_order',pos,ids.staff);
      assert.equal(await available(p),2);
      await action('cancel_order',newPos,{reason:'QA cancel unpaid direct order'});
      assert.equal(await available(p),4);
    })();

    await check('One owner override covers the exact direct-order date, lead time, daily quantity and stock exceptions', async () => {
      const p = await h.product({name:'QA direct override cakes',lead_days:2,pickup_only:true});
      await inventory(p,today,2);
      await save(p,1);
      const payload = {...direct(p,4,today),method:'delivery',delivery_cents:1500,
        review_overrides:true,idempotency_key:randomUUID()};
      const issues = await issueMap(() => api('pos_quote',payload,ids.owner));
      assert.deepEqual(Object.keys(issues).sort(),['booking_date','daily_'+p.id,'lead_'+p.id,'pickup_only_'+p.id,'stock_'+p.id].sort());
      await assert.rejects(api('pos_quote',{...payload,confirmed_overrides:issues},ids.staff),{code:'42501'});
      await assert.rejects(api('quote',checkout(p,later,{items:[item(p,2)],review_overrides:true,confirmed_overrides:issues}),ids.owner),{code:'TLB02'});
      const incomplete = {...issues};
      delete incomplete['daily_'+p.id];
      await issueMap(() => api('pos_quote',{...payload,confirmed_overrides:incomplete},ids.owner));
      const quote = await api('pos_quote',{...payload,confirmed_overrides:issues},ids.owner);
      assert.equal(quote.fulfillment_date,today);
      await save(p,0);
      const changed = await issueMap(() => api('pos_create_order',{...payload,expected_quote:quote,confirmed_overrides:issues},ids.owner));
      assert.notEqual(changed['stock_'+p.id],issues['stock_'+p.id]);
      const confirmed = {...payload,expected_quote:quote,confirmed_overrides:changed};
      const saved = await api('pos_create_order',confirmed,ids.owner);
      assert.equal((await api('pos_create_order',confirmed,ids.owner)).id,saved.id);
      assert.equal((await get(p)).remaining,-4);
      assert.equal(await available(p),0);
      assert.equal((await api('catalog')).products.find(row=>row.id===p.id).stock_remaining,0);
      assert.equal((await order(saved.id)).history.filter(row=>row.action==='order_override_confirmed').length,1);
      assert.ok(!(await api('get_order',{order_id:saved.id},null,saved.access_token)).history.some(row=>row.action==='order_override_confirmed'));
      await action('cancel_order',saved,{reason:'QA cancel approved exception'});
      assert.equal((await get(p)).remaining,0);
      assert.equal((await api('catalog')).settings.delivery_blocked_dates.includes(today),true);
    })();

    await check('Existing reservations, amendments, payments and stock restoration preserve the balance', async () => {
      const p = await h.product({name:'QA stock corrections'});
      const website = await api('create_order',checkout(p,later,{items:[item(p,3)]}));
      await save(p,2);
      assert.equal(await available(p),2);
      const move = amendment(website,{fulfillment_date:next});
      const moved = await api('edit_order',move,ids.staff);
      assert.equal(await available(p),2);
      const more = amendment(moved,{items:[item(p,6)]});
      await assert.rejects(api('preview_edit_order',more,ids.staff),{code:'TLB02'});
      const issues = await issueMap(() => api('preview_edit_order',{...more,review_overrides:true},ids.owner));
      await assert.rejects(api('edit_order',{...more,review_overrides:true,confirmed_overrides:issues},ids.staff),{code:'TLB02'});
      const revised = await api('edit_order',{...more,review_overrides:true,confirmed_overrides:issues},ids.owner);
      assert.equal((await get(p)).remaining,-1);
      const paid = await action('approve_payment',await h.proof({...revised,access_token:website.access_token}));
      assert.equal((await get(p)).remaining,-1);
      await action('cancel_order',paid,{reason:'QA paid cancellation without restock',restore_stock:false});
      assert.equal((await get(p)).remaining,-1);
      await save(p,4);
      const pos = direct(p,3,next), quote = await api('pos_quote',pos,ids.staff);
      const newOrder = await api('pos_create_order',{...pos,expected_quote:quote,idempotency_key:randomUUID(),
        payment:{method:'gcash',amount_cents:quote.total_cents}},ids.staff);
      assert.equal(await available(p),1);
      const change = {...direct(p,2,later),order_id:newOrder.id,revision:newOrder.revision,idempotency_key:randomUUID()};
      const newQuote = await api('pos_preview_edit',change,ids.staff);
      const edited = await api('pos_update_order',{...change,expected_quote:newQuote},ids.staff);
      assert.equal(edited.payment_status,'paid');
      assert.equal(await available(p),2);
      await action('cancel_order',edited,{reason:'QA return prepared units to stock',restore_stock:true});
      assert.equal(await available(p),4);
    })();

    await check('Stock migration replays without changing orders, balances, or helper privileges', async () => {
      const dir = new URL('../../supabase/migrations/',import.meta.url);
      const name = (await readdir(dir)).find(file=>file.endsWith('_per_item_stock.sql'));
      const snapshot = () => h.scalar(`select jsonb_build_array(
        (select jsonb_agg(to_jsonb(s) order by product_id) from tlb.product_stock s),
        (select jsonb_agg(to_jsonb(o) order by id) from tlb.orders o))`);
      const before = await snapshot();
      await db.exec((await readFile(new URL(name,dir),'utf8')).replace(/\r\n/g,'\n'));
      assert.deepEqual(await snapshot(),before);
      assert.equal(await h.scalar("select has_table_privilege('authenticated','tlb.product_stock','update')"),false);
      assert.equal(await h.scalar("select has_function_privilege('anon','tlb.manage_product_stock(text,jsonb)','execute')"),false);
    })();
  } finally {
    await api('save_settings',{settings:oldSettings},ids.owner);
  }
}
