-- Витрати: межі на акаунт і зв'язки лише між записами одного акаунта.
-- Виконайте в Supabase → SQL Editor (після 0011). Суми, дати й тексти витрат не змінюються.

-- 1. Якщо раптом є посилання на запис іншого акаунта, воно прибирається (бюджет чужої категорії видаляється).
update public.expenses e set category_id = null
  from public.categories c where c.id = e.category_id and c.user_id <> e.user_id;
update public.expenses e set recurring_id = null
  from public.recurring_payments r where r.id = e.recurring_id and r.user_id <> e.user_id;
update public.recurring_payments r set category_id = null
  from public.categories c where c.id = r.category_id and c.user_id <> r.user_id;
delete from public.budgets b
  using public.categories c where c.id = b.category_id and c.user_id <> b.user_id;

-- 2. Довжина текстів. not valid: перевіряються лише нові й змінені рядки.
alter table public.expenses
  add constraint expenses_comment_length check (length(comment) <= 1000) not valid,
  add constraint expenses_splits_length check (length(splits::text) <= 4000) not valid;
alter table public.categories
  add constraint categories_text_length check (length(name) <= 100 and length(icon) <= 32 and length(color) <= 32) not valid;
alter table public.watch_items
  add constraint watch_items_offers_length check (length(offers::text) <= 20000) not valid;
alter table public.push_subscriptions
  add constraint push_subscriptions_text_length check (
    endpoint like 'https://%' and length(endpoint) <= 1000 and length(p256dh) <= 200 and length(auth) <= 100 and length(user_agent) <= 300
  ) not valid;

-- 3. Кількість рядків на акаунт. Рахується один раз на запит, тож імпорт не сповільнюється.
create function public.limit_rows_per_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_limit int := tg_argv[0]::int;
  v_user uuid;
  v_count bigint;
begin
  for v_user in select distinct user_id from added loop
    execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into v_count using v_user;
    if v_count > v_limit then
      raise exception 'Забагато записів: %, до % на акаунт.', tg_argv[1], v_limit using errcode = '23514';
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.limit_rows_per_user() from public, anon, authenticated;

create trigger expenses_limit after insert on public.expenses
  referencing new table as added for each statement execute function public.limit_rows_per_user('50000', 'витрати');
create trigger categories_limit after insert on public.categories
  referencing new table as added for each statement execute function public.limit_rows_per_user('200', 'категорії');
create trigger watch_items_limit after insert on public.watch_items
  referencing new table as added for each statement execute function public.limit_rows_per_user('20', 'товари для акцій');
create trigger push_subscriptions_limit after insert on public.push_subscriptions
  referencing new table as added for each statement execute function public.limit_rows_per_user('20', 'пристрої для сповіщень');

-- 4. Категорія й регулярний платіж мають належати тому самому акаунту, що й запис.
alter table public.categories add constraint categories_id_user_key unique (id, user_id);
alter table public.recurring_payments add constraint recurring_payments_id_user_key unique (id, user_id);

alter table public.expenses
  drop constraint expenses_category_id_fkey,
  drop constraint expenses_recurring_id_fkey,
  add constraint expenses_category_id_fkey foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id),
  add constraint expenses_recurring_id_fkey foreign key (recurring_id, user_id)
    references public.recurring_payments (id, user_id) on delete set null (recurring_id);
alter table public.recurring_payments
  drop constraint recurring_payments_category_id_fkey,
  add constraint recurring_payments_category_id_fkey foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id);
alter table public.budgets
  drop constraint budgets_category_id_fkey,
  add constraint budgets_category_id_fkey foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete cascade;

-- Частини поділеного чека: не чужа категорія. Уже видалена своя допускається, щоб такий чек можна було редагувати.
create function public.check_split_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from jsonb_array_elements(new.splits) p
    join public.categories c on c.id = (p.value->>'category_id')::uuid
    where c.user_id <> new.user_id
  ) then
    raise exception 'Категорії з поділу не знайдено.' using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function public.check_split_categories() from public, anon, authenticated;
create trigger expenses_split_categories after insert or update of splits on public.expenses
  for each row when (new.splits is not null) execute function public.check_split_categories();
