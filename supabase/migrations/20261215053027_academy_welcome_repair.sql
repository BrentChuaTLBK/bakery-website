-- Some installations have the later recipe API but missed the October
-- welcome-photo setup. Leave full installations and their pictures alone.
do $repair$
declare
  d text;
  old text;
begin
  if to_regclass('tlb.academy_welcome_settings') is not null then
    if to_regprocedure('tlb.academy_comparison_api(text,jsonb)') is not null or
       to_regprocedure('tlb.academy_welcome_action(text,jsonb)') is not null then return; end if;
    raise exception 'Incomplete Academy welcome settings. Inspect before modifying existing photos.';
  end if;
  create table tlb.academy_welcome_settings (
    id boolean primary key default true check(id),
    media_id uuid references tlb.academy_portal_media(id),
    photo_alt text not null default '',
    revision bigint not null default 1
  );
  insert into tlb.academy_welcome_settings(id) values(true);
  alter table tlb.academy_welcome_settings enable row level security;
  revoke all on tlb.academy_welcome_settings from public,anon,authenticated,service_role;

  -- Never use the private student bucket for the public sign-in picture.
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('academy-welcome','academy-welcome',true,5242880,array['image/webp']);

  select pg_get_constraintdef(oid) into strict d from pg_constraint
    where conrelid='tlb.academy_portal_media'::regclass and conname='academy_media_purpose_relations';
  old:=$q$purpose = 'instructor'::text$q$;
  if strpos(d,old)=0 then raise exception 'Unexpected Academy media constraints'; end if;
  alter table tlb.academy_portal_media drop constraint academy_media_purpose_relations;
  execute 'alter table tlb.academy_portal_media add constraint academy_media_purpose_relations '||
    replace(d,old,$q$purpose in ('instructor','welcome')$q$);
  alter table tlb.academy_portal_media drop constraint academy_portal_media_purpose_check;
  alter table tlb.academy_portal_media add constraint academy_portal_media_purpose_check check (
    purpose in ('submission','message','class','module','recipe','announcement','upcoming','instructor')
    or (purpose='welcome' and mime_type='image/webp'));

  create function tlb.academy_welcome_action(action_name text,p jsonb) returns jsonb
  language plpgsql security invoker set search_path='' as $body$
  declare
    actor uuid:=auth.uid();
    setting tlb.academy_welcome_settings;
    target uuid;
    request_key uuid;
    hashed text;
    saved tlb.academy_action_requests;
    result jsonb;
  begin
    if action_name<>'public_welcome' then perform tlb.assert_staff(actor,true); end if;
    if action_name in ('public_welcome','welcome_config') then
      select * into strict setting from tlb.academy_welcome_settings where id;
      result:=jsonb_build_object('photo_path',(select m.path from tlb.academy_portal_media m
        where m.id=setting.media_id and m.purpose='welcome' and m.uploaded),
        'photo_alt',setting.photo_alt,'revision',setting.revision);
      if action_name='welcome_config' then result:=result||jsonb_build_object('media_id',setting.media_id); end if;
      return result;
    end if;

    request_key:=nullif(p->>'idempotency_key','')::uuid;
    if request_key is not null then
      perform pg_advisory_xact_lock(hashtextextended('academy-welcome:'||actor||':'||request_key,0));
      hashed:=encode(extensions.digest((p-'idempotency_key')::text,'sha256'),'hex');
      select * into saved from tlb.academy_action_requests where user_id=actor and action=action_name and key=request_key;
      if found then
        perform tlb.require(saved.request_hash=hashed,'The photo details changed. Reselect the picture and try again.');
        return saved.response;
      end if;
    end if;
    if action_name='reserve_media' then
      perform tlb.require(p->>'purpose'='welcome' and coalesce(p->>'mime_type','image/webp')='image/webp',
                          'Choose a WebP welcome picture.');
      target:=gen_random_uuid();
      insert into tlb.academy_portal_media(id,user_id,path,purpose,size_bytes,width,height,mime_type)
      values(target,actor,target||'.webp','welcome',(p->>'size_bytes')::int,(p->>'width')::int,(p->>'height')::int,'image/webp');
      result:=jsonb_build_object('id',target,'bucket','academy-welcome','path',target||'.webp');
    elsif action_name='save_welcome_config' then
      select * into strict setting from tlb.academy_welcome_settings where id for update;
      perform tlb.require(setting.revision=(p->>'revision')::bigint,'Welcome photo changed. Reload before saving.');
      target:=case when p ? 'media_id' then nullif(p->>'media_id','')::uuid else setting.media_id end;
      if target is not null then
        perform tlb.academy_assert(exists(select 1 from tlb.academy_portal_media m where m.id=target
          and m.user_id=actor and m.purpose='welcome' and m.uploaded));
        perform tlb.require(length(btrim(p->>'photo_alt')) between 1 and 180,'Describe the welcome photo.');
      end if;
      update tlb.academy_welcome_settings set media_id=target,revision=revision+1,
        photo_alt=case when target is null then '' else btrim(p->>'photo_alt') end where id;
      perform tlb.academy_log('welcome_photo_saved',target,'{}');
      result:=tlb.academy_welcome_action('welcome_config','{}');
    else
      raise exception 'Unsupported welcome action';
    end if;
    if request_key is not null then
      insert into tlb.academy_action_requests(user_id,action,key,request_hash,response)
        values(actor,action_name,request_key,hashed,result);
    end if;
    return result;
  end $body$;
  revoke all on function tlb.academy_welcome_action(text,jsonb) from public,anon,authenticated,service_role;

  d:=pg_get_functiondef('public.academy_portal_api(text,jsonb)'::regprocedure);
  old:=$q$if p_action='public_welcome' then return tlb.academy_portal_before_recipe_management(p_action,'{}');end if;$q$;
  if strpos(d,old)=0 then raise exception 'Unexpected Academy recipe API version'; end if;
  execute replace(d,old,$q$if p_action in ('public_welcome','welcome_config','save_welcome_config')
    or (p_action='reserve_media' and p_payload->>'purpose'='welcome') then
    return tlb.academy_welcome_action(p_action,p_payload);
  end if;$q$);

  d:=pg_get_functiondef('public.academy_portal_upload_check(uuid)'::regprocedure);
  old:='return to_jsonb(m);';
  if strpos(d,old)=0 then raise exception 'Unexpected Academy upload check'; end if;
  execute replace(d,old,$q$return to_jsonb(m)||jsonb_build_object('bucket',
    case m.purpose when 'welcome' then 'academy-welcome' else 'academy-student-media' end);$q$);

  d:=pg_get_functiondef('public.academy_portal_confirm_upload(uuid,uuid,text)'::regprocedure);
  old:=$q$bucket_id='academy-student-media' and name=m.path and (m.mime_type='image/webp' or$q$;
  if strpos(d,old)=0 then raise exception 'Unexpected Academy upload confirmation'; end if;
  execute replace(d,old,$q$bucket_id=case m.purpose when 'welcome' then 'academy-welcome' else 'academy-student-media' end
    and name=m.path and ((m.mime_type='image/webp' and m.purpose<>'welcome') or$q$);

  d:=pg_get_functiondef('public.academy_portal_media_readable(text)'::regprocedure);
  old:='m.path=p_path and m.uploaded';
  if strpos(d,old)=0 then raise exception 'Unexpected Academy media access check'; end if;
  execute replace(d,old,old||$q$ and m.purpose<>'welcome'$q$);
end $repair$;
