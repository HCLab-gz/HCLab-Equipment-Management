-- Confirm new bookings and renewals in the same transaction that checks availability.
-- Older pending requests still hold their slots until reviewed or cancelled.
begin;
create or replace function public.create_booking(p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  p public.profiles;
  e public.equipment;
  bid uuid;
  s timestamptz := (p_data->>'starts_at')::timestamptz;
  t timestamptz := (p_data->>'ends_at')::timestamptz;
  parent uuid := nullif(p_data->>'parent_id','')::uuid;
begin
  -- Shared with booking_action, equipment changes and access restrictions.
  perform pg_advisory_xact_lock(504505);
  p := private.require_user();
  perform private.check_access(p);
  select * into e from public.equipment where id=(p_data->>'equipment_id')::uuid;
  if e.id is null then raise exception '设备不存在'; end if;
  perform private.validate_time(e,s,t);

  if exists (
    select 1 from public.bookings b
    where b.equipment_id=e.id and b.status in ('pending','approved','in_use')
      and b.starts_at<t and b.ends_at>s
  ) then
    raise exception '该时段已有预约，请选择其他时间';
  end if;
  if parent is not null and not exists (
    select 1 from public.bookings b
    where b.id=parent and b.user_id=p.id and b.equipment_id=e.id
      and b.status in ('approved','in_use') and b.ends_at=s
  ) then
    raise exception '续约需紧接本人有效预约的结束时间';
  end if;

  insert into public.bookings(equipment_id,user_id,user_name,starts_at,ends_at,purpose,parent_id,status)
  values(e.id,p.id,p.name,s,t,btrim(p_data->>'purpose'),parent,'approved')
  returning id into bid;
  insert into private.booking_events(booking_id,actor_id,action,note)
  values(bid,p.id,'request','系统自动确认');
  perform private.notify(p.id,case when parent is null then '预约成功' else '续约成功' end,
    e.name||' · '||to_char(s at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI')
    ||' 至 '||to_char(t at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI'));
  return bid;
end
$$;
commit;
