-- Іконки категорій тепер видно в застосунку (замість першої літери).
-- Стандартні емодзі з 0001 ніхто не вибирав сам, тому прибираємо їх:
-- іконка з'являється лише там, де її вибрали в Налаштуваннях.

update public.categories c
set icon = null
from (values
  ('Їжа', '🍎'), ('Транспорт', '🚌'), ('Житло', '🏠'), ('Комунальні', '💡'), ('Розваги', '🎬'),
  ('Здоров''я', '💊'), ('Одяг', '👕'), ('Зв''язок', '📱'), ('Інше', '📦')
) as d(name, icon)
where c.name = d.name and c.icon = d.icon;

-- Нові акаунти отримують стандартні категорії без іконок.
create or replace function public.seed_default_categories() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.categories (user_id, name, sort_order) values
    (new.id, 'Їжа', 1),
    (new.id, 'Транспорт', 2),
    (new.id, 'Житло', 3),
    (new.id, 'Комунальні', 4),
    (new.id, 'Розваги', 5),
    (new.id, 'Здоров''я', 6),
    (new.id, 'Одяг', 7),
    (new.id, 'Зв''язок', 8),
    (new.id, 'Інше', 9);
  return new;
end $$;
