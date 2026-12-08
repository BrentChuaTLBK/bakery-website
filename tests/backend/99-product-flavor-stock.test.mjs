import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';

const names = ['Original','BBQ','Cheese','Sour Cream','Chili BBQ','White Cheddar','Sweet Corn'];
const flavors = names.map(label=>({id:label.toLowerCase().replaceAll(' ','-'),label,active:true,surcharge_cents:0}));

export default async function ({db,check,state}) {
  const h=state.harness;
  const {api,ids,item,checkout,product,action,proof,order}=h;
  const date=await h.day(14), next=await h.day(15);
  const fixture=required_count=>product({name:'QA nori flavor stock',option_groups:[
    {id:'flavor',label:'Choose your flavor',required_count,choices:flavors},
  ]});
  const row=async(p,choice)=>(await api('get_product_stock',{include_flavors:true},ids.staff)).flavors
    .find(f=>f.product_id===p.id&&f.choice_id===choice);
  const setting=(p,choice,remaining,current)=>({
    product_id:p.id,group_id:'flavor',choice_id:choice,remaining,revision:current.revision,used:current.used,
  });
  const save=async(p,choice,remaining)=>api('save_product_flavor_stock',setting(p,choice,remaining,await row(p,choice)),ids.staff);
  const stock=async p=>(await api('product_flavor_stock_available',{product_id:p.id})).flavor_stock.flavor??{};
  const line=(p,choice,qty=1,portion=1)=>item(p,qty,{flavor:{[choice]:portion}});
  const pickup=(p,choice,qty=1,when=date)=>checkout(p,when,{items:[line(p,choice,qty)]});
  const direct=(p,choice,qty=1)=>({source:'direct_message',method:'pickup',fulfillment_date:next,buyer:{},
    items:[line(p,choice,qty)],discount:{kind:'none'},email_notifications:false,idempotency_key:randomUUID()});

  await check('Each flavor starts unlimited and can be adjusted independently by staff',async()=>{
    const p=await fixture(1);
    assert.equal((await api('get_product_stock',{include_flavors:true},ids.staff)).flavors.filter(f=>f.product_id===p.id).length,7);
    assert.ok(Array.isArray(await api('get_product_stock',{},ids.staff)));
    const blank=await row(p,'bbq');
    assert.equal(blank.remaining,null);
    const input=setting(p,'bbq',4,blank);
    for (const user of [null,ids.customer]) {
      await assert.rejects(api('get_product_stock',{include_flavors:true},user),{code:'42501'});
      await assert.rejects(api('save_product_flavor_stock',input,user),{code:'42501'});
    }
    assert.equal(await h.scalar("select has_table_privilege('authenticated','tlb.product_flavor_stock','update')"),false);
    assert.equal(await h.scalar("select has_function_privilege('anon','tlb.save_product_flavor_stock(jsonb)','execute')"),false);
    await assert.rejects(api('save_product_flavor_stock',{...input,choice_id:'unknown'},ids.staff),/no longer exists/);
    await assert.rejects(api('save_product_flavor_stock',{...input,remaining:2.5},ids.staff),/whole number/);
    await save(p,'bbq',4);
    await save(p,'cheese',0);
    assert.deepEqual(await stock(p),{bbq:4,cheese:0});
    assert.deepEqual((await api('catalog')).products.find(pr=>pr.id===p.id).flavor_stock,{flavor:{bbq:4,cheese:0}});
    await assert.rejects(api('quote',pickup(p,'cheese')),{code:'TLB02'});
    await api('quote',pickup(p,'original',12));
    await save(p,'bbq',null);
    assert.deepEqual(await stock(p),{cheese:0});
  })();

  await check('Flavor and product caps both apply to split lines and across website and POS dates',async()=>{
    const p=await fixture(1);
    await save(p,'bbq',4);
    await api('save_product_stock',{product_id:p.id,revision:0,remaining:5},ids.staff);
    const lines=[line(p,'bbq',3),{...line(p,'bbq',2),product_id:p.id.toUpperCase()}];
    await assert.rejects(api('quote',checkout(p,date,{items:lines})),{code:'TLB02'});
    const pos=direct(p,'bbq',2);
    pos.expected_quote=await api('pos_quote',pos,ids.staff);
    const web=pickup(p,'bbq',3);
    const submitted=await api('create_order',web);
    assert.equal((await api('create_order',web)).id,submitted.id);
    assert.equal((await stock(p)).bbq,1);
    await assert.rejects(api('pos_create_order',pos,ids.staff),{code:'TLB02'});
    await assert.rejects(api('quote',pickup(p,'original',3)),{code:'TLB02'});
    await db.query("update tlb.orders set payment_deadline=clock_timestamp()-interval '1 minute' where id=$1",[submitted.id]);
    assert.equal((await stock(p)).bbq,4);
    assert.equal((await order(submitted.id)).fulfillment_status,'expired');
    const saved=await api('pos_create_order',pos,ids.staff);
    assert.equal((await stock(p)).bbq,2);
    await action('cancel_order',saved,{reason:'QA cancel POS order'});
    assert.equal((await stock(p)).bbq,4);
  })();

  await check('Per-unit option counts scale with quantity, and historical orders stay editable',async()=>{
    const p=await fixture(2);
    const before=await row(p,'bbq');
    const selection=checkout(p,date,{items:[line(p,'bbq',2,2)]});
    const saved=await api('create_order',selection);
    await assert.rejects(api('save_product_flavor_stock',setting(p,'bbq',1,before),ids.staff),{code:'TLB03'});
    await save(p,'bbq',0);
    await save(p,'cheese',4);
    const edit={order_id:saved.id,revision:saved.revision,reason:'QA change flavor',
      changes:{items:[line(p,'cheese',2,2)]},idempotency_key:randomUUID()};
    await api('preview_edit_order',{...edit,changes:{fulfillment_date:next}},ids.staff);
    const updated=await api('edit_order',edit,ids.staff);
    assert.deepEqual(await stock(p),{bbq:4,cheese:0});
    const paid=await action('approve_payment',await proof({...updated,access_token:saved.access_token}));
    assert.equal((await stock(p)).cheese,0);
    await h.refund(paid,{restore_stock:true});
    assert.equal((await stock(p)).cheese,4);
  })();

  await check('The owner can approve a flavor shortage and the product shortage in one confirmation',async()=>{
    const p=await fixture(1);
    await save(p,'bbq',0);
    await api('save_product_stock',{product_id:p.id,remaining:0,revision:0},ids.staff);
    const pos={...direct(p,'bbq',2),review_overrides:true};
    let issues;
    await assert.rejects(api('pos_quote',pos,ids.owner),error=>{
      if(error.code!=='TLB04')return false;
      issues=JSON.parse(error.message);
      return true;
    });
    assert.equal(Object.keys(issues).length,2);
    assert.ok(Object.values(issues).some(issue=>issue.includes('BBQ has 0 in stock')));
    const confirmed={...pos,confirmed_overrides:issues};
    await assert.rejects(api('pos_quote',confirmed,ids.staff),{code:'TLB02'});
    await assert.rejects(api('quote',{...pickup(p,'bbq',2),review_overrides:true,confirmed_overrides:issues},ids.owner),{code:'TLB02'});
    const expected_quote=await api('pos_quote',confirmed,ids.owner);
    const saved=await api('pos_create_order',{...confirmed,expected_quote},ids.owner);
    assert.equal((await row(p,'bbq')).remaining,-2);
    assert.equal((await stock(p)).bbq,0);
    assert.equal((await order(saved.id)).history.filter(entry=>entry.action==='order_override_confirmed').length,1);
    await action('cancel_order',saved,{reason:'QA release approved shortage'});
    assert.equal((await row(p,'bbq')).remaining,0);
  })();

  await check('Duo packs reserve both selections per pack and leave the single-pouch stock independent',async()=>{
    const duo=await fixture(2), single=await fixture(1);
    await save(duo,'bbq',4);
    await save(duo,'cheese',1);
    await save(single,'bbq',2);
    const mix=quantity=>checkout(duo,date,{items:[item(duo,quantity,{flavor:{bbq:1,cheese:1}})]});
    await assert.rejects(api('create_order',mix(2)),error=>error.code==='TLB02'&&error.message.includes('Cheese'));
    assert.deepEqual(await stock(duo),{bbq:4,cheese:1});
    const saved=await api('create_order',mix(1));
    assert.deepEqual(await stock(duo),{bbq:3,cheese:0});
    assert.deepEqual(await stock(single),{bbq:2});
    await action('cancel_order',saved,{reason:'QA release both flavors'});
    await api('create_order',checkout(duo,next,{items:[line(duo,'bbq',2,2)]}));
    assert.deepEqual(await stock(duo),{bbq:0,cheese:1});
    assert.deepEqual(await stock(single),{bbq:2});
  })();

  await check('Replaying the flavor migration preserves historical orders and configured flavor balances',async()=>{
    const snapshot=()=>h.scalar(`select jsonb_build_array(
      (select jsonb_agg(to_jsonb(o) order by id) from tlb.orders o),
      (select jsonb_agg(to_jsonb(f) order by product_id,group_id,choice_id) from tlb.product_flavor_stock f))`);
    const dir=new URL('../../supabase/migrations/',import.meta.url);
    const name=(await readdir(dir)).find(file=>file.endsWith('_per_flavor_stock.sql'));
    const before=await snapshot();
    await db.exec((await readFile(new URL(name,dir),'utf8')).replace(/\r\n/g,'\n'));
    assert.deepEqual(await snapshot(),before);
  })();
}
