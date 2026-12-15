-- Витрати: автозапис Apple Pay враховує категорію продавця від iPhone.
-- Порядок вибору категорії: остання витрата в тому ж магазині (ваші правки
-- мають пріоритет) → категорія-підказка з назвою p_category_hint → «Інше».
-- Виконайте в Supabase → SQL Editor (після 0003).

drop function if exists public.ingest_expense(text, bigint, text, date, text);

create function public.ingest_expense(
  p_token text,
  p_amount_kop bigint,
  p_merchant text,
  p_spent_on date,
  p_note text default null,
  p_category_hint text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_merchant text := nullif(left(trim(coalesce(p_merchant, '')), 120), '');
  v_comment text;
  v_category uuid;
  v_category_name text;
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

  select e.id, c.name into v_id, v_category_name from public.expenses e
  left join public.categories c on c.id = e.category_id
  where e.user_id = v_user and e.amount_kop = p_amount_kop and e.comment = v_comment
    and e.created_at > now() - interval '2 minutes'
  limit 1;
  if v_id is not null then
    return json_build_object('status', 'duplicate', 'id', v_id, 'category', v_category_name);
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
  values (v_user, p_amount_kop, v_category, coalesce(p_spent_on, current_date), v_comment)
  returning id into v_id;

  return json_build_object('status', 'created', 'id', v_id, 'category', v_category_name);
end $$;

revoke all on function public.ingest_expense(text, bigint, text, date, text, text) from public;
grant execute on function public.ingest_expense(text, bigint, text, date, text, text) to anon, authenticated;
