-- Expenses belong to the batch, independently of its group reservations.
create table tlb.academy_batch_expenses (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references tlb.academy_batches(id),
  spent_on date not null check (isfinite(spent_on)),
  category text not null check (length(btrim(category)) between 1 and 60),
  description text not null check (length(btrim(description)) between 1 and 160),
  amount_cents bigint not null check (amount_cents between 1 and 999999999),
  note text not null default '' check (length(note)<=1000),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  removed_at timestamptz
);
create index academy_batch_expense_dates on tlb.academy_batch_expenses(batch_id,spent_on desc,created_at desc);
alter table tlb.academy_batch_expenses enable row level security;
revoke all on tlb.academy_batch_expenses from public,anon,authenticated,service_role;

create function tlb.academy_batch_expense_action(action text,p jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  batch uuid:=(p->>'batch_id')::uuid;
  target uuid:=(p->>'id')::uuid;
  actor uuid:=auth.uid();
  previous tlb.academy_batch_expenses;
  item tlb.academy_batch_expenses;
begin
  perform tlb.assert_staff(actor,true);
  perform tlb.require(exists(select 1 from tlb.academy_batches where id=batch),'Choose an existing class batch.');
  if action='expenses' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',e.id,'batch_id',e.batch_id,'spent_on',e.spent_on,'category',e.category,
      'description',e.description,'amount_cents',e.amount_cents,'note',e.note,'revision',e.revision
    ) order by e.spent_on desc,e.created_at desc,e.id),'[]'::jsonb)
    from tlb.academy_batch_expenses e where e.batch_id=batch and e.removed_at is null);
  end if;
  perform tlb.require(action in ('save_expense','remove_expense'),'Invalid expense action.');
  if target is not null or action='remove_expense' then
    select * into previous from tlb.academy_batch_expenses
      where id=target and batch_id=batch and removed_at is null for update;
    perform tlb.require(found and previous.revision=(p->>'revision')::int,
      'This expense changed or was removed. Reload the batch and try again.');
  end if;
  if action='remove_expense' then
    update tlb.academy_batch_expenses set removed_at=now(),updated_at=now(),updated_by=actor,revision=revision+1
      where id=target returning * into item;
  else
    perform tlb.require((p->>'amount_cents') ~ '^[1-9][0-9]{0,8}$','Enter a positive expense up to PHP 9,999,999.99.');
    perform tlb.require((p->>'spent_on') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and
      (p->>'spent_on')::date <= (now() at time zone 'Asia/Manila')::date,'Choose today or an earlier expense date.');
    perform tlb.require(length(btrim(p->>'description')) between 1 and 160,'Describe the expense.');
    perform tlb.require(length(btrim(p->>'category')) between 1 and 60,'Choose a category.');
    perform tlb.require(length(coalesce(p->>'note',''))<=1000,'Keep notes within 1,000 characters.');
    if target is null then
      insert into tlb.academy_batch_expenses(batch_id,spent_on,description,category,amount_cents,note,created_by,updated_by)
      values(batch,(p->>'spent_on')::date,btrim(p->>'description'),btrim(p->>'category'),
             (p->>'amount_cents')::bigint,btrim(coalesce(p->>'note','')),actor,actor) returning * into item;
    else
      update tlb.academy_batch_expenses set spent_on=(p->>'spent_on')::date,description=btrim(p->>'description'),
        category=btrim(p->>'category'),amount_cents=(p->>'amount_cents')::bigint,note=btrim(coalesce(p->>'note','')),
        updated_at=now(),updated_by=actor,revision=revision+1 where id=target returning * into item;
    end if;
  end if;
  perform tlb.academy_log(action,item.id,jsonb_build_object('batch_id',batch,'revision',item.revision,
     'previous_amount_cents',previous.amount_cents,'amount_cents',case when item.removed_at is null then item.amount_cents else 0 end));
  return jsonb_build_object('id',item.id,'batch_id',batch,'revision',item.revision);
end $$;
revoke all on function tlb.academy_batch_expense_action(text,jsonb) from public,anon,authenticated,service_role;

