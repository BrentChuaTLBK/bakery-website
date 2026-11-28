-- A confirmed exception applies to one staff-reviewed delivery date. The
-- public quote path and the owner's separate lead-time override stay independent.
begin;
set local lock_timeout = '3s';

create or replace function tlb.require_delivery_date(p_day date, p_settings jsonb, p_confirmation text)
returns void language plpgsql stable security invoker set search_path = '' as $function$
begin
  if tlb.date_supported(p_day, 'delivery', p_settings) then return; end if;
  if tlb.role_for(auth.uid()) is distinct from 'owner' then
    raise exception 'This fulfillment date is closed to new delivery bookings. An owner can approve it for this order.'
      using errcode = '42501';
  end if;
  if p_confirmation is distinct from p_day::text then
    raise exception 'This fulfillment date is closed to new delivery bookings. Confirm this date to continue.'
      using errcode = 'TLB01';
  end if;
end;
$function$;
revoke all on function tlb.require_delivery_date(date,jsonb,text) from public, anon, authenticated, service_role;

do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('tlb.pos_quote(jsonb,uuid,uuid)'::regprocedure,
     $old$perform tlb.require(tlb.date_supported(day,method,settings),'This fulfillment date is closed. The owner can explicitly override the date.');$old$,
     $new$if method='delivery' then
    perform tlb.require_delivery_date(day,settings,p_payload->>'confirmed_delivery_date');
   else
    perform tlb.require(tlb.date_supported(day,method,settings),'This fulfillment date is closed. The owner can explicitly override the date.');
   end if;$new$),
    ('tlb.calculate_quote(jsonb,uuid,uuid,boolean,timestamptz)'::regprocedure,
     $old$if not p_admin or changed_date then perform tlb.require(tlb.date_supported(ful,method,s),'This fulfillment date is closed to new '||method||' bookings. Choose another date.'); end if;$old$,
     $new$if p_admin and changed_date and method='delivery' then
  perform tlb.require_delivery_date(ful,s,p_payload->>'confirmed_delivery_date');
 elsif not p_admin or changed_date then
  perform tlb.require(tlb.date_supported(ful,method,s),'This fulfillment date is closed to new '||method||' bookings. Choose another date.');
 end if;$new$),
    ('public.shop_api(text,jsonb,text)'::regprocedure,
     $old$q:=tlb.calculate_quote(merged,o.user_id,oid,true);$old$,
     $new$q:=tlb.calculate_quote(merged || jsonb_build_object('confirmed_delivery_date',p_payload->'confirmed_delivery_date'),o.user_id,oid,true);$new$)
  ) as patches(target, previous, replacement) loop
    definition := pg_get_functiondef(patch.target);
    if strpos(replace(definition,E'\r\n',E'\n'),replace(patch.replacement,E'\r\n',E'\n'))>0 then
      continue;
    end if;
    perform tlb.require(length(definition)-length(replace(definition,patch.previous,''))=length(patch.previous),
      'Unexpected delivery-date validation in ' || patch.target::text);
    execute replace(definition,patch.previous,patch.replacement);
  end loop;
end;
$migration$;

commit;
