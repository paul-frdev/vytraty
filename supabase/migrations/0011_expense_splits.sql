-- Витрати: поділ чека на категорії.
-- splits — частини, відділені від витрати: [{"category_id": "…", "amount_kop": 18000}, …].
-- amount_kop лишається сумою всього чека, а решта (чек мінус частини) належить category_id.
-- null = чек не поділено. Виконайте в Supabase → SQL Editor (після 0010). Наявні дані не змінюються.

create or replace function public.valid_splits(p_splits jsonb, p_total bigint) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  v_part jsonb;
  v_sum numeric := 0;
begin
  if p_splits is null then return true; end if;
  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) not between 1 and 20 then return false; end if;
  for v_part in select value from jsonb_array_elements(p_splits) loop
    if jsonb_typeof(v_part) <> 'object'
      or coalesce(v_part->>'category_id', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(v_part->'amount_kop') is distinct from 'number'
      or v_part->>'amount_kop' !~ '^[1-9][0-9]{0,17}$' then
      return false;
    end if;
    v_sum := v_sum + (v_part->>'amount_kop')::numeric;
  end loop;
  return v_sum < p_total; -- основній категорії завжди щось лишається
end $$;

alter table public.expenses add column if not exists splits jsonb;
alter table public.expenses drop constraint if exists expenses_splits_valid;
alter table public.expenses add constraint expenses_splits_valid check (public.valid_splits(splits, amount_kop));