-- Use the booking API's owner check, request fingerprint and replay handling.
do $migration$
declare
  d text:=pg_get_functiondef('public.academy_booking_api(text,jsonb)'::regprocedure);
  reads text:=$q$if p_action in ('batches','analytics') then$q$;
  writes text:=$q$perform tlb.require(p_action in ('create_batch','reserve',$q$;
  dispatch text:='written:=tlb.academy_booking_write(p_action,p_payload);';
begin
  if strpos(d,reads)=0 or strpos(d,writes)=0 or strpos(d,dispatch)=0 or
    strpos(d,'perform tlb.assert_staff(auth.uid(),true);')=0 then
    raise exception 'Unexpected Academy booking API version';
  end if;
  d:=replace(d,reads,$q$if p_action='expenses' then return tlb.academy_batch_expense_action(p_action,p_payload); end if;
  $q$||reads);
  d:=replace(d,writes,writes||$q$'save_expense','remove_expense',$q$);
  d:=replace(d,dispatch,$q$if p_action in ('save_expense','remove_expense') then
    written:=tlb.academy_batch_expense_action(p_action,p_payload);
  else
    written:=tlb.academy_booking_write(p_action,p_payload);
  end if;$q$);
  execute d;
end $migration$;

-- Aggregate payments and expenses separately. Never multiply either by the number of bookings.
create or replace function tlb.academy_booking_analytics(from_day date,to_day date,batch_filter uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.first_day,x.title,x.id),'[]') from (
    select a.id,a.title,a.class_dates as dates,a.class_dates[1] first_day,a.capacity,a.fee_cents,a.deposit_cents,
      coalesce(r.reserved,0)+tlb.academy_registration_seats(a.id) reserved,coalesce(r.booked,0) booked_cents,coalesce(r.outstanding,0) outstanding_cents,
      coalesce(p.deposits,0) deposits_cents,coalesce(p.balances,0) balances_cents,coalesce(p.full_payments,0) full_cents,
      coalesce(p.refunds,0) refunds_cents,coalesce(p.net,0) net_cents,
      e.expense_cents, e.expense_count, coalesce(p.net,0)-e.expense_cents profit_cents
    from tlb.academy_batches a
    left join lateral (
      select sum(t.seats) reserved,sum(t.fee_total) booked,sum(t.fee_total-t.paid_cents) outstanding
      from tlb.academy_booking_totals t where t.batch_id=a.id and not t.cancelled
    ) r on true
    left join lateral (
      select sum(amount_cents) filter(where stage='deposit') deposits,sum(amount_cents) filter(where stage='balance') balances,
        sum(amount_cents) filter(where stage='full') full_payments,-sum(amount_cents) filter(where stage='refund') refunds,sum(amount_cents) net
      from tlb.academy_booking_payments payment join tlb.academy_bookings b on b.id=payment.booking_id where b.batch_id=a.id
    ) p on true
    cross join lateral (
      select coalesce(sum(cost.amount_cents),0) expense_cents,count(*) expense_count
      from tlb.academy_batch_expenses cost where cost.batch_id=a.id and cost.removed_at is null
    ) e
    where (from_day is null or a.class_dates[1]>=from_day) and (to_day is null or a.class_dates[1]<=to_day)
      and (batch_filter is null or a.id=batch_filter)
  ) x
$$;
revoke all on function tlb.academy_booking_analytics(date,date,uuid) from public,anon,authenticated,service_role;

-- One source of truth. Accounting reads these rows on the batch's first day,
-- just like class income. The actual spending date stays on each expense.
do $migration$
declare
  d text:=pg_get_functiondef('tlb.accounting_rows_v2(date,date)'::regprocedure);
  original text;
  label text:='Academy class expenses';
  suffix integer:=0;
begin
  while exists(select 1 from tlb.accounting_categories where merged_into is null and lower(btrim(name))=lower(label)) loop
    suffix:=suffix+1;
    label:='Academy class expenses (batches '||suffix||')';
  end loop;
  insert into tlb.accounting_categories(name,kind,system_key) values(label,'expense','academy_batch_expenses');
  select prosrc into strict original from pg_proc where oid='tlb.accounting_rows_v2(date,date)'::regprocedure;
  if strpos(d,original)=0 or strpos(original,'academy_class_income')=0 then raise exception 'Unexpected Accounting report version'; end if;
  execute replace(d,original,rtrim(original,E' \n\r\t;')||$rows$
  union all
  select e.id,a.class_dates[1],c.id,e.amount_cents,
    concat_ws(' · ',a.title,e.category,e.description,to_char(e.spent_on,'YYYY-MM-DD'),nullif(e.note,'')),
    'Academy'::text,null::uuid,null::text,null::integer,'expense'::text,''::text,''::text
  from tlb.academy_batch_expenses e join tlb.academy_batches a on a.id=e.batch_id
    cross join tlb.accounting_categories c
  where c.system_key='academy_batch_expenses' and e.removed_at is null and a.class_dates[1] between p_start and p_end
$rows$);
end $migration$;
revoke all on function tlb.accounting_rows_v2(date,date) from public,anon,authenticated,service_role;
