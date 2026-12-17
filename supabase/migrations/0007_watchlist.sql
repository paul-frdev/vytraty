-- Витрати: список стеження за акціями.
-- Ви додаєте товари, які купуєте регулярно (наприклад «гречка», «молоко галичина»),
-- а сервер раз на день шукає їх у Сільпо, Ашані й Мегамаркеті і зберігає знайдені ціни та акції.
-- Виконайте в Supabase → SQL Editor (після 0006).

create table public.watch_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  query text not null check (length(trim(query)) between 2 and 60),
  -- Знайдені пропозиції: [{store, title, price_kop, old_price_kop, until, url}], найкращі спершу.
  offers jsonb,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, query)
);

alter table public.watch_items enable row level security;
create policy "own watch items" on public.watch_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
