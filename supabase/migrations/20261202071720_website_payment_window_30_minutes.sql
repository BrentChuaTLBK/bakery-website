-- New website checkouts receive thirty minutes from the server's submission time.
-- The stored deadline remains authoritative for every reservation already issued.
do $migration$
declare
  definition text := pg_get_functiondef('public.shop_api(text,jsonb,text)'::regprocedure);
  previous text := 'submitted_at,submitted_at+interval ''15 minutes'',';
  proposed text := 'submitted_at,submitted_at+interval ''30 minutes'',';
  previous_count integer := (length(definition) - length(replace(definition, previous, ''))) / length(previous);
  proposed_count integer := (length(definition) - length(replace(definition, proposed, ''))) / length(proposed);
begin
  if previous_count = 1 and proposed_count = 0 then
    execute replace(definition, previous, proposed);
  elsif previous_count <> 0 or proposed_count <> 1 then
    raise exception 'Unexpected website checkout deadline in public.shop_api. Review the installed definition before changing the payment window.';
  end if;

  perform set_config('lock_timeout', '5s', true);
  alter table tlb.orders alter column payment_deadline set default now() + interval '30 minutes';
end;
$migration$;
