# Витрати

Персональний застосунок для контролю витрат: PWA (браузер і телефон) з синхронізацією через Supabase.

## Стек
- React + TypeScript + Vite
- vite-plugin-pwa (встановлення на телефон, офлайн)
- Supabase: Postgres, вхід за посиланням на email, Row Level Security

## Запуск локально
1. Створіть проєкт на [supabase.com](https://supabase.com) (безкоштовний тариф).
2. У Supabase → SQL Editor виконайте `supabase/migrations/0001_init.sql`.
3. Скопіюйте `.env.example` у `.env.local` і вставте URL та anon key з Project Settings → API.
4. `npm install && npm run dev`

## План
1. Основа: каркас, вхід, схема бази ✅
2. Витрати й категорії: швидка форма, список, фільтри, пошук ✅
3. Підсумки й бюджети: діаграма, порівняння з минулим місяцем, ліміти ✅
4. Резервна копія (JSON/CSV), офлайн-режим, деплой
