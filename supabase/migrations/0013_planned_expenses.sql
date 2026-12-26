-- Витрати: заплановані разові витрати (подарунки, квитки, техніка).
-- План лише відкладає гроші з «Можна на день» і сам витратою не стає: її записує людина після покупки.
-- Виконайте в Supabase → SQL Editor (після 0012). Наявні дані не змінюються.

create table public.planned_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 80),
  amount_kop bigint not null check (amount_kop between 1 and 999999999),
  category_id uuid,
  -- До якої дати планується купити. Гроші відкладаються в місяці цієї дати.
  due_date date not null check (due_date between '2000-01-01' and '2100-12-31'),
  created_at timestamptz not null default now(),
  -- Категорія лише свого акаунта, як у 0012.
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id)
);
create index planned_expenses_user_idx on public.planned_expenses (user_id, due_date);

alter table public.planned_expenses enable row level security;
create policy "own planned expenses" on public.planned_expenses
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Доступ через API: Supabase більше не відкриває нові таблиці сам. Без входу доступу немає.
revoke all on public.planned_expenses from anon;
grant select, insert, update, delete on public.planned_expenses to authenticated, service_role;

create trigger planned_expenses_limit after insert on public.planned_expenses
  referencing new table as added for each statement execute function public.limit_rows_per_user('100', 'заплановані витрати');
