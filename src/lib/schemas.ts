import { z } from 'zod'
import { parseAmount } from './money'
import { toIsoDate, today } from './dates'

// Zod otherwise tries to compile its checks with eval, which the page's security policy (vite.config.ts) forbids.
z.config({ jitless: true })

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const MAX_KOP = 999_999_999 // 9 digits on the keypad

/** Add / edit expense. `amount` is the keypad text ("1250,5"). */
export const expenseSchema = z
  .object({
    amount: z.string().refine((s) => parseAmount(s) > 0, 'Введіть суму більше нуля.').refine((s) => parseAmount(s) <= MAX_KOP, 'Завелика сума.'),
    categoryId: z.string().nullable(),
    date: z.string().regex(ISO_DATE, 'Вкажіть дату.'),
    periodEnd: z.string().regex(ISO_DATE, 'Вкажіть кінець періоду.').nullable(),
    comment: z.string().trim().max(200, 'Коментар до 200 символів.'),
  })
  .superRefine((v, ctx) => {
    if (v.periodEnd === null && v.date > today()) ctx.addIssue({ code: 'custom', path: ['date'], message: 'Дата не може бути в майбутньому.' })
    if (v.periodEnd !== null && v.periodEnd < v.date) ctx.addIssue({ code: 'custom', path: ['periodEnd'], message: 'Кінець періоду має бути не раніше за початок.' })
  })
export type ExpenseForm = z.input<typeof expenseSchema>

/** Add / edit income. A one-off entry is money already received; a monthly one may start later. */
export const incomeSchema = z
  .object({
    amount: expenseSchema.shape.amount,
    source: z.string().trim().min(1).max(40),
    date: z.string().regex(ISO_DATE, 'Вкажіть дату.').refine((d) => d >= '2000-01-01' && d <= '2100-12-31', 'Перевірте рік.'),
    monthly: z.boolean(),
    comment: expenseSchema.shape.comment,
  })
  .refine((v) => v.monthly || v.date <= today(), { path: ['date'], message: 'Дата не може бути в майбутньому.' })
export type IncomeForm = z.input<typeof incomeSchema>

/** Amount in hryvnias, typed freely ("5000", "1 250,50"). */
const hryvnias = (what: string) =>
  z
    .string()
    .trim()
    .min(1, `Вкажіть ${what}.`)
    .refine((s) => /^\d[\d\s]*([.,]\d{1,2})?$/.test(s), 'Лише число, до двох знаків після коми.')
    .refine((s) => budgetKop(s) > 0, 'Сума має бути більше нуля.')
    .refine((s) => budgetKop(s) <= MAX_KOP, 'Завелика сума.')

/** Budget limit in hryvnias. */
export const budgetSchema = z.object({
  amount: hryvnias('ліміт'),
  warnAt: z.number().int().min(1).max(100),
  period: z.enum(['month', 'week']),
})
export type BudgetForm = z.infer<typeof budgetSchema>
export const budgetKop = (s: string) => parseAmount(s.replace(/\s/g, '').replace('.', ','))

/** Recurring payment (subscription, rent, utilities). `amount` is typed like a budget limit. */
export const recurringSchema = z.object({
  title: z.string().trim().min(1, 'Введіть назву.').max(80, 'Назва до 80 символів.'),
  amount: hryvnias('суму'),
  categoryId: z.string().nullable(),
  frequency: z.enum(['weekly', 'monthly', 'yearly']),
  date: z.string().regex(ISO_DATE, 'Вкажіть дату.').refine((d) => d >= yearAgo(), 'Дата не раніше ніж рік тому.'),
  remind: z.enum(['none', '0', '1', '2', '3', '7']),
})
export type RecurringForm = z.infer<typeof recurringSchema>

/** One-off purchase planned for a date not earlier than `minDate`. */
export const plannedSchema = (minDate: string) => z.object({
  title: z.string().trim().min(1, 'Введіть назву.').max(80, 'Назва до 80 символів.'),
  amount: hryvnias('суму'),
  categoryId: z.string().nullable(),
  date: z.string().regex(ISO_DATE, 'Вкажіть дату.').refine((d) => d >= minDate, 'Дата вже минула.').refine((d) => d <= '2100-12-31', 'Завелика дата.'),
})
export type PlannedForm = z.infer<ReturnType<typeof plannedSchema>>

function yearAgo() {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 1)
  return toIsoDate(d)
}

const email = z.string().trim().min(1, 'Введіть email.').pipe(z.email('Схоже, email написано з помилкою.'))

/** Sign-in accepts any existing password: rules for new passwords must not lock out older accounts. */
export const loginSchema = z.object({ email, password: z.string().min(1, 'Введіть пароль.') })
export type LoginForm = z.infer<typeof loginSchema>
export const emailOnly = loginSchema.pick({ email: true })

export const nameSchema = z.object({ name: z.string().trim().min(1, 'Введіть ім\'я.').max(60, 'Ім\'я до 60 символів.') })
export type NameForm = z.infer<typeof nameSchema>

/**
 * Rules for a new password, also shown as a live list under the field.
 * Latin letters because Supabase's "Letters and digits" setting counts only those.
 */
export const passwordRules: { label: string; ok: (p: string) => boolean }[] = [
  { label: 'щонайменше 8 символів', ok: (p) => [...p].length >= 8 },
  { label: 'латинська літера', ok: (p) => /[a-z]/i.test(p) },
  { label: 'цифра', ok: (p) => /[0-9]/.test(p) },
]

const newPassword = z.string().superRefine((p, ctx) => {
  const missing = passwordRules.filter((r) => !r.ok(p)).map((r) => r.label)
  const add = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (!p) add('Введіть пароль.')
  else if (missing.length) add(`Ще потрібно: ${missing.join(', ')}.`)
  // Supabase counts bytes, and a Cyrillic letter takes two.
  else if (new TextEncoder().encode(p).length > 72) add('Пароль задовгий: до 72 символів, кирилична літера рахується за два.')
})

export const signupSchema = z.object({ email, password: newPassword })

export const passwordSchema = z.object({ password: newPassword })
export type PasswordForm = z.infer<typeof passwordSchema>

/** Category name, unique among the user's categories (case-insensitive). */
export function categorySchema(taken: string[]) {
  const lower = new Set(taken.map((n) => n.trim().toLowerCase()))
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Введіть назву.')
      .max(40, 'Назва до 40 символів.')
      .refine((n) => !lower.has(n.toLowerCase()), 'Така категорія вже є.'),
  })
}
export type CategoryForm = { name: string }
