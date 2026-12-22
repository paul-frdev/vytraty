# Витрати

Персональний застосунок для контролю витрат. Працює в браузері й на телефоні (PWA), дані синхронізуються між пристроями.

<p>
  <img src="docs/screenshots/expenses.png" width="250" alt="Список витрат за місяць">
  <img src="docs/screenshots/summary.png" width="250" alt="Підсумки: діаграма за категоріями">
  <img src="docs/screenshots/budget.png" width="250" alt="Бюджет: ліміти й попередження">
</p>

<sub>Дані на скриншотах вигадані.</sub>

## Можливості
- Швидкий запис витрати, свої категорії та іконки, пошук за весь час
- Підсумки місяця: діаграма за категоріями, порівняння з минулим місяцем; категорія відкривається з магазинами, сумами й витратами
- Місячні ліміти, загальний і на категорію, з попередженнями та підказкою, скільки можна витрачати на день
- Регулярні платежі, що записуються самі, з push-нагадуваннями
- Автозапис покупок Apple Pay через «Команди» на iPhone
- Акції на обрані товари в Сільпо, Ашані й Мегамаркеті
- Робота без інтернету та резервна копія в JSON і CSV

## Стек
React, TypeScript, Vite, Tailwind CSS · Supabase (Postgres, вхід, Row Level Security) · Vercel Functions і Cron · Vitest

## Запуск
Потрібен безкоштовний проєкт Supabase, у якому виконано SQL-файли з `supabase/migrations/`.

```bash
npm install
cp .env.example .env.local   # вставте URL та anon key з Supabase
npm run dev
```

Тести: `npm test` (інтернет і Supabase не потрібні).

Розміщення на Vercel, вхід через Google, Apple Pay і нагадування описано в [docs/setup.md](docs/setup.md).
