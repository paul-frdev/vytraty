-- Витрати: автозапис витрат ззовні (Apple Pay через «Команди» на iPhone).
-- Кожен користувач може мати один секретний ключ. У базі зберігається лише його
-- SHA-256, сам ключ показується один раз під час створення.
-- Виконайте в Supabase → SQL Editor.

create table public.ingest_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.ingest_tokens enable row level security;
-- Читати й видаляти свій ключ можна напряму; створюється він лише функцією нижче.
create policy "read own ingest token" on public.ingest_tokens
  for select using (user_id = auth.uid());
create policy "delete own ingest token" on public.ingest_tokens
  for delete using (user_id = auth.uid());

-- Створює новий ключ (старий перестає працювати) і повертає його відкритим текстом.
create function public.create_ingest_token() returns text
language plpgsql security definer set search_path = public as $$
declare
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  v_token := 'vt_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.ingest_tokens (user_id, token_hash)
  values (auth.uid(), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'))
  on conflict (user_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;
  return v_token;
end $$;

revoke all on function public.create_ingest_token() from public, anon;
grant execute on function public.create_ingest_token() to authenticated;

-- Записує витрату за ключем. Викликається з /api/ingest (Vercel).
-- Категорія: та, що була в останньої витрати з тим самим магазином, інакше «Інше».
-- Повтор того самого платежу протягом 2 хвилин не дублюється.
create function public.ingest_expense(
  p_token text,
  p_amount_kop bigint,
  p_merchant text,
  p_spent_on date,
  p_note text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_merchant text := nullif(left(trim(coalesce(p_merchant, '')), 120), '');
  v_comment text;
  v_category uuid;
  v_id uuid;
begin
  select user_id into v_user from public.ingest_tokens
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if v_user is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  if p_amount_kop is null or p_amount_kop <= 0 then
    raise exception 'amount must be positive' using errcode = '22023';
  end if;

  update public.ingest_tokens set last_used_at = now() where user_id = v_user;

  v_comment := concat_ws(' · ', coalesce(v_merchant, 'Без назви'), 'Apple Pay', nullif(trim(coalesce(p_note, '')), ''));

  select id into v_id from public.expenses
  where user_id = v_user and amount_kop = p_amount_kop and comment = v_comment
    and created_at > now() - interval '2 minutes'
  limit 1;
  if v_id is not null then
    return json_build_object('status', 'duplicate', 'id', v_id);
  end if;

  if v_merchant is not null then
    select e.category_id into v_category from public.expenses e
    join public.categories c on c.id = e.category_id and not c.archived
    where e.user_id = v_user
      and lower(split_part(e.comment, ' · ', 1)) = lower(v_merchant)
    order by e.created_at desc
    limit 1;
  end if;
  if v_category is null then
    select id into v_category from public.categories
    where user_id = v_user and name = 'Інше' and not archived
    limit 1;
  end if;

  insert into public.expenses (user_id, amount_kop, category_id, spent_on, comment)
  values (v_user, p_amount_kop, v_category, coalesce(p_spent_on, current_date), v_comment)
  returning id into v_id;

  return json_build_object('status', 'created', 'id', v_id);
end $$;

revoke all on function public.ingest_expense(text, bigint, text, date, text) from public;
grant execute on function public.ingest_expense(text, bigint, text, date, text) to anon, authenticated;
