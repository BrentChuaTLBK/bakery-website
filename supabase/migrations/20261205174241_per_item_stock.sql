begin;
set local lock_timeout = '3s';

-- Current units available to sell across fulfillment dates. A missing row or
-- null balance means unlimited. A confirmed override can leave a deficit.
create table if not exists tlb.product_stock (
  product_id uuid primary key references tlb.products(id) on delete cascade,
  remaining bigint,
  revision bigint not null default 1
);
alter table tlb.product_stock enable row level security;
revoke all on tlb.product_stock from public, anon, authenticated, service_role;

create or replace function tlb.adjust_allocated_stock()
returns trigger language plpgsql security invoker set search_path = '' as $function$
declare
  product uuid;
  delta bigint;
begin
  -- Order amendments replace allocations. Both sides of a replacement are
  -- in the same transaction. Approval changes only the allocation state.
  if tg_op = 'INSERT' then
    product := new.product_id;
    delta := -new.quantity;
  elsif tg_op = 'DELETE' then
    product := old.product_id;
    delta := old.quantity;
  else
    product := new.product_id;
    delta := old.quantity - new.quantity;
  end if;
  update tlb.product_stock
  set remaining = remaining + delta, revision = revision + 1
  where product_id = product and remaining is not null and delta <> 0;
  return null;
end;
$function$;
revoke all on function tlb.adjust_allocated_stock() from public, anon, authenticated, service_role;

create or replace trigger adjust_allocated_stock
after insert or delete or update of quantity on tlb.allocations
for each row execute function tlb.adjust_allocated_stock();

create or replace function tlb.product_stock_issue(p_product uuid, p_name text, p_quantity bigint, p_order uuid)
returns text language plpgsql stable security invoker set search_path = '' as $function$
declare
  remaining bigint;
  previously_reserved bigint;
begin
  select s.remaining into remaining from tlb.product_stock s where s.product_id = p_product;
  if remaining is null then return null; end if;
  select coalesce(sum(a.quantity), 0) into previously_reserved
  from tlb.allocations a where a.order_id = p_order and a.product_id = p_product;
  if p_quantity > greatest(remaining, 0) + previously_reserved then
    return format('%s has %s in stock. This order needs %s more.',
      p_name, greatest(remaining, 0), p_quantity - previously_reserved);
  end if;
  return null;
end;
$function$;
revoke all on function tlb.product_stock_issue(uuid,text,bigint,uuid) from public, anon, authenticated, service_role;

create or replace function tlb.order_override_issue(p_issues jsonb, p_review boolean, p_key text, p_message text)
returns jsonb language plpgsql immutable security invoker set search_path = '' as $function$
begin
  if p_message is null then return p_issues; end if;
  if p_review is distinct from true then raise exception '%', p_message using errcode = 'TLB02'; end if;
  return p_issues || jsonb_build_object(p_key, p_message);
end;
$function$;

create or replace function tlb.require_order_override(p_issues jsonb, p_approved jsonb)
returns void language plpgsql immutable security invoker set search_path = '' as $function$
begin
  if p_issues <> '{}'::jsonb and (p_issues <@ p_approved) is distinct from true then
    raise exception using errcode = 'TLB04', message = p_issues::text;
  end if;
end;
$function$;
revoke all on function tlb.order_override_issue(jsonb,boolean,text,text), tlb.require_order_override(jsonb,jsonb)
from public, anon, authenticated, service_role;

