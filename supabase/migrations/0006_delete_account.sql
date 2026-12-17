-- Витрати: видалення акаунта самим користувачем (Налаштування → Особистий кабінет).
-- Видаляє запис в auth.users; усі дані (категорії, витрати, бюджети, ключ Apple Pay,
-- регулярні платежі, push-підписки) видаляються каскадом (on delete cascade).
-- Виконайте в Supabase → SQL Editor (після 0005).

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Не виконано вхід.' using errcode = '28000';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
