-- Витрати: необов'язковий період для витрати (наприклад, оренда за 1–31 число).
-- spent_on лишається датою початку періоду: за нею витрата потрапляє в місяць,
-- підсумки й бюджети. period_end — остання дата періоду (включно), або null.
-- Виконайте в Supabase → SQL Editor.

alter table public.expenses
  add column period_end date,
  add constraint expenses_period_valid check (period_end is null or period_end >= spent_on);