create or replace function tlb.manage_product_stock(p_action text, p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $function$
declare
  product uuid;
  expected bigint;
  balance bigint;
  saved tlb.product_stock;
begin
  -- The shop API holds the same transaction lock as checkout and amendments.
  perform tlb.assert_staff(auth.uid());
  if p_action = 'get_product_stock' then
    return coalesce((select jsonb_agg(to_jsonb(s) order by s.product_id) from tlb.product_stock s), '[]'::jsonb);
  end if;
  perform tlb.require(p_action = 'save_product_stock', 'Unknown stock action.');
  product := (p_payload->>'product_id')::uuid;
  perform tlb.require(exists(select 1 from tlb.products where id = product), 'Product not found. Refresh Stock.');
  perform tlb.require(p_payload ? 'remaining' and (
    p_payload->'remaining' = 'null'::jsonb or
    (jsonb_typeof(p_payload->'remaining') = 'number' and p_payload->>'remaining' ~ '^[0-9]{1,7}$')
  ), 'Enter a whole number from 0 to 1,000,000 or choose No limit.');
  balance := (p_payload->>'remaining')::bigint;
  perform tlb.require(balance is null or balance <= 1000000, 'Enter a whole number from 0 to 1,000,000 or choose No limit.');
  perform tlb.require(jsonb_typeof(p_payload->'revision') = 'number' and (p_payload->>'revision') ~ '^[0-9]{1,18}$', 'Refresh stock before saving.');
  expected := (p_payload->>'revision')::bigint;
  select * into saved from tlb.product_stock where product_id = product for update;
  if coalesce(saved.revision, 0) <> expected then
    raise exception 'Stock changed while you were editing. Refresh stock and check the current count before saving.'
      using errcode = 'TLB03';
  end if;
  if saved.remaining is not distinct from balance then
    return jsonb_build_object('product_id', product, 'remaining', balance, 'revision', expected);
  end if;
  insert into tlb.product_stock as s (product_id, remaining)
  values (product, balance)
  on conflict (product_id) do update set remaining = excluded.remaining, revision = s.revision + 1
  returning * into saved;
  return to_jsonb(saved);
end;
$function$;
revoke all on function tlb.manage_product_stock(text,jsonb) from public, anon, authenticated, service_role;

-- Patch the installed entry points so unrelated ordering features and any
-- earlier migrations keep their existing definitions and grants.
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$p.data||jsonb_build_object('id',p.id) order by case when c.id is null$old$,
     $new$p.data||jsonb_build_object('id',p.id,'stock_remaining',case when st.remaining is not null then greatest(st.remaining,0) end) order by case when c.id is null$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$left join tlb.categories c on c.id::text=p.data->>'category_id' where coalesce((p.data->>'active')::boolean,false);$old$,
     $new$left join tlb.categories c on c.id::text=p.data->>'category_id' left join tlb.product_stock st on st.product_id=p.id where coalesce((p.data->>'active')::boolean,false);$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$ elsif p_action='quote' then
  return tlb.calculate_quote(p_payload,u);$old$,
     $new$ elsif p_action='product_stock_available' then
  select jsonb_build_object('stock_remaining',case when st.remaining is not null then greatest(st.remaining,0) end) into result
  from tlb.products p left join tlb.product_stock st on st.product_id=p.id
  where p.id=(p_payload->>'product_id')::uuid and coalesce((p.data->>'active')::boolean,false);
  perform tlb.require(found,'This product is no longer available.');
  return result;
 elsif p_action='quote' then
  return tlb.calculate_quote(p_payload,u);$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$ elsif p_action='save_inventory' then$old$,
     $new$ elsif p_action in ('get_product_stock','save_product_stock') then
  return tlb.manage_product_stock(p_action,p_payload);
 elsif p_action='save_inventory' then$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$q:=tlb.calculate_quote(merged || jsonb_build_object('confirmed_delivery_date',p_payload->'confirmed_delivery_date'),o.user_id,oid,true);$old$,
     $new$row_data:=merged;
   merged:=merged||jsonb_build_object('review_overrides',p_payload->'review_overrides','confirmed_overrides',p_payload->'confirmed_overrides');
   q:=tlb.calculate_quote(merged || jsonb_build_object('confirmed_delivery_date',p_payload->'confirmed_delivery_date'),o.user_id,oid,true);
   merged:=row_data;$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$if not same_ops then delete from tlb.allocations where order_id=oid; perform tlb.allocate_order(oid); perform tlb.sync_promo(oid); end if;$old$,
     $new$if not same_ops then
   delete from tlb.allocations where order_id=oid;
   perform tlb.allocate_order(oid);
   perform tlb.sync_promo(oid);
   if role_name='owner' and p_payload->'review_overrides'='true'::jsonb and jsonb_typeof(p_payload->'confirmed_overrides')='object' then
    perform tlb.audit(oid,u,'order_override_confirmed',reason,null,p_payload->'confirmed_overrides',true);
   end if;
  end if;$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$declare
 -- TLB_DELIVERY_OPTIONS_V1$old$,
     $new$declare
 review_overrides boolean := p_admin and p_original is not null and p_payload->'review_overrides' is not distinct from 'true'::jsonb
   and tlb.role_for(auth.uid()) is not distinct from 'owner';
 restrictions jsonb := '{}'::jsonb;
 -- TLB_DELIVERY_OPTIONS_V1$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$ if p_admin and changed_date and method='delivery' then$old$,
     $new$ if review_overrides and changed_date then
  if not tlb.date_supported(ful,method,s) then
   restrictions:=jsonb_build_object('booking_date',format('%s bookings are closed on %s.',initcap(method),to_char(ful,'Mon FMDD, YYYY')));
  end if;
 elsif p_admin and changed_date and method='delivery' then$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$where value->>'product_id'=v_product_id::text;
  select coalesce(sum(quantity),0)::integer into existing_qty$old$,
     $new$where (value->>'product_id')::uuid=v_product_id;
  select coalesce(sum(quantity),0)::integer into existing_qty$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$  if require_item then
   -- TLB_DAILY_LIMITS_V1: absence/null is unlimited; explicit closures still apply.
   perform tlb.require(not exists(select 1 from tlb.inventory i where i.product_id=v_product_id and date=ful and not available),(p->>'name')||' is unavailable on '||ful::text||'.');
   stock:=tlb.capacity_remaining(v_product_id,ful,p_original);
   perform tlb.require(stock is null or stock>=requested,'Only '||coalesce(stock,0)::text||' units of '||(p->>'name')||' remain on '||ful::text||'.');
  end if;$old$,
     $new$  restrictions:=tlb.order_override_issue(restrictions,review_overrides,'stock_'||v_product_id,
   tlb.product_stock_issue(v_product_id,p->>'name',requested,p_original));
  if require_item and review_overrides then
   if exists(select 1 from tlb.inventory i where i.product_id=v_product_id and date=ful and not available) then
    restrictions:=tlb.order_override_issue(restrictions,review_overrides,'unavailable_'||v_product_id,(p->>'name')||' is unavailable on '||ful::text||'.');
   end if;
   stock:=tlb.capacity_remaining(v_product_id,ful,p_original);
   if stock is not null and stock<requested then
    restrictions:=tlb.order_override_issue(restrictions,review_overrides,'daily_'||v_product_id,
      format('Only %s units of %s remain in the daily quantity for %s. This order needs %s.',greatest(stock,0),p->>'name',to_char(ful,'Mon FMDD, YYYY'),requested));
   end if;
  elsif require_item then
   -- TLB_DAILY_LIMITS_V1: absence/null is unlimited; explicit closures still apply.
   perform tlb.require(not exists(select 1 from tlb.inventory i where i.product_id=v_product_id and date=ful and not available),(p->>'name')||' is unavailable on '||ful::text||'.');
   stock:=tlb.capacity_remaining(v_product_id,ful,p_original);
   perform tlb.require(stock is null or stock>=requested,'Only '||coalesce(stock,0)::text||' units of '||(p->>'name')||' remain on '||ful::text||'.');
  end if;$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$ perform tlb.require(subtotal<=1000000000,'Order subtotal exceeds the supported amount.');$old$,
     $new$ perform tlb.require_order_override(restrictions,p_payload->'confirmed_overrides');
 perform tlb.require(subtotal<=1000000000,'Order subtotal exceeds the supported amount.');$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$ earliest date; requested bigint; remaining bigint; v_product_id uuid; existing tlb.orders;$old$,
     $new$ earliest date; requested bigint; remaining bigint; v_product_id uuid; existing tlb.orders;
 review_overrides boolean := channel='direct_message' and p_payload->'review_overrides' is not distinct from 'true'::jsonb
   and tlb.role_for(p_user) is not distinct from 'owner';
 restrictions jsonb := '{}'::jsonb;$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$  if override_dates then
   perform tlb.assert_staff(p_user,true);$old$,
     $new$  if review_overrides then
   perform tlb.require(length(trim(coalesce(p_payload->>'override_reason','')))<=500,'Override reason must be at most 500 characters.');
   if not tlb.date_supported(day,method,settings) then
    restrictions:=jsonb_build_object('booking_date',format('%s bookings are closed on %s.',initcap(method),to_char(day,'Mon FMDD, YYYY')));
   end if;
  elsif override_dates then
   perform tlb.assert_staff(p_user,true);$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$    if not override_dates then
     earliest:=tlb.earliest_lead_date(clock_timestamp(),coalesce((product->>'lead_days')::integer,0),settings);
     if day=today then
      perform tlb.require(coalesce((product->>'lead_days')::integer,0)=0 and coalesce((product->>'allow_same_day')::boolean,false) and tlb.is_production(today,settings),'This product needs an owner override for same-day fulfillment.');
      perform tlb.require(nullif(settings->>'cutoff_time','') is null or (clock_timestamp() at time zone 'Asia/Manila')::time<(settings->>'cutoff_time')::time,'The same-day cutoff has passed. An owner date override is required.');
     else perform tlb.require(day>=earliest,'This product needs more production time. Earliest lead-time date: '||earliest::text); end if;
    end if;$old$,
     $new$    if review_overrides and method='delivery' and coalesce((product->>'pickup_only')::boolean,false) then
     restrictions:=tlb.order_override_issue(restrictions,true,'pickup_only_'||v_product_id,
       format('%s is listed as pickup only. This order is set for delivery.',product->>'name'));
    end if;
    if review_overrides or not override_dates then
     if day=today then
      if not (coalesce((product->>'lead_days')::integer,0)=0 and coalesce((product->>'allow_same_day')::boolean,false) and tlb.is_production(today,settings)) then
       restrictions:=tlb.order_override_issue(restrictions,review_overrides,'lead_'||v_product_id,(product->>'name')||' needs an owner override for same-day fulfillment.');
      end if;
      if nullif(settings->>'cutoff_time','') is not null and (clock_timestamp() at time zone 'Asia/Manila')::time >= (settings->>'cutoff_time')::time then
       restrictions:=tlb.order_override_issue(restrictions,review_overrides,'cutoff','The same-day cutoff has passed. An owner date override is required.');
      end if;
     else
      earliest:=tlb.earliest_lead_date(clock_timestamp(),coalesce((product->>'lead_days')::integer,0),settings);
      if day<earliest then
       restrictions:=tlb.order_override_issue(restrictions,review_overrides,'lead_'||v_product_id,
        format('%s needs more production time. Earliest date is %s.',product->>'name',to_char(earliest,'Mon FMDD, YYYY')));
      end if;
     end if;
    end if;$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$    perform tlb.require(not exists(select 1 from tlb.inventory i where i.product_id=v_product_id and i.date=day and not i.available),'This product is unavailable on that date.');
    remaining:=tlb.capacity_remaining(v_product_id,day,p_original);$old$,
     $new$    if exists(select 1 from tlb.inventory i where i.product_id=v_product_id and i.date=day and not i.available) then
     restrictions:=tlb.order_override_issue(restrictions,review_overrides,'unavailable_'||v_product_id,(product->>'name')||' is unavailable on that date.');
    end if;
    remaining:=tlb.capacity_remaining(v_product_id,day,p_original);
    if remaining is not null and requested>remaining then
     restrictions:=tlb.order_override_issue(restrictions,review_overrides,'daily_'||v_product_id,
      format('Not enough stock for %s on %s. The daily quantity has %s left and this order needs %s.',product->>'name',to_char(day,'Mon FMDD, YYYY'),greatest(remaining,0),requested));
    end if;
    restrictions:=tlb.order_override_issue(restrictions,review_overrides,'stock_'||v_product_id,
     tlb.product_stock_issue(v_product_id,product->>'name',requested,p_original));$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$   perform tlb.require(remaining is null or requested<=remaining,'Not enough stock for '||(product->>'name')||'. Refresh quantities and try again.');$old$,
     $new$   if channel='popup' then
    perform tlb.require(remaining is null or requested<=remaining,'Not enough stock for '||(product->>'name')||'. Refresh quantities and try again.');
   end if;$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$ total:=subtotal-discount+delivery;$old$,
     $new$ perform tlb.require_order_override(restrictions,p_payload->'confirmed_overrides');
 total:=subtotal-discount+delivery;$new$),
    ('tlb.pos_api(uuid,text,jsonb)'::regprocedure,
     $old$  return jsonb_build_object('register_config',$old$,
     $new$  return jsonb_build_object('item_stock',(select coalesce(jsonb_object_agg(product_id,greatest(remaining,0)),'{}'::jsonb) from tlb.product_stock where remaining is not null),'register_config',$new$),
    ('tlb.pos_api(uuid,text,jsonb)'::regprocedure,
     $old$  perform tlb.audit(oid,p_user,'pos_order_created',null,null,tlb.order_json(oid,true,false)-'history');$old$,
     $new$  if q->>'source'='direct_message' and tlb.role_for(p_user)='owner' and p_payload->'review_overrides'='true'::jsonb and jsonb_typeof(p_payload->'confirmed_overrides')='object' then
   perform tlb.audit(oid,p_user,'order_override_confirmed',nullif(trim(p_payload->>'override_reason'),''),null,p_payload->'confirmed_overrides',true);
  end if;
  perform tlb.audit(oid,p_user,'pos_order_created',null,null,tlb.order_json(oid,true,false)-'history');$new$),
    ('tlb.pos_edit_api(uuid,text,jsonb)'::regprocedure,
     $old$ perform tlb.audit(o.id,p_user,'pos_order_updated',reason,before_order,tlb.order_json(o.id,true,false)-'history');$old$,
     $new$ if tlb.role_for(p_user)='owner' and p_payload->'review_overrides'='true'::jsonb and jsonb_typeof(p_payload->'confirmed_overrides')='object' then
  perform tlb.audit(o.id,p_user,'order_override_confirmed',nullif(trim(p_payload->>'override_reason'),''),null,p_payload->'confirmed_overrides',true);
 end if;
 perform tlb.audit(o.id,p_user,'pos_order_updated',reason,before_order,tlb.order_json(o.id,true,false)-'history');$new$)
  ) as patches(target, before_text, after_text)
  loop
    definition := replace(pg_get_functiondef(patch.target), E'\r\n', E'\n');
    if strpos(definition, patch.after_text) > 0 then continue; end if;
    perform tlb.require(length(definition)-length(replace(definition, patch.before_text, ''))=length(patch.before_text),
      'Unexpected stock migration entry point in ' || patch.target::text);
    execute replace(definition, patch.before_text, patch.after_text);
  end loop;
end;
$migration$;

commit;
