create schema partlink_quota;
revoke all on schema partlink_quota from public, anon, authenticated;
grant usage on schema partlink_quota to service_role;

create table partlink_quota.marketplace_model_quota (
  id boolean primary key default true check (id),
  minute_start timestamptz not null,
  minute_count integer not null check (minute_count between 0 and 15),
  daily_date date not null,
  daily_count integer not null check (daily_count between 0 and 30)
);

alter table partlink_quota.marketplace_model_quota enable row level security;
revoke all on partlink_quota.marketplace_model_quota from public, anon, authenticated;
grant select, insert, update on partlink_quota.marketplace_model_quota to service_role;

create function public.reserve_marketplace_model_call(p_minute_limit integer, p_daily_limit integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  quota partlink_quota.marketplace_model_quota%rowtype;
  request_time timestamptz;
  current_day date;
begin
  if p_minute_limit is null or p_minute_limit not between 1 and 15 or
     p_daily_limit is null or p_daily_limit not between 1 and 30 then
    return false;
  end if;
  insert into partlink_quota.marketplace_model_quota values (true, clock_timestamp(), 0, '-infinity'::date, 0)
    on conflict (id) do nothing;
  select * into strict quota from partlink_quota.marketplace_model_quota where id for update;
  request_time := clock_timestamp();
  current_day := (request_time at time zone 'America/Los_Angeles')::date;
  if request_time >= quota.minute_start + interval '1 minute' then
    quota.minute_start := request_time;
    quota.minute_count := 0;
  end if;
  if current_day <> quota.daily_date then
    quota.daily_date := current_day;
    quota.daily_count := 0;
  end if;
  if quota.minute_count >= p_minute_limit or quota.daily_count >= p_daily_limit then return false; end if;
  update partlink_quota.marketplace_model_quota
    set minute_start = quota.minute_start, minute_count = quota.minute_count + 1,
        daily_date = quota.daily_date, daily_count = quota.daily_count + 1
    where id;
  return true;
end;
$$;
revoke all on function public.reserve_marketplace_model_call(integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_marketplace_model_call(integer, integer) to service_role;
