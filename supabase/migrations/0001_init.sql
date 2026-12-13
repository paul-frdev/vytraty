-- Витрати: початкова схема.
-- Виконайте в Supabase → SQL Editor (або через `supabase db push`).
-- Суми зберігаються в копійках (bigint), щоб уникнути похибок з дробами.

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  icon text,
  color text,
  sort_order int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount_kop bigint not null check (amount_kop > 0),
  category_id uuid references public.categories (id) on delete set null,
  spent_on date not null default current_date,
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_user_date_idx on public.expenses (user_id, spent_on desc);

-- Бюджет: category_id = null означає загальний місячний ліміт.
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  monthly_limit_kop bigint not null check (monthly_limit_kop > 0),
  warn_at_percent int not null default 80 check (warn_at_percent between 1 and 100),
  created_at timestamptz not null default now()
);
create unique index budgets_one_per_scope on public.budgets (user_id, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Автооновлення updated_at
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();

-- Захист: кожен користувач бачить і змінює лише свої рядки.
alter table public.categories enable row level security;
alter table public.expenses enable row level security;
alter table public.budgets enable row level security;

create policy "own categories" on public.categories
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own expenses" on public.expenses
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own budgets" on public.budgets
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Готовий набір категорій для кожного нового користувача.
create function public.seed_default_categories() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.categories (user_id, name, icon, sort_order) values
    (new.id, 'Їжа', '🍎', 1),
    (new.id, 'Транспорт', '🚌', 2),
    (new.id, 'Житло', '🏠', 3),
    (new.id, 'Комунальні', '💡', 4),
    (new.id, 'Розваги', '🎬', 5),
    (new.id, 'Здоров''я', '💊', 6),
    (new.id, 'Одяг', '👕', 7),
    (new.id, 'Зв''язок', '📱', 8),
    (new.id, 'Інше', '📦', 9);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.seed_default_categories();
