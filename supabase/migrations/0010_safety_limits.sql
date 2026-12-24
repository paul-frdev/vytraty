-- Витрати: межі для регулярних платежів і записів Apple Pay, стійкіший щоденний запуск.
-- Виконайте в Supabase → SQL Editor (після 0009). Наявні дані не змінюються.

-- 1. Регулярні платежі: розумні дати й кількість.
-- not valid: перевіряються лише нові й змінені рядки, тож міграція не впаде через старі записи.
alter table public.recurring_payments
  add constraint recurring_occurrences_range check (occurrences <= 10000) not valid,
  add constraint recurring_start_range check (start_date between '2000-01-01' and '2100-12-31') not valid,
  add constraint recurring_next_due_range check (next_due between '2000-01-01' and '2200-12-31') not valid;

create function public.limit_recurring_payments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.recurring_payments where user_id = new.user_id) >= 200 then
    raise exception 'Забагато регулярних платежів (до 200).' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.limit_recurring_payments() from public, anon, authenticated;
create trigger recurring_limit before insert on public.recurring_payments
  for each row execute function public.limit_recurring_payments();

-- 2. Щоденний запуск: кожен користувач обробляється окремо, тож помилка в одного
-- не скасовує нагадування й записи решти. failed — скільки кроків не вдалося.
create or replace function public.recurring_daily_run() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.kyiv_today();
  v_reminders jsonb := '[]'::jsonb;
  v_part jsonb;
  v_user uuid;
  v_posted int := 0;
  v_failed int := 0;
begin
  for v_user in
    select distinct user_id from public.recurring_payments
    where active and next_due <= v_today + 30 -- нагадують щонайбільше за 30 днів
  loop
    begin
      with due as (
        update public.recurring_payments rp
        set reminded_for = rp.next_due
        where rp.user_id = v_user
          and rp.active
          and rp.remind_days_before is not null
          and rp.next_due between v_today and v_today + rp.remind_days_before
          and rp.reminded_for is distinct from rp.next_due
        returning rp.user_id, rp.title, rp.amount_kop, rp.next_due, rp.next_due - v_today as days_left
      )
      select coalesce(jsonb_agg(to_jsonb(due)), '[]'::jsonb) into v_part from due;
      v_reminders := v_reminders || v_part;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'recurring reminders failed: %', sqlerrm;
    end;

    begin
      v_posted := v_posted + public._post_recurring(v_user, v_today);
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'recurring posting failed: %', sqlerrm;
    end;
  end loop;

  return json_build_object('today', v_today, 'reminders', v_reminders, 'posted', v_posted, 'failed', v_failed);
end $$;
revoke all on function public.recurring_daily_run() from public, anon, authenticated;
grant execute on function public.recurring_daily_run() to service_role;

-- 3. Записи за ключем Apple Pay: межі суми, дати й довжини, не більше 30 записів на годину.
alter table public.ingest_tokens
  add column window_start timestamptz,
  add column window_count int not null default 0;

create or replace function public.ingest_expense(
  p_token text,
  p_amount_kop bigint,
  p_merchant text,
  p_spent_on date,
  p_note text default null,
  p_category_hint text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_token public.ingest_tokens%rowtype;
  v_user uuid;
  v_today date := public.kyiv_today();
  v_merchant text := nullif(left(trim(coalesce(p_merchant, '')), 120), '');
  v_note text := nullif(left(trim(coalesce(p_note, '')), 120), '');
  v_comment text;
  v_category uuid;
  v_category_name text;
  v_id uuid;
begin
  -- for update: одночасні запити з тим самим ключем ідуть по черзі, тож ліміт не обійти.
  select * into v_token from public.ingest_tokens
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;
  v_user := v_token.user_id;
  if v_user is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  if p_amount_kop is null or p_amount_kop <= 0 then
    raise exception 'amount must be positive' using errcode = '22023';
  end if;
  if p_amount_kop > 999999999 then
    raise exception 'Завелика сума.' using errcode = '22023';
  end if;
  if p_spent_on is not null and p_spent_on not between v_today - 366 and v_today + 1 then
    raise exception 'Дата має бути за останній рік.' using errcode = '22023';
  end if;

  update public.ingest_tokens set last_used_at = now() where user_id = v_user;

  v_comment := concat_ws(' · ', coalesce(v_merchant, 'Без назви'), 'Apple Pay', v_note);

  select e.id, c.name into v_id, v_category_name from public.expenses e
  left join public.categories c on c.id = e.category_id
  where e.user_id = v_user and e.amount_kop = p_amount_kop and e.comment = v_comment
    and e.created_at > now() - interval '2 minutes'
  limit 1;
  if v_id is not null then
    return json_build_object('status', 'duplicate', 'id', v_id, 'category', v_category_name);
  end if;

  -- Новий ключ або нова година починають відлік заново. PT429 → PostgREST відповідає HTTP 429.
  if v_token.window_start is null or v_token.window_start < v_token.created_at
     or v_token.window_start <= now() - interval '1 hour' then
    update public.ingest_tokens set window_start = now(), window_count = 1 where user_id = v_user;
  elsif v_token.window_count >= 30 then
    raise exception 'Забагато записів за годину.' using errcode = 'PT429';
  else
    update public.ingest_tokens set window_count = window_count + 1 where user_id = v_user;
  end if;

  if v_merchant is not null then
    select e.category_id, c.name into v_category, v_category_name from public.expenses e
    join public.categories c on c.id = e.category_id and not c.archived
    where e.user_id = v_user
      and lower(split_part(e.comment, ' · ', 1)) = lower(v_merchant)
    order by e.created_at desc
    limit 1;
  end if;
  if v_category is null and nullif(trim(coalesce(p_category_hint, '')), '') is not null then
    select id, name into v_category, v_category_name from public.categories
    where user_id = v_user and lower(name) = lower(trim(p_category_hint)) and not archived
    limit 1;
  end if;
  if v_category is null then
    select id, name into v_category, v_category_name from public.categories
    where user_id = v_user and name = 'Інше' and not archived
    limit 1;
  end if;

  insert into public.expenses (user_id, amount_kop, category_id, spent_on, comment)
  values (v_user, p_amount_kop, v_category, coalesce(p_spent_on, v_today), v_comment)
  returning id into v_id;

  return json_build_object('status', 'created', 'id', v_id, 'category', v_category_name);
end $$;
