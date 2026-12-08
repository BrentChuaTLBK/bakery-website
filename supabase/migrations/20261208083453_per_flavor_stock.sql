begin;
set local lock_timeout = '3s';

-- A saved capacity includes units already allocated when the count was entered.
-- Regular website and direct POS allocations are the ledger, so replacements,
-- expiry, refunds and historical orders need no separate stock writes.
create table if not exists tlb.product_flavor_stock (
  product_id uuid not null references tlb.products(id) on delete cascade,
  group_id text not null,
  choice_id text not null,
  capacity bigint check (capacity >= 0),
  revision bigint not null default 1,
  primary key (product_id, group_id, choice_id)
);
alter table tlb.product_flavor_stock enable row level security;
revoke all on tlb.product_flavor_stock from public, anon, authenticated, service_role;

create or replace function tlb.flavor_item_counts(p_items jsonb)
returns table (product_id uuid, group_id text, choice_id text, quantity bigint)
language sql immutable security invoker set search_path = '' as $function$
  select nullif(line->>'product_id','')::uuid, opt.key, choice.key,
    sum((line->>'quantity')::bigint * choice.value::bigint)::bigint
  from jsonb_array_elements(case when jsonb_typeof(p_items)='array' then p_items else '[]' end) line
  cross join lateral jsonb_each(case when jsonb_typeof(line->'selections')='object' then line->'selections' else '{}' end) opt
  cross join lateral jsonb_each_text(case when jsonb_typeof(opt.value)='object' then opt.value else '{}' end) choice
  where nullif(line->>'product_id','') is not null and choice.value::bigint > 0
  group by 1,2,3
$function$;

create or replace function tlb.flavor_stock_rows(p_products uuid[], p_original uuid, p_include_unlimited boolean)
returns table (product_id uuid, group_id text, choice_id text, product_name text, choice_name text,
  remaining bigint, revision bigint, used bigint, reserved_by_order bigint)
language sql stable security invoker set search_path = '' as $function$
  with tracked_products as materialized (
    select p.id,p.data from tlb.products p
    where (p_products is null or p.id=any(p_products))
      and (p_include_unlimited or exists (
        select 1 from tlb.product_flavor_stock s where s.product_id=p.id and s.capacity is not null
      ))
  ), choices as materialized (
    select p.id as product_id, opt->>'id' as group_id, c->>'id' as choice_id,
      p.data->>'name' as product_name, c->>'label' as choice_name, s.capacity, coalesce(s.revision,0) as revision
    from tracked_products p
    cross join lateral jsonb_array_elements(coalesce(nullif(p.data->'option_groups','null'::jsonb),'[]')) opt
    cross join lateral jsonb_array_elements(opt->'choices') c
    left join tlb.product_flavor_stock s on s.product_id=p.id and s.group_id=opt->>'id' and s.choice_id=c->>'id'
    where p_include_unlimited or (s.capacity is not null and coalesce((c->>'active')::boolean,true))
  ), usage as (
    select a.product_id, f.group_id, f.choice_id, sum(f.quantity)::bigint as used,
      sum(f.quantity) filter (where a.order_id=p_original)::bigint as reserved_by_order
    from (select distinct c.product_id from choices c) tracked
    join tlb.allocations a using (product_id)
    join tlb.orders o on o.id=a.order_id
    cross join lateral tlb.flavor_item_counts(o.data->'items') f
    where f.product_id=a.product_id
    group by a.product_id,f.group_id,f.choice_id
  )
  select c.product_id,c.group_id,c.choice_id,c.product_name,c.choice_name,
    c.capacity-coalesce(u.used,0),c.revision,coalesce(u.used,0),coalesce(u.reserved_by_order,0)
  from choices c left join usage u using (product_id,group_id,choice_id)
$function$;

create or replace function tlb.flavor_stock_map(p_products uuid[])
returns jsonb language sql stable security invoker set search_path = '' as $function$
  select coalesce(jsonb_object_agg(product_id, groups),'{}') from (
    select product_id,jsonb_object_agg(group_id,choices) as groups from (
      select product_id,group_id,jsonb_object_agg(choice_id,greatest(remaining,0)) as choices
      from tlb.flavor_stock_rows(p_products,null,false)
      group by product_id,group_id
    ) choices_by_group
    group by product_id
  ) groups_by_product
$function$;

