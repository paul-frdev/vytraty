-- Своя іконка (емодзі) для окремої витрати. null = показувати значок категорії.
alter table public.expenses add column if not exists icon text check (icon is null or length(icon) <= 16);
