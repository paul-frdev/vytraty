-- Витрати: ліміт категорії на тиждень (з понеділка до неділі), а не лише на місяць.
-- Виконайте в Supabase → SQL Editor (після 0013). Наявні ліміти лишаються місячними.

alter table public.budgets
  add column period text not null default 'month' check (period in ('month', 'week')),
  -- Загальний ліміт лише місячний: від нього рахується «Можна на день».
  add constraint budgets_overall_monthly check (category_id is not null or period = 'month');

-- Назва стовпця лишилася від місячних лімітів: для period = 'week' це сума на тиждень.
comment on column public.budgets.monthly_limit_kop is 'Ліміт на період (period): місяць або тиждень, у копійках';