create or replace function tlb.save_product_flavor_stock(p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $function$
declare
  product uuid;
  group_key text := p_payload->>'group_id';
  choice_key text := p_payload->>'choice_id';
  balance bigint;
  current_stock record;
  saved_revision bigint;
begin
  perform tlb.assert_staff(auth.uid());
  product:=(p_payload->>'product_id')::uuid;
  perform tlb.require(p_payload ? 'remaining' and (p_payload->'remaining'='null'::jsonb or
    (jsonb_typeof(p_payload->'remaining')='number' and p_payload->>'remaining' ~ '^[0-9]{1,7}$')),
    'Enter a whole number from 0 to 1,000,000 or choose No limit.');
  balance:=(p_payload->>'remaining')::bigint;
  perform tlb.require(balance is null or balance<=1000000,'Enter a whole number from 0 to 1,000,000 or choose No limit.');
  perform tlb.require(jsonb_typeof(p_payload->'revision')='number' and p_payload->>'revision' ~ '^[0-9]{1,18}$'
    and jsonb_typeof(p_payload->'used')='number' and p_payload->>'used' ~ '^[0-9]{1,18}$','Refresh stock before saving.');

  -- The shop gateway holds the same transaction lock as checkout and edits.
  -- Checking allocated units catches sales during an edit, including the first
  -- time a limit is set for an otherwise unlimited flavor.
  select f.* into current_stock from tlb.flavor_stock_rows(array[product],null,true) f
  where f.group_id=group_key and f.choice_id=choice_key;
  perform tlb.require(found,'This flavor no longer exists. Refresh Stock.');
  if current_stock.revision<>(p_payload->>'revision')::bigint or current_stock.used<>(p_payload->>'used')::bigint then
    raise exception 'Flavor stock changed while you were editing. Refresh stock and check the current count before saving.'
      using errcode='TLB03';
  end if;
  saved_revision:=current_stock.revision;
  if current_stock.remaining is distinct from balance then
    insert into tlb.product_flavor_stock as s (product_id,group_id,choice_id,capacity)
    values (product,group_key,choice_key,balance+current_stock.used)
    on conflict (product_id,group_id,choice_id)
    do update set capacity=excluded.capacity,revision=s.revision+1
    returning revision into saved_revision;
  end if;
  return jsonb_build_object('product_id',product,'group_id',group_key,'choice_id',choice_key,
    'remaining',balance,'revision',saved_revision,'used',current_stock.used);
end;
$function$;

create or replace function tlb.flavor_stock_issues(p_items jsonb,p_original uuid,p_review boolean,p_issues jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $function$
declare
  shortage record;
  issues jsonb := p_issues;
begin
  for shortage in
    with wanted as materialized (select * from tlb.flavor_item_counts(p_items))
    select f.*,w.quantity-f.reserved_by_order as needed
    from tlb.flavor_stock_rows(array(select distinct product_id from wanted),p_original,false) f
    join wanted w using (product_id,group_id,choice_id)
    where w.quantity-f.reserved_by_order>greatest(f.remaining,0)
    order by f.product_id,f.group_id,f.choice_id
  loop
    issues:=tlb.order_override_issue(issues,p_review,
      'flavor_'||jsonb_build_array(shortage.product_id,shortage.group_id,shortage.choice_id)::text,
      format('%s · %s has %s in stock. This order needs %s more.',
        shortage.product_name,shortage.choice_name,greatest(shortage.remaining,0),shortage.needed));
  end loop;
  return issues;
end;
$function$;

revoke all on function tlb.flavor_item_counts(jsonb),tlb.flavor_stock_rows(uuid[],uuid,boolean),
  tlb.flavor_stock_map(uuid[]),tlb.save_product_flavor_stock(jsonb),tlb.flavor_stock_issues(jsonb,uuid,boolean,jsonb)
from public, anon, authenticated, service_role;

-- Extend the installed gateways. Existing stock actions and their response
-- shapes remain available to older storefront and staff tabs.
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$ if p_action='catalog' then$old$,
     $new$ if p_action='get_product_stock' and p_payload->'include_flavors'='true'::jsonb then
  perform tlb.assert_staff(u);
  return jsonb_build_object('products',tlb.manage_product_stock(p_action,p_payload),
    'flavors',(select coalesce(jsonb_agg(to_jsonb(f)-'reserved_by_order'), '[]') from tlb.flavor_stock_rows(null,null,true) f));
 elsif p_action='save_product_flavor_stock' then
  return tlb.save_product_flavor_stock(p_payload);
 elsif p_action='product_flavor_stock_available' then
  select jsonb_build_object('stock_remaining',case when st.remaining is not null then greatest(st.remaining,0) end,
    'flavor_stock',coalesce(tlb.flavor_stock_map(array[p.id])->p.id::text,'{}')) into result
  from tlb.products p left join tlb.product_stock st on st.product_id=p.id
  where p.id=(p_payload->>'product_id')::uuid and coalesce((p.data->>'active')::boolean,false);
  perform tlb.require(found,'This product is no longer available.');
  return result;
 end if;
 if p_action='catalog' then$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$  return jsonb_build_object('shop_feature',$old$,
     $new$  row_data:=tlb.flavor_stock_map(null);
  select coalesce(jsonb_agg(p.value||jsonb_build_object('flavor_stock',coalesce(row_data->(p.value->>'id'),'{}')) order by p.ordinality),'[]') into result
  from jsonb_array_elements(result) with ordinality p;
  return jsonb_build_object('shop_feature',$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$ perform tlb.require_order_override(restrictions,p_payload->'confirmed_overrides');$old$,
     $new$ restrictions:=tlb.flavor_stock_issues(items,p_original,review_overrides,restrictions);
 perform tlb.require_order_override(restrictions,p_payload->'confirmed_overrides');$new$),
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$ perform tlb.require_order_override(restrictions,p_payload->'confirmed_overrides');$old$,
     $new$ if channel='direct_message' then
  restrictions:=tlb.flavor_stock_issues(items,p_original,review_overrides,restrictions);
 end if;
 perform tlb.require_order_override(restrictions,p_payload->'confirmed_overrides');$new$)
  ) as patches(target,before_text,after_text)
  loop
    definition:=replace(pg_get_functiondef(patch.target),E'\r\n',E'\n');
    if strpos(definition,patch.after_text)>0 then continue; end if;
    perform tlb.require(length(definition)-length(replace(definition,patch.before_text,''))=length(patch.before_text),
      'Unexpected flavor stock migration entry point in '||patch.target::text);
    execute replace(definition,patch.before_text,patch.after_text);
  end loop;
end;
$migration$;

commit;
