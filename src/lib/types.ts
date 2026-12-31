export interface Category {
  id: string
  name: string
  icon: string | null
  color: string | null
  sort_order: number
  archived: boolean
}

/** A part of a receipt that belongs to another category. */
export interface Split {
  category_id: string
  amount_kop: number
}

export interface Expense {
  id: string
  amount_kop: number
  category_id: string | null
  spent_on: string // YYYY-MM-DD; start of the period when period_end is set
  period_end?: string | null // YYYY-MM-DD, inclusive; null = a single-day expense
  comment: string | null
  icon?: string | null // own emoji; null/absent = the category's badge (migration 0009)
  splits?: Split[] | null // parts in other categories; the rest is in category_id (migration 0011, see lib/splits.ts)
  created_at: string
  recurring_id?: string | null // added automatically from a recurring payment
  pending?: true // changed offline, not yet on the server
  pendingError?: string // the server refused the offline change; the person can edit or delete it
}

export type ExpenseInput = Pick<Expense, 'amount_kop' | 'category_id' | 'spent_on' | 'period_end' | 'comment' | 'icon' | 'splits'>

export interface Budget {
  id: string
  category_id: string | null // null = overall monthly limit
  monthly_limit_kop: number // for the whole period: with period 'week' it is a weekly sum
  warn_at_percent: number
  period?: BudgetPeriod // absent before migration 0014: monthly
}

export type BudgetPeriod = 'month' | 'week'

export type Frequency = 'weekly' | 'monthly' | 'yearly'

export interface RecurringPayment {
  id: string
  title: string
  amount_kop: number
  category_id: string | null
  frequency: Frequency
  start_date: string // YYYY-MM-DD, first charge; later ones are counted from it
  occurrences: number // charges already recorded
  next_due: string // YYYY-MM-DD
  remind_days_before: number | null // null = no reminder
  active: boolean
}

/** A one-off purchase planned for later: its money is set aside from «Можна на день» until it is bought (migration 0013). */
export interface PlannedExpense {
  id: string
  title: string
  amount_kop: number
  category_id: string | null
  due_date: string // YYYY-MM-DD
}

export type StoreId = 'silpo' | 'auchan' | 'megamarket'

/** A price found in a store for a watched product (see api/deals.ts). */
export interface Offer {
  store: StoreId
  title: string
  price_kop: number
  old_price_kop: number | null // set only while on sale
  until: string | null // YYYY-MM-DD, end of the sale if the store says
  url: string
}

export interface WatchItem {
  id: string
  query: string
  offers: Offer[] | null // null until the first check
  checked_at: string | null
}

/** Money received (migration 0015). It does not change limits or «Можна на день». */
export interface Income {
  id: string
  source: string // a name from INCOME_SOURCES
  amount_kop: number
  comment: string | null
  received_on: string // YYYY-MM-DD
  regular_id: string | null // recorded from a monthly income
}

/** Income that repeats every month and is recorded by itself when its date comes. */
export interface RegularIncome {
  id: string
  source: string
  amount_kop: number
  comment: string | null
  start_date: string // YYYY-MM-DD; later dates are counted from it
  occurrences: number // entries already recorded
  next_due: string // YYYY-MM-DD
}
