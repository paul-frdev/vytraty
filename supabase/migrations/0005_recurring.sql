-- Витрати: регулярні платежі (підписки, оренда, комуналка) з нагадуваннями.
-- Платіж сам записується витратою в день списання, а за N днів до нього
-- приходить нагадування (push на телефон і банер у застосунку).
-- Виконайте в Supabase → SQL Editor (після 0004).

create table public.recurring_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 80),
  amount_kop bigint not null check (amount_kop > 0),
  category_id uuid references public.categories (id) on delete set null,
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  -- Дата першого списання. Наступні рахуються від неї, тож 31 січня → 28 лютого → 31 березня.
  start_date date not null,
  -- Скільки списань уже записано; next_due = start_date + occurrences періодів.
  occurrences int not null default 0 check (occurrences >= 0),
  next_due date not null,
  -- За скільки днів нагадати (0 = в день списання), null = без нагадувань.
  remind_days_before int check (remind_days_before between 0 and 30),
  -- next_due, про яке вже нагадали, щоб не надсилати двічі.
  reminded_for date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index recurring_due_idx on public.recurring_payments (next_due) where active;

alter table public.recurring_payments enable row level security;
create policy "own recurring" on public.recurring_payments
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Витрати, записані з регулярного платежу. Один платіж на дату — не більше одного запису.
alter table public.expenses
  add column recurring_id uuid references public.recurring_payments (id) on delete set null;
create unique index expenses_recurring_once on public.expenses (recurring_id, spent_on);

-- Підписки на push-сповіщення (по одній на пристрій/браузер).
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "own push subscriptions" on public.push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Сьогодні за Києвом.
create function public.kyiv_today() returns date language sql stable as $$
  select (now() at time zone 'Europe/Kyiv')::date
$$;

-- Дата n-го списання від початкової.
create function public.recurring_date(p_start date, p_frequency text, p_n int) returns date
language sql immutable as $$
  select case p_frequency
    when 'weekly' then p_start + 7 * p_n
    when 'yearly' then (p_start + make_interval(years => p_n))::date
    else (p_start + make_interval(months => p_n))::date
  end
$$;

-- Записує всі списання користувача, дата яких настала (включно з пропущеними, до 60 за раз).
create function public._post_recurring(p_user uuid, p_today date) returns int
language plpgsql security definer set search_path = public as $$
declare
  r public.recurring_payments%rowtype;
  v_n int;
  v_due date;
  v_guard int;
  v_rows int;
  v_total int := 0;
begin
  for r in
    select * from public.recurring_payments
    where user_id = p_user and active and next_due <= p_today
    for update skip locked
  loop
    v_n := r.occurrences;
    v_due := r.next_due;
    v_guard := 0;
    while v_due <= p_today and v_guard < 60 loop
      insert into public.expenses (user_id, amount_kop, category_id, spent_on, comment, recurring_id)
      values (p_user, r.amount_kop, r.category_id, v_due, r.title, r.id)
      on conflict (recurring_id, spent_on) do nothing;
      get diagnostics v_rows = row_count;
      v_total := v_total + v_rows;
      v_n := v_n + 1;
      v_due := public.recurring_date(r.start_date, r.frequency, v_n);
      v_guard := v_guard + 1;
    end loop;
    update public.recurring_payments set occurrences = v_n, next_due = v_due where id = r.id;
  end loop;
  return v_total;
end $$;
revoke all on function public._post_recurring(uuid, date) from public, anon, authenticated;

-- Викликається застосунком при відкритті: дописує списання, що настали. Повертає кількість нових витрат.
create function public.post_due_recurring() returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  return public._post_recurring(auth.uid(), public.kyiv_today());
end $$;
revoke all on function public.post_due_recurring() from public, anon;
grant execute on function public.post_due_recurring() to authenticated;

-- Щоденний запуск (Vercel Cron → /api/recurring-cron, ключ service_role):
-- 1) повертає нагадування, які час надіслати, і позначає їх надісланими;
-- 2) записує списання, що настали, для всіх користувачів.
create function public.recurring_daily_run() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.kyiv_today();
  v_reminders json;
  v_user uuid;
  v_posted int := 0;
begin
  with due as (
    update public.recurring_payments rp
    set reminded_for = rp.next_due
    where rp.active
      and rp.remind_days_before is not null
      and rp.next_due >= v_today
      and rp.next_due - rp.remind_days_before <= v_today
      and rp.reminded_for is distinct from rp.next_due
    returning rp.user_id, rp.title, rp.amount_kop, rp.next_due, rp.next_due - v_today as days_left
  )
  select coalesce(json_agg(due), '[]'::json) into v_reminders from due;

  for v_user in
    select distinct user_id from public.recurring_payments where active and next_due <= v_today
  loop
    v_posted := v_posted + public._post_recurring(v_user, v_today);
  end loop;

  return json_build_object('today', v_today, 'reminders', v_reminders, 'posted', v_posted);
end $$;
revoke all on function public.recurring_daily_run() from public, anon, authenticated;
grant execute on function public.recurring_daily_run() to service_role;
