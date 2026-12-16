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
4. Резервна копія (JSON/CSV), офлайн-режим, деплой ✅

## Розміщення в інтернеті (Vercel, безкоштовно)
1. Увійдіть на [vercel.com](https://vercel.com) через GitHub і натисніть **Add New → Project**, виберіть репозиторій `vytraty`.
2. Framework визначиться сам (Vite). У **Environment Variables** додайте `VITE_SUPABASE_URL` і `VITE_SUPABASE_ANON_KEY` (ті самі, що в `.env.local`).
3. Натисніть **Deploy**. Отримаєте адресу на кшталт `https://vytraty.vercel.app`.
4. У Supabase → Authentication → URL Configuration: поставте цю адресу в **Site URL**, а `http://localhost:5173` додайте в **Redirect URLs**, щоб працював і локальний запуск.

## Вхід: Google, email + пароль, посилання на пошту
На екрані входу є три способи: **Продовжити з Google**, **email і пароль** (вкладки «Вхід» / «Реєстрація») і запасний **вхід за посиланням**. Пароль можна задати або змінити в Налаштуваннях → Особистий кабінет.

### 1. Google Cloud: OAuth-клієнт
1. Відкрийте [console.cloud.google.com](https://console.cloud.google.com), створіть проєкт (наприклад, `vytraty`).
2. **APIs & Services → OAuth consent screen** (або **Google Auth Platform → Branding**): назва застосунку «Витрати», ваш email як support і developer contact. Audience: **External**. Додайте свій Gmail у **Test users** (або натисніть **Publish app**, щоб входити міг будь-який акаунт).
3. **Clients** (або **Credentials → Create credentials → OAuth client ID**): тип **Web application**.
   - **Authorized JavaScript origins:** `https://vytraty-henna.vercel.app` і `http://localhost:5173`
   - **Authorized redirect URIs:** `https://<ваш-project-ref>.supabase.co/auth/v1/callback` (точну адресу Supabase показує на сторінці провайдера Google, кнопка копіювання поруч із «Callback URL»).
4. Збережіть **Client ID** і **Client secret**.

### 2. Supabase: провайдер Google
1. **Authentication → Sign In / Providers → Google**: увімкніть, вставте Client ID і Client secret, **Save**.
2. **Authentication → URL Configuration**:
   - **Site URL:** `https://vytraty-henna.vercel.app`
   - **Redirect URLs:** `https://vytraty-henna.vercel.app/**`, `http://localhost:5173/**` і, для preview-деплоїв Vercel, `https://*-paulfrdevs-projects-f5e72b3b.vercel.app/**`

### 3. Supabase: email + пароль
1. **Authentication → Sign In / Providers → Email**: має бути увімкнено (за замовчуванням так).
2. Для особистого застосунку зручно вимкнути **Confirm email**: тоді реєстрація не надсилає листа і не впирається в ліміт вбудованої пошти Supabase (кілька листів на годину). Якщо залишити ввімкненим, після реєстрації треба відкрити лист.
3. Необов'язково: **Allow manual linking** (Authentication → Sign In / Providers) дозволяє кнопку «Підключити Google» в особистому кабінеті. Без неї Supabase і так сам об'єднує Google з наявним акаунтом, якщо email той самий.

## Встановлення на телефон
- **iPhone (Safari):** відкрийте адресу → «Поділитися» → «На початковий екран».
- **Android (Chrome):** відкрийте адресу → меню ⋮ → «Встановити застосунок».

## Офлайн
Витрати, додані без інтернету, зберігаються на пристрої й надсилаються, щойно з'явиться зв'язок. Останні завантажені дані видно й без мережі. Редагувати та видаляти можна лише онлайн.

## Резервна копія
Налаштування → Резервна копія. JSON містить усе (витрати, категорії, бюджети), CSV зручно відкривати в Excel. Імпорт приймає обидва формати й пропускає витрати, які вже є.

## Автозапис покупок Apple Pay (iPhone)
1. Supabase → SQL Editor: виконайте `supabase/migrations/0003_ingest_token.sql`.
2. Застосунок → Налаштування → Apple Pay → **Створити ключ**. Скопіюйте ключ (показується один раз) і адресу `https://<ваш-домен>/api/ingest`.
3. iPhone → «Команди» → «Автоматизація» → «+» → **Транзакція** → виберіть картки → «Запускати одразу».
4. Дія **«Отримати вміст URL»**: адреса з кроку 2, метод `POST`, заголовок `Authorization: Bearer <ключ>`, тіло JSON: `amount` = «Сума», `merchant` = «Продавець», `card` = «Картка або пропуск» (змінні з «Вхідних даних команди»).
5. Необов'язково: «Отримати значення словника» `message` → «Показати сповіщення».

Необов'язково: поле `category` = «Категорія продавця» з вхідних даних (виконайте також `supabase/migrations/0004_ingest_category.sql`). Тоді для нового магазину категорія підбирається за типом продавця (продукти → Їжа, АЗС → Транспорт…).

Категорія береться з останньої витрати в тому ж магазині (змініть її один раз вручну, і далі вона підставлятиметься сама), інакше «Інше». У коментарі буде «Магазин · Apple Pay». Повторний запит з тією ж сумою й магазином протягом 2 хвилин не дублюється. Ключ можна замінити або вимкнути в налаштуваннях.

## Регулярні платежі й нагадування
Налаштування → **Регулярні платежі**: підписки, оренда, комуналка. У день списання платіж сам записується витратою (позначка «Регулярний платіж»), а за вибрану кількість днів до нього приходить нагадування. Щомісячні платежі тримають день: 31 січня → 28 лютого → 31 березня. «Пауза» зупиняє платіж; після відновлення пропущені списання не записуються.

1. Supabase → SQL Editor: виконайте `supabase/migrations/0005_recurring.sql`.

Цього вже досить: платежі записуються, щойно ви відкриваєте застосунок, а нагадування видно банером «Скоро: …» на екрані «Витрати».

2. Щоб платежі записувалися й без відкриття застосунку та приходили push-сповіщення:
   - Згенеруйте ключі: `npx web-push generate-vapid-keys`.
   - Vercel → Project → Settings → Environment Variables (Production і Preview):
     - `VITE_VAPID_PUBLIC_KEY` — Public Key;
     - `VAPID_PRIVATE_KEY` — Private Key (нікому не показуйте);
     - `SUPABASE_SERVICE_ROLE_KEY` — Supabase → Project Settings → API → `service_role` (якщо інтеграція Supabase у Vercel його ще не додала);
     - `CRON_SECRET` — будь-який довгий випадковий рядок (необов'язково, захищає щоденний запуск).
   - Redeploy. Vercel Cron (`vercel.json`) щодня приблизно о 8:00 за Києвом викликає `/api/reminders`: надсилає нагадування й записує списання, що настали.
   - У застосунку: Регулярні платежі → Сповіщення → **Увімкнути сповіщення**, потім «Надіслати тестове». На iPhone це працює лише в застосунку, доданому на початковий екран (iOS 16.4+).
