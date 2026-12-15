set local lock_timeout='2s';
-- Pin the already verified owner mailbox separately from editable shop settings.
-- Future owner/contact changes cannot redirect or silence a payment alert.
create table tlb.payment_alert_recipients (
  owner_id uuid primary key,
  address text not null unique check (btrim(address) <> '')
);
alter table tlb.payment_alert_recipients enable row level security;
revoke all on table tlb.payment_alert_recipients from public, anon, authenticated, service_role;

insert into tlb.payment_alert_recipients(owner_id,address)
select s.user_id,lower(btrim(u.email))
from tlb.staff s join auth.users u on u.id=s.user_id
where s.role='owner' and u.email_confirmed_at is not null and nullif(btrim(u.email),'') is not null
on conflict do nothing;

-- Only include a short suffix of a sufficiently long domestic account number.
-- Never queue a raw method label, account name, note, link or instruction.
create function tlb.payment_alert_suffix(value text) returns text
language sql immutable security invoker set search_path='' as $$
  select case when value ~ '^[0-9 -]+$' and length(translate(value,' -','')) >= 8
    then right(translate(value,' -',''),4) end
$$;

create function tlb.queue_payment_change_alert() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  actor uuid := auth.uid();
  stamp timestamptz := clock_timestamp();
  change_id uuid := gen_random_uuid();
  changes jsonb := '[]';
  prev jsonb; curr jsonb; fields text[]; option_row record;
  url text; worker_token text;
begin
  -- Bootstrap only on a fresh install where no owner existed during migration.
  -- Updates of the singleton settings row serialize concurrent first writes.
  if not exists (select 1 from tlb.payment_alert_recipients) then
    insert into tlb.payment_alert_recipients(owner_id,address)
    select s.user_id,lower(btrim(u.email))
    from tlb.staff s join auth.users u on u.id=s.user_id
    where s.role='owner' and u.email_confirmed_at is not null and nullif(btrim(u.email),'') is not null
    on conflict do nothing;
    if not found then
      if actor is null and not exists (select 1 from tlb.staff where role='owner') then return new; end if;
      raise exception 'A verified owner email is required before payment changes can be saved.';
    end if;
  end if;

  for option_row in
    select a.item as previous,b.item as current_item,a.pos as before_pos,b.pos as after_pos
    from jsonb_array_elements(coalesce(old.data->'payment_options','[]')) with ordinality a(item,pos)
    full join jsonb_array_elements(coalesce(new.data->'payment_options','[]')) with ordinality b(item,pos)
      on a.item->>'id'=b.item->>'id'
    where a.item is distinct from b.item or a.pos is distinct from b.pos
    order by coalesce(b.pos,a.pos)
  loop
    prev:=option_row.previous;
    curr:=option_row.current_item;
    fields:=case when prev is null then array['added']
                 when curr is null then array['removed']
                 else array_remove(array[
                   case when prev->'account_number' is distinct from curr->'account_number' then 'number' end,
                   case when prev->'account_name' is distinct from curr->'account_name' then 'name' end,
                   case when prev->'label' is distinct from curr->'label' then 'label' end,
                   case when prev->'note' is distinct from curr->'note' then 'note' end,
                   case when prev->'enabled' is distinct from curr->'enabled'
                     then case when curr->>'enabled'='true' then 'enabled' else 'disabled' end end,
                   case when option_row.before_pos<>option_row.after_pos then 'position' end
                 ],null) end;
    changes:=changes||jsonb_build_array(jsonb_build_object(
      'position',coalesce(option_row.after_pos,option_row.before_pos),'fields',fields,
      'before',tlb.payment_alert_suffix(prev->>'account_number'),
      'after',tlb.payment_alert_suffix(curr->>'account_number')));
  end loop;

  insert into tlb.outbox(event_key,event_type,to_email,subject,payload)
  select 'payment-settings:'||change_id||':'||r.owner_id,'operational_alert',r.address,
    'Security alert · TLB Kitchen payment details changed',
    jsonb_build_object('event_type','operational_alert','channel','payment_settings',
      'observed_at',stamp,'changes',changes,
      'shared_note',coalesce(old.data->>'payment_note','')<>coalesce(new.data->>'payment_note',''),
      'instructions',coalesce(old.data->>'payment_instructions','')<>coalesce(new.data->>'payment_instructions',''),
      'actor',case when actor=r.owner_id then 'self' when actor is null then 'system' else 'other' end)
  from tlb.payment_alert_recipients r;

  -- pg_net starts only after commit. The existing minutely worker also drains
  -- the durable queue if the immediate request cannot be scheduled or fails.
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null
     and to_regclass('vault.decrypted_secrets') is not null then
    begin
      select max(decrypted_secret) filter(where name='tlb_project_url'),
             max(decrypted_secret) filter(where name='tlb_email_worker_token')
        into url,worker_token from vault.decrypted_secrets
        where name in ('tlb_project_url','tlb_email_worker_token');
      if url ~ '^https://[a-z0-9]+\.supabase\.co/?$' and length(worker_token)>=32 then
        perform net.http_post(url:=rtrim(url,'/')||'/functions/v1/email-worker',
          headers:=jsonb_build_object('Content-Type','application/json','x-worker-token',worker_token),
          body:='{}'::jsonb,timeout_milliseconds:=30000);
      end if;
    exception when others then
      raise warning 'Payment alert queued for scheduled email delivery.';
    end;
  end if;
  return new;
end;
$$;
revoke all on function tlb.payment_alert_suffix(text),tlb.queue_payment_change_alert()
  from public, anon, authenticated, service_role;

create trigger payment_settings_alert after update of data on tlb.settings
for each row when (
  old.data->'payment_options' is distinct from new.data->'payment_options'
  or coalesce(old.data->>'payment_note','')<>coalesce(new.data->>'payment_note','')
  or coalesce(old.data->>'payment_instructions','')<>coalesce(new.data->>'payment_instructions','')
) execute function tlb.queue_payment_change_alert();
