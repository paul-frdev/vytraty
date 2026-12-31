-- Витрати: надходження (зарплата, переказ, продаж) і ті, що повторюються щомісяця.
-- На ліміти й «Можна на день» надходження не впливають: застосунок лише показує, скільки з них лишилося.
-- Виконайте в Supabase → SQL Editor (після 0014). Наявні дані не змінюються.

-- Надходження, що повторюється щомісяця. Застосунок сам записує його, коли настає дата.
create table public.regular_income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (length(trim(source)) between 1 and 40),
  amount_kop bigint not null check (amount_kop between 1 and 999999999),
  comment text check (length(comment) <= 200),
  -- Дата першого запису. Наступні рахуються від неї, як у регулярних платежів: 31 січня → 28 лютого → 31 березня.
  start_date date not null check (start_date between '2000-01-01' and '2100-12-31'),
  -- Скільки вже записано; next_due = start_date + occurrences місяців.
  occurrences int not null default 0 check (occurrences between 0 and 10000),
  next_due date not null check (next_due between '2000-01-01' and '2200-12-31'),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index regular_income_user_idx on public.regular_income (user_id, next_due);

create table public.income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (length(trim(source)) between 1 and 40),
  amount_kop bigint not null check (amount_kop between 1 and 999999999),
  comment text check (length(comment) <= 200),
  received_on date not null check (received_on between '2000-01-01' and '2100-12-31'),
  -- З якого щомісячного надходження записано; лише свого акаунта, як у 0012.
  regular_id uuid,
  created_at timestamptz not null default now(),
  foreign key (regular_id, user_id) references public.regular_income (id, user_id) on delete set null (regular_id)
);
create index income_user_idx on public.income (user_id, received_on);
-- Одне щомісячне надходження на дату — не більше одного запису.
create unique index income_regular_once on public.income (regular_id, received_on);

alter table public.regular_income enable row level security;
create policy "own regular income" on public.regular_income
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table public.income enable row level security;
create policy "own income" on public.income
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Доступ через API: Supabase більше не відкриває нові таблиці сам. Без входу доступу немає.
revoke all on public.regular_income, public.income from anon;
grant select, insert, update, delete on public.regular_income, public.income to authenticated, service_role;

create trigger regular_income_limit after insert on public.regular_income
  referencing new table as added for each statement execute function public.limit_rows_per_user('50', 'щомісячні надходження');
create trigger income_limit after insert on public.income
  referencing new table as added for each statement execute function public.limit_rows_per_user('10000', 'надходження');

-- Викликається застосунком при відкритті: записує щомісячні надходження, дата яких настала
-- (за Києвом, включно з пропущеними, до 60 за раз). Повертає кількість нових записів.
create function public.post_due_income() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date := public.kyiv_today();
  r public.regular_income%rowtype;
  v_n int;
  v_due date;
  v_guard int;
  v_rows int;
  v_total int := 0;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  for r in
    select * from public.regular_income
    where user_id = v_user and next_due <= v_today
    for update skip locked
  loop
    v_n := r.occurrences;
    v_due := r.next_due;
    v_guard := 0;
    while v_due <= v_today and v_guard < 60 loop
      insert into public.income (user_id, source, amount_kop, comment, received_on, regular_id)
      values (v_user, r.source, r.amount_kop, r.comment, v_due, r.id)
      on conflict (regular_id, received_on) do nothing;
      get diagnostics v_rows = row_count;
      v_total := v_total + v_rows;
      v_n := v_n + 1;
      v_due := public.recurring_date(r.start_date, 'monthly', v_n);
      v_guard := v_guard + 1;
    end loop;
    update public.regular_income set occurrences = v_n, next_due = v_due where id = r.id;
  end loop;
  return v_total;
end $$;
revoke all on function public.post_due_income() from public, anon;
grant execute on function public.post_due_income() to authenticated;
